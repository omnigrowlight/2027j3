<?php
defined( 'ABSPATH' ) || exit;

class BPMS_Rooms {
	const FIELDS = array(
		'_bpms_rate'         => 'Weeknight rate (R)',
		'_bpms_weekend_rate' => 'Friday and Saturday rate (R, optional)',
		'_bpms_units'        => 'Number of rooms of this type',
		'_bpms_max_guests'   => 'Maximum guests per room',
	);

	public static function init() {
		add_action( 'init', array( __CLASS__, 'register' ) );
		add_action( 'add_meta_boxes_bpms_room', function () {
			add_meta_box( 'bpms_room', 'Rates and inventory', array( __CLASS__, 'box' ), 'bpms_room', 'normal', 'high' );
		} );
		add_action( 'save_post_bpms_room', array( __CLASS__, 'save' ) );
	}

	public static function register() {
		register_post_type( 'bpms_room', array(
			'labels'       => array( 'name' => 'Room types', 'singular_name' => 'Room type', 'add_new_item' => 'Add room type' ),
			'public'       => false,
			'show_ui'      => true,
			'show_in_menu' => 'bpms',
			'supports'     => array( 'title', 'editor', 'thumbnail' ),
			'map_meta_cap' => true,
		) );
	}

	public static function box( $post ) {
		wp_nonce_field( 'bpms_room', 'bpms_room_nonce' );
		foreach ( self::FIELDS as $key => $label ) {
			printf(
				'<p><label>%s<br><input type="number" min="0" step="%s" name="%s" value="%s"></label></p>',
				esc_html( $label ),
				false !== strpos( $key, 'rate' ) ? '0.01' : '1',
				esc_attr( $key ),
				esc_attr( get_post_meta( $post->ID, $key, true ) )
			);
		}
		echo '<p>Estate ';
		BPMS_Estates::select( 'bpms_estate_of', BPMS_Estates::of( $post->ID ) );
		echo ' <small>Save before choosing buyout rooms.</small></p>';
		self::buyout_box( $post );
	}

	private static function buyout_box( $post ) {
		echo '<p><b>Whole-estate buyout:</b> tick the rooms this one includes. Leave all unticked for a normal room.</p>';
		$chosen = array_map( 'intval', (array) get_post_meta( $post->ID, '_bpms_blocks', true ) );
		foreach ( self::all() as $room ) {
			if ( $room->ID !== $post->ID && BPMS_Estates::of( $room->ID ) === BPMS_Estates::of( $post->ID ) ) {
				printf( '<label style="display:block"><input type="checkbox" name="bpms_blocks[]" value="%d" %s> %s</label>', (int) $room->ID, checked( in_array( $room->ID, $chosen, true ), true, false ), esc_html( $room->post_title ) );
			}
		}
	}

	public static function save( $post_id ) {
		if ( ! isset( $_POST['bpms_room_nonce'] )
			|| ! wp_verify_nonce( sanitize_key( $_POST['bpms_room_nonce'] ), 'bpms_room' )
			|| ! current_user_can( 'edit_post', $post_id ) ) {
			return;
		}
		update_post_meta( $post_id, '_bpms_estate', absint( $_POST['bpms_estate_of'] ?? 0 ) );
		update_post_meta( $post_id, '_bpms_blocks', array_map( 'absint', (array) ( $_POST['bpms_blocks'] ?? array() ) ) );
		foreach ( array_keys( self::FIELDS ) as $key ) {
			$value = isset( $_POST[ $key ] ) ? str_replace( ',', '.', sanitize_text_field( wp_unslash( $_POST[ $key ] ) ) ) : '';
			$value = is_numeric( $value ) && $value >= 0 ? $value : '';
			update_post_meta( $post_id, $key, $value );
		}
	}

	public static function all() {
		return get_posts( array( 'post_type' => 'bpms_room', 'post_status' => 'publish', 'numberposts' => -1, 'orderby' => 'title', 'order' => 'ASC' ) );
	}

	public static function price( $room_id, $in, $out ) {
		$rate    = (float) get_post_meta( $room_id, '_bpms_rate', true );
		$weekend = (float) get_post_meta( $room_id, '_bpms_weekend_rate', true );
		$total   = 0.0;
		// Below the minimum stay counts as not bookable.
		if ( ( strtotime( $out ) - strtotime( $in ) ) / DAY_IN_SECONDS < (int) get_post_meta( $room_id, '_bpms_min_stay', true ) ) {
			return 0.0;
		}
		for ( $day = $in; $day < $out; $day = gmdate( 'Y-m-d', strtotime( $day . ' +1 day UTC' ) ) ) {
			$is_weekend = in_array( gmdate( 'N', strtotime( $day . ' UTC' ) ), array( '5', '6' ), true );
			$night      = ( $is_weekend && $weekend > 0 ) ? $weekend : $rate;
			foreach ( explode( "\n", (string) get_post_meta( $room_id, '_bpms_seasons', true ) ) as $line ) {
				$s = array_map( 'trim', explode( ',', $line ) );
				if ( 3 === count( $s ) && $day >= $s[0] && $day <= $s[1] && $s[2] > 0 ) {
					$night = (float) $s[2];
				}
			}
			$total += $night;
		}
		return round( $total, 2 );
	}
}
