<?php
defined( 'ABSPATH' ) || exit;

/** Seven-step setup wizard. */
class BPMS_Setup {
	const STEPS = array( 1 => 'Channels & Sync', 'Estates', 'Room Types', 'Physical Units', 'Rates', 'Services & Extras', 'Review' );
	const ROOM  = array(
		3 => array( '_bpms_max_guests' => 'Max guests', '_bpms_bedrooms' => 'Bedrooms', '_bpms_bathrooms' => 'Bathrooms', '_bpms_amenities' => 'Amenities, comma-separated', '_bpms_beds' => 'Beds', '_bpms_size' => 'Size m²' ),
		4 => array( '_bpms_unit_names' => 'Unit numbers, comma-separated (leave out out-of-service units)' ),
		5 => array( '_bpms_rate' => 'Base rate R', '_bpms_weekend_rate' => 'Fri/Sat rate R', '_bpms_min_stay' => 'Min nights', '_bpms_max_stay' => 'Max nights', '_bpms_notice' => 'Days of notice needed', '_bpms_cleaning' => 'Cleaning fee R per stay', '_bpms_seasons' => 'Seasons, one per line: 2026-12-15,2027-01-10,5200' ),
	);
	const PROPERTY = array( 'name' => 'Property name', 'type' => 'Property type', 'address' => 'Address', 'checkin' => 'Check-in time', 'checkout' => 'Check-out time', 'amenities' => 'Amenities', 'legal' => 'Registered business name (for invoices)', 'vat' => 'VAT number (leave blank if not VAT registered)' );

	public static function init() {
		add_action( 'admin_menu', function () {
			add_submenu_page( 'bpms', 'Setup', 'Setup wizard', 'bpms_manage', 'bpms-setup', array( __CLASS__, 'page' ) );
		} );
		add_action( 'admin_post_bpms_setup', array( __CLASS__, 'save' ) );
	}

	/** One labelled input. Types: text, number, or textarea (full width). */
	private static function field( $label, $name, $value, $type = 'text', $hint = '' ) {
		echo '<label' . ( 'textarea' === $type ? ' class="wide"' : '' ) . '>' . esc_html( $label );
		if ( 'textarea' === $type ) {
			printf( '<textarea name="%s" rows="3">%s</textarea>', esc_attr( $name ), esc_textarea( $value ) );
		} else {
			printf( '<input type="%s" name="%s" value="%s" %s>', esc_attr( $type ), esc_attr( $name ), esc_attr( $value ), 'number' === $type ? 'min="0" step="any"' : '' );
		}
		echo $hint ? '<small>' . esc_html( $hint ) . '</small></label>' : '</label>';
	}

	/** Editable table saved in the same "a | b | c" lines the rest of the plugin reads. */
	private static function rows( $name, $columns, $saved ) {
		$lines = array_values( array_filter( array_map( 'trim', explode( "\n", (string) $saved ) ) ) );
		echo '<div class="bpms-scroll"><table class="widefat bpms-rows"><thead><tr>';
		foreach ( $columns as $c ) {
			echo '<th>' . esc_html( $c[0] ) . '</th>';
		}
		echo '</tr></thead><tbody>';
		for ( $r = 0; $r < count( $lines ) + 1; $r++ ) {
			$values = array_map( 'trim', explode( '|', $lines[ $r ] ?? '' ) );
			echo '<tr>';
			foreach ( $columns as $i => $c ) {
				$field = "{$name}[{$r}][{$i}]";
				$value = $values[ $i ] ?? '';
				echo '<td>';
				if ( is_array( $c[1] ) ) {
					echo '<select name="' . esc_attr( $field ) . '">';
					foreach ( $c[1] as $k => $label ) {
						printf( '<option value="%s" %s>%s</option>', esc_attr( $k ), selected( strtolower( $value ), strtolower( $k ), false ), esc_html( $label ) );
					}
					echo '</select>';
				} else {
					printf( '<input type="%s" name="%s" value="%s" %s>', esc_attr( $c[1] ), esc_attr( $field ), esc_attr( $value ), 'number' === $c[1] ? 'min="0" step="any"' : '' );
				}
				echo '</td>';
			}
			echo '</tr>';
		}
		// The new row copies the last one with the next index and empty values.
		echo '</tbody></table></div><p><button type="button" class="button" onclick="var b=this.parentNode.previousElementSibling.querySelector(\'tbody\'),n=b.rows.length,r=b.rows[n-1].cloneNode(true);r.querySelectorAll(\'input,select\').forEach(function(f){f.name=f.name.replace(/\\[\\d+\\]/,\'[\'+n+\']\');if(f.tagName===\'INPUT\')f.value=\'\'});b.appendChild(r)">+ Add row</button> <span class="bpms-hint">To delete a row, clear its name.</span></p>';
	}

	private static function lines( $rows ) {
		$out = array();
		foreach ( (array) $rows as $row ) {
			$row = array_map( function ( $v ) {
				return str_replace( '|', '/', sanitize_text_field( $v ) );
			}, (array) $row );
			if ( '' !== ( $row[0] ?? '' ) ) {
				$out[] = implode( ' | ', $row );
			}
		}
		return implode( "\n", $out );
	}

	private static function area( $name, $value ) {
		printf( '<textarea name="%s" rows="3" style="width:100%%">%s</textarea>', esc_attr( $name ), esc_textarea( $value ) );
	}

	public static function page() {
		$step  = isset( $_GET['step'] ) ? min( 7, max( 1, absint( $_GET['step'] ) ) ) : 1;
		$rooms = BPMS_Rooms::all();
		echo '<div class="wrap"><h1>Property setup</h1><h2 class="nav-tab-wrapper">';
		foreach ( self::STEPS as $n => $label ) {
			printf( '<a class="nav-tab %s" href="%s">%d. %s</a>', $n === $step ? 'nav-tab-active' : '', esc_url( admin_url( "admin.php?page=bpms-setup&step={$n}" ) ), (int) $n, esc_html( $label ) );
		}
		echo '</h2>';
		if ( 1 === $step ) {
			BPMS_Channels::panel();
			echo '<p><a class="button" href="' . esc_url( admin_url( 'admin.php?page=bpms-setup&step=2' ) ) . '">Next step</a></p></div>';
			return;
		}
		if ( 7 === $step ) {
			echo '<p>' . count( BPMS_Estates::all() ) . ' estate(s)</p><ul>';
			foreach ( $rooms as $r ) {
				printf( '<li>%s: %d unit(s), from R%s, %d calendar feed(s)</li>', esc_html( BPMS_Estates::label( $r->ID ) ), (int) get_post_meta( $r->ID, '_bpms_units', true ), esc_html( get_post_meta( $r->ID, '_bpms_rate', true ) ), count( BPMS_ICal::urls( $r->ID ) ) );
			}
			echo '</ul><p>Add <code>[braham_booking]</code> to a page to go live.</p></div>';
			return;
		}
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="bpms_setup"><input type="hidden" name="step" value="' . (int) $step . '">';
		wp_nonce_field( 'bpms_setup' );
		if ( 2 === $step ) {
			foreach ( BPMS_Estates::all() as $e ) {
				echo '<h3>' . esc_html( $e->post_title ) . ' <a class="button button-small" href="' . esc_url( get_edit_post_link( $e->ID ) ) . '">Photos and description</a></h3>';
				BPMS_Estates::inputs( $e->ID );
			}
			echo '<p><input name="new_estate" placeholder="New estate name"></p>';
		} elseif ( 6 === $step ) {
			$estates = array( '' => 'All estates' );
			foreach ( BPMS_Estates::all() as $e ) {
				$estates[ $e->post_title ] = $e->post_title;
			}
			echo '<h3>Extras</h3><p class="bpms-hint">Max is the quantity a guest may choose, or bookings per hour for scheduled services.</p>';
			self::rows( 'services', array( array( 'Name', 'text' ), array( 'Price (R)', 'number' ), array( 'Charged', BPMS_Extras::BASES ), array( 'Max', 'number' ), array( 'Estate', $estates ) ), get_option( 'bpms_services', '' ) );
		} else {
			foreach ( $rooms as $r ) {
				echo '<h3>' . esc_html( BPMS_Estates::label( $r->ID ) ) . '</h3>';
				if ( 3 === $step ) {
					echo '<p>Estate ';
					BPMS_Estates::select( "estate_of[{$r->ID}]", BPMS_Estates::of( $r->ID ) );
					echo '</p>';
				}
				echo '<div class="bpms-fields">';
				foreach ( self::ROOM[ $step ] as $key => $label ) {
					$numbers = array( '_bpms_max_guests', '_bpms_size', '_bpms_rate', '_bpms_weekend_rate', '_bpms_min_stay', '_bpms_bedrooms', '_bpms_bathrooms', '_bpms_max_stay', '_bpms_notice', '_bpms_cleaning' );
					$type    = '_bpms_seasons' === $key ? 'textarea' : ( in_array( $key, $numbers, true ) ? 'number' : 'text' );
					self::field( $label, "room[{$r->ID}][{$key}]", get_post_meta( $r->ID, $key, true ), $type );
				}
				echo '</div>';
			}
			if ( 3 === $step ) {
				echo '<p><input name="new_room" placeholder="New room type name"> ';
				BPMS_Estates::select( 'new_room_estate', 0 );
				echo '</p>';
			} elseif ( ! $rooms ) {
				echo '<p>Add your room types in step 3 first.</p>';
			}
		}
		if ( 5 === $step ) {
			echo '<h3>Rate plans</h3><p class="bpms-hint">Free cancellation days: a number, "none" for non-refundable, or blank to decide yourself.</p>';
			self::rows( 'plans', array( array( 'Plan name', 'text' ), array( '% off', 'number' ), array( 'Min nights', 'number' ), array( 'Terms shown to guests', 'text' ), array( 'Free cancel days', 'text' ) ), get_option( 'bpms_plans', '' ) );
			echo '<h3>Payments, cancellation and guest emails</h3>';
			echo '<div class="bpms-fields">';
			self::field( 'Deposit %', 'policy[deposit]', BPMS_Stay::setting( 'deposit' ), 'number', '0 means full payment' );
			self::field( 'Balance due (days before check-in)', 'policy[due_days]', BPMS_Stay::setting( 'due_days' ), 'number' );
			self::field( 'Standard rate: free cancellation days', 'policy[cancel_days]', BPMS_Stay::setting( 'cancel_days' ), 'text', 'Number, none, or blank' );
			self::field( 'Review link', 'policy[review]', BPMS_Stay::setting( 'review' ), 'url' );
			self::field( 'Arrival directions', 'policy[directions]', BPMS_Stay::setting( 'directions' ), 'textarea' );
			echo '</div>';
			printf( '<p><label><input type="checkbox" name="policy[remind]" value="1" %s> Send pre-arrival, balance and thank-you emails</label></p>', checked( (bool) BPMS_Stay::setting( 'remind' ), true, false ) );
		}
		submit_button( 'Save and continue' );
		echo '</form></div>';
	}

	public static function save() {
		check_admin_referer( 'bpms_setup' );
		if ( ! current_user_can( 'bpms_manage' ) ) {
			wp_die( 'Not allowed.' );
		}
		$post = wp_unslash( $_POST );
		$step = absint( $post['step'] );
		if ( 5 === $step ) {
			update_option( 'bpms_plans', self::lines( $post['plans'] ?? array() ) );
			update_option( 'bpms_policy', array_map( 'sanitize_text_field', (array) ( $post['policy'] ?? array() ) ) );
		}
		if ( 2 === $step ) {
			foreach ( (array) ( $post['estate'] ?? array() ) as $id => $values ) {
				if ( 'bpms_estate' === get_post_type( $id ) ) {
					BPMS_Estates::save( $id, (array) $values );
				}
			}
			if ( ! empty( $post['new_estate'] ) ) {
				wp_insert_post( array( 'post_type' => 'bpms_estate', 'post_status' => 'publish', 'post_title' => sanitize_text_field( $post['new_estate'] ) ) );
				--$step;
			}
		} elseif ( 6 === $step ) {
			update_option( 'bpms_services', self::lines( $post['services'] ?? array() ) );
		}
		foreach ( (array) ( $post['room'] ?? array() ) as $id => $fields ) {
			if ( 'bpms_room' !== get_post_type( $id ) ) {
				continue;
			}
			foreach ( array_intersect_key( (array) $fields, self::ROOM[ $step ] ?? array() ) as $key => $value ) {
				update_post_meta( $id, $key, sanitize_textarea_field( $value ) );
				if ( '_bpms_unit_names' === $key && trim( $value ) ) {
					update_post_meta( $id, '_bpms_units', count( array_unique( array_filter( array_map( 'trim', explode( ',', $value ) ) ) ) ) );
				}
			}
		}
		foreach ( (array) ( $post['estate_of'] ?? array() ) as $id => $estate ) {
			if ( 'bpms_room' === get_post_type( $id ) ) {
				update_post_meta( $id, '_bpms_estate', absint( $estate ) );
			}
		}
		if ( ! empty( $post['new_room'] ) ) {
			$new = wp_insert_post( array( 'post_type' => 'bpms_room', 'post_status' => 'publish', 'post_title' => sanitize_text_field( $post['new_room'] ) ) );
			update_post_meta( $new, '_bpms_estate', absint( $post['new_room_estate'] ?? 0 ) );
			--$step; // Stay on step 3.
		}
		wp_safe_redirect( admin_url( 'admin.php?page=bpms-setup&step=' . min( 7, $step + 1 ) ) );
		exit;
	}
}
