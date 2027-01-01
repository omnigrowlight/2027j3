<?php
defined( 'ABSPATH' ) || exit;

/** One place to fetch a booking order, whichever checkout created it. */
class BPMS_Orders {
	public static function get( $id ) {
		$id  = absint( $id );
		$own = BPMS_Order::get( $id );
		if ( ( $own && $id >= BPMS_Order::FIRST_ID ) || ! function_exists( 'wc_get_order' ) ) {
			return $own;
		}
		$wc = $id ? wc_get_order( $id ) : null;
		if ( $wc instanceof WC_Order ) {
			$order = new BPMS_WC_Order( $wc );
			// Low-numbered built-in orders from version 3.0 must not be hidden by an unrelated shop order.
			return ( $own && ! $order->has_room() ) ? $own : $order;
		}
		return $own;
	}

	public static function from_request() {
		// phpcs:disable WordPress.Security.NonceVerification -- the order key authorises.
		$order = self::get( absint( $_GET['order_id'] ?? 0 ) );
		$key   = strtok( sanitize_text_field( wp_unslash( $_GET['key'] ?? '' ) ), '?' );
		// phpcs:enable
		return $order && hash_equals( $order->get_order_key(), (string) $key ) ? $order : null;
	}
}

/** A WooCommerce order line, read the same way as a built-in one. */
class BPMS_WC_Item {
	private $item;

	public function __construct( $item ) {
		$this->item = $item;
	}
	public function get_name() {
		return $this->item->get_name();
	}
	public function get_total() {
		return (float) $this->item->get_total() + (float) $this->item->get_total_tax();
	}
	public function get_meta( $key ) {
		return $this->item->get_meta( $key );
	}
	public function is_placeholder() {
		return (int) $this->item->get_product_id() === (int) get_option( 'bpms_product_id' );
	}
	public function visible() {
		$out = array();
		foreach ( $this->item->get_formatted_meta_data() as $meta ) {
			$out[ $meta->display_key ] = wp_strip_all_tags( $meta->display_value );
		}
		return $out;
	}
}

/** Wraps a WC_Order. Methods not listed here pass straight through to it. */
class BPMS_WC_Order {
	private $wc;

	public function __construct( $wc ) {
		$this->wc = $wc;
	}
	public function __call( $name, $args ) {
		return $this->wc->$name( ...$args );
	}
	public function get_items() {
		return array_map( function ( $item ) {
			return new BPMS_WC_Item( $item );
		}, $this->wc->get_items() );
	}
	public function has_room() {
		foreach ( $this->wc->get_items() as $item ) {
			if ( $item->get_meta( '_bpms_room_id' ) ) {
				return true;
			}
		}
		return false;
	}
	public function get_name() {
		return $this->wc->get_formatted_billing_full_name();
	}
	public function get_address_html() {
		return wp_kses_post( $this->wc->get_formatted_billing_address() );
	}
	public function get_created() {
		return $this->wc->get_date_created() ? $this->wc->get_date_created()->getTimestamp() : 0;
	}
	public function get_paid() {
		return $this->wc->get_date_paid() ? $this->wc->get_date_paid()->getTimestamp() : 0;
	}
	public function get_method() {
		return $this->wc->get_payment_method_title();
	}
	public function get_vat() {
		return wc_tax_enabled() ? (float) $this->wc->get_total_tax() : (float) $this->wc->get_total() * 15 / 115;
	}
}

/** Optional checkout through the WooCommerce cart and any WooCommerce payment method. */
class BPMS_WC {
	/** True when the site is set to use WooCommerce checkout and WooCommerce is running. */
	public static function active() {
		return 'woocommerce' === BPMS_Gateway::setting( 'checkout' ) && function_exists( 'WC' );
	}

	public static function init() {
		add_action( 'before_woocommerce_init', function () {
			if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
				\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', BPMS_FILE, true );
				\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', BPMS_FILE, true );
			}
		} );
		add_action( 'woocommerce_blocks_loaded', array( __CLASS__, 'blocks' ) );
		if ( ! class_exists( 'WooCommerce' ) ) {
			return;
		}
		// Hooks stay on in both modes, so earlier WooCommerce bookings can still be paid, refunded and cancelled.
		require_once BPMS_DIR . 'includes/class-bpms-wc-gateway.php';
		add_filter( 'woocommerce_payment_gateways', function ( $gateways ) {
			$gateways[] = 'BPMS_WC_Gateway';
			return $gateways;
		} );
		BPMS_WC_Gateway::hooks();

		add_action( 'woocommerce_checkout_order_processed', array( __CLASS__, 'hold' ) );
		add_action( 'woocommerce_store_api_checkout_order_processed', array( __CLASS__, 'hold' ) );
		add_action( 'woocommerce_order_status_processing', array( 'BPMS_Bookings', 'confirm' ) );
		add_action( 'woocommerce_order_status_completed', array( 'BPMS_Bookings', 'confirm' ) );
		foreach ( array( 'cancelled', 'refunded', 'failed' ) as $status ) {
			add_action( 'woocommerce_order_status_' . $status, array( 'BPMS_Bookings', 'release' ) );
		}
		add_action( 'woocommerce_email_after_order_table', function ( $order, $admin, $plain ) {
			BPMS_Stay::email_links( new BPMS_WC_Order( $order ), $admin, $plain );
		}, 10, 3 );
		add_action( 'woocommerce_before_calculate_totals', array( __CLASS__, 'set_prices' ) );
		add_filter( 'woocommerce_get_item_data', array( __CLASS__, 'item_data' ), 10, 2 );
		add_action( 'woocommerce_checkout_create_order_line_item', array( __CLASS__, 'order_item' ), 10, 3 );
		add_action( 'woocommerce_check_cart_items', array( __CLASS__, 'check_cart' ) );
	}

	public static function blocks() {
		if ( ! class_exists( \Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType::class ) ) {
			return;
		}
		require_once BPMS_DIR . 'includes/class-bpms-blocks.php';
		add_action( 'woocommerce_blocks_payment_method_type_registration', function ( $registry ) {
			$registry->register( new BPMS_Blocks() );
		} );
	}

	public static function hold( $order ) {
		$order = $order instanceof WC_Order ? $order : wc_get_order( $order );
		BPMS_Bookings::hold_for_order( new BPMS_WC_Order( $order ) );
	}

	private static function product_id() {
		$id = (int) get_option( 'bpms_product_id' );
		if ( $id && 'publish' === get_post_status( $id ) ) {
			return $id;
		}
		$product = new WC_Product_Simple();
		$product->set_name( 'Accommodation' );
		$product->set_status( 'publish' );
		$product->set_catalog_visibility( 'hidden' );
		$product->set_virtual( true );
		$product->set_regular_price( '0' );
		$id = $product->save();
		update_option( 'bpms_product_id', $id );
		return $id;
	}

	/** Put a validated stay in the cart and go to checkout. Returns an error message on failure. */
	public static function add_to_cart( $b ) {
		foreach ( WC()->cart->get_cart() as $other ) {
			if ( isset( $other['bpms'] ) && BPMS_Estates::of( $other['bpms']['room_id'] ) !== BPMS_Estates::of( $b['room_id'] ) ) {
				return 'Please book one estate per order. Check out or empty your cart first.';
			}
		}
		if ( ! WC()->cart->add_to_cart( self::product_id(), 1, 0, array(), array( 'bpms' => $b ) ) ) {
			return 'The room could not be added to your cart.';
		}
		wp_safe_redirect( wc_get_checkout_url() );
		exit;
	}

	public static function set_prices( $cart ) {
		foreach ( $cart->get_cart() as $item ) {
			if ( isset( $item['bpms'] ) ) {
				$b = $item['bpms'];
				$item['data']->set_price( BPMS_Frontend::room_price( $b ) + array_sum( array_column( $b['lines'], 'total' ) ) );
				$item['data']->set_name( BPMS_Estates::label( $b['room_id'] ) );
				$item['data']->set_sold_individually( true );
			}
		}
	}

	public static function item_data( $data, $item ) {
		if ( ! isset( $item['bpms'] ) ) {
			return $data;
		}
		$b    = $item['bpms'];
		$line = new BPMS_Item( BPMS_Checkout::line( $b ) );
		foreach ( $line->visible() as $key => $value ) {
			$data[] = array( 'key' => $key, 'value' => $value );
		}
		$percent = (float) BPMS_Stay::setting( 'deposit' );
		if ( $percent > 0 && $percent < 100 ) {
			$data[] = array( 'key' => 'Payment', 'value' => "With OneGate you pay a {$percent}% deposit now and the balance later" );
		}
		return $data;
	}

	public static function order_item( $item, $cart_key, $values ) {
		if ( empty( $values['bpms'] ) ) {
			return;
		}
		$line = BPMS_Checkout::line( $values['bpms'] );
		foreach ( $line['meta'] as $key => $value ) {
			$item->add_meta_data( $key, $value, true );
		}
	}

	public static function check_cart() {
		foreach ( WC()->cart->get_cart() as $key => $item ) {
			if ( (int) $item['product_id'] === (int) get_option( 'bpms_product_id' ) && empty( $item['bpms'] ) ) {
				WC()->cart->remove_cart_item( $key );
			} elseif ( isset( $item['bpms'] ) && ! BPMS_Bookings::valid_dates( $item['bpms']['check_in'], $item['bpms']['check_out'] ) ) {
				WC()->cart->remove_cart_item( $key );
				wc_add_notice( 'A booking with past dates was removed from your cart.', 'error' );
			}
		}
	}
}
