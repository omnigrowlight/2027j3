<?php
if (!defined('ABSPATH')) exit;

const OGSC_ORDER_LIMIT = 2000;

/** Match on email, or on phone digits when there is no email. */
function ogsc_client_key($email, $phone) {
    $email = strtolower(trim((string) $email));
    if ($email !== '') return md5($email);
    $digits = preg_replace('/^27(?=\d{9}$)/', '0', preg_replace('/\D/', '', (string) $phone));
    return $digits !== '' ? md5('p:' . $digits) : '';
}

/** Clients built live from customer accounts and recent orders. Nothing is copied or stored. */
function ogsc_clients() {
    $out = [];
    $blank = ['name' => '', 'email' => '', 'phone' => '', 'visits' => 0, 'spent' => 0, 'last' => '', 'orders' => []];
    foreach (get_users(['role' => 'customer']) as $u) {
        $phone = get_user_meta($u->ID, 'billing_phone', true);
        $key = ogsc_client_key($u->user_email, $phone);
        if ($key) $out[$key] = ['name' => $u->display_name, 'email' => $u->user_email, 'phone' => $phone] + $blank;
    }
    $orders = wc_get_orders(['type' => 'shop_order', 'limit' => OGSC_ORDER_LIMIT, 'orderby' => 'date', 'order' => 'DESC']);
    foreach ($orders as $o) {
        if ($o->get_status() === 'checkout-draft') continue;
        $key = ogsc_client_key($o->get_billing_email(), $o->get_billing_phone());
        if (!$key) continue; // walk-in with no email or phone
        $c = $out[$key] ?? $blank;
        $c['name'] = $c['name'] ?: trim($o->get_formatted_billing_full_name());
        $c['email'] = $c['email'] ?: $o->get_billing_email();
        $c['phone'] = $c['phone'] ?: $o->get_billing_phone();
        if ($o->get_status() === 'completed') {
            $c['visits']++;
            $c['spent'] += ogsc_cents($o->get_total()) - ogsc_cents($o->get_total_refunded());
            $date = $o->get_date_completed() ?: $o->get_date_created();
            $c['last'] = max($c['last'], $date ? $date->date('Y-m-d') : '');
        }
        $c['orders'][] = $o;
        $out[$key] = $c;
    }
    return $out;
}

add_action('admin_menu', function () {
    add_submenu_page('woocommerce', 'Salon Clients', 'Salon Clients', 'manage_woocommerce', 'ogsc-clients', 'ogsc_clients_page');
});

function ogsc_clients_page() {
    if (!current_user_can('manage_woocommerce')) return;
    $clients = ogsc_clients();
    $base = admin_url('admin.php?page=ogsc-clients');
    $id = isset($_GET['client']) ? sanitize_key($_GET['client']) : '';
    echo '<div class="wrap">';

    if (isset($clients[$id])) {
        $c = $clients[$id];
        echo '<p><a href="' . esc_url($base) . '">Back to all clients</a></p><h1>' . esc_html($c['name'] ?: 'Unnamed client') . '</h1>';
        echo '<p>' . esc_html(implode(', ', array_filter([$c['email'], $c['phone']]))) . '</p>';
        echo '<p><strong>' . (int) $c['visits'] . '</strong> completed visits, <strong>' . esc_html(ogsc_money($c['spent'])) . '</strong> spent'
            . ($c['last'] ? ', last visit ' . esc_html($c['last']) : '') . '</p>';
        echo '<h2>Visit and order history</h2><table class="widefat striped"><tr><th>Ordered</th><th>Order</th><th>Services</th><th>Status</th><th>Total</th></tr>';
        foreach ($c['orders'] as $o) {
            $services = [];
            foreach ($o->get_items() as $item) {
                $stylist = (int) $item->get_meta('_ogsc_stylist');
                $services[] = $item->get_name() . ($stylist ? ' with ' . ogsc_name($stylist) : '');
            }
            $date = $o->get_date_created();
            echo '<tr><td>' . esc_html($date ? $date->date('Y-m-d') : '') . '</td><td><a href="' . esc_url($o->get_edit_order_url()) . '">#' . (int) $o->get_id() . '</a></td><td>'
                . esc_html(implode('; ', $services)) . '</td><td>' . esc_html(wc_get_order_status_name($o->get_status())) . '</td><td>'
                . esc_html(ogsc_money(ogsc_cents($o->get_total()))) . '</td></tr>';
        }
        if (!$c['orders']) echo '<tr><td colspan="5">No orders yet.</td></tr>';
        echo '</table></div>';
        return;
    }

    $q = isset($_GET['q']) ? sanitize_text_field(wp_unslash($_GET['q'])) : '';
    echo '<h1>Salon Clients</h1><form method="get"><input type="hidden" name="page" value="ogsc-clients">
        <p><input type="search" name="q" value="' . esc_attr($q) . '" placeholder="Name, email or phone"> <button class="button">Search</button></p></form>';
    if ($q !== '') $clients = array_filter($clients, function ($c) use ($q) { return stripos($c['name'] . ' ' . $c['email'] . ' ' . $c['phone'], $q) !== false; });
    uasort($clients, function ($a, $b) { return strcmp($b['last'], $a['last']) ?: strcasecmp($a['name'], $b['name']); });
    echo '<p>Based on customer accounts and the latest ' . (int) OGSC_ORDER_LIMIT . ' orders.</p>';
    echo '<table class="widefat striped"><tr><th>Client</th><th>Contact</th><th>Visits</th><th>Spent</th><th>Last visit</th></tr>';
    foreach ($clients as $key => $c) {
        echo '<tr><td><a href="' . esc_url(add_query_arg('client', $key, $base)) . '">' . esc_html($c['name'] ?: 'Unnamed client') . '</a></td><td>'
            . esc_html($c['email'] ?: $c['phone']) . '</td><td>' . (int) $c['visits'] . '</td><td>' . esc_html(ogsc_money($c['spent'])) . '</td><td>' . esc_html($c['last']) . '</td></tr>';
    }
    if (!$clients) echo '<tr><td colspan="5">No clients found. They appear here from orders and customer accounts.</td></tr>';
    echo '</table></div>';
}
