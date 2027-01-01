<?php
defined( 'ABSPATH' ) || exit;

/** Build an estate and room from a page on the owner's own website. */
class BPMS_Import {
	public static function init() {
		add_action( 'admin_menu', function () {
			add_submenu_page( 'bpms', 'Import', 'Import from website', 'bpms_manage', 'bpms-import', array( __CLASS__, 'page' ) );
		} );
		add_action( 'admin_post_bpms_import', array( __CLASS__, 'run' ) );
	}

	public static function page() {
		$key = 'bpms_import_' . get_current_user_id();
		echo '<div class="wrap"><h1>Import from your website</h1>';
		$log = get_transient( $key );
		if ( $log ) {
			delete_transient( $key );
			echo '<div class="card" style="max-width:100%">' . implode( '<br>', array_map( 'esc_html', (array) $log ) ) . '</div>';
		}
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="bpms_import">';
		wp_nonce_field( 'bpms_import' );
		echo '<div class="bpms-fields"><label class="wide">Property page addresses, one per line<textarea name="urls" rows="4" placeholder="https://www.example.co.za/our-villa/"></textarea></label></div>';
		echo '<p class="bpms-hint">Only import pages and photos you own. Check the result, then add rates.</p><button class="button button-primary">Import</button></form></div>';
	}

	public static function run() {
		check_admin_referer( 'bpms_import' );
		if ( ! current_user_can( 'bpms_manage' ) || ! current_user_can( 'upload_files' ) ) {
			wp_die( 'Not allowed.' );
		}
		$log  = array();
		$urls = array_filter( array_map( 'trim', explode( "\n", sanitize_textarea_field( wp_unslash( $_POST['urls'] ?? '' ) ) ) ) );
		foreach ( array_slice( $urls, 0, 5 ) as $url ) {
			set_time_limit( 300 );
			$log[] = self::import( esc_url_raw( $url ) );
		}
		set_transient( 'bpms_import_' . get_current_user_id(), $log, 300 );
		wp_safe_redirect( admin_url( 'admin.php?page=bpms-import' ) );
		exit;
	}

	/** Read title, text, photos and counts from the page. */
	public static function parse( $html, $url ) {
		$doc = new DOMDocument();
		libxml_use_internal_errors( true );
		$doc->loadHTML( '<?xml encoding="utf-8">' . $html );
		libxml_clear_errors();
		$x = new DOMXPath( $doc );
		foreach ( iterator_to_array( $x->query( '//script|//style|//nav|//header[not(ancestor::article)]|//footer|//aside|//form' ) ) as $node ) {
			if ( $node->parentNode ) {
				$node->parentNode->removeChild( $node );
			}
		}
		$root = null;
		foreach ( array( '//*[contains(@class,"entry-content")]', '//main', '//article', '//body' ) as $path ) {
			$root = $root ?: $x->query( $path )->item( 0 );
		}
		$title = trim( (string) $x->evaluate( 'string(//title)' ) );
		$title = trim( preg_split( '/\s+[|–—-]\s+Braham Lodge & Suites$/u', $title )[0] );
		$text  = array();
		foreach ( $root ? $x->query( './/p|.//li|.//h2|.//h3', $root ) : array() as $node ) {
			$line = trim( preg_replace( '/\s+/u', ' ', $node->textContent ) );
			if ( strlen( $line ) > 2 && ! preg_match( '/^(book now|contact us|share this)/i', $line ) ) {
				$text[ $line ] = 'li' === $node->nodeName ? '• ' . $line : $line;
			}
		}
		$photos = array();
		$host   = wp_parse_url( $url, PHP_URL_HOST );
		foreach ( $root ? $x->query( './/img', $root ) : array() as $img ) {
			$src = $img->getAttribute( 'data-src' ) ?: $img->getAttribute( 'src' );
			if ( wp_parse_url( $src, PHP_URL_HOST ) === $host && false !== strpos( $src, '/uploads/' ) && preg_match( '/\.(jpe?g|png|webp)$/i', $src ) && ! preg_match( '/logo|favicon|icon/i', basename( $src ) ) ) {
				$photos[ $src ] = $src;
			}
		}
		$all    = implode( ' ', $text );
		$words  = array_flip( array( 1 => 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve' ) );
		$number = function ( $pattern ) use ( $all, $words ) {
			if ( ! preg_match( '/\b(\d+|' . implode( '|', array_keys( $words ) ) . ')[ -](?:[a-z]+ ){0,2}?' . $pattern . '/i', $all, $m ) ) {
				return 0;
			}
			return (int) ( $words[ strtolower( $m[1] ) ] ?? $m[1] );
		};
		$guests = $number( 'guests' );
		if ( ! $guests && preg_match( '/sleeps (\d+)/i', $all, $m ) ) {
			$guests = (int) $m[1];
		}
		return array(
			'title'     => $title,
			'text'      => implode( "\n\n", $text ),
			'photos'    => array_slice( array_values( $photos ), 0, 12 ),
			'bedrooms'  => $number( 'bedrooms?' ),
			'bathrooms' => $number( 'bathrooms?' ),
			'guests'    => $guests,
		);
	}

	/** Find an earlier import of this page, or create the post. */
	private static function post( $type, $url, $data ) {
		$found = get_posts( array( 'post_type' => $type, 'post_status' => 'any', 'numberposts' => 1, 'meta_key' => '_bpms_source', 'meta_value' => $url ) );
		if ( $found ) {
			return array( $found[0]->ID, false );
		}
		$id = wp_insert_post( wp_slash( array( 'post_type' => $type, 'post_status' => 'publish', 'post_title' => sanitize_text_field( $data['title'] ), 'post_content' => sanitize_textarea_field( $data['text'] ) ) ) );
		update_post_meta( $id, '_bpms_source', $url );
		return array( $id, true );
	}

	public static function import( $url ) {
		if ( preg_match( '/(^|\.)airbnb\./i', (string) wp_parse_url( $url, PHP_URL_HOST ) ) ) {
			return "Skipped {$url}: Airbnb only shares listing data with its approved partners.";
		}
		$res = wp_safe_remote_get( $url, array( 'timeout' => 30 ) );
		if ( 200 !== wp_remote_retrieve_response_code( $res ) ) {
			return "Failed {$url}: the page could not be opened.";
		}
		$data = self::parse( wp_remote_retrieve_body( $res ), $url );
		if ( ! $data['title'] || ! $data['text'] ) {
			return "Failed {$url}: no property text was found.";
		}
		list( $estate )       = self::post( 'bpms_estate', $url, $data );
		list( $room, $is_new ) = self::post( 'bpms_room', $url, $data );
		// Existing rooms keep any edits made since the first import.
		if ( $is_new ) {
			update_post_meta( $room, '_bpms_estate', $estate );
			update_post_meta( $room, '_bpms_units', 1 );
			if ( $data['guests'] ) {
				update_post_meta( $room, '_bpms_max_guests', $data['guests'] );
			}
			update_post_meta( $room, '_bpms_beds', trim( ( $data['bedrooms'] ? $data['bedrooms'] . ' bedrooms ' : '' ) . ( $data['bathrooms'] ? $data['bathrooms'] . ' bathrooms' : '' ) ) );
		}
		$added = 0;
		if ( ! has_post_thumbnail( $room ) ) {
			require_once ABSPATH . 'wp-admin/includes/media.php';
			require_once ABSPATH . 'wp-admin/includes/file.php';
			require_once ABSPATH . 'wp-admin/includes/image.php';
			$gallery = '';
			foreach ( $data['photos'] as $photo ) {
				$image = media_sideload_image( $photo, $room, null, 'id' );
				if ( is_wp_error( $image ) ) {
					continue;
				}
				if ( ! $added++ ) {
					set_post_thumbnail( $room, $image );
					set_post_thumbnail( $estate, $image );
				} else {
					$gallery .= wp_get_attachment_image( $image, 'medium' );
				}
			}
			if ( $gallery ) {
				wp_update_post( wp_slash( array( 'ID' => $room, 'post_content' => get_post_field( 'post_content', $room ) . "\n\n<div class=\"bpms-gallery\">{$gallery}</div>" ) ) );
			}
		}
		$missing = array( 'nightly rate' );
		if ( ! get_post_meta( $room, '_bpms_max_guests', true ) ) {
			$missing[] = 'maximum guests';
		}
		return "Imported {$data['title']}: {$added} new photo(s). Still needed: " . implode( ', ', $missing ) . '.';
	}
}
