<?php
defined( 'ABSPATH' ) || exit;

/** OneGate hosted payments: start, confirm, refund and settings. */
class BPMS_Gateway {
	const TYPES = array( 'credit_card' => 'Credit and debit card', 'eft_v2' => 'Pay by Bank', 'all' => 'Every method enabled on your OneGate account' );

	public static function init() {
		add_action( 'bpms_expire', array( __CLASS__, 'expire' ) );
		add_action( 'admin_menu', function () {
			add_submenu_page( 'bpms', 'Payments', 'Payments', 'manage_options', 'bpms-payments', array( 'BPMS_Gateway', 'settings_page' ) );
		} );
		add_action( 'admin_post_bpms_gateway', array( __CLASS__, 'save_settings' ) );
	}

	public static function setting( $key ) {
		$s = (array) get_option( 'bpms_gateway', array() );
		$d = array( 'payment_type' => 'credit_card', 'checkout' => 'builtin' );
		return $s[ $key ] ?? ( $d[ $key ] ?? '' );
	}

	/** Bring over the keys entered in the WooCommerce version. The method stays at the new default. */
	public static function migrate_settings() {
		$old = (array) get_option( 'woocommerce_bpms_onegate_settings', array() );
		if ( false === get_option( 'bpms_gateway' ) && ! empty( $old['org_id'] ) ) {
			update_option( 'bpms_gateway', array(
				'enabled'      => 'yes' === ( $old['enabled'] ?? '' ),
				'org_id'       => $old['org_id'],
				'salt'         => $old['salt'] ?? '',
				'allow_demo'   => 'yes' === ( $old['allow_demo'] ?? '' ),
				'payment_type' => 'credit_card',
			), false );
		}
	}

	public static function ready() {
		return self::setting( 'enabled' ) && self::setting( 'org_id' ) && self::setting( 'salt' );
	}

	public static function api() {
		return new BPMS_API( self::setting( 'org_id' ), self::setting( 'salt' ) );
	}

	/** Deposit for a new order, otherwise the full total. */
	public static function due_now( $total ) {
		$percent = (float) BPMS_Stay::setting( 'deposit' );
		return ( $percent > 0 && $percent < 100 ) ? round( $total * $percent / 100, 2 ) : round( $total, 2 );
	}

	/** Create a payment key and return the hosted page address, or '' on failure. */
	public static function start( $order, $amount, $is_balance = false ) {
		$order_id = $order->get_id();
		// Pay by Bank allows at most 20 characters.
		$reference = substr( 'B' . $order_id . '-' . strtoupper( wp_generate_password( 6, false ) ), 0, 20 );
		$args      = array( 'order_id' => $order_id );
		if ( $is_balance ) {
			$args['bal'] = 1;
		}
		$args['key'] = $order->get_order_key(); // Last, because OneGate appends to the address.
		$return      = BPMS_Core::url( 'return', $args );

		$result = self::api()->request( 'POST', '/api/v2/payment-key', array(
			'payment_type'       => self::setting( 'payment_type' ),
			'amount'             => number_format( $amount, 2, '.', '' ),
			'currency_code'      => 'ZAR',
			'merchant_reference' => $reference,
			'customer_reference' => 'Booking ' . $order_id,
			'success_url'        => $return,
			'error_url'          => $return,
			'cancel_url'         => $return,
			'notify_url'         => BPMS_Core::url( 'webhook' ),
		) );
		if ( is_wp_error( $result ) || empty( $result['key'] ) ) {
			BPMS_Core::log( "order {$order_id}: " . ( is_wp_error( $result ) ? $result->get_error_message() : 'no payment key returned' ) );
			return '';
		}

		$amounts                = (array) $order->get_meta( '_bpms_amounts' );
		$amounts[ $reference ]  = array( 'amount' => $amount, 'balance' => $is_balance );
		$attempts               = (array) $order->get_meta( '_bpms_attempts' );
		$attempts[ $reference ] = sanitize_text_field( $result['key'] );
		$order->update_meta_data( '_bpms_amounts', array_filter( $amounts ) );
		$order->update_meta_data( '_bpms_attempts', array_filter( $attempts ) );
		$order->save();

		// Use the page OneGate names for this method, but only on OneGate's own host.
		$url  = (string) ( $result['url'] ?? '' );
		$safe = 'https' === wp_parse_url( $url, PHP_URL_SCHEME ) && wp_parse_url( BPMS_API::BASE, PHP_URL_HOST ) === wp_parse_url( $url, PHP_URL_HOST );
		return $safe ? $url : BPMS_API::BASE . '/pay/hosted?payment_key=' . rawurlencode( $result['key'] );
	}

	public static function pay_balance() {
		$any = BPMS_Orders::from_request();
		if ( $any instanceof BPMS_WC_Order ) {
			BPMS_WC_Gateway::pay_balance();
		}
		$order = BPMS_Order::from_request();
		if ( $order && self::ready() ) {
			self::reconcile( $order );
			$order = BPMS_Order::get( $order->get_id() );
			if ( $order->is_paid() && BPMS_Stay::balance( $order ) > 0 ) {
				$url = self::start( $order, BPMS_Stay::balance( $order ), true );
				if ( $url ) {
					wp_redirect( $url ); // phpcs:ignore WordPress.Security.SafeRedirect -- OneGate host.
					exit;
				}
			}
		}
		wp_die( 'There is no balance to pay online for this booking. Please contact us if you expected one.' );
	}

	/** Check every payment attempt against OneGate. False if any lookup failed. */
	public static function reconcile( $order ) {
		$ok = true;
		foreach ( array_filter( (array) $order->get_meta( '_bpms_attempts' ) ) as $key ) {
			$found = self::api()->request( 'GET', '/api/v2/gateway-transaction/?key=' . rawurlencode( $key ) );
			if ( is_wp_error( $found ) ) {
				$data = (array) $found->get_error_data();
				$ok   = $ok && 404 === ( $data['status'] ?? 0 );
				continue;
			}
			foreach ( isset( $found['id'] ) ? array( $found ) : $found as $txn ) {
				if ( is_array( $txn ) ) {
					self::apply( $order->get_id(), $txn );
				}
			}
		}
		return $ok;
	}

	/** Apply a transaction that was fetched from the API (never raw request data). */
	private static function apply( $order_id, $txn ) {
		global $wpdb;
		if ( empty( $txn['id'] ) || empty( $txn['merchant_reference'] ) ) {
			return;
		}
		$lock = 'bpms_order_' . $wpdb->prefix . $order_id;
		if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 10)', $lock ) ) ) {
			return;
		}
		self::apply_locked( BPMS_Order::get( $order_id ), $txn );
		$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
	}

	private static function apply_locked( $order, $txn ) {
		$ref      = $txn['merchant_reference'];
		$attempts = $order ? (array) $order->get_meta( '_bpms_attempts' ) : array();
		if ( ! isset( $attempts[ $ref ] ) ) {
			return;
		}
		$id    = (string) $txn['id'];
		$txns  = array_filter( (array) $order->get_meta( '_bpms_txns' ) );
		if ( isset( $txns[ $id ] ) ) {
			// Already counted. Pick up refunds made in the OneGate dashboard.
			$refunded = (float) ( $txn['refunded_amount'] ?? 0 );
			if ( $refunded > $txns[ $id ]['refunded'] + 0.009 ) {
				$txns[ $id ]['refunded'] = $refunded;
				unset( $txns[ $id ]['unknown'] );
				$order->update_meta_data( '_bpms_txns', $txns );
				$order->add_order_note( 'OneGate reports ' . BPMS_Core::money( $refunded ) . " refunded on transaction {$id}." );
			}
			return;
		}
		if ( empty( $txn['successful'] ) ) {
			return;
		}
		$sent     = ( (array) $order->get_meta( '_bpms_amounts' ) )[ $ref ] ?? array();
		$expect   = (float) ( $sent['amount'] ?? $order->get_total() );
		$balance  = ! empty( $sent['balance'] );
		$problem  = '';
		if ( isset( $txn['payment_key'] ) && $txn['payment_key'] !== $attempts[ $ref ] ) {
			$problem = 'payment key mismatch';
		} elseif ( abs( (float) $txn['amount'] - $expect ) > 0.009 ) {
			$problem = 'amount mismatch';
		} elseif ( isset( $txn['currency'] ) && 'ZAR' !== $txn['currency'] ) {
			$problem = 'currency mismatch';
		} elseif ( ! empty( $txn['is_demo_transaction'] ) && ! self::setting( 'allow_demo' ) ) {
			$problem = 'demo transaction on a live site';
		}
		if ( $problem ) {
			$seen = (array) $order->get_meta( '_bpms_problem_txns' );
			if ( ! in_array( $id, $seen, true ) ) {
				$order->update_meta_data( '_bpms_problem_txns', array_merge( array_filter( $seen ), array( $id ) ) );
				$note = "OneGate transaction {$id} needs review: {$problem}.";
				$order->is_paid() ? $order->add_order_note( $note ) : $order->update_status( 'on-hold', $note );
				self::alert( $order, $note );
			}
			return;
		}

		$duplicate   = $balance ? BPMS_Stay::balance( $order ) <= 0 : (bool) $order->get_transaction_id();
		$txns[ $id ] = array( 'amount' => (float) $txn['amount'], 'refunded' => (float) ( $txn['refunded_amount'] ?? 0 ) );
		$order->update_meta_data( '_bpms_txns', $txns );
		if ( $duplicate ) {
			$note = "DUPLICATE payment, transaction {$id}, " . BPMS_Core::money( $expect ) . '. Refund it from this order.';
			$order->add_order_note( $note );
			self::alert( $order, $note );
		} elseif ( $balance ) {
			$order->update_meta_data( '_bpms_balance', max( 0, round( BPMS_Stay::balance( $order ) - $expect, 2 ) ) );
			$order->add_order_note( "Balance paid. Transaction {$id}, " . BPMS_Core::money( $expect ) . '.' );
			BPMS_Core::mail( $order->get_billing_email(), 'Balance payment received', '<p>We received ' . esc_html( BPMS_Core::money( $expect ) ) . ' for booking #' . (int) $order->get_id() . '.</p>' );
		} else {
			if ( $order->has_status( array( 'cancelled', 'refunded' ) ) ) {
				$order->set_status( 'pending', 'Payment arrived after cancellation.' );
			}
			$order->update_meta_data( '_bpms_balance', max( 0, round( $order->get_total() - $expect, 2 ) ) );
			$order->add_order_note( "OneGate payment confirmed. Transaction {$id}." );
			$order->payment_complete( $id );
		}
	}

	private static function alert( $order, $note ) {
		wp_mail( get_option( 'admin_email' ), 'Payment needs attention: booking #' . $order->get_id(), $note . "\n" . $order->get_edit_order_url() );
	}

	/** Look up one transaction by ID and apply it to the order named in its reference. */
	private static function check_transaction( $id ) {
		$txn = self::api()->request( 'GET', '/api/v2/gateway-transaction/' . $id );
		if ( is_wp_error( $txn ) ) {
			return false;
		}
		if ( isset( $txn['merchant_reference'] ) && preg_match( '/^B(\d+)-/', $txn['merchant_reference'], $m ) ) {
			self::apply( (int) $m[1], $txn );
		}
		return true;
	}

	public static function webhook() {
		// phpcs:ignore WordPress.Security.NonceVerification -- verified by API lookup.
		$id = isset( $_POST['callpay_transaction_id'] ) ? absint( $_POST['callpay_transaction_id'] ) : 0;
		status_header( ! $id ? 400 : ( self::check_transaction( $id ) ? 200 : 503 ) );
		exit;
	}

	public static function handle_return() {
		$order = BPMS_Order::from_request();
		if ( ! $order ) {
			wp_safe_redirect( home_url( '/' ) );
			exit;
		}
		self::reconcile( $order );
		$order = BPMS_Order::get( $order->get_id() );

		if ( ! empty( $_GET['bal'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			BPMS_Core::page( 'Balance', BPMS_Stay::balance( $order ) > 0 ? 'Your balance payment is not confirmed yet. If money left your account, do not pay again; contact us.' : 'Thank you. Your balance is paid.' );
		}
		if ( $order->is_paid() ) {
			BPMS_Core::page( 'Booking confirmed', '<h1>Thank you, your booking is confirmed</h1>' . BPMS_Stay::summary_html( $order ) );
		}
		if ( $order->has_status( 'on-hold' ) ) {
			BPMS_Core::page( 'Payment being checked', 'We received your payment and are checking it. Please do not pay again. We will contact you.' );
		}
		$retry = $order->get_meta( '_bpms_checkout_url' );
		BPMS_Core::page( 'Payment not confirmed', '<p>Your payment has not been confirmed. If money left your account, do not pay again; contact us.</p>' . ( $retry ? '<p><a href="' . esc_url( $retry ) . '">Back to checkout</a></p>' : '' ) );
	}

	/** Cancel unpaid orders after the hold ends, checking OneGate first. */
	public static function expire() {
		global $wpdb;
		$ids = $wpdb->get_col( $wpdb->prepare( 'SELECT id FROM ' . BPMS_Order::table() . " WHERE status = 'pending' AND expires < %d ORDER BY expires LIMIT 20", time() ) );
		foreach ( $ids as $id ) {
			$order = BPMS_Order::get( $id );
			$ok    = self::reconcile( $order );
			$order = BPMS_Order::get( $id );
			// If OneGate cannot be reached, try again later, for up to a day.
			if ( $order->has_status( 'pending' ) && ( $ok || $order->get_created() < time() - DAY_IN_SECONDS ) ) {
				$order->update_status( 'cancelled', 'Not paid in time.' );
			} elseif ( $order->has_status( 'pending' ) ) {
				$order->set_expires( time() + 300 );
				$order->save();
			}
		}
	}

	/** Refund part or all of one transaction. Returns true or WP_Error. */
	public static function refund( $order_id, $id, $amount ) {
		global $wpdb;
		$lock = 'bpms_order_' . $wpdb->prefix . $order_id;
		if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 10)', $lock ) ) ) {
			return new WP_Error( 'bpms_refund', 'This order is busy. Try again shortly.' );
		}
		$result = self::refund_locked( BPMS_Order::get( $order_id ), (string) $id, round( (float) $amount, 2 ) );
		$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
		return $result;
	}

	private static function refund_locked( $order, $id, $amount ) {
		$txns = $order ? array_filter( (array) $order->get_meta( '_bpms_txns' ) ) : array();
		if ( ! isset( $txns[ $id ] ) || $amount <= 0 || $amount > $txns[ $id ]['amount'] - $txns[ $id ]['refunded'] + 0.001 ) {
			return new WP_Error( 'bpms_refund', 'Enter an amount no larger than what is left on that transaction.' );
		}
		if ( ! empty( $txns[ $id ]['unknown'] ) ) {
			return new WP_Error( 'bpms_refund', 'An earlier refund on this transaction has an unknown outcome. Confirm it with OneGate first.' );
		}
		$result = self::api()->request( 'PUT', '/api/v2/gateway-transaction/refund/' . absint( $id ), array( 'amount' => number_format( $amount, 2, '.', '' ) ) );
		if ( is_wp_error( $result ) ) {
			$data = (array) $result->get_error_data();
			$code = $data['code'] ?? 0;
			if ( 40901 === $code ) {
				return new WP_Error( 'bpms_refund', 'A refund is already in progress. Use "Check with OneGate" before doing anything else.' );
			}
			// 50301 means nothing was sent; 40001 means declined. Other server errors are uncertain.
			if ( 40002 === $code || ! isset( $data['status'] ) || ( $data['status'] >= 500 && 50301 !== $code ) ) {
				$txns[ $id ]['unknown'] = true;
				$order->update_meta_data( '_bpms_txns', $txns );
				$order->add_order_note( "Refund of " . BPMS_Core::money( $amount ) . " on transaction {$id}: outcome UNKNOWN." );
				return new WP_Error( 'bpms_refund', 'Refund outcome UNKNOWN. Do not retry. Contact OneGate with transaction ' . $id . '.' );
			}
			return $result;
		}
		if ( empty( $result['result'] ) && empty( $result['success'] ) ) {
			return new WP_Error( 'bpms_refund', 'OneGate did not confirm the refund. Check the transaction before retrying.' );
		}
		$txns[ $id ]['refunded'] = round( $txns[ $id ]['refunded'] + $amount, 2 );
		$order->update_meta_data( '_bpms_txns', $txns );
		$order->add_order_note( 'Refunded ' . BPMS_Core::money( $amount ) . " on transaction {$id}." );
		BPMS_Core::mail( $order->get_billing_email(), 'Refund sent', '<p>A refund of ' . esc_html( BPMS_Core::money( $amount ) ) . ' was accepted for booking #' . (int) $order->get_id() . '.</p>' );
		return true;
	}

	public static function settings_page() {
		echo '<div class="wrap"><h1>OneGate payments</h1>';
		$message = get_transient( 'bpms_gateway_msg' );
		if ( $message ) {
			delete_transient( 'bpms_gateway_msg' );
			echo '<div class="notice notice-info"><p>' . esc_html( $message ) . '</p></div>';
		}
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="bpms_gateway">';
		wp_nonce_field( 'bpms_gateway' );
		echo '<table class="form-table">';
		echo '<tr><th>Checkout</th><td>';
		foreach ( array( 'builtin' => 'Built-in checkout (OneGate)', 'woocommerce' => 'WooCommerce checkout (any WooCommerce payment method)' ) as $value => $label ) {
			printf( '<label style="display:block"><input type="radio" name="checkout" value="%s" %s> %s</label>', esc_attr( $value ), checked( self::setting( 'checkout' ), $value, false ), esc_html( $label ) );
		}
		echo class_exists( 'WooCommerce' ) ? '<p class="description">For OneGate in WooCommerce, also enable it under WooCommerce &gt; Settings &gt; Payments. The keys below are used by both.</p>' : '<p class="description">WooCommerce is not active, so the built-in checkout is used.</p>';
		echo '</td></tr>';
		printf( '<tr><th>Built-in checkout</th><td><label><input type="checkbox" name="enabled" value="1" %s> Take payments</label></td></tr>', checked( (bool) self::setting( 'enabled' ), true, false ) );
		printf( '<tr><th>Organisation ID</th><td><input class="regular-text" name="org_id" value="%s"></td></tr>', esc_attr( self::setting( 'org_id' ) ) );
		printf( '<tr><th>API salt</th><td><input class="regular-text" type="password" name="salt" autocomplete="new-password" placeholder="%s"><p class="description">OneGate: Settings &gt; General &gt; Api Salt. Leave blank to keep the saved one.</p></td></tr>', self::setting( 'salt' ) ? 'Saved' : '' );
		echo '<tr><th>Payment method</th><td><select name="payment_type">';
		foreach ( self::TYPES as $type => $label ) {
			printf( '<option value="%s" %s>%s</option>', esc_attr( $type ), selected( self::setting( 'payment_type' ), $type, false ), esc_html( $label ) );
		}
		echo '</select></td></tr>';
		printf( '<tr><th>Testing</th><td><label><input type="checkbox" name="allow_demo" value="1" %s> Accept demo transactions (turn OFF on a live site)</label></td></tr>', checked( (bool) self::setting( 'allow_demo' ), true, false ) );
		echo '<tr><th>Webhook address</th><td><code>' . esc_html( BPMS_Core::url( 'webhook' ) ) . '</code><p class="description">Sent with every payment automatically.</p></td></tr></table>';
		echo '<button class="button button-primary">Save</button> <button class="button" name="test" value="1">Save and test connection</button></form></div>';
	}

	public static function save_settings() {
		check_admin_referer( 'bpms_gateway' );
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'Not allowed.' );
		}
		$post = wp_unslash( $_POST );
		$type = sanitize_key( $post['payment_type'] ?? '' );
		update_option( 'bpms_gateway', array(
			'checkout'     => 'woocommerce' === ( $post['checkout'] ?? '' ) ? 'woocommerce' : 'builtin',
			'enabled'      => ! empty( $post['enabled'] ),
			'org_id'       => sanitize_text_field( $post['org_id'] ?? '' ),
			'salt'         => ! empty( $post['salt'] ) ? trim( $post['salt'] ) : self::setting( 'salt' ),
			'allow_demo'   => ! empty( $post['allow_demo'] ),
			'payment_type' => isset( self::TYPES[ $type ] ) ? $type : 'credit_card',
		), false );
		$message = 'Saved.';
		if ( ! empty( $post['test'] ) ) {
			$services = self::api()->request( 'GET', '/api/v2/organisation/' . rawurlencode( self::setting( 'org_id' ) ) . '/services' );
			$message  = is_wp_error( $services ) ? 'Connection failed: ' . $services->get_error_message() : 'Connected. Enabled on your account: ' . implode( ', ', array_filter( $services, 'is_string' ) );
		}
		set_transient( 'bpms_gateway_msg', $message, 60 );
		wp_safe_redirect( admin_url( 'admin.php?page=bpms-payments' ) );
		exit;
	}
}
