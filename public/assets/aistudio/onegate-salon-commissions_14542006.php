<?php
/**
 * Plugin Name: OneGate Salon Commissions
 * Description: Stylist commissions from completed WooCommerce orders, with approved pay runs and manual bank payments.
 * Version: 0.3.0
 * Requires at least: 6.5
 * Requires PHP: 7.4
 * Requires Plugins: woocommerce
 */
if (!defined('ABSPATH')) exit;
require_once __DIR__ . "/includes/clients.php";
require_once __DIR__ . "/includes/affiliates.php";

add_action('before_woocommerce_init', function () {
    if (class_exists('\Automattic\WooCommerce\Utilities\FeaturesUtil')) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables', __FILE__, true);
    }
});

function ogsc_t($n) { global $wpdb; return $wpdb->prefix . 'ogsc_' . $n; }

register_activation_hook(__FILE__, 'ogsc_install');
function ogsc_install() {
    global $wpdb;
    require_once ABSPATH . 'wp-admin/includes/upgrade.php';
    $c = $wpdb->get_charset_collate();
    dbDelta("CREATE TABLE " . ogsc_t('rules') . " (
        id bigint unsigned NOT NULL AUTO_INCREMENT,
        stylist_id bigint unsigned NOT NULL,
        product_id bigint unsigned NOT NULL DEFAULT 0,
        type varchar(10) NOT NULL,
        value bigint NOT NULL,
        start_date date NOT NULL,
        PRIMARY KEY  (id)
    ) $c;");
    dbDelta("CREATE TABLE " . ogsc_t('entries') . " (
        id bigint unsigned NOT NULL AUTO_INCREMENT,
        stylist_id bigint unsigned NOT NULL,
        order_id bigint unsigned NOT NULL DEFAULT 0,
        item_id bigint unsigned NOT NULL DEFAULT 0,
        type varchar(10) NOT NULL,
        value bigint NOT NULL DEFAULT 0,
        amount bigint NOT NULL,
        note varchar(190) NOT NULL DEFAULT '',
        run_id bigint unsigned NOT NULL DEFAULT 0,
        paid_ref varchar(100) NOT NULL DEFAULT '',
        created_by bigint unsigned NOT NULL DEFAULT 0,
        created_at datetime NOT NULL,
        PRIMARY KEY  (id),
        KEY item (order_id,item_id),
        KEY run (run_id,stylist_id)
    ) $c;");
    dbDelta("CREATE TABLE " . ogsc_t('runs') . " (
        id bigint unsigned NOT NULL AUTO_INCREMENT,
        status varchar(10) NOT NULL,
        created_by bigint unsigned NOT NULL,
        approved_by bigint unsigned NOT NULL DEFAULT 0,
        created_at datetime NOT NULL,
        PRIMARY KEY  (id)
    ) $c;");
    add_role('ogsc_stylist', 'Stylist', ['read' => true]);
}

/* ---------- Money and rules (all money is stored in cents) ---------- */
function ogsc_cents($s) { return (int) round(((float) str_replace([' ', ','], ['', '.'], (string) $s)) * 100); }
function ogsc_money($c) { return ($c < 0 ? '-' : '') . 'R' . number_format(abs($c) / 100, 2); }

function ogsc_rule($stylist, $product, $date) {
    global $wpdb;
    // A rule for this service beats a general rule; then the latest start date wins.
    return $wpdb->get_row($wpdb->prepare(
        'SELECT * FROM ' . ogsc_t('rules') . ' WHERE stylist_id=%d AND product_id IN (0,%d) AND start_date<=%s
         ORDER BY product_id DESC, start_date DESC, id DESC LIMIT 1', $stylist, $product, $date));
}

function ogsc_add_entry($stylist, $order, $item, $type, $value, $amount, $note) {
    global $wpdb;
    return $wpdb->insert(ogsc_t('entries'), [
        'stylist_id' => $stylist, 'order_id' => $order, 'item_id' => $item, 'type' => $type, 'value' => $value,
        'amount' => $amount, 'note' => mb_substr($note, 0, 190), 'created_by' => get_current_user_id(),
        'created_at' => current_time('mysql'),
    ]);
}

/**
 * Bring the ledger in line with an order. It only writes the difference between what is owed
 * and what is already recorded, so running it twice (a repeated callback) adds nothing.
 */
function ogsc_reconcile($order_id) {
    global $wpdb;
    $order = wc_get_order($order_id);
    if (!$order || $order->get_type() !== 'shop_order') return;
    $lock = $wpdb->prefix . 'ogsc_' . (int) $order_id;
    if (!$wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 10)', $lock))) {
        $order->add_order_note('Commission not calculated because the order was busy. Save the order again.');
        return;
    }
    $rows = $wpdb->get_results($wpdb->prepare('SELECT * FROM ' . ogsc_t('entries') . ' WHERE order_id=%d ORDER BY id', $order_id));
    $have = $first = [];
    foreach ($rows as $r) {
        $k = $r->item_id . ':' . $r->stylist_id;
        $have[$k] = ($have[$k] ?? 0) + $r->amount;
        $first[$k] = $first[$k] ?? $r;
    }
    $status = $order->get_status();
    $want = [];
    // A partial refund can leave an order on another status, so orders already in the ledger stay tracked.
    if (!in_array($status, ['refunded', 'cancelled', 'failed'], true) && ($status === 'completed' || $rows)) {
        $done = $order->get_date_completed();
        $date = $done ? $done->date('Y-m-d') : current_time('Y-m-d');
        foreach ($order->get_items() as $item_id => $item) {
            $stylist = (int) $item->get_meta('_ogsc_stylist');
            if (!$stylist || ogsc_self($order, $item, $stylist)) continue;
            $k = $item_id . ':' . $stylist;
            $rule = $first[$k] ?? ogsc_rule($stylist, $item->get_product_id(), $date); // keep the original rate
            if (!$rule) {
                $order->add_order_note('No pay rule for "' . $item->get_name() . '", so no commission was recorded.');
                continue;
            }
            // Line total is after discounts and excludes VAT.
            $total = (float) $item->get_total();
            $left = max(0, $total - (float) $order->get_total_refunded_for_item($item_id));
            $ratio = $total > 0 ? $left / $total : 0;
            $amount = $rule->type === 'percent'
                ? (int) round($left * 100 * $rule->value / 10000) // percent is stored x100
                : (int) round($rule->value * $item->get_quantity() * $ratio);
            $want[$k] = [$stylist, $item_id, $rule->type, (int) $rule->value, $amount];
        }
    }
    foreach ($want as $k => $w) {
        $diff = $w[4] - ($have[$k] ?? 0);
        if ($diff) ogsc_add_entry($w[0], $order_id, $w[1], $w[2], $w[3], $diff, isset($first[$k]) ? 'Adjustment after order change' : 'Commission');
    }
    foreach ($have as $k => $sum) {
        if (!isset($want[$k]) && $sum) {
            $f = $first[$k];
            ogsc_add_entry($f->stylist_id, $order_id, $f->item_id, $f->type, $f->value, -$sum, 'Reversal: refund, cancellation or stylist change');
        }
    }
    $wpdb->get_var($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock));
}
add_action('woocommerce_order_status_changed', 'ogsc_reconcile', 20);
add_action('woocommerce_order_refunded', 'ogsc_reconcile', 20);
add_action('woocommerce_refund_deleted', function ($refund_id, $order_id) { ogsc_reconcile($order_id); }, 20, 2);

/* ---------- Stylist picker on each order line ---------- */
function ogsc_stylists() { return get_users(['role__in' => OGSC_EARNERS, 'orderby' => 'display_name']); }
function ogsc_select($name, $selected, $empty) {
    echo '<select name="' . esc_attr($name) . '"><option value="0">' . esc_html($empty) . '</option>';
    foreach (ogsc_stylists() as $u) {
        echo '<option value="' . (int) $u->ID . '"' . selected($selected, $u->ID, false) . '>' . esc_html($u->display_name) . '</option>';
    }
    echo '</select>';
}
add_action('woocommerce_after_order_itemmeta', function ($item_id, $item) {
    if (!is_admin() || !($item instanceof WC_Order_Item_Product)) return;
    echo '<p>Stylist: ';
    ogsc_select("ogsc_stylist[$item_id]", (int) $item->get_meta('_ogsc_stylist'), 'None');
    echo '</p>';
}, 10, 2);
// Keep WooCommerce's own hidden meta fields from posting the old stylist back over the new one.
add_filter('woocommerce_hidden_order_itemmeta', function ($keys) { $keys[] = '_ogsc_stylist'; return $keys; });
add_action('woocommerce_saved_order_items', function ($order_id, $data) {
    if (!current_user_can('manage_woocommerce') || empty($data['ogsc_stylist'])) return;
    $order = wc_get_order($order_id);
    foreach ((array) $data['ogsc_stylist'] as $item_id => $stylist) {
        if ($order && $order->get_item((int) $item_id)) wc_update_order_item_meta((int) $item_id, '_ogsc_stylist', absint($stylist));
    }
}, 10, 2);
add_action('woocommerce_saved_order_items', 'ogsc_reconcile', 20);

/* ---------- Actions ---------- */
function ogsc_other_managers($user) {
    return get_users(['capability' => 'manage_woocommerce', 'exclude' => [$user], 'fields' => 'ID']);
}

/** Returns a message for the screen. */
function ogsc_do($do, array $p) {
    global $wpdb;
    $E = ogsc_t('entries'); $R = ogsc_t('runs'); $me = get_current_user_id();
    if ($do === 'rule') {
        $type = ($p['type'] ?? '') === 'fixed' ? 'fixed' : 'percent';
        $value = ogsc_cents($p['value'] ?? 0); // percent x100, or cents
        $date = $p['start_date'] ?? '';
        if (empty($p['stylist']) || $value <= 0 || ($type === 'percent' && $value > 10000) || !preg_match('/^\d{4}-\d\d-\d\d$/', $date)) return 'Check the stylist, value and start date.';
        $wpdb->insert(ogsc_t('rules'), ['stylist_id' => absint($p['stylist']), 'product_id' => absint($p['product'] ?? 0), 'type' => $type, 'value' => $value, 'start_date' => $date]);
        return 'Pay rule saved.';
    }
    if ($do === 'adjust') {
        $amount = ogsc_cents($p['amount'] ?? 0); $note = sanitize_text_field($p['note'] ?? '');
        if (empty($p['stylist']) || !$amount || $note === '') return 'Choose a stylist and enter an amount and reason.';
        ogsc_add_entry(absint($p['stylist']), 0, 0, 'manual', 0, $amount, $note);
        return 'Adjustment added. It will be in the next pay run you create.';
    }
    if ($do === 'create') {
        if ($wpdb->get_var("SELECT id FROM $R WHERE status='draft'")) return 'Approve or cancel the current draft first.';
        // A stylist who owes money is left out, so the balance carries forward.
        $ids = $wpdb->get_col("SELECT stylist_id FROM $E WHERE run_id=0 GROUP BY stylist_id HAVING SUM(amount)>0");
        if (!$ids) return 'Nothing to pay yet.';
        $wpdb->insert($R, ['status' => 'draft', 'created_by' => $me, 'created_at' => current_time('mysql')]);
        $in = implode(',', array_map('intval', $ids));
        $wpdb->query($wpdb->prepare("UPDATE $E SET run_id=%d WHERE run_id=0 AND stylist_id IN ($in)", $wpdb->insert_id));
        return 'Draft pay run created.';
    }
    $run = $wpdb->get_row($wpdb->prepare("SELECT * FROM $R WHERE id=%d", absint($p['run'] ?? 0)));
    if (!$run) return 'Pay run not found.';
    if ($do === 'cancel' && $run->status === 'draft') {
        $wpdb->update($E, ['run_id' => 0], ['run_id' => $run->id]);
        $wpdb->delete($R, ['id' => $run->id]);
        return 'Draft cancelled.';
    }
    if ($do === 'approve' && $run->status === 'draft') {
        if (ogsc_other_managers($me)) {
            if ((int) $run->created_by === $me) return 'Someone else must approve a pay run you created.';
        } elseif (!wp_check_password($p['password'] ?? '', wp_get_current_user()->user_pass, $me)) {
            return 'Enter your own password to approve.';
        }
        $late = $wpdb->get_var($wpdb->prepare(
            "SELECT COUNT(*) FROM $E WHERE run_id=0 AND amount<0 AND stylist_id IN (SELECT stylist_id FROM $E WHERE run_id=%d)", $run->id));
        if ($late) return 'A refund or deduction arrived after this draft. Cancel it and create a new one.';
        $wpdb->update($R, ['status' => 'approved', 'approved_by' => $me], ['id' => $run->id, 'status' => 'draft']);
        return 'Pay run approved and locked.';
    }
    if ($do === 'payout' && $run->status === 'approved') return ogsc_payout_draft((int) $run->id, absint($p['stylist'] ?? 0), $p);
    if ($do === 'paid' && $run->status === 'approved') {
        if (ogsc_live(ogsc_payout($run->id, absint($p['stylist'] ?? 0)))) return 'A OneGate payout exists for this line. Do not pay it twice.';
        $ref = sanitize_text_field($p['ref'] ?? '');
        if ($ref === '') return 'Enter the bank reference.';
        $n = $wpdb->query($wpdb->prepare("UPDATE $E SET paid_ref=%s WHERE run_id=%d AND stylist_id=%d AND paid_ref=''", $ref, $run->id, absint($p['stylist'] ?? 0)));
        return $n ? 'Marked as paid.' : 'That line was already paid.';
    }
    return 'That action is not allowed for this pay run.';
}
add_action('admin_post_ogsc', function () {
    if (!current_user_can('manage_woocommerce')) wp_die('Not allowed.', 403);
    check_admin_referer('ogsc');
    $p = wp_unslash($_POST);
    $msg = ogsc_do(sanitize_key($p['do'] ?? ''), $p);
    wp_safe_redirect(add_query_arg(['page' => 'ogsc', 'msg' => rawurlencode($msg)], admin_url('admin.php')));
    exit;
});

/* ---------- Admin screen ---------- */
add_action('admin_menu', function () {
    add_submenu_page('woocommerce', 'Pay & Commissions', 'Pay & Commissions', 'manage_woocommerce', 'ogsc', 'ogsc_page');
});
function ogsc_form($do, $hidden = []) {
    echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
    wp_nonce_field('ogsc');
    foreach (['action' => 'ogsc', 'do' => $do] + $hidden as $k => $v) echo '<input type="hidden" name="' . esc_attr($k) . '" value="' . esc_attr($v) . '">';
}
function ogsc_name($id) { $u = get_userdata($id); return $u ? $u->display_name : "Removed user #$id"; }
function ogsc_page() {
    global $wpdb;
    $E = ogsc_t('entries'); $R = ogsc_t('runs');
    echo '<div class="wrap"><h1>Pay &amp; Commissions</h1>';
    if (isset($_GET['msg'])) echo '<div class="notice notice-info"><p>' . esc_html(wp_unslash($_GET['msg'])) . '</p></div>';

    echo '<h2>Pay rules</h2><table class="widefat striped"><tr><th>Stylist</th><th>Service</th><th>Commission</th><th>From</th></tr>';
    foreach ($wpdb->get_results('SELECT * FROM ' . ogsc_t('rules') . ' ORDER BY id DESC') as $r) {
        echo '<tr><td>' . esc_html(ogsc_name($r->stylist_id)) . '</td><td>' . esc_html($r->product_id ? get_the_title($r->product_id) : 'All services') . '</td><td>'
            . esc_html($r->type === 'percent' ? ($r->value / 100) . '%' : ogsc_money($r->value) . ' each') . '</td><td>' . esc_html($r->start_date) . '</td></tr>';
    }
    echo '</table>';
    ogsc_form('rule');
    echo '<p>'; ogsc_select('stylist', 0, 'Choose stylist');
    echo ' <select name="product"><option value="0">All services</option>';
    foreach (wc_get_products(['limit' => -1, 'status' => 'publish']) as $pr) echo '<option value="' . (int) $pr->get_id() . '">' . esc_html($pr->get_name()) . '</option>';
    echo '</select> <select name="type"><option value="percent">Percent</option><option value="fixed">Fixed rand per service</option></select>
        <input name="value" placeholder="40" size="8" required> <input type="date" name="start_date" value="' . esc_attr(current_time('Y-m-d')) . '" required>
        <button class="button">Add rule</button></p></form>';

    echo '<h2>Tips and deductions</h2>';
    ogsc_form('adjust');
    echo '<p>'; ogsc_select('stylist', 0, 'Choose stylist');
    echo ' <input name="amount" placeholder="150 or -200" size="12" required> <input name="note" placeholder="Reason" required> <button class="button">Add</button></p></form>';

    echo '<h2>Not yet in a pay run</h2>';
    ogsc_table($wpdb->get_results("SELECT * FROM $E WHERE run_id=0 ORDER BY stylist_id,id"));
    ogsc_form('create');
    echo '<p><button class="button button-primary">Create draft pay run</button></p></form>';

    foreach ($wpdb->get_results("SELECT * FROM $R ORDER BY id DESC LIMIT 12") as $run) {
        echo '<h2>Pay run #' . (int) $run->id . ' (' . esc_html($run->status) . ')</h2>';
        ogsc_table($wpdb->get_results($wpdb->prepare("SELECT * FROM $E WHERE run_id=%d ORDER BY stylist_id,id", $run->id)));
        $totals = $wpdb->get_results($wpdb->prepare("SELECT stylist_id, SUM(amount) total, MAX(paid_ref) ref FROM $E WHERE run_id=%d GROUP BY stylist_id", $run->id));
        foreach ($totals as $t) {
            echo '<p><strong>' . esc_html(ogsc_name($t->stylist_id) . ': ' . ogsc_money($t->total)) . '</strong></p>';
            if ($t->ref !== '') echo '<p>Paid, reference ' . esc_html($t->ref) . '</p>';
            elseif ($run->status === 'approved') ogsc_pay_line((int) $run->id, (int) $t->stylist_id);
        }
        if ($run->status === 'draft') {
            ogsc_form('approve', ['run' => $run->id]);
            echo '<p>';
            if (!ogsc_other_managers(get_current_user_id())) echo '<input type="password" name="password" placeholder="Your password" required> ';
            echo '<button class="button button-primary">Approve and lock</button></p></form>';
            ogsc_form('cancel', ['run' => $run->id]);
            echo '<p><button class="button">Cancel draft</button></p></form>';
        }
    }
    echo '</div>';
}
function ogsc_table($rows) {
    echo '<table class="widefat striped"><tr><th>Stylist</th><th>Order</th><th>Detail</th><th>Amount</th></tr>';
    foreach ($rows as $r) {
        echo '<tr><td>' . esc_html(ogsc_name($r->stylist_id)) . '</td><td>' . ($r->order_id ? '#' . (int) $r->order_id : '') . '</td><td>'
            . esc_html($r->note) . '</td><td>' . esc_html(ogsc_money($r->amount)) . '</td></tr>';
    }
    if (!$rows) echo '<tr><td colspan="4">No entries.</td></tr>';
    echo '</table>';
}
