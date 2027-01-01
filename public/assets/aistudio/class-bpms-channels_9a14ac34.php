<?php
defined( 'ABSPATH' ) || exit;

/** Add, edit and remove iCal channels. */
class BPMS_Channels {
	const TYPES = array( 'Booking.com', 'Airbnb', 'Expedia', 'Agoda', 'VRBO', 'Google Vacation Rentals', 'Tripadvisor', 'Other iCal' );

	public static function init() {
		add_action( 'admin_menu', function () {
			add_submenu_page( 'bpms', 'Channels', 'Channels', 'bpms_manage', 'bpms-channels', function () {
				echo '<div class="wrap"><h1>Channels</h1>';
				self::panel();
				echo '</div>';
			} );
		} );
		add_action( 'admin_post_bpms_channels', array( __CLASS__, 'save' ) );
	}

	/** id => array( name, urls => room_id => link ). */
	public static function all() {
		$channels = get_option( 'bpms_channels' );
		if ( false === $channels ) {
			// Carry over links entered in version 1.1.
			$channels = array();
			foreach ( BPMS_Rooms::all() as $room ) {
				foreach ( array_filter( array_map( 'trim', explode( "\n", (string) get_post_meta( $room->ID, '_bpms_ical', true ) ) ) ) as $url ) {
					$channels[ 'c' . substr( md5( $url ), 0, 8 ) ] = array( 'name' => (string) wp_parse_url( $url, PHP_URL_HOST ), 'urls' => array( $room->ID => $url ) );
				}
			}
			update_option( 'bpms_channels', $channels );
		}
		return $channels;
	}

	public static function panel() {
		$status = (array) get_option( 'bpms_sync_status', array() );
		$rooms  = BPMS_Rooms::all();
		BPMS_Zodomus::panel();
		echo '<h2>Connect by iCal link</h2>';
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="bpms_channels">';
		wp_nonce_field( 'bpms_channels' );
		// First submit button, so pressing Enter saves and never removes.
		echo '<button class="screen-reader-text">Save</button><p><b>Add a channel:</b> ';
		foreach ( self::TYPES as $type ) {
			printf( '<button class="button" name="add" value="%1$s">+ %1$s</button> ', esc_attr( $type ) );
		}
		echo '</p>';
		if ( ! $rooms ) {
			echo '<p>Add a room type first: <input name="new_room" placeholder="Room type name"> <button class="button">Add room type</button></p>';
		}
		foreach ( self::all() as $id => $c ) {
			printf( '<div class="card" style="max-width:100%%"><p><input name="channel[%s][name]" value="%s"> <button class="button button-link-delete" name="remove" value="%s">Remove channel</button></p>', esc_attr( $id ), esc_attr( $c['name'] ), esc_attr( $id ) );
			foreach ( $rooms as $room ) {
				$url = $c['urls'][ $room->ID ] ?? '';
				$s   = $url ? ( $status[ md5( $url ) ] ?? 'Not synced yet' ) : 'No import link';
				printf(
					'<h4>%s</h4><p>Import: paste the channel’s .ics link<br><input type="url" class="large-text" name="channel[%s][urls][%d]" value="%s"><br><small>%s</small></p><p>Export: paste this into the channel<br><input class="large-text code" readonly onfocus="this.select()" value="%s"></p>',
					esc_html( BPMS_Estates::label( $room->ID ) ), esc_attr( $id ), (int) $room->ID, esc_attr( $url ), esc_html( $s ), esc_attr( BPMS_ICal::export_url( $room->ID, $id ) )
				);
			}
			echo '</div>';
		}
		submit_button( 'Save and sync now' );
		echo '</form>';
	}

	public static function save() {
		global $wpdb;
		check_admin_referer( 'bpms_channels' );
		if ( ! current_user_can( 'bpms_manage' ) ) {
			wp_die( 'Not allowed.' );
		}
		$post     = wp_unslash( $_POST );
		$old      = self::all();
		$channels = $old;
		foreach ( (array) ( $post['channel'] ?? array() ) as $id => $c ) {
			if ( ! isset( $channels[ $id ] ) ) {
				continue;
			}
			$urls = array();
			foreach ( (array) ( $c['urls'] ?? array() ) as $room => $url ) {
				$urls[ absint( $room ) ] = esc_url_raw( preg_replace( '/^webcal:/i', 'https:', trim( $url ) ), array( 'http', 'https' ) );
			}
			$channels[ $id ] = array( 'name' => sanitize_text_field( $c['name'] ), 'urls' => array_filter( $urls ) );
		}
		if ( ! empty( $post['remove'] ) ) {
			unset( $channels[ sanitize_key( $post['remove'] ) ] );
		}
		if ( ! empty( $post['add'] ) && in_array( $post['add'], self::TYPES, true ) ) {
			$channels[ 'c' . strtolower( wp_generate_password( 8, false ) ) ] = array( 'name' => $post['add'], 'urls' => array() );
		}
		if ( ! empty( $post['new_room'] ) ) {
			wp_insert_post( array( 'post_type' => 'bpms_room', 'post_status' => 'publish', 'post_title' => sanitize_text_field( $post['new_room'] ) ) );
		}
		// Free the dates imported from links that were removed or changed.
		foreach ( $old as $id => $c ) {
			foreach ( $c['urls'] as $room => $url ) {
				if ( ( $channels[ $id ]['urls'][ $room ] ?? '' ) !== $url ) {
					$wpdb->delete( BPMS_Bookings::table(), array( 'room_id' => $room, 'guest_contact' => 'ical:' . md5( $url ), 'status' => 'confirmed' ) );
				}
			}
		}
		update_option( 'bpms_channels', $channels );
		BPMS_ICal::sync();
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url( 'admin.php?page=bpms-channels' ) );
		exit;
	}
}
