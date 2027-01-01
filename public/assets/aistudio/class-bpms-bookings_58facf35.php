<?php
defined( 'ABSPATH' ) || exit;

class BPMS_Bookings {
	const HOLD_MINUTES = 30;

	public static function table() {
		global $wpdb;
		return $wpdb->prefix . 'bpms_bookings';
	}

	public static function install() {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$table   = self::table();
		$charset = $wpdb->get_charset_collate();
		dbDelta( "CREATE TABLE {$table} (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			room_id bigint(20) unsigned NOT NULL,
			order_id bigint(20) unsigned NOT NULL DEFAULT 0,
			item_id bigint(20) unsigned NOT NULL DEFAULT 0,
			check_in date NOT NULL,
			check_out date NOT NULL,
			guests smallint unsigned NOT NULL DEFAULT 1,
			guest_name varchar(190) NOT NULL DEFAULT '',
			guest_contact varchar(190) NOT NULL DEFAULT '',
			status varchar(20) NOT NULL DEFAULT 'hold',
			hold_expires bigint(20) unsigned NOT NULL DEFAULT 0,
			PRIMARY KEY  (id),
			KEY room_dates (room_id, check_in, check_out),
			KEY order_id (order_id)
		) {$charset};" );
	}

	public static function init() {
		add_action( 'bpms_order_status_processing', array( __CLASS__, 'confirm' ) );
		foreach ( array( 'cancelled', 'refunded' ) as $status ) {
			add_action( 'bpms_order_status_' . $status, array( __CLASS__, 'release' ) );
		}
	}

	public static function valid_dates( $in, $out ) {
		foreach ( array( $in, $out ) as $date ) {
			$d = DateTime::createFromFormat( '!Y-m-d', (string) $date );
			if ( ! $d || $d->format( 'Y-m-d' ) !== $date ) {
				return false;
			}
		}
		return $in >= wp_date( 'Y-m-d' ) && $out > $in && ( strtotime( $out ) - strtotime( $in ) ) <= 90 * DAY_IN_SECONDS;
	}

	/** Bookings that currently occupy inventory between two dates. */
	public static function overlapping( $in, $out, $room_id = 0, $exclude_id = 0 ) {
		global $wpdb;
		$table = self::table();
		$sql   = $wpdb->prepare(
			"SELECT * FROM {$table} WHERE check_in < %s AND check_out > %s AND id <> %d
			AND (status IN ('confirmed','checked_in','checked_out') OR (status = 'hold' AND hold_expires > %d))",
			$out, $in, $exclude_id, time()
		);
		if ( $room_id ) {
			$sql .= $wpdb->prepare( ' AND room_id = %d', $room_id );
		}
		return $wpdb->get_results( $sql );
	}

	/** Rooms that conflict: a buyout and each room it includes. */
	public static function related( $room_id ) {
		$ids = array_map( 'intval', (array) get_post_meta( $room_id, '_bpms_blocks', true ) );
		foreach ( BPMS_Rooms::all() as $room ) {
			if ( in_array( (int) $room_id, array_map( 'intval', (array) get_post_meta( $room->ID, '_bpms_blocks', true ) ), true ) ) {
				$ids[] = $room->ID;
			}
		}
		return array_filter( $ids );
	}

	public static function related_busy( $room_id, $in, $out, $exclude_id = 0 ) {
		$ids = self::related( $room_id );
		foreach ( $ids ? self::overlapping( $in, $out, 0, $exclude_id ) : array() as $row ) {
			if ( in_array( (int) $row->room_id, $ids, true ) ) {
				return true;
			}
		}
		return false;
	}

	/** Lowest number of free units on any night of the stay. */
	public static function free_units( $room_id, $in, $out, $exclude_id = 0 ) {
		if ( self::related_busy( $room_id, $in, $out, $exclude_id ) ) {
			return 0;
		}
		$rows  = self::overlapping( $in, $out, $room_id, $exclude_id );
		$units = max( 1, (int) get_post_meta( $room_id, '_bpms_units', true ) );
		$peak  = 0;
		for ( $day = $in; $day < $out; $day = gmdate( 'Y-m-d', strtotime( $day . ' +1 day UTC' ) ) ) {
			$used = 0;
			foreach ( $rows as $row ) {
				$used += ( $row->check_in <= $day && $row->check_out > $day ) ? 1 : 0;
			}
			$peak = max( $peak, $used );
		}
		return max( 0, $units - $peak );
	}

	/** Insert or update a booking only if a unit is free. Returns booking ID. */
	public static function reserve( $data, $existing_id = 0 ) {
		global $wpdb;
		$lock = 'bpms_inventory_' . $wpdb->prefix;
		if ( '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 10)', $lock ) ) ) {
			throw new Exception( 'The booking system is busy. Please try again.' );
		}
		try {
			if ( ! self::free_units( $data['room_id'], $data['check_in'], $data['check_out'], $existing_id ) ) {
				throw new Exception( get_the_title( $data['room_id'] ) . ' is no longer available for those dates.' );
			}
			if ( $existing_id ) {
				$ok = $wpdb->update( self::table(), $data, array( 'id' => $existing_id ) );
			} else {
				$ok          = $wpdb->insert( self::table(), $data );
				$existing_id = $wpdb->insert_id;
			}
			if ( false === $ok ) {
				throw new Exception( 'The booking could not be saved.' );
			}
		} finally {
			$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
		}
		return $existing_id;
	}

	private static function for_item( $order_id, $item_id ) {
		global $wpdb;
		$table = self::table();
		return $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE order_id = %d AND item_id = %d", $order_id, $item_id ) );
	}

	public static function hold_for_order( $order ) {
		global $wpdb;
		// Checkout can rebuild an order's line items; drop holds left by the old ones.
		$table = self::table();
		$ids   = implode( ',', array_map( 'absint', array_keys( $order->get_items() ) ) );
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$table} WHERE order_id = %d AND status = 'hold'", $order->get_id() )
			. ( $ids ? " AND item_id NOT IN ({$ids})" : '' ) );

		BPMS_Extras::clear_holds( $order->get_id() );
		foreach ( $order->get_items() as $item_id => $item ) {
			BPMS_Extras::hold( $order->get_id(), $item_id, $item->get_meta( '_bpms_lines' ) );
			$room_id = (int) $item->get_meta( '_bpms_room_id' );
			if ( ! $room_id ) {
				if ( $item instanceof BPMS_WC_Item && $item->is_placeholder() ) {
					throw new Exception( 'Please choose your dates on the booking page first.' );
				}
				continue;
			}
			$row = self::for_item( $order->get_id(), $item_id );
			if ( $row && in_array( $row->status, array( 'confirmed', 'checked_in', 'checked_out' ), true ) ) {
				continue;
			}
			$in  = $item->get_meta( '_bpms_check_in' );
			$out = $item->get_meta( '_bpms_check_out' );
			if ( ! self::valid_dates( $in, $out ) ) {
				throw new Exception( 'Your booking dates are no longer valid.' );
			}
			self::reserve( array(
				'room_id'       => $room_id,
				'order_id'      => $order->get_id(),
				'item_id'       => $item_id,
				'check_in'      => $in,
				'check_out'     => $out,
				'guests'        => (int) $item->get_meta( '_bpms_guests' ),
				'guest_name'    => $order->get_name(),
				'guest_contact' => trim( $order->get_billing_phone() . ' ' . $order->get_billing_email() ),
				'status'        => 'hold',
				'hold_expires'  => time() + self::HOLD_MINUTES * MINUTE_IN_SECONDS,
			), $row ? (int) $row->id : 0 );
		}
	}

	public static function confirm( $order_id ) {
		global $wpdb;
		$order = BPMS_Orders::get( $order_id );
		if ( ! $order ) {
			return;
		}
		BPMS_Extras::set_status( 'confirmed', array( 'order_id' => $order_id, 'status' => 'hold' ) );
		foreach ( $order->get_items() as $item_id => $item ) {
			$row = self::for_item( $order_id, $item_id );
			if ( ! $row || in_array( $row->status, array( 'confirmed', 'checked_in', 'checked_out', 'cancelled_desk' ), true ) ) {
				continue;
			}
			if ( ! self::free_units( $row->room_id, $row->check_in, $row->check_out, $row->id ) ) {
				$order->add_order_note( 'WARNING: possible overbooking of ' . get_the_title( $row->room_id ) . '. Payment arrived after the hold ended.' );
			}
			$wpdb->update( self::table(), array( 'status' => 'confirmed' ), array( 'id' => $row->id ) );
		}
	}

	public static function has_booking( $order_id ) {
		global $wpdb;
		return (bool) $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM ' . self::table() . ' WHERE order_id = %d LIMIT 1', $order_id ) );
	}

	public static function release( $order_id ) {
		global $wpdb;
		BPMS_Extras::set_status( 'cancelled', array( 'order_id' => $order_id ) );
		$wpdb->update( self::table(), array( 'status' => 'cancelled' ), array( 'order_id' => $order_id ) );
	}
}
