<?php
defined( 'ABSPATH' ) || exit;

/** Several estates, each with its own rooms and business details. */
class BPMS_Estates {
	const FIELDS = array( 'address' => 'Address', 'checkin' => 'Check-in time', 'checkout' => 'Check-out time', 'email' => 'Contact email', 'phone' => 'Phone', 'amenities' => 'Amenities', 'directions' => 'Arrival directions', 'legal' => 'Registered business name', 'vat' => 'VAT number (blank if not registered)' );

	public static function init() {
		add_action( 'init', function () {
			register_post_type( 'bpms_estate', array(
				'labels'       => array( 'name' => 'Estates', 'singular_name' => 'Estate', 'add_new_item' => 'Add estate' ),
				'public'       => false,
				'show_ui'      => true,
				'show_in_menu' => 'bpms',
				'supports'     => array( 'title', 'editor', 'thumbnail' ),
				'map_meta_cap' => true,
			) );
		} );
		add_action( 'init', array( __CLASS__, 'migrate' ), 20 );
		add_action( 'add_meta_boxes_bpms_estate', function () {
			add_meta_box( 'bpms_estate', 'Estate details', function ( $post ) {
				wp_nonce_field( 'bpms_estate', 'bpms_estate_nonce' );
				self::inputs( $post->ID );
			}, 'bpms_estate', 'normal', 'high' );
		} );
		add_action( 'save_post_bpms_estate', function ( $id ) {
			if ( isset( $_POST['bpms_estate_nonce'] ) && wp_verify_nonce( sanitize_key( $_POST['bpms_estate_nonce'] ), 'bpms_estate' ) && current_user_can( 'edit_post', $id ) ) {
				self::save( $id, (array) wp_unslash( $_POST['estate'][ $id ] ?? array() ) );
			}
		} );
	}

	/** Turn the single property from earlier versions into the first estate. */
	public static function migrate() {
		if ( get_option( 'bpms_estates_migrated' ) || ! add_option( 'bpms_estates_migrated', 1 ) ) {
			return;
		}
		$old   = (array) get_option( 'bpms_property', array() );
		$rooms = BPMS_Rooms::all();
		if ( self::all() || ( ! $rooms && empty( $old['name'] ) ) ) {
			return;
		}
		$id = wp_insert_post( array( 'post_type' => 'bpms_estate', 'post_status' => 'publish', 'post_title' => ! empty( $old['name'] ) ? $old['name'] : get_bloginfo( 'name' ) ) );
		self::save( $id, $old + array( 'directions' => BPMS_Stay::setting( 'directions' ) ) );
		foreach ( $rooms as $room ) {
			update_post_meta( $room->ID, '_bpms_estate', $id );
		}
	}

	public static function all() {
		return get_posts( array( 'post_type' => 'bpms_estate', 'post_status' => 'publish', 'numberposts' => -1, 'orderby' => 'title', 'order' => 'ASC' ) );
	}

	public static function of( $room_id ) {
		return (int) get_post_meta( $room_id, '_bpms_estate', true );
	}

	public static function name( $estate_id ) {
		return $estate_id ? get_the_title( $estate_id ) : '';
	}

	public static function label( $room_id ) {
		return implode( ' — ', array_filter( array( get_the_title( $room_id ), self::name( self::of( $room_id ) ) ) ) );
	}

	public static function details( $estate_id ) {
		$out = array( 'name' => self::name( $estate_id ) );
		foreach ( array_keys( self::FIELDS ) as $key ) {
			$out[ $key ] = $estate_id ? (string) get_post_meta( $estate_id, '_bpms_' . $key, true ) : '';
		}
		return $out;
	}

	public static function inputs( $id ) {
		$d = self::details( $id );
		echo '<div class="bpms-fields">';
		foreach ( self::FIELDS as $key => $label ) {
			$name = "estate[{$id}][{$key}]";
			if ( in_array( $key, array( 'amenities', 'directions' ), true ) ) {
				printf( '<label class="wide">%s<textarea name="%s" rows="2">%s</textarea></label>', esc_html( $label ), esc_attr( $name ), esc_textarea( $d[ $key ] ) );
			} else {
				printf( '<label>%s<input type="text" class="regular-text" name="%s" value="%s"></label>', esc_html( $label ), esc_attr( $name ), esc_attr( $d[ $key ] ) );
			}
		}
		echo '</div>';
	}

	public static function save( $id, $values ) {
		foreach ( array_intersect_key( $values, self::FIELDS ) as $key => $value ) {
			update_post_meta( $id, '_bpms_' . $key, sanitize_textarea_field( $value ) );
		}
	}

	public static function select( $name, $chosen, $empty = 'No estate' ) {
		echo '<select name="' . esc_attr( $name ) . '"><option value="0">' . esc_html( $empty ) . '</option>';
		foreach ( self::all() as $e ) {
			printf( '<option value="%d" %s>%s</option>', (int) $e->ID, selected( (int) $chosen, $e->ID, false ), esc_html( $e->post_title ) );
		}
		echo '</select>';
	}

	/** Estate chosen in an admin filter; 0 means all. */
	public static function current() {
		return absint( $_GET['estate'] ?? 0 ); // phpcs:ignore WordPress.Security.NonceVerification
	}

	public static function filter_form( $page ) {
		echo '<form method="get" style="margin:8px 0"><input type="hidden" name="page" value="' . esc_attr( $page ) . '">';
		self::select( 'estate', self::current(), 'All estates' );
		echo ' <button class="button">Filter</button></form>';
	}
}
