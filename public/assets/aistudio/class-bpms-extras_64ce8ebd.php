<?php
defined( 'ABSPATH' ) || exit;

/** Stay extras and scheduled services. One line each: Name | price | basis | max. */
class BPMS_Extras {
	const BASES = array( 'stay' => 'per stay', 'night' => 'per night', 'guest_night' => 'per guest per night', 'unit' => 'each', 'scheduled' => 'per booking, at a set time' );

	private static function table() {
		global $wpdb;
		return $wpdb->prefix . 'bpms_services';
	}

	public static function init() {
		if ( '1.4' === get_option( 'bpms_db' ) ) {
			return;
		}
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		dbDelta( 'CREATE TABLE ' . self::table() . " (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			order_id bigint(20) unsigned NOT NULL,
			item_id bigint(20) unsigned NOT NULL,
			name varchar(190) NOT NULL,
			starts datetime NOT NULL,
			status varchar(20) NOT NULL DEFAULT 'hold',
			hold_expires bigint(20) unsigned NOT NULL DEFAULT 0,
			PRIMARY KEY  (id),
			KEY slot (name, starts)
		) " . $wpdb->get_charset_collate() . ';' );
		update_option( 'bpms_db', '1.4' );
	}

	public static function all() {
		$list = array();
		foreach ( explode( "\n", (string) get_option( 'bpms_services', '' ) ) as $line ) {
			$p = array_map( 'trim', explode( '|', $line ) );
			if ( count( $p ) < 2 || ! $p[0] || ! is_numeric( $p[1] ) || $p[1] < 0 ) {
				continue;
			}
			$basis  = isset( self::BASES[ $p[2] ?? '' ] ) ? $p[2] : 'stay';
			$list[] = array( 'name' => $p[0], 'price' => (float) $p[1], 'basis' => $basis, 'max' => max( 1, (int) ( $p[3] ?? 1 ) ), 'estate' => $p[4] ?? '' );
		}
		return $list;
	}

	private static function offered( $x, $estate ) {
		return '' === $x['estate'] || 0 === strcasecmp( $x['estate'], BPMS_Estates::name( $estate ) );
	}

	public static function fields( $estate = 0 ) {
		$offered = array_filter( self::all(), function ( $x ) use ( $estate ) {
			return self::offered( $x, $estate );
		} );
		if ( ! $offered ) {
			return;
		}
		echo '<fieldset><legend>Add extras</legend>';
		foreach ( $offered as $i => $x ) {
			echo '<label class="bpms-extra"><span>' . esc_html( $x['name'] ) . '<small>' . wp_kses_post( BPMS_Core::money( $x['price'] ) ) . ' ' . esc_html( self::BASES[ $x['basis'] ] ) . ( 'scheduled' === $x['basis'] ? ' · confirmed once paid' : '' ) . '</small></span>';
			if ( 'scheduled' === $x['basis'] ) {
				printf( '<input type="datetime-local" step="3600" name="extra_at[%d]">', (int) $i );
			} else {
				printf( '<input type="number" min="0" max="%d" value="0" name="extra_qty[%d]">', (int) $x['max'], (int) $i );
			}
			echo '</label>';
		}
		echo '</fieldset>';
	}

	private static function taken( $name, $starts ) {
		global $wpdb;
		return (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM ' . self::table() . " WHERE name = %s AND starts = %s AND (status = 'confirmed' OR (status = 'hold' AND hold_expires > %d))", $name, $starts, time() ) );
	}

	/** Priced on the server; the result is a snapshot that later catalogue edits do not change. */
	public static function quote( $qty, $at, $in, $out, $guests, $estate = 0 ) {
		$nights = (int) round( ( strtotime( $out ) - strtotime( $in ) ) / DAY_IN_SECONDS );
		$lines  = array();
		foreach ( self::all() as $i => $x ) {
			if ( ! self::offered( $x, $estate ) ) {
				continue;
			}
			// Keeps each estate's capacity separate.
			if ( $x['estate'] ) {
				$x['name'] .= ' (' . $x['estate'] . ')';
			}
			$when = '';
			if ( 'scheduled' === $x['basis'] ) {
				$raw = sanitize_text_field( $at[ $i ] ?? '' );
				if ( ! $raw ) {
					continue;
				}
				$when = substr( $raw, 0, 10 ) . ' ' . substr( $raw, 11, 2 ) . ':00:00';
				if ( ! preg_match( '/^\d{4}-\d\d-\d\d ([01]\d|2[0-3]):00:00$/', $when ) || substr( $when, 0, 10 ) < $in || substr( $when, 0, 10 ) > $out || self::taken( $x['name'], $when ) >= $x['max'] ) {
					throw new Exception( $x['name'] . ' is not available at that time. Choose another time during your stay.' );
				}
				$n = 1;
			} else {
				$n = min( $x['max'], absint( $qty[ $i ] ?? 0 ) );
				if ( ! $n ) {
					continue;
				}
			}
			$times = array( 'night' => $nights, 'guest_night' => $nights * $guests );
			// For per-guest extras the quantity is a yes/no: guests set the multiplier.
			if ( 'guest_night' === $x['basis'] ) {
				$n = 1;
			}
			$total = round( $x['price'] * $n * ( $times[ $x['basis'] ] ?? 1 ), 2 );
			$label = $n . ' × R' . number_format( $x['price'], 2 ) . ' ' . self::BASES[ $x['basis'] ];
			if ( isset( $times[ $x['basis'] ] ) ) {
				$label .= ", {$nights} night(s)" . ( 'guest_night' === $x['basis'] ? ", {$guests} guest(s)" : '' );
			}
			if ( $when ) {
				$label .= ', ' . substr( $when, 0, 16 );
			}
			$lines[] = array( 'name' => $x['name'], 'label' => $label . ' = R' . number_format( $total, 2 ), 'total' => $total, 'at' => $when, 'max' => $x['max'] );
		}
		return $lines;
	}

	public static function clear_holds( $order_id ) {
		global $wpdb;
		$wpdb->delete( self::table(), array( 'order_id' => $order_id, 'status' => 'hold' ) );
	}

	public static function hold( $order_id, $item_id, $lines ) {
		global $wpdb;
		foreach ( (array) $lines as $l ) {
			if ( empty( $l['at'] ) || $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM ' . self::table() . " WHERE order_id = %d AND item_id = %d AND name = %s AND status = 'confirmed'", $order_id, $item_id, $l['name'] ) ) ) {
				continue;
			}
			$lock = 'bpms_svc_' . $wpdb->prefix . md5( $l['name'] );
			if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 10)', $lock ) ) ) {
				throw new Exception( 'The booking system is busy. Please try again.' );
			}
			$free = self::taken( $l['name'], $l['at'] ) < $l['max'];
			if ( $free ) {
				$wpdb->insert( self::table(), array( 'order_id' => $order_id, 'item_id' => $item_id, 'name' => $l['name'], 'starts' => $l['at'], 'hold_expires' => time() + BPMS_Bookings::HOLD_MINUTES * MINUTE_IN_SECONDS ) );
			}
			$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
			if ( ! $free ) {
				throw new Exception( $l['name'] . ' is now full at that time. Please choose another time.' );
			}
		}
	}

	public static function set_status( $status, $where ) {
		global $wpdb;
		$wpdb->update( self::table(), array( 'status' => $status ), $where );
	}

	/** Dashboard cards, 12-month chart and upcoming services. */
	public static function dashboard() {
		global $wpdb;
		$rows   = $wpdb->get_results( 'SELECT order_id, LEFT(check_in, 7) AS m FROM ' . BPMS_Bookings::table() . " WHERE status IN ('confirmed','checked_in','checked_out') AND guest_contact NOT LIKE 'ical:%'" );
		$counts = array();
		$orders = array();
		foreach ( $rows as $r ) {
			$counts[ $r->m ] = ( $counts[ $r->m ] ?? 0 ) + 1;
			if ( $r->order_id && wp_date( 'Y-m' ) === $r->m ) {
				$orders[ $r->order_id ] = true;
			}
		}
		$value = 0;
		foreach ( array_keys( $orders ) as $id ) {
			$order  = BPMS_Orders::get( $id );
			$value += $order ? (float) $order->get_total() - (float) $order->get_total_refunded() : 0;
		}
		$month = strtotime( wp_date( 'Y-m-01' ) . ' UTC' );
		$rooms = 0;
		foreach ( BPMS_Rooms::all() as $room ) {
			$rooms += max( 1, (int) get_post_meta( $room->ID, '_bpms_units', true ) );
		}
		$today = wp_date( 'Y-m-d' );
		$busy  = count( BPMS_Bookings::overlapping( $today, gmdate( 'Y-m-d', strtotime( $today . ' +1 day UTC' ) ) ) );
		$stats = array(
			'Stays this month'     => (int) ( $counts[ wp_date( 'Y-m' ) ] ?? 0 ),
			'Online booking value' => BPMS_Core::money( $value ),
			'Occupancy tonight'    => ( $rooms ? min( 100, round( 100 * $busy / $rooms ) ) : 0 ) . '%',
		);
		echo '<div class="bpms-stats">';
		foreach ( $stats as $label => $figure ) {
			echo '<div class="bpms-stat">' . esc_html( $label ) . '<b>' . wp_kses_post( $figure ) . '</b></div>';
		}
		echo '</div><div class="bpms-chart">';
		$top = max( array( 1 ) + array_values( $counts ) );
		for ( $i = -11; $i <= 0; $i++ ) {
			$t = strtotime( "{$i} months", $month );
			$n = $counts[ gmdate( 'Y-m', $t ) ] ?? 0;
			printf( '<div>%d<i style="height:%dpx"></i>%s</div>', (int) $n, (int) round( 150 * $n / $top ), esc_html( gmdate( 'M', $t ) ) );
		}
		echo '</div><h2>Upcoming scheduled services</h2><ul>';
		foreach ( $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM ' . self::table() . " WHERE status = 'confirmed' AND starts >= %s ORDER BY starts LIMIT 20", wp_date( 'Y-m-d 00:00:00' ) ) ) as $s ) {
			echo '<li>' . esc_html( substr( $s->starts, 0, 16 ) . ' — ' . $s->name ) . ' (order #' . (int) $s->order_id . ')</li>';
		}
		echo '</ul>';
	}
}
