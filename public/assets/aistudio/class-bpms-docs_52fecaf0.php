<?php
defined( 'ABSPATH' ) || exit;

/** Printable tax invoice / voucher and the payments ledger. */
class BPMS_Docs {
	public static function init() {
		add_action( 'admin_menu', function () {
			add_submenu_page( 'bpms', 'Ledger', 'Ledger', 'bpms_manage', 'bpms-ledger', array( __CLASS__, 'ledger' ) );
		} );
		add_action( 'admin_post_bpms_csv', array( __CLASS__, 'csv' ) );
	}

	/** Sequential number, assigned once, the first time an invoice is opened. */
	private static function number( $order ) {
		global $wpdb;
		$lock = 'bpms_inv_no_' . $wpdb->prefix;
		if ( $order->get_meta( '_bpms_invoice' ) ) {
			return $order->get_meta( '_bpms_invoice' );
		}
		if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 10)', $lock ) ) ) {
			wp_die( 'Please reload the page.' );
		}
		$order = BPMS_Orders::get( $order->get_id() );
		if ( ! $order->get_meta( '_bpms_invoice' ) ) {
			$next = (int) get_option( 'bpms_invoice_seq', 0 ) + 1;
			update_option( 'bpms_invoice_seq', $next, false );
			$order->update_meta_data( '_bpms_invoice', sprintf( 'INV-%s-%04d', wp_date( 'Y' ), $next ) );
			$order->save();
		}
		$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
		return $order->get_meta( '_bpms_invoice' );
	}

	public static function html( $order ) {
		$estate = 0;
		foreach ( $order->get_items() as $item ) {
			$estate = $estate ?: BPMS_Estates::of( (int) $item->get_meta( '_bpms_room_id' ) );
		}
		$p       = $estate ? BPMS_Estates::details( $estate ) : (array) get_option( 'bpms_property', array() );
		$vat_no  = $p['vat'] ?? '';
		$total   = (float) $order->get_total();
		$balance = BPMS_Stay::balance( $order );
		$money   = function ( $n ) {
			return 'R' . number_format( $n, 2 );
		};
		$out = '<h1>' . ( $vat_no ? 'Tax Invoice' : 'Invoice' ) . ' ' . esc_html( self::number( $order ) ) . '</h1><p><b>' . esc_html( ! empty( $p['legal'] ) ? $p['legal'] : get_bloginfo( 'name' ) ) . '</b><br>' . esc_html( $p['address'] ?? '' ) . ( $vat_no ? '<br>VAT number: ' . esc_html( $vat_no ) : '' ) . '</p>';
		$out .= '<p>To: ' . $order->get_address_html() . '<br>Date: ' . esc_html( wp_date( 'Y-m-d', $order->get_created() ) ) . ' · Booking #' . (int) $order->get_id() . '</p><table width="100%" cellpadding="6">';
		foreach ( $order->get_items() as $item ) {
			$out .= '<tr><td><b>' . esc_html( $item->get_name() ) . '</b>';
			foreach ( $item->visible() as $key => $value ) {
				$out .= '<br>' . esc_html( $key . ': ' . $value );
			}
			$out .= '</td><td align="right" valign="top">' . $money( $item->get_total() ) . '</td></tr>';
		}
		$out .= '</table><p align="right">Total: <b>' . $money( $total ) . '</b>';
		if ( $vat_no ) {
			// Prices include 15% VAT.
			$out .= '<br>Includes VAT: ' . $money( $order->get_vat() );
		}
		$out .= '<br>Paid: ' . $money( $total - $balance ) . '<br>Balance due: ' . $money( $balance );
		if ( $order->get_total_refunded() > 0 ) {
			$out .= '<br>Refunded: ' . $money( (float) $order->get_total_refunded() );
		}
		return $out . '</p><p>Check-in ' . esc_html( $p['checkin'] ?? '' ) . ' · Check-out ' . esc_html( $p['checkout'] ?? '' ) . '</p>' . wpautop( esc_html( ! empty( $p['directions'] ) ? $p['directions'] : BPMS_Stay::setting( 'directions' ) ) );
	}

	public static function invoice() {
		$order = BPMS_Orders::from_request();
		if ( ! $order || ! $order->is_paid() ) {
			wp_die( 'No invoice is available for this booking yet.' );
		}
		echo '<!doctype html><meta charset="utf-8"><title>Invoice</title><body style="font:14px sans-serif;max-width:700px;margin:30px auto;padding:0 16px">';
		echo self::html( $order ); // phpcs:ignore WordPress.Security.EscapeOutput -- escaped above.
		echo '<button onclick="print()">Print or save as PDF</button>';
		exit;
	}

	/** Orders with bookings, by the date first paid. */
	public static function rows( $from, $to ) {
		global $wpdb;
		$rows = array( array( 'Date paid', 'Order', 'Invoice', 'Guest', 'Method', 'Status', 'Total', 'Balance due', 'Refunded', 'Net received' ) );
		foreach ( $wpdb->get_col( 'SELECT DISTINCT order_id FROM ' . BPMS_Bookings::table() . ' WHERE order_id > 0' ) as $id ) {
			$order = BPMS_Orders::get( $id );
			$paid  = $order ? $order->get_paid() : 0;
			$date  = $paid ? wp_date( 'Y-m-d', $paid ) : '';
			if ( ! $date || $date < $from || $date > $to ) {
				continue;
			}
			$total    = (float) $order->get_total();
			$balance  = BPMS_Stay::balance( $order );
			$refunded = (float) $order->get_total_refunded();
			$rows[]   = array( $date, $id, $order->get_meta( '_bpms_invoice' ), $order->get_name(), $order->get_method(), $order->get_status(), $total, $balance, $refunded, round( $total - $balance - $refunded, 2 ) );
		}
		return $rows;
	}

	private static function range() {
		$get = function ( $k ) {
			$v = sanitize_text_field( wp_unslash( $_GET[ $k ] ?? '' ) );
			return preg_match( '/^\d{4}-\d\d-\d\d$/', $v ) ? $v : wp_date( 'Y-m-d' );
		};
		return array( $get( 'from' ), $get( 'to' ) );
	}

	public static function ledger() {
		list( $from, $to ) = self::range();
		echo '<div class="wrap"><h1>Ledger</h1><form method="get" action="' . esc_url( admin_url( 'admin.php' ) ) . '"><input type="hidden" name="page" value="bpms-ledger">';
		printf( 'From <input type="date" name="from" value="%s"> to <input type="date" name="to" value="%s"> <button class="button">Show</button></form>', esc_attr( $from ), esc_attr( $to ) );
		$csv = wp_nonce_url( admin_url( "admin-post.php?action=bpms_csv&from={$from}&to={$to}" ), 'bpms_csv' );
		echo '<p><a class="button button-primary" href="' . esc_url( $csv ) . '">Download CSV</a></p><div class="bpms-scroll"><table class="widefat striped">';
		foreach ( self::rows( $from, $to ) as $row ) {
			echo '<tr><td>' . implode( '</td><td>', array_map( 'esc_html', $row ) ) . '</td></tr>';
		}
		echo '</table></div></div>';
	}

	public static function csv() {
		check_admin_referer( 'bpms_csv' );
		if ( ! current_user_can( 'bpms_manage' ) ) {
			wp_die( 'Not allowed.' );
		}
		list( $from, $to ) = self::range();
		header( 'Content-Type: text/csv; charset=utf-8' );
		header( "Content-Disposition: attachment; filename=ledger-{$from}-{$to}.csv" );
		$file = fopen( 'php://output', 'w' );
		foreach ( self::rows( $from, $to ) as $row ) {
			// Stop guest names being run as spreadsheet formulas.
			fputcsv( $file, array_map( function ( $v ) {
				return is_string( $v ) && preg_match( '/^[=+\-@\t\r]/', $v ) ? "'" . $v : $v;
			}, $row ), ',', '"', '\\' );
		}
		exit;
	}
}
