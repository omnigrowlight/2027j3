<?php
/**
 * Plugin Name: Braham PMS Booking
 * Description: Standalone room bookings and property management with OneGate (Callpay) payments. WooCommerce checkout is optional.
 * Version: 3.1.0
 * Requires at least: 6.2
 * Requires PHP: 7.4
 * Text Domain: braham-pms
 */

defined( 'ABSPATH' ) || exit;

define( 'BPMS_FILE', __FILE__ );
define( 'BPMS_DIR', plugin_dir_path( __FILE__ ) );
define( 'BPMS_URL', plugin_dir_url( __FILE__ ) );

foreach ( array( 'core', 'order', 'wc', 'bookings', 'api', 'gateway', 'rooms', 'frontend', 'checkout', 'admin', 'orders-admin', 'setup', 'ical', 'channels', 'zodomus', 'extras', 'stay', 'docs', 'estates', 'import' ) as $bpms_part ) {
	require_once BPMS_DIR . "includes/class-bpms-{$bpms_part}.php";
}

register_activation_hook( __FILE__, array( 'BPMS_Core', 'install' ) );
register_deactivation_hook( __FILE__, array( 'BPMS_Core', 'deactivate' ) );

add_action( 'plugins_loaded', function () {
	foreach ( array( 'Core', 'Bookings', 'Gateway', 'Rooms', 'Frontend', 'Checkout', 'Admin', 'Orders_Admin', 'Setup', 'ICal', 'Channels', 'Zodomus', 'Extras', 'Stay', 'Docs', 'Estates', 'Import', 'WC' ) as $class ) {
		call_user_func( array( 'BPMS_' . $class, 'init' ) );
	}
} );
