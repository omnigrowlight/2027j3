<?php
defined( 'ABSPATH' ) || exit;

use Automattic\WooCommerce\Blocks\Payments\Integrations\AbstractPaymentMethodType;

final class BPMS_Blocks extends AbstractPaymentMethodType {
	protected $name = 'bpms_onegate';

	public function initialize() {
		$this->settings = get_option( 'woocommerce_bpms_onegate_settings', array() );
	}

	public function is_active() {
		$gateways = WC()->payment_gateways->payment_gateways();
		return isset( $gateways[ $this->name ] ) && $gateways[ $this->name ]->is_available();
	}

	public function get_payment_method_script_handles() {
		wp_register_script( 'bpms-blocks', BPMS_URL . 'assets/blocks.js', array( 'wc-blocks-registry', 'wc-settings', 'wp-element' ), '1.0.0', true );
		return array( 'bpms-blocks' );
	}

	public function get_payment_method_data() {
		return array(
			'title'       => $this->get_setting( 'title', 'Pay online' ),
			'description' => $this->get_setting( 'description' ),
		);
	}
}
