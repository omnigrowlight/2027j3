<?php
defined( 'ABSPATH' ) || exit;

class BPMS_WC_Gateway extends WC_Payment_Gateway {

	public function __construct() {
		$this->id                 = 'bpms_onegate';
		$this->method_title       = 'OneGate';
		$this->method_description = 'OneGate hosted payment page. ZAR only. Keys and payment method are set under PMS &gt; Payments.';
		$this->supports           = array( 'products', 'refunds' );
		$this->init_form_fields();
		$this->init_settings();
		$this->title       = $this->get_option( 'title' );
		$this->description = $this->get_option( 'description' );
		add_action( 'woocommerce_update_options_payment_gateways_' . $this->id, array( $this, 'process_admin_options' ) );
	}

	public static function hooks() {
		add_action( 'woocommerce_api_bpms_webhook', array( __CLASS__, 'webhook' ) );
		add_action( 'woocommerce_api_bpms_return', array( __CLASS__, 'handle_return' ) );
		add_action( 'woocommerce_api_bpms_balance', array( __CLASS__, 'pay_balance' ) );
		add_filter( 'woocommerce_cancel_unpaid_order', array( __CLASS__, 'check_before_cancel' ), 10, 2 );
	}

	public function init_form_fields() {
		$this->form_fields = array(
			'enabled'     => array( 'title' => 'Enable', 'type' => 'checkbox', 'label' => 'Enable OneGate', 'default' => 'no' ),
			'title'       => array( 'title' => 'Title', 'type' => 'text', 'default' => 'Pay online' ),
			'description' => array( 'title' => 'Description', 'type' => 'textarea', 'default' => 'Pay securely through OneGate.' ),
		);
	}

	public function is_available() {
		return parent::is_available() && 'ZAR' === get_woocommerce_currency()
			&& BPMS_Gateway::setting( 'org_id' ) && BPMS_Gateway::setting( 'salt' );
	}

	private function api() {
		return BPMS_Gateway::api();
	}

	public function process_payment( $order_id ) {
		$order = wc_get_order( $order_id );

		// An earlier attempt may already have been paid: never charge twice.
		$this->reconcile( $order );
		$order = wc_get_order( $order_id );
		if ( $order->is_paid() ) {
			return array( 'result' => 'success', 'redirect' => $this->get_return_url( $order ) );
		}

		try {
			BPMS_WC::hold( $order );
		} catch ( Exception $e ) {
			wc_add_notice( $e->getMessage(), 'error' );
			return array( 'result' => 'failure' );
		}

		$total   = (float) $order->get_total();
		$percent = (float) BPMS_Stay::setting( 'deposit' );
		$amount  = ( $percent > 0 && $percent < 100 && BPMS_Bookings::has_booking( $order_id ) ) ? round( $total * $percent / 100, 2 ) : $total;
		$url     = $this->start( $order, $amount );
		if ( ! $url ) {
			wc_add_notice( 'We could not start your payment. Please try again.', 'error' );
			return array( 'result' => 'failure' );
		}
		return array( 'result' => 'success', 'redirect' => $url );
	}

	/** Create a payment key and return the hosted page address, or '' on failure. */
	private function start( $order, $amount, $is_balance = false ) {
		$order_id = $order->get_id();
		// Pay by Bank allows at most 20 characters.
		$reference = substr( 'B' . $order_id . '-' . strtoupper( wp_generate_password( 6, false ) ), 0, 20 );
		$return    = add_query_arg(
			array( 'order_id' => $order_id, 'key' => $order->get_order_key() ),
			WC()->api_request_url( 'bpms_return' )
		);

		if ( $is_balance ) {
			$return = add_query_arg( 'bal', 1, $return );
		}

		$result = $this->api()->request( 'POST', '/api/v2/payment-key', array(
			'payment_type'       => BPMS_Gateway::setting( 'payment_type' ),
			'amount'             => number_format( $amount, 2, '.', '' ),
			'currency_code'      => 'ZAR',
			'merchant_reference' => $reference,
			'success_url'        => $return,
			'error_url'          => $return,
			'cancel_url'         => $return,
			'notify_url'         => WC()->api_request_url( 'bpms_webhook' ),
		) );

		if ( is_wp_error( $result ) || empty( $result['key'] ) ) {
			$error = is_wp_error( $result ) ? $result->get_error_message() : 'no payment key returned';
			wc_get_logger()->error( "Order {$order_id}: {$error}", array( 'source' => 'bpms' ) );
			return '';
		}

		$amounts               = (array) $order->get_meta( '_bpms_amounts' );
		$amounts[ $reference ] = array( 'amount' => $amount, 'balance' => $is_balance );
		$order->update_meta_data( '_bpms_amounts', array_filter( $amounts ) );
		$attempts               = (array) $order->get_meta( '_bpms_attempts' );
		$attempts[ $reference ] = sanitize_text_field( $result['key'] );
		$order->update_meta_data( '_bpms_attempts', array_filter( $attempts ) );
		$order->save();

		$url  = (string) ( $result['url'] ?? '' );
		$safe = 'https' === wp_parse_url( $url, PHP_URL_SCHEME ) && wp_parse_url( BPMS_API::BASE, PHP_URL_HOST ) === wp_parse_url( $url, PHP_URL_HOST );
		return $safe ? $url : BPMS_API::BASE . '/pay/hosted?payment_key=' . rawurlencode( $result['key'] );
	}

	public static function pay_balance() {
		$order   = wc_get_order( absint( $_GET['order_id'] ?? 0 ) );
		$key     = sanitize_text_field( wp_unslash( $_GET['key'] ?? '' ) );
		$gateway = new self();
		if ( $order && hash_equals( $order->get_order_key(), $key ) ) {
			$gateway->reconcile( $order );
			$order = wc_get_order( $order->get_id() );
			if ( $order->has_status( array( 'processing', 'completed' ) ) && (float) $order->get_meta( '_bpms_balance' ) > 0 ) {
				$url = $gateway->start( $order, (float) $order->get_meta( '_bpms_balance' ), true );
				if ( $url ) {
					wp_redirect( $url ); // phpcs:ignore WordPress.Security.SafeRedirect -- fixed OneGate host.
					exit;
				}
			}
		}
		wp_die( 'There is no balance to pay online for this booking. Please contact us if you expected one.' );
	}

	/** Check every payment attempt on an order against OneGate. */
	public function reconcile( $order ) {
		foreach ( array_filter( (array) $order->get_meta( '_bpms_attempts' ) ) as $key ) {
			$txn = $this->api()->request( 'GET', '/api/v2/gateway-transaction/?key=' . rawurlencode( $key ) );
			if ( ! is_wp_error( $txn ) ) {
				$this->apply( $order->get_id(), isset( $txn[0] ) ? $txn[0] : $txn );
			}
		}
	}

	/** Apply a transaction that was fetched from the API (never raw request data). */
	private function apply( $order_id, $txn ) {
		global $wpdb;
		if ( empty( $txn['id'] ) || empty( $txn['merchant_reference'] ) || empty( $txn['successful'] ) ) {
			return;
		}
		$lock = 'bpms_order_' . $wpdb->prefix . $order_id;
		if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 10)', $lock ) ) ) {
			return;
		}
		$order    = wc_get_order( $order_id );
		$attempts = $order ? (array) $order->get_meta( '_bpms_attempts' ) : array();
		$ref      = $txn['merchant_reference'];

		$sent    = $order ? ( (array) $order->get_meta( '_bpms_amounts' ) )[ $ref ] ?? array() : array();
		$expect  = (float) ( $sent['amount'] ?? ( $order ? $order->get_total() : 0 ) );
		$demo_ok = empty( $txn['is_demo_transaction'] ) || BPMS_Gateway::setting( 'allow_demo' );

		if ( isset( $attempts[ $ref ] ) && ! empty( $sent['balance'] ) ) {
			$done = (array) $order->get_meta( '_bpms_balance_txns' );
			if ( ! in_array( (string) $txn['id'], $done, true ) && $demo_ok && abs( (float) $txn['amount'] - $expect ) < 0.01 ) {
				$note = (float) $order->get_meta( '_bpms_balance' ) > 0 ? 'Balance paid' : 'DUPLICATE balance payment, refund it in OneGate';
				$order->add_order_note( "{$note}. Transaction {$txn['id']}, R{$expect}." );
				$order->update_meta_data( '_bpms_balance', max( 0, (float) $order->get_meta( '_bpms_balance' ) - $expect ) );
				$order->update_meta_data( '_bpms_balance_txns', array_merge( array_filter( $done ), array( (string) $txn['id'] ) ) );
				$order->save();
			}
		} elseif ( isset( $attempts[ $ref ] ) && ! $order->get_transaction_id() ) {
			$problem = '';
			if ( isset( $txn['payment_key'] ) && $txn['payment_key'] !== $attempts[ $ref ] ) {
				$problem = 'payment key mismatch';
			} elseif ( abs( (float) $txn['amount'] - $expect ) > 0.009 ) {
				$problem = 'amount mismatch';
			} elseif ( isset( $txn['currency'] ) && 'ZAR' !== $txn['currency'] ) {
				$problem = 'currency mismatch';
			} elseif ( ! empty( $txn['is_demo_transaction'] ) && ! BPMS_Gateway::setting( 'allow_demo' ) ) {
				$problem = 'demo transaction on a live site';
			}
			if ( $problem ) {
				$order->update_status( 'on-hold', "OneGate transaction {$txn['id']} needs review: {$problem}." );
			} else {
				$paid_late = $order->has_status( 'cancelled' );
				$order->add_order_note( "OneGate payment confirmed. Transaction {$txn['id']}." );
				if ( $paid_late ) {
					$order->set_status( 'pending', 'Payment arrived after cancellation.' );
				}
				$order->update_meta_data( '_bpms_balance', max( 0, round( (float) $order->get_total() - $expect, 2 ) ) );
				$order->payment_complete( (string) $txn['id'] );
			}
		}
		$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
	}

	public static function webhook() {
		// phpcs:ignore WordPress.Security.NonceVerification -- verified by API lookup below.
		$id = isset( $_POST['callpay_transaction_id'] ) ? absint( $_POST['callpay_transaction_id'] ) : 0;
		if ( ! $id ) {
			status_header( 400 );
			exit;
		}
		$gateway = new self();
		$txn     = $gateway->api()->request( 'GET', '/api/v2/gateway-transaction/' . $id );
		if ( is_wp_error( $txn ) ) {
			status_header( 503 );
			exit;
		}
		if ( isset( $txn['merchant_reference'] ) && preg_match( '/^B(\d+)-/', $txn['merchant_reference'], $m ) ) {
			$gateway->apply( (int) $m[1], $txn );
		}
		status_header( 200 );
		exit;
	}

	public static function handle_return() {
		// phpcs:disable WordPress.Security.NonceVerification -- authorised by the order key.
		$order = wc_get_order( isset( $_GET['order_id'] ) ? absint( $_GET['order_id'] ) : 0 );
		$key   = isset( $_GET['key'] ) ? strtok( sanitize_text_field( wp_unslash( $_GET['key'] ) ), '?' ) : '';
		// phpcs:enable
		if ( ! $order || ! hash_equals( $order->get_order_key(), (string) $key ) ) {
			wp_safe_redirect( wc_get_checkout_url() );
			exit;
		}
		$gateway = new self();
		$gateway->reconcile( $order );
		$order = wc_get_order( $order->get_id() );

		if ( ! empty( $_GET['bal'] ) || false !== strpos( (string) ( $_GET['key'] ?? '' ), 'bal=' ) ) {
			wp_die( (float) $order->get_meta( '_bpms_balance' ) > 0 ? 'Your balance payment is not confirmed yet. If money left your account, do not pay again; contact us.' : 'Thank you. Your balance is paid.', 'Balance', array( 'response' => 200 ) );
		}

		if ( $order->is_paid() || $order->has_status( 'on-hold' ) ) {
			if ( WC()->cart ) {
				WC()->cart->empty_cart();
			}
			wp_safe_redirect( $gateway->get_return_url( $order ) );
		} else {
			wc_add_notice( 'Your payment has not been confirmed. If money left your account, do not pay again; contact us.', 'notice' );
			wp_safe_redirect( $order->get_checkout_payment_url() );
		}
		exit;
	}

	public static function check_before_cancel( $cancel, $order ) {
		if ( $cancel && 'bpms_onegate' === $order->get_payment_method() ) {
			( new self() )->reconcile( $order );
			return ! wc_get_order( $order->get_id() )->is_paid();
		}
		return $cancel;
	}

	public function process_refund( $order_id, $amount = null, $reason = '' ) {
		$order = wc_get_order( $order_id );
		$id    = $order ? absint( $order->get_transaction_id() ) : 0;
		if ( ! $id || $amount <= 0 ) {
			return new WP_Error( 'bpms_refund', 'There is nothing to refund through OneGate.' );
		}
		$result = $this->api()->request( 'PUT', '/api/v2/gateway-transaction/refund/' . $id, array(
			'amount' => number_format( (float) $amount, 2, '.', '' ),
		) );
		if ( is_wp_error( $result ) ) {
			$data = (array) $result->get_error_data();
			$code = isset( $data['code'] ) ? $data['code'] : 0;
			if ( 40002 === $code || ! isset( $data['status'] ) ) {
				return new WP_Error( 'bpms_refund', 'Refund outcome UNKNOWN. Do not retry. Contact OneGate with transaction ' . $id . '.' );
			}
			return $result;
		}
		if ( empty( $result['result'] ) ) {
			return new WP_Error( 'bpms_refund', 'OneGate did not confirm the refund. Check the transaction before retrying.' );
		}
		$order->add_order_note( "OneGate refund of R{$amount} accepted." );
		return true;
	}
}
