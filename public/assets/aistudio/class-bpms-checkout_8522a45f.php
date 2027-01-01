<?php
defined( 'ABSPATH' ) || exit;

/** Booking basket and guest checkout. Replaces the WooCommerce cart and checkout. */
class BPMS_Checkout {
	private static $error = '';

	public static function init() {
		add_action( 'wp_loaded', array( __CLASS__, 'handle' ), 20 );
	}

	public static function get( $token ) {
		$quote = preg_match( '/^[A-Za-z0-9]{24}$/', (string) $token ) ? get_transient( 'bpms_q_' . $token ) : false;
		return is_array( $quote ) ? $quote : null;
	}

	private static function put( $token, $quote ) {
		set_transient( 'bpms_q_' . $token, $quote, 2 * HOUR_IN_SECONDS );
	}

	public static function token_from_request() {
		$token = sanitize_text_field( wp_unslash( $_REQUEST['bpms_q'] ?? ( $_GET['bpms_checkout'] ?? '' ) ) ); // phpcs:ignore WordPress.Security.NonceVerification
		return self::get( $token ) ? $token : '';
	}

	private static function go( $token, $page ) {
		wp_safe_redirect( add_query_arg( 'bpms_checkout', $token, $page ) );
		exit;
	}

	/** A changed basket needs a new order. Release the old one, unless it turns out to be paid. */
	private static function abandon( $quote ) {
		$order = BPMS_Order::get( $quote['order_id'] );
		if ( $order ) {
			BPMS_Gateway::reconcile( $order );
			$order = BPMS_Order::get( $order->get_id() );
			if ( $order->is_paid() || $order->has_status( 'on-hold' ) ) {
				$quote['items'] = array();
			} else {
				$order->update_status( 'cancelled', 'Guest changed the booking before paying.' );
			}
		}
		$quote['order_id'] = 0;
		return $quote;
	}

	public static function handle() {
		if ( isset( $_POST['bpms_book'] ) ) {
			self::add();
		} elseif ( isset( $_POST['bpms_pay'] ) || isset( $_POST['bpms_remove'] ) ) {
			self::submit();
		}
	}

	private static function verified() {
		return isset( $_POST['_wpnonce'] ) && wp_verify_nonce( sanitize_key( $_POST['_wpnonce'] ), 'bpms_book' );
	}

	private static function post( $key ) {
		return isset( $_POST[ $key ] ) ? sanitize_text_field( wp_unslash( $_POST[ $key ] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	}

	private static function add() {
		if ( ! self::verified() ) {
			self::$error = 'This page had expired. Please try again.';
			return;
		}
		$room_id = absint( $_POST['bpms_book'] );
		$in      = self::post( 'check_in' );
		$out     = self::post( 'check_out' );
		$guests  = max( 1, absint( self::post( 'guests' ) ) );
		if ( 'bpms_room' !== get_post_type( $room_id ) || 'publish' !== get_post_status( $room_id )
			|| ! BPMS_Bookings::valid_dates( $in, $out ) || BPMS_Frontend::problem( $room_id, $in, $out, $guests ) ) {
			self::$error = 'That room is not available for your selection.';
			return;
		}
		$token = self::token_from_request();
		$quote = $token ? self::get( $token ) : null;
		if ( ! $quote ) {
			$token = wp_generate_password( 24, false );
			$quote = array( 'items' => array(), 'order_id' => 0 );
		}
		$same = 0;
		foreach ( $quote['items'] as $other ) {
			$same += ( (int) $other['room_id'] === $room_id && $other['check_in'] < $out && $other['check_out'] > $in ) ? 1 : 0;
		}
		if ( $same >= BPMS_Bookings::free_units( $room_id, $in, $out ) && ! $quote['order_id'] ) {
			self::$error = 'That room is already in your booking for those nights.';
			return;
		}
		foreach ( $quote['items'] as $other ) {
			if ( BPMS_Estates::of( $other['room_id'] ) !== BPMS_Estates::of( $room_id ) ) {
				self::$error = 'Please book one estate per order. Check out or remove the other room first.';
				return;
			}
		}
		try {
			$lines = BPMS_Extras::quote( (array) wp_unslash( $_POST['extra_qty'] ?? array() ), (array) wp_unslash( $_POST['extra_at'] ?? array() ), $in, $out, $guests, BPMS_Estates::of( $room_id ) );
		} catch ( Exception $e ) {
			self::$error = $e->getMessage();
			return;
		}
		$pick  = self::post( 'plan' );
		$plan  = '' === $pick ? array() : ( BPMS_Frontend::plans( ( strtotime( $out ) - strtotime( $in ) ) / DAY_IN_SECONDS )[ (int) $pick ] ?? array() );
		$stay  = array( 'room_id' => $room_id, 'check_in' => $in, 'check_out' => $out, 'guests' => $guests, 'lines' => $lines, 'plan' => $plan, 'children' => absint( self::post( 'children' ) ), 'fee' => (float) get_post_meta( $room_id, '_bpms_cleaning', true ) );
		if ( BPMS_WC::active() ) {
			self::$error = BPMS_WC::add_to_cart( $stay );
			return;
		}
		$quote = self::abandon( $quote );
		$quote['page']    = wp_validate_redirect( esc_url_raw( self::post( 'bpms_page' ) ), home_url( '/' ) );
		$quote['items'][] = $stay;
		self::put( $token, $quote );
		self::go( $token, $quote['page'] );
	}

	/** Basket entry to order line, priced on the server. */
	public static function line( $b ) {
		$rule = BPMS_Stay::free_rule( $b );
		$meta = array();
		foreach ( $b as $key => $value ) {
			$meta[ '_bpms_' . $key ] = $value;
		}
		$meta['_bpms_free_until'] = $rule;
		$meta['Check-in']         = $b['check_in'];
		$meta['Check-out']        = $b['check_out'];
		$meta['Guests']           = $b['guests'];
		if ( ! empty( $b['plan'] ) ) {
			$meta['Rate'] = trim( $b['plan']['name'] . '. ' . $b['plan']['terms'] );
		}
		if ( ! empty( $b['fee'] ) ) {
			$meta['Includes cleaning fee'] = BPMS_Core::money( $b['fee'] );
		}
		foreach ( $b['lines'] as $line ) {
			$meta[ $line['name'] ] = $line['label'];
		}
		if ( $rule ) {
			$meta['Cancellation'] = 'none' === $rule ? 'Non-refundable' : 'Free until ' . $rule;
		}
		return array(
			'name'  => BPMS_Estates::label( $b['room_id'] ),
			'total' => round( BPMS_Frontend::room_price( $b ) + array_sum( array_column( $b['lines'], 'total' ) ), 2 ),
			'meta'  => $meta,
		);
	}

	private static function submit() {
		$token = self::token_from_request();
		$quote = $token ? self::get( $token ) : null;
		if ( ! $quote || ! self::verified() ) {
			self::$error = 'This checkout had expired. Please search again.';
			return;
		}
		if ( isset( $_POST['bpms_remove'] ) ) {
			$quote = self::abandon( $quote );
			unset( $quote['items'][ absint( $_POST['bpms_remove'] ) ] );
			$quote['items'] = array_values( $quote['items'] );
			self::put( $token, $quote );
			self::go( $token, $quote['page'] );
		}

		$billing = array(
			'first_name' => self::post( 'first_name' ),
			'last_name'  => self::post( 'last_name' ),
			'email'      => sanitize_email( self::post( 'email' ) ),
			'phone'      => self::post( 'phone' ),
		);
		if ( ! $quote['items'] || in_array( '', $billing, true ) || ! is_email( $billing['email'] ) ) {
			self::$error = 'Please fill in your name, a valid email address and a phone number.';
			return;
		}
		if ( ! BPMS_Gateway::ready() ) {
			self::$error = 'Online payment is not available yet. Please contact us.';
			return;
		}

		$order = BPMS_Order::get( $quote['order_id'] );
		if ( $order ) {
			// An earlier attempt may already have been paid: never charge twice.
			BPMS_Gateway::reconcile( $order );
			$order = BPMS_Order::get( $order->get_id() );
			if ( $order->is_paid() || $order->has_status( 'on-hold' ) ) {
				wp_safe_redirect( BPMS_Core::url( 'return', array( 'order_id' => $order->get_id(), 'key' => $order->get_order_key() ) ) );
				exit;
			}
			$order->set_billing( $billing );
			$order->set_status( 'pending' );
		} else {
			foreach ( $quote['items'] as $b ) {
				if ( ! BPMS_Bookings::valid_dates( $b['check_in'], $b['check_out'] ) ) {
					self::$error = 'Your booking dates are no longer valid. Please search again.';
					return;
				}
			}
			// Stops one visitor holding every room with unpaid orders.
			$ip    = 'bpms_ip_' . md5( sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ?? '' ) ) );
			$count = (int) get_transient( $ip );
			if ( $count >= 6 ) {
				self::$error = 'Too many booking attempts. Please wait an hour or contact us.';
				return;
			}
			set_transient( $ip, $count + 1, HOUR_IN_SECONDS );
			$order             = BPMS_Order::create( $billing, array_map( array( __CLASS__, 'line' ), $quote['items'] ) );
			$quote['order_id'] = $order->get_id();
			self::put( $token, $quote );
		}
		$order->set_expires( time() + BPMS_Bookings::HOLD_MINUTES * MINUTE_IN_SECONDS );
		$order->update_meta_data( '_bpms_checkout_url', add_query_arg( 'bpms_checkout', $token, $quote['page'] ) );
		$order->save();

		try {
			BPMS_Bookings::hold_for_order( $order );
		} catch ( Exception $e ) {
			$order->update_status( 'cancelled', $e->getMessage() );
			self::$error = $e->getMessage();
			return;
		}
		$url = BPMS_Gateway::start( $order, BPMS_Gateway::due_now( $order->get_total() ) );
		if ( ! $url ) {
			self::$error = 'We could not start your payment. Please try again.';
			return;
		}
		wp_redirect( $url ); // phpcs:ignore WordPress.Security.SafeRedirect -- OneGate host.
		exit;
	}

	public static function error_html() {
		return self::$error ? '<p class="bpms-why" role="alert">' . esc_html( self::$error ) . '</p>' : '';
	}

	/** The checkout view shown by the [braham_booking] shortcode. */
	public static function view( $token ) {
		$quote = self::get( $token );
		$html  = self::error_html();
		if ( ! $quote || ! $quote['items'] ) {
			return $html . '<p>Your basket is empty. <a href="' . esc_url( get_permalink() ) . '">Search for a room</a>.</p>';
		}
		ob_start();
		$total = 0;
		echo '<div class="bpms-checkout"><h2>Your booking</h2><form method="post">';
		wp_nonce_field( 'bpms_book' );
		echo '<input type="hidden" name="bpms_q" value="' . esc_attr( $token ) . '">';
		foreach ( $quote['items'] as $i => $b ) {
			$line   = new BPMS_Item( self::line( $b ) );
			$total += $line->get_total();
			echo '<div class="bpms-line"><b>' . esc_html( $line->get_name() ) . '</b>';
			foreach ( $line->visible() as $key => $value ) {
				echo '<br>' . esc_html( $key . ': ' . $value );
			}
			echo '<br><b>' . esc_html( BPMS_Core::money( $line->get_total() ) ) . '</b> <button name="bpms_remove" value="' . (int) $i . '" formnovalidate class="bpms-link">Remove</button></div>';
		}
		$add = add_query_arg( array( 'bpms_q' => $token, 'check_in' => $quote['items'][0]['check_in'], 'check_out' => $quote['items'][0]['check_out'], 'estate' => BPMS_Estates::of( $quote['items'][0]['room_id'] ) ), get_permalink() );
		$due = BPMS_Gateway::due_now( $total );
		echo '<p><a href="' . esc_url( $add ) . '">Add another room</a></p><p>Total: <b>' . esc_html( BPMS_Core::money( $total ) ) . '</b>';
		if ( $due < $total ) {
			echo '<br>Deposit now: <b>' . esc_html( BPMS_Core::money( $due ) ) . '</b>, balance later.';
		}
		echo '</p><h3>Your details</h3><div class="bpms-guest">';
		$fields = array( 'first_name' => array( 'First name', 'text', 'given-name' ), 'last_name' => array( 'Last name', 'text', 'family-name' ), 'email' => array( 'Email', 'email', 'email' ), 'phone' => array( 'Phone', 'tel', 'tel' ) );
		foreach ( $fields as $name => $f ) {
			printf( '<label>%s<input type="%s" name="%s" autocomplete="%s" value="%s" required></label>', esc_html( $f[0] ), esc_attr( $f[1] ), esc_attr( $name ), esc_attr( $f[2] ), esc_attr( self::post( $name ) ) );
		}
		echo '</div>';
		if ( function_exists( 'the_privacy_policy_link' ) && get_privacy_policy_url() ) {
			echo '<p><small>See our ' . wp_kses_post( get_the_privacy_policy_link() ) . '.</small></p>';
		}
		echo '<button type="submit" name="bpms_pay" value="1">Pay ' . esc_html( BPMS_Core::money( $due ) ) . '</button></form></div>';
		return ob_get_clean();
	}
}
