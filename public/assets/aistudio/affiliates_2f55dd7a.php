<?php
/** Referral links, the earnings page, and OneGate EFT payouts for approved pay runs. */
if (!defined('ABSPATH')) exit;

const OGSC_EARNERS = ['ogsc_stylist', 'ogsc_affiliate'];

add_action('init', function () {
    if (!get_role('ogsc_affiliate')) add_role('ogsc_affiliate', 'Affiliate', ['read' => true]);
    $ref = isset($_GET['ref']) ? absint($_GET['ref']) : 0;
    if ($ref && ogsc_is_earner($ref) && !headers_sent()) { // last link clicked wins, for 30 days
        setcookie('ogsc_ref', (string) $ref, time() + 30 * DAY_IN_SECONDS, COOKIEPATH ?: '/', COOKIE_DOMAIN, is_ssl(), true);
        $_COOKIE['ogsc_ref'] = $ref;
    }
});
function ogsc_is_earner($id) { $u = get_userdata($id); return $u && array_intersect(OGSC_EARNERS, $u->roles); }

add_action('woocommerce_checkout_create_order_line_item', function ($item) {
    $ref = absint($_COOKIE['ogsc_ref'] ?? 0);
    if (!$ref || $ref === get_current_user_id() || !ogsc_is_earner($ref)) return;
    $item->update_meta_data('_ogsc_stylist', $ref);
    $item->update_meta_data('_ogsc_ref', $ref);
});
add_filter('woocommerce_hidden_order_itemmeta', function ($k) { $k[] = '_ogsc_ref'; return $k; });

/** No commission for buying through your own link. */
function ogsc_self($order, $item, $earner) {
    if ((int) $item->get_meta('_ogsc_ref') !== $earner) return false;
    $u = get_userdata($earner);
    return (int) $order->get_customer_id() === $earner || ($u && strcasecmp($u->user_email, $order->get_billing_email()) === 0);
}

add_shortcode('ogsc_earnings', function () {
    global $wpdb;
    $me = get_current_user_id();
    if (!$me || !ogsc_is_earner($me)) return '<p>Log in with your stylist or affiliate account to see your links.</p>';
    $sum = $wpdb->get_row($wpdb->prepare("SELECT COALESCE(SUM(CASE WHEN paid_ref='' THEN amount END),0) due, COALESCE(SUM(CASE WHEN paid_ref<>'' THEN amount END),0) paid FROM " . ogsc_t('entries') . ' WHERE stylist_id=%d', $me));
    $link = function ($label, $url) {
        return '<p><strong>' . esc_html($label) . '</strong><br><input readonly style="width:100%" value="' . esc_attr($url) . '" onfocus="this.select()"><br><a href="' . esc_url('https://wa.me/?text=' . rawurlencode($label . ': ' . $url)) . '" target="_blank" rel="noopener">Share on WhatsApp</a></p>';
    };
    $html = '<p>Waiting to be paid: <strong>' . esc_html(ogsc_money($sum->due)) . '</strong>. Paid so far: <strong>' . esc_html(ogsc_money($sum->paid)) . '</strong>.</p>';
    $html .= $link('Our shop', add_query_arg('ref', $me, wc_get_page_permalink('shop')));
    foreach (wc_get_products(['limit' => 50, 'status' => 'publish']) as $p) {
        $url = $p->is_type('simple') ? add_query_arg(['add-to-cart' => $p->get_id(), 'ref' => $me], wc_get_checkout_url()) : add_query_arg('ref', $me, $p->get_permalink());
        $html .= $link($p->get_name(), $url);
    }
    return $html;
});

/* ---------- Payouts ---------- */
function ogsc_can_payout() { return function_exists('ogqr_setting') && ogqr_setting('payouts') && current_user_can(ogqr_platform_cap()); }
function ogsc_ref_prefix($run, $who) { return 'OGSC' . (int) $run . 'S' . (int) $who . 'T'; }

/** The latest payout made for this person in this run, or null. */
function ogsc_payout($run, $who) {
    global $wpdb;
    if (!function_exists('ogqr_table')) return null;
    return $wpdb->get_row($wpdb->prepare('SELECT * FROM ' . ogqr_table('payouts') . ' WHERE reference LIKE %s ORDER BY id DESC LIMIT 1', $wpdb->esc_like(ogsc_ref_prefix($run, $who)) . '%'));
}
/** True while a payout could still move money, so nobody pays twice. */
function ogsc_live($p) { return $p && !in_array($p->status, ['failed', 'rejected', 'discarded'], true); }

function ogsc_payout_draft($run, $who, array $in) {
    global $wpdb;
    if (!ogsc_can_payout()) return 'Payouts are off, or you may not create them.';
    $E = ogsc_t('entries');
    $total = (int) $wpdb->get_var($wpdb->prepare("SELECT SUM(amount) FROM $E WHERE run_id=%d AND stylist_id=%d AND paid_ref=''", $run, $who));
    $name = sanitize_text_field($in['holder'] ?? ''); $bank = $in['bank'] ?? ''; $type = $in['account_type'] ?? '';
    $number = preg_replace('/\s/', '', $in['account'] ?? '');
    if ($total <= 0 || $name === '' || !isset(OGQR_BANKS[$bank]) || !preg_match('/^\d{6,20}$/', $number) || !in_array($type, ['cheque', 'savings'], true)) return 'Check the account holder, bank and number.';
    if (!ogqr_lock()) return 'Another payment action is running. Try again in a minute.';
    if (ogsc_live(ogsc_payout($run, $who))) { ogqr_unlock(); return 'A payout already exists for this line.'; }
    $tries = (int) $wpdb->get_var($wpdb->prepare('SELECT COUNT(*) FROM ' . ogqr_table('payouts') . ' WHERE reference LIKE %s', $wpdb->esc_like(ogsc_ref_prefix($run, $who)) . '%'));
    $ok = $wpdb->insert(ogqr_table('payouts'), [
        'type' => 'eft', 'amount' => number_format($total / 100, 2, '.', ''), 'name' => mb_substr($name, 0, 100), 'account' => $bank . ' ****' . substr($number, -4),
        'details' => wp_json_encode(['bank' => $bank, 'account' => $number, 'account_type' => $type]), 'reference' => ogsc_ref_prefix($run, $who) . $tries,
        'status' => 'draft', 'remote_id' => '', 'link' => '', 'note' => '', 'created_by' => get_current_user_id(), 'sent_by' => 0, 'created' => time(), 'sent' => 0,
    ]);
    ogqr_unlock();
    return $ok ? 'Payout draft created. Send it under Pay by Bank QR > Payouts.' : 'The draft could not be saved.';
}

/** What to show under one unpaid line of an approved run. */
function ogsc_pay_line($run, $who) {
    global $wpdb;
    $p = ogsc_payout($run, $who);
    if ($p && $p->status === 'paid') {
        $wpdb->query($wpdb->prepare('UPDATE ' . ogsc_t('entries') . " SET paid_ref=%s WHERE run_id=%d AND stylist_id=%d AND paid_ref=''", $p->reference, $run, $who));
        echo '<p>Paid by OneGate, reference ' . esc_html($p->reference) . '</p>';
        return;
    }
    if (ogsc_live($p)) {
        echo '<p>OneGate payout ' . esc_html($p->reference . ': ' . $p->status) . '. See Pay by Bank QR &gt; Payouts.</p>';
        return;
    }
    if (ogsc_can_payout()) {
        ogsc_form('payout', ['run' => $run, 'stylist' => $who]);
        echo '<p><input name="holder" placeholder="Account holder" required> <select name="bank">';
        foreach (array_keys(OGQR_BANKS) as $b) echo '<option>' . esc_html($b) . '</option>';
        echo '</select> <input name="account" placeholder="Account number" autocomplete="off" required> <select name="account_type"><option value="cheque">Cheque</option><option value="savings">Savings</option></select> <button class="button button-primary">Create OneGate payout draft</button></p></form>';
    }
    ogsc_form('paid', ['run' => $run, 'stylist' => $who]);
    echo '<p><input name="ref" placeholder="Bank reference" required> <button class="button">Mark paid by hand</button></p></form>';
}
