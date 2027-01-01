<?php
defined( 'ABSPATH' ) || exit;

/** One line of a booking order. */
class BPMS_Item {
	private $d;

	public function __construct( $data ) {
		$this->d = $data;
	}
	public function get_name() {
		return $this->d['name'];
	}
	public function get_total() {
		return (float) $this->d['total'];
	}
	public function get_meta( $key ) {
		return $this->d['meta'][ $key ] ?? '';
	}
	/** Meta that guests may see (keys without a leading underscore). */
	public function visible() {
		return array_filter( $this->d['meta'], function ( $key ) {
			return '_' !== substr( $key, 0, 1 );
		}, ARRAY_FILTER_USE_KEY );
	}
}

/** Booking orders in their own table. Replaces WooCommerce orders. */
class BPMS_Order {
	const FIRST_ID = 500000000;
	const STATUSES = array( 'pending' => 'Awaiting payment', 'on-hold' => 'Needs review', 'processing' => 'Confirmed', 'cancelled' => 'Cancelled', 'refunded' => 'Refunded' );

	private $row;
	private $data;
	private $meta_changes = array();
	private $new_notes    = array();
	private $changes      = array();

	private function __construct( $row ) {
		$this->row  = $row;
		$this->data = json_decode( $row['data'], true );
	}

	public static function table() {
		global $wpdb;
		return $wpdb->prefix . 'bpms_orders';
	}

	public static function install() {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$table = self::table();
		dbDelta( "CREATE TABLE {$table} (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			order_key varchar(64) NOT NULL,
			status varchar(20) NOT NULL DEFAULT 'pending',
			total decimal(12,2) NOT NULL DEFAULT 0,
			created bigint(20) unsigned NOT NULL DEFAULT 0,
			paid bigint(20) unsigned NOT NULL DEFAULT 0,
			expires bigint(20) unsigned NOT NULL DEFAULT 0,
			transaction_id varchar(64) NOT NULL DEFAULT '',
			data longtext NOT NULL,
			PRIMARY KEY  (id),
			KEY status (status, expires)
		) " . $wpdb->get_charset_collate() . ';' );
		// Numbered far above WooCommerce orders, because both kinds share the bookings table.
		if ( (int) $wpdb->get_var( "SELECT MAX(id) FROM {$table}" ) < self::FIRST_ID ) {
			$wpdb->query( "ALTER TABLE {$table} AUTO_INCREMENT = " . self::FIRST_ID ); // phpcs:ignore WordPress.DB.PreparedSQL
		}
	}

	public static function create( $billing, $items ) {
		global $wpdb;
		$wpdb->insert( self::table(), array(
			'order_key' => 'bpms_' . wp_generate_password( 24, false ),
			'total'     => round( array_sum( array_column( $items, 'total' ) ), 2 ),
			'created'   => time(),
			'expires'   => time() + BPMS_Bookings::HOLD_MINUTES * MINUTE_IN_SECONDS,
			'data'      => wp_json_encode( array( 'billing' => $billing, 'items' => $items, 'meta' => array(), 'notes' => array() ) ),
		) );
		return self::get( $wpdb->insert_id );
	}

	/** Always read from the database, so a locked section sees current values. */
	public static function get( $id ) {
		global $wpdb;
		$row = $id ? $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM ' . self::table() . ' WHERE id = %d', $id ), ARRAY_A ) : null;
		return $row ? new self( $row ) : null;
	}

	/** The order named in the URL, only if its secret key matches. */
	public static function from_request() {
		// phpcs:disable WordPress.Security.NonceVerification -- the order key authorises.
		$order = self::get( absint( $_GET['order_id'] ?? 0 ) );
		// OneGate appends its own query string to return addresses.
		$key = strtok( sanitize_text_field( wp_unslash( $_GET['key'] ?? '' ) ), '?' );
		// phpcs:enable
		return $order && hash_equals( $order->get_order_key(), (string) $key ) ? $order : null;
	}

	public function get_id() {
		return (int) $this->row['id'];
	}
	public function get_order_key() {
		return $this->row['order_key'];
	}
	public function get_total() {
		return (float) $this->row['total'];
	}
	public function get_status() {
		return $this->row['status'];
	}
	public function has_status( $status ) {
		return in_array( $this->row['status'], (array) $status, true );
	}
	public function is_paid() {
		return $this->has_status( array( 'processing', 'completed' ) );
	}
	public function get_transaction_id() {
		return $this->row['transaction_id'];
	}
	public function get_created() {
		return (int) $this->row['created'];
	}
	public function get_paid() {
		return (int) $this->row['paid'];
	}
	public function get_billing( $key ) {
		return $this->data['billing'][ $key ] ?? '';
	}
	public function get_billing_email() {
		return $this->get_billing( 'email' );
	}
	public function get_billing_phone() {
		return $this->get_billing( 'phone' );
	}
	public function get_name() {
		return trim( $this->get_billing( 'first_name' ) . ' ' . $this->get_billing( 'last_name' ) );
	}
	public function get_address_html() {
		return implode( '<br>', array_map( 'esc_html', array_filter( array( $this->get_name(), $this->get_billing_email(), $this->get_billing_phone() ) ) ) );
	}
	public function get_edit_order_url() {
		return admin_url( 'admin.php?page=bpms-orders&order=' . $this->get_id() );
	}
	/** Item IDs start at 1. */
	public function get_items() {
		$items = array();
		foreach ( $this->data['items'] as $i => $item ) {
			$items[ $i + 1 ] = new BPMS_Item( $item );
		}
		return $items;
	}
	public function get_meta( $key ) {
		return $this->data['meta'][ $key ] ?? '';
	}
	public function get_notes() {
		return $this->data['notes'];
	}
	public function get_method() {
		return $this->get_transaction_id() ? 'OneGate' : 'Manual';
	}
	public function get_vat() {
		return $this->get_total() * 15 / 115;
	}
	public function get_total_refunded() {
		return (float) array_sum( array_column( (array) $this->get_meta( '_bpms_txns' ), 'refunded' ) );
	}

	public function update_meta_data( $key, $value ) {
		$this->data['meta'][ $key ] = $value;
		$this->meta_changes[ $key ] = $value;
	}
	public function set_billing( $billing ) {
		$this->data['billing']  = $billing;
		$this->changes['billing'] = $billing;
	}
	public function add_order_note( $note ) {
		$entry                 = array( time(), $note );
		$this->data['notes'][] = $entry;
		$this->new_notes[]     = $entry;
		$this->save();
	}
	public function set_status( $status, $note = '' ) {
		if ( $note ) {
			$this->new_notes[] = array( time(), $note );
		}
		$this->row['status']     = $status;
		$this->changes['status'] = $status;
	}
	public function set_expires( $time ) {
		$this->changes['expires'] = $time;
	}
	public function update_status( $status, $note = '' ) {
		$this->set_status( $status, $note );
		$this->save();
	}
	public function payment_complete( $transaction_id ) {
		if ( $this->is_paid() ) {
			return;
		}
		$this->changes['paid']           = time();
		$this->changes['transaction_id'] = $transaction_id;
		$this->set_status( 'processing' );
		$this->save();
		do_action( 'bpms_order_paid', $this );
	}

	/** Writes only what this object changed, onto the newest copy of the row. */
	public function save() {
		global $wpdb;
		$lock = 'bpms_row_' . $wpdb->prefix . $this->get_id();
		$wpdb->get_var( $wpdb->prepare( 'SELECT GET_LOCK(%s, 10)', $lock ) );
		$fresh = self::get( $this->get_id() );
		$data  = $fresh->data;
		$old   = $fresh->row['status'];
		foreach ( $this->meta_changes as $key => $value ) {
			$data['meta'][ $key ] = $value;
		}
		$data['notes'] = array_merge( $data['notes'], $this->new_notes );
		if ( isset( $this->changes['billing'] ) ) {
			$data['billing'] = $this->changes['billing'];
		}
		$update = array_diff_key( $this->changes, array( 'billing' => 1 ) ) + array( 'data' => wp_json_encode( $data ) );
		$wpdb->update( self::table(), $update, array( 'id' => $this->get_id() ) );
		$wpdb->query( $wpdb->prepare( 'SELECT RELEASE_LOCK(%s)', $lock ) );

		$new                = self::get( $this->get_id() );
		$this->row          = $new->row;
		$this->data         = $new->data;
		$this->meta_changes = array();
		$this->new_notes    = array();
		$this->changes      = array();
		if ( $old !== $this->row['status'] ) {
			do_action( 'bpms_order_status_' . $this->row['status'], $this->get_id() );
		}
	}
}
