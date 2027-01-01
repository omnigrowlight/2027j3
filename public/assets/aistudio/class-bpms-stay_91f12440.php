<?php
defined( 'ABSPATH' ) || exit;

/** Deposits, balances, cancellation deadlines and guest emails. */
class BPMS_Stay {
	public static function setting( $key ) {
		$s = (array) get_option( 'bpms_policy', array() );
		return $s[ $key ] ?? '';
	}

	public static function init() {
		add_action( 'bpms_order_paid', array( __CLASS__, 'confirmation' ) );
		add_action( 'bpms_ical_sync', array( __CLASS__, 'reminders' ) );
		add_action( 'admin_post_bpms_balance', array( __CLASS__, 'mark_received' ) );
	}

	public static function balance( $order ) {
		return (float) $order->get_meta( '_bpms_balance' );
	}

	public static function link( $route, $order ) {
		return BPMS_Core::url( $route, array( 'order_id' => $order->get_id(), 'key' => $order->get_order_key() ) );
	}

	/** Deadline fixed at booking time: a date, "none" (non-refundable) or "" (decided by staff). */
	public static function free_rule( $b ) {
		$days = ! empty( $b['plan'] ) ? ( $b['plan']['days'] ?? '' ) : self::setting( 'cancel_days' );
		return 'none' === $days ? 'none' : ( is_numeric( $days ) ? gmdate( 'Y-m-d', strtotime( $b['check_in'] . ' UTC' ) - (int) $days * DAY_IN_SECONDS ) : '' );
	}

	public static function items_html( $order ) {
		$html = '';
		foreach ( $order->get_items() as $item ) {
			$html .= '<p><b>' . esc_html( $item->get_name() ) . '</b>';
			foreach ( $item->visible() as $key => $value ) {
				$html .= '<br>' . esc_html( $key . ': ' . $value );
			}
			$html .= '<br>' . esc_html( BPMS_Core::money( $item->get_total() ) ) . '</p>';
		}
		return $html;
	}

	public static function summary_html( $order ) {
		return '<p>Booking #' . (int) $order->get_id() . ' for ' . esc_html( $order->get_name() ) . '</p>' . self::items_html( $order ) . '<p>Total: ' . esc_html( BPMS_Core::money( $order->get_total() ) ) . '</p>' . self::links_html( $order );
	}

	public static function confirmation( $order ) {
		BPMS_Core::mail( $order->get_billing_email(), 'Your booking is confirmed', self::summary_html( $order ) );
		BPMS_Core::mail( get_option( 'admin_email' ), 'New booking #' . $order->get_id(), self::items_html( $order ) . '<p>' . $order->get_address_html() . '</p><p><a href="' . esc_url( $order->get_edit_order_url() ) . '">Open the order</a></p>' );
	}

	private static function refund_due( $order ) {
		$due    = 0;
		$manual = false;
		foreach ( $order->get_items() as $item ) {
			$rule    = $item->get_meta( '_bpms_free_until' );
			$manual |= '' === $rule;
			if ( $rule && 'none' !== $rule && wp_date( 'Y-m-d' ) <= $rule ) {
				$due += $item->get_total();
			}
		}
		return array( min( $due, $order->get_total() - self::balance( $order ) - $order->get_total_refunded() ), $manual );
	}

	public static function cancel_page() {
		global $wpdb;
		$order = BPMS_Orders::from_request();
		$late  = ! $order || ! $order->has_status( array( 'processing', 'completed' ) ) || $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM ' . BPMS_Bookings::table() . " WHERE order_id = %d AND (check_in <= %s OR status IN ('checked_in','checked_out'))", $order->get_id(), wp_date( 'Y-m-d' ) ) );
		if ( $late ) {
			wp_die( 'This booking cannot be cancelled online. Please contact us.' );
		}
		list( $due, $manual ) = self::refund_due( $order );
		$text = $manual ? 'We will contact you about any refund.' : 'Refund due under your booking terms: R' . number_format( $due, 2 ) . '.';
		// A GET only shows the page, so email scanners cannot cancel a stay.
		if ( 'POST' !== ( $_SERVER['REQUEST_METHOD'] ?? '' ) ) {
			wp_die( '<p>' . esc_html( $text ) . '</p><form method="post"><button>Cancel my booking</button></form>', 'Cancel booking', array( 'response' => 200 ) );
		}
		$order->update_status( 'cancelled', 'Cancelled by guest. ' . $text . ' Money has NOT been sent automatically.' );
		wp_mail( get_option( 'admin_email' ), 'Booking #' . $order->get_id() . ' cancelled by guest', $text . "\n" . $order->get_edit_order_url() );
		wp_die( esc_html( 'Your booking is cancelled. ' . $text ), 'Cancelled', array( 'response' => 200 ) );
	}

	private static function links_html( $order ) {
		$html    = '';
		$balance = self::balance( $order );
		if ( $balance > 0 ) {
			$html .= '<p>Balance due: ' . BPMS_Core::money( $balance ) . '. <a href="' . esc_url( self::link( 'balance', $order ) ) . '">Pay it online</a>.</p>';
		}
		$html .= '<p><a href="' . esc_url( self::link( 'invoice', $order ) ) . '">Invoice and booking voucher</a></p>';
		return $html . '<p><a href="' . esc_url( self::link( 'cancel', $order ) ) . '">Cancel this booking</a></p>';
	}

	/** Booking links in WooCommerce order emails. */
	public static function email_links( $order, $admin, $plain ) {
		if ( ! $admin && ! $plain && $order->has_status( array( 'processing', 'completed' ) ) && BPMS_Bookings::has_booking( $order->get_id() ) ) {
			echo wp_kses_post( self::links_html( $order ) );
		}
	}

	private static function directions( $order ) {
		foreach ( $order->get_items() as $item ) {
			$estate = BPMS_Estates::of( (int) $item->get_meta( '_bpms_room_id' ) );
			if ( $estate ) {
				$d = BPMS_Estates::details( $estate );
				return trim( $d['name'] . ', ' . $d['address'] . "\n\n" . ( $d['directions'] ?: self::setting( 'directions' ) ) );
			}
		}
		return self::setting( 'directions' );
	}

	public static function reminders() {
		global $wpdb;
		if ( ! self::setting( 'remind' ) ) {
			return;
		}
		$day  = function ( $offset ) {
			return gmdate( 'Y-m-d', strtotime( wp_date( 'Y-m-d' ) . " {$offset} days UTC" ) );
		};
		$rows = $wpdb->get_results( $wpdb->prepare( 'SELECT order_id, check_in, check_out, status FROM ' . BPMS_Bookings::table() . " WHERE order_id > 0 AND status IN ('confirmed','checked_in','checked_out') AND (check_in BETWEEN %s AND %s OR check_out BETWEEN %s AND %s)", $day( '+0' ), $day( '+30' ), $day( '-3' ), $day( '-1' ) ) );
		foreach ( $rows as $r ) {
			$order = BPMS_Orders::get( $r->order_id );
			if ( ! $order || ! $order->has_status( array( 'processing', 'completed' ) ) ) {
				continue;
			}
			$send = array();
			if ( $r->check_out < $day( '+0' ) ) {
				$send['thanks'] = array( 'Thank you for staying', '<p>We hope you enjoyed your stay.</p>' . ( self::setting( 'review' ) ? '<p><a href="' . esc_url( self::setting( 'review' ) ) . '">Leave a review</a></p>' : '' ) );
			} else {
				if ( $r->check_in <= $day( '+3' ) && 'confirmed' === $r->status ) {
					$send['arrival'] = array( 'Your stay is coming up', '<p>Check-in: ' . esc_html( $r->check_in ) . '</p>' . wpautop( esc_html( self::directions( $order ) ) ) . self::links_html( $order ) );
				}
				if ( self::balance( $order ) > 0 && $r->check_in <= $day( '+' . ( (int) self::setting( 'due_days' ) + 3 ) ) ) {
					$send['balance'] = array( 'Balance reminder', '<p>Due by ' . esc_html( gmdate( 'Y-m-d', strtotime( $r->check_in . ' UTC' ) - (int) self::setting( 'due_days' ) * DAY_IN_SECONDS ) ) . '.</p>' . self::links_html( $order ) );
				}
			}
			foreach ( $send as $type => $mail ) {
				if ( $order->get_meta( '_bpms_sent_' . $type ) || ! $order->get_billing_email() ) {
					continue;
				}
				if ( BPMS_Core::mail( $order->get_billing_email(), $mail[0], $mail[1] ) ) {
					$order->update_meta_data( '_bpms_sent_' . $type, time() );
					$order->save();
				}
			}
		}
	}

	public static function mark_received() {
		$order = BPMS_Orders::get( absint( $_GET['id'] ?? 0 ) );
		check_admin_referer( 'bpms_balance_' . absint( $_GET['id'] ?? 0 ) );
		if ( ! current_user_can( 'bpms_manage' ) || ! $order ) {
			wp_die( 'Not allowed.' );
		}
		$order->add_order_note( 'Balance of R' . number_format( self::balance( $order ), 2 ) . ' marked received by ' . wp_get_current_user()->display_name . '.' );
		$order->update_meta_data( '_bpms_balance', 0 );
		$order->save();
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url( 'admin.php?page=bpms' ) );
		exit;
	}
}
