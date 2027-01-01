<?php
defined( 'ABSPATH' ) || exit;

/** Orders screen: payments, refunds and notes. */
class BPMS_Orders_Admin {
	public static function init() {
		add_action( 'admin_menu', function () {
			add_submenu_page( 'bpms', 'Orders', 'Orders', 'bpms_manage', 'bpms-orders', array( 'BPMS_Orders_Admin', 'page' ) );
		} );
		add_action( 'admin_post_bpms_order', array( __CLASS__, 'act' ) );
	}

	public static function page() {
		global $wpdb;
		$order = BPMS_Order::get( absint( $_GET['order'] ?? 0 ) ); // phpcs:ignore WordPress.Security.NonceVerification
		echo '<div class="wrap">';
		if ( $order ) {
			self::detail( $order );
		} else {
			echo '<h1>Orders</h1><div class="bpms-scroll"><table class="widefat striped"><thead><tr><th>Order</th><th>Date</th><th>Guest</th><th>Status</th><th>Total</th><th>Balance</th></tr></thead><tbody>';
			foreach ( $wpdb->get_col( 'SELECT id FROM ' . BPMS_Order::table() . ' ORDER BY id DESC LIMIT 200' ) as $id ) {
				$o = BPMS_Order::get( $id );
				printf( '<tr><td><a href="%s">#%d</a></td><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>', esc_url( $o->get_edit_order_url() ), (int) $id, esc_html( wp_date( 'Y-m-d H:i', $o->get_created() ) ), esc_html( $o->get_name() ), esc_html( BPMS_Order::STATUSES[ $o->get_status() ] ?? $o->get_status() ), esc_html( BPMS_Core::money( $o->get_total() ) ), esc_html( $o->is_paid() ? BPMS_Core::money( BPMS_Stay::balance( $o ) ) : '' ) );
			}
			echo '</tbody></table></div>';
		}
		echo '</div>';
	}

	private static function form( $order, $do ) {
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="display:inline-block;margin:0 8px 8px 0"><input type="hidden" name="action" value="bpms_order"><input type="hidden" name="order" value="' . (int) $order->get_id() . '"><input type="hidden" name="do" value="' . esc_attr( $do ) . '">';
		wp_nonce_field( 'bpms_order_' . $order->get_id() );
	}

	private static function detail( $order ) {
		echo '<h1>Order #' . (int) $order->get_id() . ': ' . esc_html( BPMS_Order::STATUSES[ $order->get_status() ] ?? $order->get_status() ) . '</h1>';
		$message = get_transient( 'bpms_msg_' . get_current_user_id() );
		if ( $message ) {
			delete_transient( 'bpms_msg_' . get_current_user_id() );
			echo '<div class="notice notice-info"><p>' . esc_html( $message ) . '</p></div>';
		}
		echo '<p>' . wp_kses_post( $order->get_address_html() ) . '</p>' . wp_kses_post( BPMS_Stay::items_html( $order ) );
		echo '<p>Total ' . esc_html( BPMS_Core::money( $order->get_total() ) );
		if ( $order->is_paid() ) {
			echo ' · Balance ' . esc_html( BPMS_Core::money( BPMS_Stay::balance( $order ) ) ) . ' · <a target="_blank" href="' . esc_url( BPMS_Stay::link( 'invoice', $order ) ) . '">Invoice</a>';
		}
		echo '</p>';
		$buttons = array();
		if ( $order->get_meta( '_bpms_attempts' ) ) {
			$buttons['check'] = 'Check with OneGate';
		}
		if ( $order->has_status( array( 'pending', 'on-hold' ) ) ) {
			$buttons['confirm'] = 'Confirm as paid (checked by me)';
		}
		if ( ! $order->has_status( array( 'cancelled', 'refunded' ) ) ) {
			$buttons['cancel'] = 'Cancel booking';
		}
		foreach ( $buttons as $do => $label ) {
			self::form( $order, $do );
			echo '<button class="button">' . esc_html( $label ) . '</button></form>';
		}

		echo '<h2>Payments</h2>';
		$txns = (array) $order->get_meta( '_bpms_txns' );
		if ( ! array_filter( $txns ) ) {
			echo '<p>No payment received.</p>';
		}
		foreach ( array_filter( $txns ) as $id => $t ) {
			$left = round( $t['amount'] - $t['refunded'], 2 );
			echo '<p>Transaction ' . esc_html( $id ) . ': ' . esc_html( BPMS_Core::money( $t['amount'] ) ) . ', refunded ' . esc_html( BPMS_Core::money( $t['refunded'] ) ) . ( empty( $t['unknown'] ) ? '' : ' <b>(a refund outcome is unknown)</b>' ) . '</p>';
			if ( $left > 0 && empty( $t['unknown'] ) && current_user_can( 'bpms_refund' ) ) {
				self::form( $order, 'refund' );
				printf( '<input type="hidden" name="txn" value="%s">R <input type="number" name="amount" step="0.01" min="0.01" max="%s" required> <label><input type="checkbox" name="release" value="1"> also cancel the booking</label> <button class="button">Refund</button></form>', esc_attr( $id ), esc_attr( $left ) );
			}
		}
		echo '<h2>Notes</h2><ul>';
		foreach ( array_reverse( $order->get_notes() ) as $note ) {
			echo '<li>' . esc_html( wp_date( 'j M Y H:i', $note[0] ) . ': ' . $note[1] ) . '</li>';
		}
		echo '</ul>';
	}

	public static function act() {
		$id = absint( $_POST['order'] ?? 0 );
		check_admin_referer( 'bpms_order_' . $id );
		$order = BPMS_Order::get( $id );
		$do    = sanitize_key( $_POST['do'] ?? '' );
		if ( ! $order || ! current_user_can( 'refund' === $do ? 'bpms_refund' : 'bpms_manage' ) ) {
			wp_die( 'Not allowed.' );
		}
		$who     = wp_get_current_user()->display_name;
		$message = 'Done.';
		if ( 'check' === $do ) {
			$message = BPMS_Gateway::reconcile( $order ) ? 'Checked with OneGate.' : 'OneGate could not be reached.';
		} elseif ( 'confirm' === $do && $order->has_status( array( 'pending', 'on-hold' ) ) ) {
			$order->update_meta_data( '_bpms_balance', 0 );
			$order->add_order_note( "Confirmed as paid by {$who}." );
			$order->payment_complete( '' );
		} elseif ( 'cancel' === $do ) {
			$order->update_status( 'cancelled', "Cancelled by {$who}. No money was refunded by this action." );
		} elseif ( 'refund' === $do ) {
			$result  = BPMS_Gateway::refund( $id, sanitize_text_field( wp_unslash( $_POST['txn'] ?? '' ) ), (float) wp_unslash( $_POST['amount'] ?? 0 ) );
			$message = is_wp_error( $result ) ? $result->get_error_message() : 'Refund accepted.';
			if ( true === $result && ! empty( $_POST['release'] ) ) {
				BPMS_Order::get( $id )->update_status( 'refunded', "Booking released by {$who}." );
			}
		}
		set_transient( 'bpms_msg_' . get_current_user_id(), $message, 60 );
		wp_safe_redirect( $order->get_edit_order_url() );
		exit;
	}
}
