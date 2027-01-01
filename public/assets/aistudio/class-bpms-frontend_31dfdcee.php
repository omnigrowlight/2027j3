<?php
defined( 'ABSPATH' ) || exit;

/** [braham_booking] search form and room list. */
class BPMS_Frontend {

	public static function init() {
		add_shortcode( 'braham_booking', array( __CLASS__, 'shortcode' ) );
	}

	/** Rate plans open to a stay of this length. One line each: Name | % off | min nights | terms. */
	public static function plans( $nights ) {
		$list = array();
		foreach ( explode( "\n", (string) get_option( 'bpms_plans', '' ) ) as $i => $line ) {
			$p = array_map( 'trim', explode( '|', $line ) );
			if ( ! empty( $p[0] ) && is_numeric( $p[1] ?? null ) && $p[1] >= 0 && $p[1] < 100 && $nights >= (int) ( $p[2] ?? 1 ) ) {
				$list[ $i ] = array( 'name' => $p[0], 'off' => (float) $p[1], 'terms' => $p[3] ?? '', 'days' => $p[4] ?? '' );
			}
		}
		return $list;
	}

	public static function room_price( $b ) {
		return round( BPMS_Rooms::price( $b['room_id'], $b['check_in'], $b['check_out'] ) * ( 1 - ( $b['plan']['off'] ?? 0 ) / 100 ) + ( $b['fee'] ?? 0 ), 2 );
	}

	private static function input( $key ) {
		// phpcs:ignore WordPress.Security.NonceVerification -- read-only search values; booking POST checks a nonce.
		return isset( $_REQUEST[ $key ] ) ? sanitize_text_field( wp_unslash( $_REQUEST[ $key ] ) ) : '';
	}

	/** One rule set for search and booking. Returns '' when the stay can be booked. */
	public static function problem( $room_id, $in, $out, $guests ) {
		$get    = function ( $key ) use ( $room_id ) {
			return (int) get_post_meta( $room_id, '_bpms_' . $key, true );
		};
		$nights = (int) round( ( strtotime( $out ) - strtotime( $in ) ) / DAY_IN_SECONDS );
		if ( ! $get( 'max_guests' ) || (float) get_post_meta( $room_id, '_bpms_rate', true ) <= 0 ) {
			return 'Not open for online booking yet. Please contact us.';
		}
		if ( $guests > $get( 'max_guests' ) ) {
			return 'Sleeps up to ' . $get( 'max_guests' ) . ' guests.';
		}
		if ( $nights < $get( 'min_stay' ) ) {
			return 'Minimum stay is ' . $get( 'min_stay' ) . ' nights.';
		}
		if ( $get( 'max_stay' ) && $nights > $get( 'max_stay' ) ) {
			return 'Maximum stay is ' . $get( 'max_stay' ) . ' nights.';
		}
		if ( $get( 'notice' ) && $in < gmdate( 'Y-m-d', strtotime( wp_date( 'Y-m-d' ) . ' +' . $get( 'notice' ) . ' days UTC' ) ) ) {
			return 'Needs ' . $get( 'notice' ) . ' day(s) notice.';
		}
		return BPMS_Bookings::free_units( $room_id, $in, $out ) ? '' : 'Booked for some of these nights.';
	}

	/** First later stay of the same length that can be booked, within 90 days. */
	private static function next_dates( $room_id, $in, $out, $guests ) {
		for ( $i = 1; $i <= 90; $i++ ) {
			$a = gmdate( 'Y-m-d', strtotime( "{$in} +{$i} days UTC" ) );
			$b = gmdate( 'Y-m-d', strtotime( "{$out} +{$i} days UTC" ) );
			if ( '' === self::problem( $room_id, $a, $b, $guests ) ) {
				return array( $a, $b );
			}
		}
		return null;
	}

	/** Two-month view with unavailable nights struck through. */
	private static function calendar( $room_id, $from ) {
		$start = gmdate( 'Y-m-01', strtotime( $from . ' UTC' ) );
		$end   = gmdate( 'Y-m-d', strtotime( $start . ' +2 months UTC' ) );
		$rows  = BPMS_Bookings::overlapping( $start, $end, $room_id );
		$ids   = BPMS_Bookings::related( $room_id );
		if ( $ids ) {
			$linked = array_filter( BPMS_Bookings::overlapping( $start, $end ), function ( $r ) use ( $ids ) {
				return in_array( (int) $r->room_id, $ids, true );
			} );
		}
		$units = max( 1, (int) get_post_meta( $room_id, '_bpms_units', true ) );
		$today = wp_date( 'Y-m-d' );
		echo '<details class="bpms-cal"><summary>Availability calendar</summary>';
		for ( $month = strtotime( $start . ' UTC' ); gmdate( 'Y-m-d', $month ) < $end; $month = strtotime( '+1 month', $month ) ) {
			echo '<p><b>' . esc_html( gmdate( 'F Y', $month ) ) . '</b></p><div class="bpms-month">';
			foreach ( array( 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su' ) as $d ) {
				echo '<i>' . esc_html( $d ) . '</i>';
			}
			echo str_repeat( '<span></span>', (int) gmdate( 'N', $month ) - 1 );
			for ( $n = 1; $n <= (int) gmdate( 't', $month ); $n++ ) {
				$day  = gmdate( 'Y-m-', $month ) . sprintf( '%02d', $n );
				$used = 0;
				foreach ( $rows as $r ) {
					$used += ( $r->check_in <= $day && $r->check_out > $day ) ? 1 : 0;
				}
				$busy = $day < $today || $used >= $units;
				foreach ( $ids ? $linked : array() as $r ) {
					$busy = $busy || ( $r->check_in <= $day && $r->check_out > $day );
				}
				echo $busy ? '<s title="Unavailable">' . (int) $n . '</s>' : '<span>' . (int) $n . '</span>';
			}
			echo '</div>';
		}
		echo '</details>';
	}

	public static function shortcode( $atts = array() ) {
		wp_enqueue_style( 'bpms', BPMS_URL . 'assets/style.css', array(), BPMS_Core::VERSION );
		$in       = self::input( 'check_in' );
		$out      = self::input( 'check_out' );
		$adults   = max( 1, absint( self::input( 'adults' ) ?: ( self::input( 'guests' ) ?: 2 ) ) );
		$children = absint( self::input( 'children' ) );
		$guests   = $adults + $children;
		$estate   = absint( $atts['estate'] ?? 0 ) ?: absint( self::input( 'estate' ) );
		$today    = wp_date( 'Y-m-d' );
		$dated    = $in && $out && BPMS_Bookings::valid_dates( $in, $out );

		$token = BPMS_Checkout::token_from_request();
		if ( self::input( 'bpms_checkout' ) ) {
			return BPMS_Checkout::view( $token );
		}

		ob_start();
		echo BPMS_Checkout::error_html(); // phpcs:ignore WordPress.Security.EscapeOutput
		if ( BPMS_WC::active() && WC()->session ) {
			wc_print_notices();
		}
		if ( current_user_can( 'bpms_manage' ) && ! BPMS_Gateway::ready() && ! BPMS_WC::active() ) {
			echo '<p class="bpms-why"><b>Only staff see this:</b> payments are not set up. <a href="' . esc_url( admin_url( 'admin.php?page=bpms-payments' ) ) . '">OneGate settings</a>.</p>';
		}
		?>
		<form class="bpms-search" method="get" action="<?php echo esc_url( get_permalink() ); ?>">
			<?php if ( ! get_option( 'permalink_structure' ) ) : ?>
				<input type="hidden" name="page_id" value="<?php echo esc_attr( get_the_ID() ); ?>">
			<?php endif; ?>
			<?php if ( $token ) : ?>
				<input type="hidden" name="bpms_q" value="<?php echo esc_attr( $token ); ?>">
			<?php endif; ?>
			<?php if ( empty( $atts['estate'] ) && BPMS_Estates::all() ) : ?>
				<label>Estate <?php BPMS_Estates::select( 'estate', $estate, 'All estates' ); ?></label>
			<?php endif; ?>
			<label>Check-in <input type="date" name="check_in" min="<?php echo esc_attr( $today ); ?>" value="<?php echo esc_attr( $in ); ?>" required></label>
			<label>Check-out <input type="date" name="check_out" min="<?php echo esc_attr( $today ); ?>" value="<?php echo esc_attr( $out ); ?>" required></label>
			<label>Adults <input type="number" name="adults" min="1" value="<?php echo esc_attr( $adults ); ?>"></label>
			<label>Children <input type="number" name="children" min="0" value="<?php echo esc_attr( $children ); ?>"></label>
			<button type="submit">Check availability</button>
		</form>
		<?php
		if ( ( $in || $out ) && ! $dated ) {
			echo '<p>Please choose a future check-in date and a later check-out date (90 nights at most).</p>';
		}
		$cards = array();
		foreach ( BPMS_Rooms::all() as $room ) {
			if ( ! $estate || BPMS_Estates::of( $room->ID ) === $estate ) {
				$cards[] = array( $room, $dated ? self::problem( $room->ID, $in, $out, $guests ) : '' );
			}
		}
		// Bookable rooms first.
		usort( $cards, function ( $a, $b ) {
			return strlen( $a[1] ) <=> strlen( $b[1] );
		} );
		$free = count( array_filter( $cards, function ( $c ) {
			return '' === $c[1];
		} ) );
		if ( $dated ) {
			echo '<p><b>' . (int) $free . ' of ' . count( $cards ) . ' available</b> for ' . esc_html( "{$in} to {$out}, {$guests} guest(s)" ) . '</p>';
		}
		echo $cards ? '<div class="bpms-rooms">' : '<p>No rooms are listed yet.</p>';
		foreach ( $cards as list( $room, $problem ) ) {
			$id     = $room->ID;
			$get    = function ( $key ) use ( $id ) {
				return get_post_meta( $id, '_bpms_' . $key, true );
			};
			$nights = $dated ? (int) round( ( strtotime( $out ) - strtotime( $in ) ) / DAY_IN_SECONDS ) : 0;
			$facts  = array_filter( array(
				BPMS_Estates::name( BPMS_Estates::of( $id ) ),
				$get( 'max_guests' ) ? $get( 'max_guests' ) . ' guests' : '',
				$get( 'bedrooms' ) ? $get( 'bedrooms' ) . ' bedroom(s)' : '',
				$get( 'bathrooms' ) ? $get( 'bathrooms' ) . ' bathroom(s)' : '',
				$get( 'beds' ),
			) );
			echo '<div class="bpms-room' . ( $problem ? ' bpms-off' : '' ) . '">';
			echo get_the_post_thumbnail( $id, 'medium_large' );
			echo '<h3>' . esc_html( $room->post_title ) . '</h3><p class="bpms-facts">' . esc_html( implode( ' · ', $facts ) ) . '</p>';
			if ( $get( 'amenities' ) ) {
				echo '<p class="bpms-chips"><span>' . implode( '</span><span>', array_map( 'esc_html', array_filter( array_map( 'trim', explode( ',', $get( 'amenities' ) ) ) ) ) ) . '</span></p>';
			}
			if ( $room->post_content ) {
				echo '<details><summary>About this place</summary>' . wp_kses_post( wpautop( $room->post_content ) ) . '</details>';
			}
			self::calendar( $id, $dated ? $in : $today );
			if ( ! $dated ) {
				if ( (float) $get( 'rate' ) > 0 ) {
					echo '<p><span class="bpms-price">' . wp_kses_post( BPMS_Core::money( (float) $get( 'rate' ) ) ) . '</span> per night</p>';
				}
				echo '<p>Choose your dates above to book.</p>';
			} elseif ( $problem ) {
				echo '<p class="bpms-reason">' . esc_html( $problem ) . '</p>';
				$next = self::next_dates( $id, $in, $out, $guests );
				if ( $next ) {
					$url = add_query_arg( array( 'check_in' => $next[0], 'check_out' => $next[1], 'adults' => $adults, 'children' => $children, 'estate' => $estate ) + ( $token ? array( 'bpms_q' => $token ) : array() ), get_permalink() );
					echo '<p><a href="' . esc_url( $url ) . '">Next available: ' . esc_html( $next[0] . ' to ' . $next[1] ) . '</a></p>';
				}
				if ( current_user_can( 'bpms_manage' ) && 0 === strpos( $problem, 'Not open' ) ) {
					echo '<p class="bpms-why">Staff: set maximum guests (setup step 3) and a base rate (step 5).</p>';
				}
			} else {
				$price = BPMS_Rooms::price( $id, $in, $out );
				$fee   = (float) $get( 'cleaning' );
				echo '<p><span class="bpms-price">' . wp_kses_post( BPMS_Core::money( $price + $fee ) ) . '</span> total<br><small>' . (int) $nights . ' night(s) ' . wp_kses_post( BPMS_Core::money( $price ) ) . ( $fee ? ' + cleaning ' . wp_kses_post( BPMS_Core::money( $fee ) ) : '' ) . '</small></p>';
				echo '<form method="post">';
				wp_nonce_field( 'bpms_book' );
				echo '<input type="hidden" name="bpms_page" value="' . esc_url( get_permalink() ) . '">';
				if ( $token ) {
					echo '<input type="hidden" name="bpms_q" value="' . esc_attr( $token ) . '">';
				}
				foreach ( array( 'check_in' => $in, 'check_out' => $out, 'guests' => $guests, 'children' => $children ) as $name => $value ) {
					printf( '<input type="hidden" name="%s" value="%s">', esc_attr( $name ), esc_attr( $value ) );
				}
				if ( self::plans( $nights ) ) {
					echo '<label>Rate <select name="plan"><option value="">Standard rate</option>';
					foreach ( self::plans( $nights ) as $i => $plan ) {
						echo '<option value="' . (int) $i . '">' . esc_html( $plan['name'] . ' (' . $plan['off'] . '% off) ' . $plan['terms'] ) . '</option>';
					}
					echo '</select></label>';
				}
				BPMS_Extras::fields( BPMS_Estates::of( $id ) );
				echo '<button type="submit" name="bpms_book" value="' . (int) $id . '">Reserve</button></form>';
			}
			echo '</div>';
		}
		echo $cards ? '</div>' : '';
		return ob_get_clean();
	}
}
