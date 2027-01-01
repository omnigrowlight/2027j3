<?php
defined( 'ABSPATH' ) || exit;

/** Installation, routing, money, email and logging. */
class BPMS_Core {
	const VERSION = '3.1.0';
	const ROUTES  = array( 'webhook', 'return', 'balance', 'cancel', 'invoice', 'ical' );

	public static function init() {
		// Uploading a new version does not run the activation hook.
		add_action( 'init', function () {
			if ( BPMS_Core::VERSION !== get_option( 'bpms_version' ) ) {
				BPMS_Core::install();
			}
		}, 5 );
		add_filter( 'cron_schedules', function ( $schedules ) {
			$schedules['bpms_5min'] = array( 'interval' => 300, 'display' => 'Every 5 minutes' );
			return $schedules;
		} );
		add_action( 'init', function () {
			if ( ! wp_next_scheduled( 'bpms_expire' ) ) {
				wp_schedule_event( time() + 300, 'bpms_5min', 'bpms_expire' );
			}
		} );
		add_action( 'wp_loaded', array( __CLASS__, 'route' ) );
	}

	public static function install() {
		BPMS_Bookings::install();
		BPMS_Order::install();
		foreach ( array( 'administrator', 'shop_manager' ) as $name ) {
			$role = get_role( $name );
			if ( $role ) {
				$role->add_cap( 'bpms_manage' );
				$role->add_cap( 'bpms_refund' );
			}
		}
		add_role( 'bpms_frontdesk', 'Front desk', array( 'read' => true, 'bpms_manage' => true ) );
		BPMS_Gateway::migrate_settings();
		update_option( 'bpms_version', self::VERSION );
	}

	public static function deactivate() {
		wp_clear_scheduled_hook( 'bpms_expire' );
		wp_clear_scheduled_hook( 'bpms_ical_sync' );
		wp_clear_scheduled_hook( 'bpms_zodomus_sync' );
	}

	public static function url( $route, $args = array() ) {
		return add_query_arg( array( 'bpms' => $route ) + $args, home_url( '/' ) );
	}

	/** Runs ?bpms=... requests. The old ?wc-api=bpms_... form keeps pasted calendar links working. */
	public static function route() {
		$route = isset( $_GET['bpms'] ) ? sanitize_key( $_GET['bpms'] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
		if ( ! $route && isset( $_GET['wc-api'] ) && 0 === strpos( sanitize_key( $_GET['wc-api'] ), 'bpms_' ) ) { // phpcs:ignore WordPress.Security.NonceVerification
			$route = substr( sanitize_key( $_GET['wc-api'] ), 5 ); // phpcs:ignore WordPress.Security.NonceVerification
			if ( class_exists( 'WooCommerce' ) && in_array( $route, array( 'webhook', 'return', 'balance' ), true ) ) {
				return;
			}
		}
		if ( ! in_array( $route, self::ROUTES, true ) ) {
			return;
		}
		nocache_headers();
		$handlers = array(
			'webhook' => array( 'BPMS_Gateway', 'webhook' ),
			'return'  => array( 'BPMS_Gateway', 'handle_return' ),
			'balance' => array( 'BPMS_Gateway', 'pay_balance' ),
			'cancel'  => array( 'BPMS_Stay', 'cancel_page' ),
			'invoice' => array( 'BPMS_Docs', 'invoice' ),
			'ical'    => array( 'BPMS_ICal', 'export' ),
		);
		call_user_func( $handlers[ $route ] );
		exit;
	}

	public static function money( $amount ) {
		return 'R' . number_format( (float) $amount, 2 );
	}

	public static function log( $message ) {
		error_log( 'Braham PMS: ' . $message ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions
	}

	public static function mail( $to, $subject, $html ) {
		$body = '<div style="font:15px sans-serif;max-width:600px"><h2>' . esc_html( $subject ) . '</h2>' . $html . '<p>' . esc_html( get_bloginfo( 'name' ) ) . '</p></div>';
		return $to && wp_mail( $to, $subject, $body, array( 'Content-Type: text/html; charset=UTF-8' ) );
	}

	/** Small standalone message page. $html must already be escaped. */
	public static function page( $title, $html ) {
		wp_die( $html, esc_html( $title ), array( 'response' => 200 ) ); // phpcs:ignore WordPress.Security.EscapeOutput
	}
}
