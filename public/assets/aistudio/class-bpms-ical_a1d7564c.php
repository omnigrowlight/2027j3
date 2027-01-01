<?php
defined( 'ABSPATH' ) || exit;

/** Hourly two-way iCal calendar sync. */
class BPMS_ICal {
	public static function init() {
		add_action( 'bpms_ical_sync', array( __CLASS__, 'sync' ) );
		add_action( 'init', function () {
			if ( ! wp_next_scheduled( 'bpms_ical_sync' ) ) {
				wp_schedule_event( time(), 'hourly', 'bpms_ical_sync' );
			}
		} );
	}

	public static function urls( $room_id ) {
		$urls = array();
		foreach ( BPMS_Channels::all() as $c ) {
			if ( ! empty( $c['urls'][ $room_id ] ) ) {
				$urls[ $c['urls'][ $room_id ] ] = $c['name'];
			}
		}
		return $urls;
	}

	private static function token( $room_id ) {
		return substr( wp_hash( 'bpms_ical_' . $room_id ), 0, 20 );
	}

	public static function export_url( $room_id, $feed ) {
		return BPMS_Core::url( 'ical', array( 'room' => $room_id, 'token' => self::token( $room_id ), 'skip' => $feed ) );
	}

	public static function sync() {
		global $wpdb;
		$table  = BPMS_Bookings::table();
		$status = array();
		foreach ( BPMS_Rooms::all() as $room ) {
			foreach ( self::urls( $room->ID ) as $url => $name ) {
				$res  = wp_safe_remote_get( $url, array( 'timeout' => 20 ) );
				$body = wp_remote_retrieve_body( $res );
				// Keep the old blocks if the feed fails.
				if ( 200 !== wp_remote_retrieve_response_code( $res ) || false === strpos( $body, 'END:VCALENDAR' ) ) {
					BPMS_Core::log( "iCal failed for room {$room->ID}" );
					$status[ md5( $url ) ] = 'FAILED on ' . wp_date( 'j M H:i' ) . ': not a readable calendar. Earlier blocks kept.';
					continue;
				}
				$tag = 'ical:' . md5( $url );
				$wpdb->delete( $table, array( 'room_id' => $room->ID, 'guest_contact' => $tag, 'status' => 'confirmed' ) );
				preg_match_all( '/BEGIN:VEVENT(.*?)END:VEVENT/s', $body, $events );
				$status[ md5( $url ) ] = 'Synced ' . wp_date( 'j M H:i' ) . ', ' . count( $events[1] ) . ' event(s) in feed';
				foreach ( $events[1] as $event ) {
					if ( ! preg_match( '/DTSTART[^:\n]*:(\d{8})/', $event, $a ) || ! preg_match( '/DTEND[^:\n]*:(\d{8})/', $event, $b ) ) {
						continue;
					}
					$in  = gmdate( 'Y-m-d', strtotime( $a[1] . ' UTC' ) );
					$out = gmdate( 'Y-m-d', strtotime( $b[1] . ' UTC' ) );
					if ( $out <= wp_date( 'Y-m-d' ) || $out <= $in
						|| $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE room_id = %d AND guest_contact = %s AND check_in = %s AND check_out = %s", $room->ID, $tag, $in, $out ) ) ) {
						continue;
					}
					$wpdb->insert( $table, array( 'room_id' => $room->ID, 'check_in' => $in, 'check_out' => $out, 'guest_name' => 'Channel: ' . $name, 'guest_contact' => $tag, 'status' => 'confirmed' ) );
				}
			}
		}
		update_option( 'bpms_sync_status', $status, false );
	}

	/** Publishes sold-out nights, except those only that channel itself filled. */
	public static function export() {
		$room  = absint( $_GET['room'] ?? 0 );
		$token = sanitize_text_field( wp_unslash( $_GET['token'] ?? '' ) );
		if ( ! hash_equals( self::token( $room ), $token ) ) {
			status_header( 403 );
			exit;
		}
		header( 'Content-Type: text/calendar; charset=utf-8' );
		echo self::calendar( $room, sanitize_key( $_GET['skip'] ?? '' ) ); // phpcs:ignore WordPress.Security.EscapeOutput
		exit;
	}

	public static function calendar( $room, $skip ) {
		// A channel id means: leave out what that channel itself sent.
		$channels = BPMS_Channels::all();
		if ( isset( $channels[ $skip ] ) ) {
			$skip = md5( $channels[ $skip ]['urls'][ $room ] ?? '' );
		}
		$day   = wp_date( 'Y-m-d' );
		$rows  = BPMS_Bookings::overlapping( $day, gmdate( 'Y-m-d', strtotime( $day . ' +365 days UTC' ) ), $room );
		$units = max( 1, (int) get_post_meta( $room, '_bpms_units', true ) );
		$ics   = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Braham PMS//EN\r\n";
		for ( $i = 0; $i < 365; $i++, $day = $next ) {
			$next  = gmdate( 'Y-m-d', strtotime( $day . ' +1 day UTC' ) );
			$used  = 0;
			$other = 0;
			foreach ( $rows as $r ) {
				if ( $r->check_in <= $day && $r->check_out > $day ) {
					++$used;
					$other += 'ical:' . $skip === $r->guest_contact ? 0 : 1;
				}
			}
			if ( ( $used >= $units && $other ) || BPMS_Bookings::related_busy( $room, $day, $next ) ) {
				$ics .= "BEGIN:VEVENT\r\nUID:{$room}-{$day}@bpms\r\nDTSTAMP:" . gmdate( 'Ymd\THis\Z' ) . "\r\nDTSTART;VALUE=DATE:" . str_replace( '-', '', $day ) . "\r\nDTEND;VALUE=DATE:" . str_replace( '-', '', $next ) . "\r\nSUMMARY:Not available\r\nEND:VEVENT\r\n";
			}
		}
		return $ics . "END:VCALENDAR\r\n";
	}
}
