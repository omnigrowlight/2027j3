<?php
defined( 'ABSPATH' ) || exit;

/** Zodomus channel-manager API: import rooms and reservations, send availability and rates. */
class BPMS_Zodomus {
	const BASE = 'https://api.zodomus.com';

	public static function init() {
		add_action( 'admin_post_bpms_zodomus', array( __CLASS__, 'save' ) );
		add_action( 'bpms_ical_sync', array( __CLASS__, 'sync' ) );
		add_action( 'bpms_zodomus_sync', array( __CLASS__, 'sync' ) );
		foreach ( array( 'bpms_order_status_processing', 'bpms_order_status_cancelled', 'bpms_order_status_refunded', 'woocommerce_order_status_processing', 'woocommerce_order_status_cancelled', 'woocommerce_order_status_refunded', 'admin_post_bpms_add', 'admin_post_bpms_status' ) as $hook ) {
			add_action( $hook, function () {
				wp_schedule_single_event( time() + 30, 'bpms_zodomus_sync' );
			}, 1 );
		}
	}

	private static function call( $method, $path, $data = array() ) {
		$o    = (array) get_option( 'bpms_zodomus', array() );
		$url  = self::BASE . $path;
		$args = array(
			'method'  => $method,
			'timeout' => 30,
			'headers' => array(
				'Authorization' => 'Basic ' . base64_encode( ( $o['user'] ?? '' ) . ':' . ( $o['password'] ?? '' ) ),
				'Content-Type'  => 'application/json',
				'Accept'        => 'application/json',
			),
		);
		if ( 'GET' === $method ) {
			$url = $data ? add_query_arg( array_map( 'rawurlencode', $data ), $url ) : $url;
		} else {
			$args['body'] = wp_json_encode( $data );
		}
		$res  = wp_remote_request( $url, $args );
		$http = wp_remote_retrieve_response_code( $res );
		$body = json_decode( wp_remote_retrieve_body( $res ), true );
		$code = $body['status']['returnCode'] ?? 200;
		if ( $http < 200 || $http >= 300 || ! is_array( $body ) || 200 !== (int) $code ) {
			throw new Exception( "Zodomus {$path}: " . ( $body['status']['returnMessage'] ?? ( is_wp_error( $res ) ? $res->get_error_message() : 'HTTP ' . $http ) ) );
		}
		return $body;
	}

	private static function connections() {
		return (array) get_option( 'bpms_zod_connections', array() );
	}

	/** A select filled from the API, or a number box if the list cannot be read. */
	private static function choice( $name, $path ) {
		$items = array();
		try {
			foreach ( self::call( 'GET', $path ) as $value ) {
				foreach ( is_array( $value ) ? $value : array() as $row ) {
					if ( isset( $row['id'] ) ) {
						$items[ $row['id'] ] = $row['name'] ?? $row['model'] ?? $row['id'];
					}
				}
			}
		} catch ( Exception $e ) {
			$items = array();
		}
		if ( ! $items ) {
			printf( '<input type="number" name="%s" placeholder="ID">', esc_attr( $name ) );
			return;
		}
		echo '<select name="' . esc_attr( $name ) . '">';
		foreach ( $items as $id => $label ) {
			printf( '<option value="%s">%s</option>', esc_attr( $id ), esc_html( $label ) );
		}
		echo '</select>';
	}

	public static function panel() {
		$o = (array) get_option( 'bpms_zodomus', array() );
		echo '<div class="card" style="max-width:100%"><h2>Connect by API (Zodomus)</h2>';
		echo '<p>' . esc_html( (string) get_option( 'bpms_zod_message', '' ) ) . '</p>';
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="bpms_zodomus">';
		wp_nonce_field( 'bpms_zodomus' );
		printf( '<p>API user <input name="user" value="%s"> API password <input type="password" name="password" autocomplete="new-password" placeholder="%s"> <button class="button" name="do" value="keys">Save keys</button></p>', esc_attr( $o['user'] ?? '' ), empty( $o['password'] ) ? '' : 'Saved' );
		if ( ! empty( $o['password'] ) ) {
			echo '<p>Channel ';
			self::choice( 'channel_id', '/channels' );
			echo ' Property ID <input name="property_id"> Price model ';
			self::choice( 'price_model', '/price-model' );
			echo ' Estate ';
			BPMS_Estates::select( 'estate', 0 );
			echo ' <button class="button button-primary" name="do" value="connect">Connect and import</button></p>';
			foreach ( self::connections() as $key => $c ) {
				printf( '<p>Markup %% <input type="number" step="0.1" min="0" name="markup[%s]" value="%s" style="width:6em"></p>', esc_attr( $key ), esc_attr( $c['markup'] ?? 0 ) );
				printf( '<p>Channel %d, property %s: <label><input type="checkbox" name="push[]" value="%s" %s> Send my availability and rates</label> <button class="button button-link-delete" name="remove" value="%s">Remove</button></p>', (int) $c['channel'], esc_html( $c['property'] ), esc_attr( $key ), checked( ! empty( $c['push'] ), true, false ), esc_attr( $key ) );
			}
			echo '<p><button class="button" name="do" value="sync">Save and sync now</button></p>';
		}
		echo '</form></div>';
	}

	public static function save() {
		check_admin_referer( 'bpms_zodomus' );
		if ( ! current_user_can( 'bpms_manage' ) ) {
			wp_die( 'Not allowed.' );
		}
		$p  = wp_unslash( $_POST );
		$do = $p['do'] ?? '';
		update_option( 'bpms_zod_message', '' );
		try {
			if ( 'keys' === $do ) {
				$o = (array) get_option( 'bpms_zodomus', array() );
				update_option( 'bpms_zodomus', array( 'user' => sanitize_text_field( $p['user'] ), 'password' => '' !== $p['password'] ? trim( $p['password'] ) : ( $o['password'] ?? '' ) ), false );
			} elseif ( 'connect' === $do ) {
				self::connect( absint( $p['channel_id'] ), sanitize_text_field( $p['property_id'] ), absint( $p['price_model'] ), absint( $p['estate'] ?? 0 ) );
			} else {
				$all = self::connections();
				foreach ( $all as $key => &$c ) {
					$push      = in_array( $key, (array) ( $p['push'] ?? array() ), true );
					$c['push']   = $push;
					$c['markup'] = max( 0, (float) ( $p['markup'][ $key ] ?? 0 ) );
				}
				unset( $c );
				// Removing stops syncing here; imported bookings are kept.
				unset( $all[ sanitize_text_field( $p['remove'] ?? '' ) ] );
				update_option( 'bpms_zod_connections', $all );
				delete_option( 'bpms_zod_sent' );
				self::sync();
			}
		} catch ( Exception $e ) {
			update_option( 'bpms_zod_message', $e->getMessage() );
		}
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url( 'admin.php?page=bpms-channels' ) );
		exit;
	}

	private static function connect( $channel, $property, $price_model, $estate = 0 ) {
		if ( ! $channel || ! $property || ! $price_model ) {
			throw new Exception( 'Choose a channel, property ID and price model.' );
		}
		$ids = array( 'channelId' => $channel, 'propertyId' => $property );
		self::call( 'POST', '/property-activation', $ids + array( 'priceModelId' => $price_model ) );
		$remote = self::call( 'GET', '/room-rates', $ids )['rooms'] ?? array();
		if ( ! $remote ) {
			throw new Exception( 'The channel returned no rooms for this property.' );
		}
		$key      = $channel . '-' . $property;
		$activate = array();
		foreach ( $remote as $r ) {
			$found = 0;
			// Reuse a room already mapped to this ID, or one with the same name.
			foreach ( BPMS_Rooms::all() as $room ) {
				$map = (array) get_post_meta( $room->ID, '_bpms_zod', true );
				if ( ( $map[ $key ]['room'] ?? '' ) === (string) $r['id'] || ( BPMS_Estates::of( $room->ID ) === $estate && 0 === strcasecmp( $room->post_title, $r['name'] ) ) ) {
					$found = $room->ID;
					break;
				}
			}
			if ( ! $found ) {
				$found = wp_insert_post( array( 'post_type' => 'bpms_room', 'post_status' => 'publish', 'post_title' => sanitize_text_field( $r['name'] ) ) );
				update_post_meta( $found, '_bpms_units', 1 );
				update_post_meta( $found, '_bpms_estate', $estate );
				update_post_meta( $found, '_bpms_max_guests', max( array( 1 ) + array_map( 'intval', wp_list_pluck( $r['rates'] ?? array(), 'maxPersons' ) ) ) );
			}
			$rates       = array_map( 'strval', wp_list_pluck( $r['rates'] ?? array(), 'id' ) );
			$map         = array_filter( (array) get_post_meta( $found, '_bpms_zod', true ) );
			$map[ $key ] = array( 'room' => (string) $r['id'], 'rates' => $rates );
			update_post_meta( $found, '_bpms_zod', $map );
			$activate[] = array( 'roomId' => (string) $r['id'], 'roomName' => $r['name'], 'quantity' => max( 1, (int) get_post_meta( $found, '_bpms_units', true ) ), 'status' => 1, 'rates' => $rates );
		}
		self::call( 'POST', '/rooms-activation', $ids + array( 'rooms' => $activate ) );
		$all         = self::connections();
		$all[ $key ] = array( 'channel' => $channel, 'property' => $property, 'push' => false );
		update_option( 'bpms_zod_connections', $all );
		foreach ( self::call( 'GET', '/reservations-summary', $ids )['reservations'] ?? array() as $res ) {
			self::store( $key, $res );
		}
		update_option( 'bpms_zod_message', count( $remote ) . ' room type(s) imported. Check units and prices, then tick "Send my availability and rates".' );
	}

	/** Save one reservation as bookings (one per room). */
	private static function store( $key, $res, $queue_status = '' ) {
		global $wpdb;
		$table = BPMS_Bookings::table();
		$id    = (string) ( $res['reservation']['id'] ?? '' );
		if ( ! $id ) {
			return;
		}
		$tag    = 'zod:' . $key . ':' . $id;
		$status = $queue_status . ' ' . ( $res['reservation']['status'] ?? '' );
		if ( false !== stripos( $status, 'cancel' ) || '3' === trim( $queue_status ) ) {
			$wpdb->update( $table, array( 'status' => 'cancelled' ), array( 'guest_contact' => $tag, 'status' => 'confirmed' ) );
			return;
		}
		$rooms = $res['rooms'] ?? array();
		$rooms = isset( $rooms['id'] ) ? array( $rooms ) : $rooms;
		$new   = array();
		foreach ( $rooms as $r ) {
			$in  = substr( (string) ( $r['arrivalDate'] ?? $r['ArrivalDate'] ?? '' ), 0, 10 );
			$out = substr( (string) ( $r['departureDate'] ?? '' ), 0, 10 );
			foreach ( BPMS_Rooms::all() as $room ) {
				$map = (array) get_post_meta( $room->ID, '_bpms_zod', true );
				if ( ( $map[ $key ]['room'] ?? '' ) === (string) ( $r['id'] ?? '' ) && $out > $in && $in ) {
					$new[] = array( 'room_id' => $room->ID, 'check_in' => $in, 'check_out' => $out, 'guests' => max( 1, (int) ( $r['numberOfGuests'] ?? 1 ) ), 'guest_name' => sanitize_text_field( $r['guestName'] ?? 'Channel guest' ), 'guest_contact' => $tag, 'status' => 'confirmed' );
				}
			}
		}
		// Never wipe a booking the front desk has already acted on, or one we cannot read.
		if ( ! $new || $wpdb->get_var( $wpdb->prepare( "SELECT id FROM {$table} WHERE guest_contact = %s AND status IN ('checked_in','checked_out','cancelled_desk')", $tag ) ) ) {
			return;
		}
		$wpdb->delete( $table, array( 'guest_contact' => $tag ) );
		foreach ( $new as $row ) {
			$wpdb->insert( $table, $row );
		}
	}

	/** Join consecutive days with the same value into from/to ranges (to = day after). */
	private static function ranges( $days, $callback ) {
		$out  = array();
		$from = wp_date( 'Y-m-d' );
		$day  = $from;
		$last = $callback( $day );
		for ( $i = 1; $i <= $days; $i++ ) {
			$day   = gmdate( 'Y-m-d', strtotime( $day . ' +1 day UTC' ) );
			$value = $i < $days ? $callback( $day ) : null;
			if ( $value !== $last ) {
				$out[] = array( $from, $day, $last );
				$from  = $day;
				$last  = $value;
			}
		}
		return $out;
	}

	private static function push( $key, $c ) {
		$sent = (array) get_option( 'bpms_zod_sent', array() );
		$end  = gmdate( 'Y-m-d', strtotime( wp_date( 'Y-m-d' ) . ' +366 days UTC' ) );
		foreach ( BPMS_Rooms::all() as $room ) {
			$map = ( (array) get_post_meta( $room->ID, '_bpms_zod', true ) )[ $key ] ?? null;
			if ( ! $map ) {
				continue;
			}
			$ids   = array( 'channelId' => $c['channel'], 'propertyId' => $c['property'], 'roomId' => $map['room'] );
			$rows  = BPMS_Bookings::overlapping( wp_date( 'Y-m-d' ), $end, $room->ID );
			$units = max( 1, (int) get_post_meta( $room->ID, '_bpms_units', true ) );
			$free  = self::ranges( 365, function ( $day ) use ( $rows, $units, $room ) {
				if ( BPMS_Bookings::related_busy( $room->ID, $day, gmdate( 'Y-m-d', strtotime( $day . ' +1 day UTC' ) ) ) ) {
					return 0;
				}
				$used = 0;
				foreach ( $rows as $r ) {
					$used += ( $r->check_in <= $day && $r->check_out > $day ) ? 1 : 0;
				}
				return max( 0, $units - $used );
			} );
			$hash = md5( wp_json_encode( $free ) );
			if ( ( $sent[ $key ][ $room->ID ]['free'] ?? '' ) !== $hash ) {
				foreach ( $free as $f ) {
					self::call( 'POST', '/availability', $ids + array( 'dateFrom' => $f[0], 'dateTo' => $f[1], 'availability' => $f[2] ) );
				}
				$sent[ $key ][ $room->ID ]['free'] = $hash;
			}
			$prices = self::ranges( 180, function ( $day ) use ( $room ) {
				// A night below the minimum stay prices as 0, so price the minimum stay and divide.
				$n = max( 1, (int) get_post_meta( $room->ID, '_bpms_min_stay', true ) );
				if ( 1 === $n ) {
					return BPMS_Rooms::price( $room->ID, $day, gmdate( 'Y-m-d', strtotime( $day . ' +1 day UTC' ) ) );
				}
				return round( BPMS_Rooms::price( $room->ID, $day, gmdate( 'Y-m-d', strtotime( $day . " +{$n} days UTC" ) ) ) / $n, 2 );
			} );
			foreach ( $prices as &$price ) {
				$price[2] = round( $price[2] * ( 1 + ( $c['markup'] ?? 0 ) / 100 ), 2 );
			}
			unset( $price );
			$hash = md5( wp_json_encode( $prices ) );
			if ( ( $sent[ $key ][ $room->ID ]['price'] ?? '' ) !== $hash ) {
				foreach ( $map['rates'] as $rate ) {
					foreach ( $prices as $f ) {
						if ( $f[2] > 0 ) {
							self::call( 'POST', '/rates', $ids + array( 'rateId' => $rate, 'dateFrom' => $f[0], 'dateTo' => $f[1], 'currencyCode' => 'ZAR', 'prices' => array( 'price' => (string) $f[2] ) ) );
						}
					}
				}
				$sent[ $key ][ $room->ID ]['price'] = $hash;
			}
			update_option( 'bpms_zod_sent', $sent, false );
		}
	}

	public static function sync() {
		global $wpdb;
		$lock = 'bpms_zod_' . $wpdb->prefix;
		if ( ! self::connections() || '1' !== (string) $wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 0)', $lock ) ) ) {
			return;
		}
		$errors = array();
		foreach ( self::connections() as $key => $c ) {
			$ids = array( 'channelId' => $c['channel'], 'propertyId' => $c['property'] );
			try {
				foreach ( self::call( 'GET', '/reservations-queue', $ids )['reservations'] ?? array() as $q ) {
					$full = self::call( 'GET', '/reservations', $ids + array( 'reservationId' => $q['id'] ) )['reservations'] ?? array();
					$full = isset( $full['reservation'] ) ? array( $full ) : $full;
					foreach ( $full as $res ) {
						self::store( $key, $res, (string) ( $q['status'] ?? '' ) );
					}
				}
				if ( ! empty( $c['push'] ) ) {
					self::push( $key, $c );
				}
			} catch ( Exception $e ) {
				$errors[] = $e->getMessage();
				BPMS_Core::log( $e->getMessage() );
			}
		}
		update_option( 'bpms_zod_message', $errors ? implode( ' | ', $errors ) : 'Last synced ' . wp_date( 'j M H:i' ) );
		$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );
	}
}
