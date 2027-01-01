<?php
defined( 'ABSPATH' ) || exit;

/** Front desk: today, calendar and bookings. */
class BPMS_Admin {
	const CAP = 'bpms_manage';

	public static function init() {
		add_action( 'admin_enqueue_scripts', function ( $hook ) {
			if ( false !== strpos( $hook, 'bpms' ) || 'bpms_estate' === get_current_screen()->post_type ) {
				wp_enqueue_style( 'bpms-admin', BPMS_URL . 'assets/admin.css', array(), '1.9.0' );
			}
		} );
		add_action( 'admin_menu', array( __CLASS__, 'menu' ), 9 );
		add_action( 'admin_post_bpms_status', array( __CLASS__, 'set_status' ) );
		add_action( 'admin_post_bpms_add', array( __CLASS__, 'add_booking' ) );
	}

	public static function menu() {
		add_menu_page( 'PMS', 'PMS', self::CAP, 'bpms', array( __CLASS__, 'today' ), 'dashicons-building', 56 );
		add_submenu_page( 'bpms', 'Today', 'Today', self::CAP, 'bpms', array( __CLASS__, 'today' ) );
		add_submenu_page( 'bpms', 'Calendar', 'Calendar', self::CAP, 'bpms-calendar', array( __CLASS__, 'calendar' ) );
		add_submenu_page( 'bpms', 'Bookings', 'Bookings', self::CAP, 'bpms-bookings', array( __CLASS__, 'bookings' ) );
	}

	private static function query( $where ) {
		global $wpdb;
		$table = BPMS_Bookings::table();
		return $wpdb->get_results( "SELECT * FROM {$table} WHERE {$where} ORDER BY check_in, id LIMIT 200" );
	}

	private static function table( $rows ) {
		$estate = BPMS_Estates::current();
		if ( $estate ) {
			$rows = array_filter( $rows, function ( $r ) use ( $estate ) {
				return BPMS_Estates::of( $r->room_id ) === $estate;
			} );
		}
		if ( ! $rows ) {
			echo '<p>None.</p>';
			return;
		}
		echo '<div class="bpms-scroll"><table class="widefat striped"><thead><tr><th>Guest</th><th>Room</th><th>Stay</th><th>Pax</th><th>Status</th><th>Order</th><th>Actions</th></tr></thead><tbody>';
		foreach ( $rows as $r ) {
			$order = $r->order_id ? BPMS_Orders::get( $r->order_id ) : null;
			printf(
				'<tr><td>%s<br><small>%s</small></td><td>%s</td><td>%s to %s</td><td>%d</td><td><span class="bpms-pill">%s</span></td><td>%s</td><td>',
				esc_html( $r->guest_name ), esc_html( $r->guest_contact ), esc_html( BPMS_Estates::label( $r->room_id ) ),
				esc_html( $r->check_in ), esc_html( $r->check_out ), (int) $r->guests, esc_html( str_replace( '_', ' ', $r->status ) ),
				$order ? '<a href="' . esc_url( $order->get_edit_order_url() ) . '">#' . (int) $r->order_id . '</a>' : ( $r->order_id ? 'WooCommerce #' . (int) $r->order_id : 'Manual' )
			);
			if ( $order && BPMS_Stay::balance( $order ) > 0 ) {
				$url = wp_nonce_url( admin_url( "admin-post.php?action=bpms_balance&id={$r->order_id}" ), 'bpms_balance_' . $r->order_id );
				echo '<p>R' . esc_html( number_format( BPMS_Stay::balance( $order ), 2 ) ) . ' due <a class="button button-small" href="' . esc_url( $url ) . '">Mark received</a></p>';
			}
			if ( $order && $order->is_paid() ) {
				echo '<a class="button button-small" target="_blank" href="' . esc_url( BPMS_Stay::link( 'invoice', $order ) ) . '">Invoice</a> ';
			}
			$actions = array(
				'confirmed'  => array( 'checked_in' => 'Check in', 'cancelled_desk' => 'Cancel' ),
				'checked_in' => array( 'checked_out' => 'Check out' ),
			);
			foreach ( isset( $actions[ $r->status ] ) ? $actions[ $r->status ] : array() as $status => $label ) {
				$url = wp_nonce_url( admin_url( "admin-post.php?action=bpms_status&id={$r->id}&status={$status}" ), 'bpms_status_' . $r->id );
				printf( '<a class="button button-small" href="%s">%s</a> ', esc_url( $url ), esc_html( $label ) );
			}
			echo '</td></tr>';
		}
		echo '</tbody></table></div>';
	}

	public static function today() {
		global $wpdb;
		$today = wp_date( 'Y-m-d' );
		echo '<div class="wrap"><h1>Today, ' . esc_html( $today ) . '</h1>';
		BPMS_Extras::dashboard();
		BPMS_Estates::filter_form( 'bpms' );
		echo '<h2>Arrivals</h2>';
		self::table( self::query( $wpdb->prepare( "check_in = %s AND status = 'confirmed'", $today ) ) );
		echo '<h2>Departures due</h2>';
		self::table( self::query( $wpdb->prepare( "check_out <= %s AND status = 'checked_in'", $today ) ) );
		echo '<h2>In house</h2>';
		self::table( self::query( $wpdb->prepare( "check_out > %s AND status = 'checked_in'", $today ) ) );
		echo '</div>';
	}

	public static function calendar() {
		// phpcs:ignore WordPress.Security.NonceVerification -- read only.
		$start = isset( $_GET['start'] ) ? sanitize_text_field( wp_unslash( $_GET['start'] ) ) : '';
		$start = preg_match( '/^\d{4}-\d{2}-\d{2}$/', $start ) ? $start : wp_date( 'Y-m-d' );
		$add   = function ( $date, $days ) {
			return gmdate( 'Y-m-d', strtotime( "{$date} {$days} days UTC" ) );
		};
		$rows  = BPMS_Bookings::overlapping( $start, $add( $start, '+14' ) );
		$link  = admin_url( 'admin.php?page=bpms-calendar&start=' );

		echo '<div class="wrap"><h1>Occupancy</h1>';
		BPMS_Estates::filter_form( 'bpms-calendar' );
		$link = admin_url( 'admin.php?page=bpms-calendar&estate=' . BPMS_Estates::current() . '&start=' );
		echo '<p>';
		echo '<a class="button" href="' . esc_url( $link . $add( $start, '-14' ) ) . '">Previous</a> ';
		echo '<a class="button" href="' . esc_url( $link . $add( $start, '+14' ) ) . '">Next</a></p>';
		echo '<div style="overflow-x:auto"><table class="widefat"><thead><tr><th>Room type</th>';
		for ( $i = 0; $i < 14; $i++ ) {
			echo '<th>' . esc_html( gmdate( 'D j M', strtotime( $add( $start, "+{$i}" ) . ' UTC' ) ) ) . '</th>';
		}
		echo '</tr></thead><tbody>';
		foreach ( BPMS_Rooms::all() as $room ) {
			if ( BPMS_Estates::current() && BPMS_Estates::of( $room->ID ) !== BPMS_Estates::current() ) {
				continue;
			}
			$units = max( 1, (int) get_post_meta( $room->ID, '_bpms_units', true ) );
			echo '<tr><th>' . esc_html( BPMS_Estates::label( $room->ID ) ) . '</th>';
			for ( $i = 0; $i < 14; $i++ ) {
				$day  = $add( $start, "+{$i}" );
				$used = 0;
				foreach ( $rows as $r ) {
					$used += ( (int) $r->room_id === $room->ID && $r->check_in <= $day && $r->check_out > $day ) ? 1 : 0;
				}
				$color = 0 === $used ? '#e7f6e7' : ( $used < $units ? '#fff4d6' : '#fbdcdc' );
				printf( '<td style="background:%s">%d/%d</td>', esc_attr( $color ), (int) $used, (int) $units );
			}
			echo '</tr>';
		}
		echo '</tbody></table></div></div>';
	}

	public static function bookings() {
		echo '<div class="wrap"><h1>Bookings</h1>';
		// phpcs:ignore WordPress.Security.NonceVerification -- message only.
		if ( isset( $_GET['bpms_error'] ) ) {
			// phpcs:ignore WordPress.Security.NonceVerification
			echo '<div class="notice notice-error"><p>' . esc_html( sanitize_text_field( wp_unslash( $_GET['bpms_error'] ) ) ) . '</p></div>';
		}
		BPMS_Estates::filter_form( 'bpms-bookings' );
		echo '<h2>Add walk-in or phone booking</h2><form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'bpms_add' );
		echo '<input type="hidden" name="action" value="bpms_add"><div class="bpms-fields"><label>Room<select name="room_id" required>';
		foreach ( BPMS_Rooms::all() as $room ) {
			echo '<option value="' . (int) $room->ID . '">' . esc_html( BPMS_Estates::label( $room->ID ) ) . '</option>';
		}
		echo '</select></label><label>Check-in<input type="date" name="check_in" required></label><label>Check-out<input type="date" name="check_out" required></label>';
		echo '<label>Guests<input type="number" name="guests" min="1" value="1"></label><label>Guest name<input type="text" name="guest_name" required></label><label>Phone or email<input type="text" name="guest_contact"></label></div>';
		echo '<button class="button button-primary">Add booking</button></form><h2>Current and upcoming</h2>';
		global $wpdb;
		self::table( self::query( $wpdb->prepare( "(check_out >= %s OR status = 'checked_in') AND status NOT LIKE 'cancelled%%' AND (status <> 'hold' OR hold_expires > %d)", wp_date( 'Y-m-d' ), time() ) ) );
		echo '</div>';
	}

	public static function set_status() {
		global $wpdb;
		$id = isset( $_GET['id'] ) ? absint( $_GET['id'] ) : 0;
		check_admin_referer( 'bpms_status_' . $id );
		$status = isset( $_GET['status'] ) ? sanitize_key( $_GET['status'] ) : '';
		if ( ! current_user_can( self::CAP ) || ! in_array( $status, array( 'checked_in', 'checked_out', 'cancelled_desk' ), true ) ) {
			wp_die( 'Not allowed.' );
		}
		$data = array( 'status' => $status );
		// An early departure frees the remaining nights.
		if ( 'checked_out' === $status ) {
			$table = BPMS_Bookings::table();
			$out   = $wpdb->get_var( $wpdb->prepare( "SELECT check_out FROM {$table} WHERE id = %d", $id ) );
			$data['check_out'] = min( $out, wp_date( 'Y-m-d' ) );
		}
		$wpdb->update( BPMS_Bookings::table(), $data, array( 'id' => $id ) );
		if ( 'cancelled_desk' === $status ) {
			$row = $wpdb->get_row( $wpdb->prepare( 'SELECT order_id, item_id FROM ' . BPMS_Bookings::table() . ' WHERE id = %d', $id ), ARRAY_A );
			if ( $row && $row['order_id'] ) {
				BPMS_Extras::set_status( 'cancelled', $row );
			}
		}
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url( 'admin.php?page=bpms' ) );
		exit;
	}

	public static function add_booking() {
		check_admin_referer( 'bpms_add' );
		if ( ! current_user_can( self::CAP ) ) {
			wp_die( 'Not allowed.' );
		}
		$get = function ( $key ) {
			return isset( $_POST[ $key ] ) ? sanitize_text_field( wp_unslash( $_POST[ $key ] ) ) : '';
		};
		$url = admin_url( 'admin.php?page=bpms-bookings' );
		try {
			if ( ! absint( $get( 'room_id' ) ) || ! BPMS_Bookings::valid_dates( $get( 'check_in' ), $get( 'check_out' ) ) ) {
				throw new Exception( 'Check the room and dates.' );
			}
			BPMS_Bookings::reserve( array(
				'room_id'       => absint( $get( 'room_id' ) ),
				'check_in'      => $get( 'check_in' ),
				'check_out'     => $get( 'check_out' ),
				'guests'        => max( 1, absint( $get( 'guests' ) ) ),
				'guest_name'    => $get( 'guest_name' ),
				'guest_contact' => $get( 'guest_contact' ),
				'status'        => 'confirmed',
			) );
		} catch ( Exception $e ) {
			$url = add_query_arg( 'bpms_error', rawurlencode( $e->getMessage() ), $url );
		}
		wp_safe_redirect( $url );
		exit;
	}
}
