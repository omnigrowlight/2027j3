<?php
defined( 'ABSPATH' ) || exit;

/** Minimal OneGate / Callpay API v2 client. */
class BPMS_API {
	const BASE = 'https://payments.onegate.co.za';

	private $org_id;
	private $salt;

	public function __construct( $org_id, $salt ) {
		$this->org_id = trim( (string) $org_id );
		$this->salt   = trim( (string) $salt );
	}

	public function request( $method, $path, $body = null ) {
		if ( '' === $this->org_id || '' === $this->salt ) {
			return new WP_Error( 'bpms_config', 'OneGate Organisation ID and API salt are not set.' );
		}
		$time = (string) time();
		$args = array(
			'method'  => $method,
			'timeout' => 30,
			'headers' => array(
				'Auth-Token' => hash( 'sha256', $this->salt . '_' . $this->org_id . '_' . $time ),
				'Org-Id'     => $this->org_id,
				'Timestamp'  => $time,
			),
		);
		if ( null !== $body ) {
			$args['body'] = $body;
		}
		$response = wp_remote_request( self::BASE . $path, $args );
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$status = wp_remote_retrieve_response_code( $response );
		$data   = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( $status < 200 || $status >= 300 || ! is_array( $data ) ) {
			$message = is_array( $data ) && ! empty( $data['message'] ) ? $data['message'] : 'HTTP ' . $status;
			return new WP_Error( 'bpms_api', $message, array(
				'status' => $status,
				'code'   => is_array( $data ) && isset( $data['code'] ) ? (int) $data['code'] : 0,
			) );
		}
		return $data;
	}
}
