<?php
/**
 * Plugin Name: OmniGrow Cleaning Bookings
 * Description: Online booking and price estimates for cleaning businesses. Shortcode: [cleaning_booking]
 * Version: 2.3.0
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) exit;

const OGC_SIZES = ['Bachelor', '1 bedroom', '2 bedrooms', '3 bedrooms', '4 bedrooms', '5+ bedrooms'];
const OGC_DAYS = [1 => 'Monday', 2 => 'Tuesday', 3 => 'Wednesday', 4 => 'Thursday', 5 => 'Friday', 6 => 'Saturday', 7 => 'Sunday'];
// Start times by weekday (1 = Monday), built from the availability settings.
function ogc_hours() {
    $o = ogc_opt();
    $times = [];
    $end = strtotime($o['end'] . ' UTC');
    $gap = max(30, (int) $o['gap']) * 60;
    // A booking must finish by closing time.
    for ($t = strtotime($o['start'] . ' UTC'); $t + $gap <= $end; $t += $gap) $times[] = gmdate('H:i', $t);
    return array_fill_keys(array_map('intval', (array) $o['work_days']), $times);
}
function ogc_closed($date) { return in_array($date, preg_split('/\\s+/', ogc_opt()['closed']), true); }

function ogc_opt() {
    return wp_parse_args(get_option('ogc_options2', []), [
        'services' => "Spring cleaning|500|650|850|1050|1300|-\nDeep cleaning|1200|1500|2000|2500|3000|-\nMove in|1200|1500|2000|2500|3000|-\nMove out|1200|1500|2000|2500|3000|-\nMonthly plan, 1 visit a week|-|1000|1200|1600|2000|2500\nMonthly plan, 2 visits a week|-|1800|2200|2800|3600|4500\nMonthly plan, 3 visits a week|-|2500|3000|3500|4500|5500",
        'extras'   => "Fridge cleaning|100\nOven cleaning|150\nInside cabinets|100\nWardrobes|100\nWall washing|200\nBed linen change|50",
        'windows'  => "External windows|120|220|320|420|520|-",
        'policy'   => "A 50% deposit secures your booking.\nCancel 48 hours ahead: full refund. 24 hours ahead: 30% deducted. Same day: deposit not refunded.\nPrices may change with the condition of the property. Heavily soiled homes may cost extra.",
        'payment'  => '',
        'checklist' => "Whole house: skirtings, ceilings, vents and fans, mirrors and lights, floors, walls, window coverings\nKitchen: cupboard fronts, bins, extractor hood, appliance surfaces\nBathrooms: shower and bath, toilet, basin, counters\nBedrooms: dust furniture, tidy cupboards and drawers\nLiving room: dust furniture, TV screen, couch surfaces",
        'email'    => get_option('admin_email'),
        'per_slot' => 2,
        'work_days' => [1, 2, 3, 4, 5],
        'start'    => '09:00',
        'end'      => '17:00',
        'gap'      => 120,
        'closed'   => '',
    ]);
}
function ogc_rows($key) {
    $rows = [];
    foreach (preg_split('/\r?\n/', ogc_opt()[$key]) as $line) {
        $p = array_map('trim', explode('|', $line));
        if ($p[0] !== '' && count($p) > 1) $rows[] = $p;
    }
    return $rows;
}

add_action('init', function () {
    $cap = 'manage_options';
    register_post_type('ogc_booking', [
        'labels' => ['name' => 'Cleaning bookings', 'singular_name' => 'Booking'],
        'public' => false, 'show_ui' => true, 'menu_icon' => 'dashicons-calendar-alt',
        'supports' => ['title', 'editor'], 'map_meta_cap' => false,
        'capabilities' => ['edit_post' => $cap, 'read_post' => $cap, 'delete_post' => $cap, 'edit_posts' => $cap,
            'edit_others_posts' => $cap, 'delete_posts' => $cap, 'publish_posts' => $cap,
            'read_private_posts' => $cap, 'create_posts' => 'do_not_allow'],
    ]);
});

add_shortcode('cleaning_booking', function ($atts = []) {
    $staff = !empty($atts['staff']) && current_user_can('ogc_book');
    $msg = ['ok' => 'Thank you. We have your request and will confirm it.', 'full' => 'That time is full. Please choose another.',
        'bad' => 'Please check your details and try again.', 'stock' => 'We do not have enough of one product. Please lower the quantity.', 'wait' => 'Too many requests. Please try again later.'];
    $state = isset($_GET['ogc']) ? sanitize_key($_GET['ogc']) : '';
    if ($staff) $msg['ok'] = 'Booking saved.';
    ob_start(); ?>
    <?php if (isset($msg[$state])) : ?><p role="status"><strong><?php echo esc_html($msg[$state]); ?></strong></p><?php endif; ?>
    <style>
    .ogc-form{max-width:40rem;margin:0 auto}
    .ogc-card{border:1px solid #d9dee5;border-radius:12px;padding:1.25rem;margin:0 0 1rem;background:#fff;color:#1d2733}
    .ogc-card h3{margin:0 0 1rem;font-size:1.15rem}
    .ogc-form p{margin:0 0 .9rem}
    .ogc-form input:not([type=checkbox]),.ogc-form select,.ogc-form textarea{width:100%;box-sizing:border-box;padding:.65rem;font-size:1rem;border:1px solid #b8c1cc;border-radius:8px;margin-top:.25rem}
    .ogc-form input[type=checkbox]{width:1.1rem;height:1.1rem;margin-right:.5rem;vertical-align:middle}
    .ogc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:0 1rem}
    .ogc-form fieldset{border:1px solid #d9dee5;border-radius:8px;margin:0 0 .9rem}
    .ogc-form details{margin:0 0 1rem}
    .ogc-sum{background:#eef6ff;border-color:#9cc4ee}
    .ogc-form button{width:100%;padding:.9rem;font-size:1.05rem;font-weight:700;border:0;border-radius:8px;background:#0a5c99;color:#fff;cursor:pointer}
    </style>
    <form class="ogc-form" method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
        <input type="hidden" name="action" value="ogc_book">
        <?php if ($staff) : ?><input type="hidden" name="staff" value="1">
        <p><label>Existing client (or type new details under step 4)<br><select class="ogc-client"><option value="">New client</option>
        <?php foreach (ogc_clients() as $c) echo '<option value="' . esc_attr(wp_json_encode([$c['name'], $c['phone'], $c['email'], $c['address']])) . '">' . esc_html($c['name'] . ' - ' . $c['phone']) . '</option>'; ?>
        </select></label></p><?php endif; ?>
        <?php if (!is_user_logged_in() && function_exists('wc_get_page_permalink')) : ?><p><a href="<?php echo esc_url(wc_get_page_permalink('myaccount')); ?>">Log in or register first</a> to track your bookings.</p><?php endif; ?>
        <details><summary><strong>See all prices</strong></summary>
        <?php foreach (array_merge(ogc_rows('services'), ogc_rows('windows')) as $row) : ?>
            <p><strong><?php echo esc_html($row[0]); ?></strong><br><?php foreach (OGC_SIZES as $i => $z) if (is_numeric($row[$i + 1] ?? null)) echo esc_html($z . ': R' . $row[$i + 1]) . '<br>'; ?></p>
        <?php endforeach; ?>
        </details>
        <?php wp_nonce_field('ogc_book'); ?>
        <section class="ogc-card"><h3>1. Your clean</h3>
        <div class="ogc-grid"><p><label>Service<br><select name="service">
        <?php foreach (ogc_rows('services') as $i => $s) : ?>
            <option value="<?php echo (int) $i; ?>" data-prices="<?php echo esc_attr(implode(',', array_slice($s, 1))); ?>"><?php $nums = array_filter(array_slice($s, 1), 'is_numeric'); echo esc_html($s[0] . ($nums ? ' (from R' . min($nums) . ')' : '')); ?></option>
        <?php endforeach; ?>
        </select></label></p>
        <p><label>Home size<br><select name="size"><?php foreach (OGC_SIZES as $i => $z) echo '<option value="' . (int) $i . '" data-name="' . esc_attr($z) . '">' . esc_html($z) . '</option>'; ?></select></label></p>
        </div></section>
        <section class="ogc-card"><h3>2. Extras</h3>
        <?php foreach (ogc_rows('extras') as $i => $e) : ?>
            <p><label><input type="checkbox" name="extras[]" value="<?php echo (int) $i; ?>" data-price="<?php echo (float) $e[1]; ?>"> <?php echo esc_html($e[0] . ' (R' . $e[1] . ')'); ?></label></p>
        <?php endforeach; ?>
        <?php $w = ogc_rows('windows')[0] ?? null; if ($w) : ?>
            <p><label><input type="checkbox" name="windows" value="1" data-windows="<?php echo esc_attr(implode(',', array_slice($w, 1))); ?>"> <?php echo esc_html($w[0]); ?> <span class="ogc-win"></span></label></p>
        <?php endif; ?>
        <p><label><input type="checkbox" name="supplies" value="1"> I will provide the cleaning supplies (10% off)</label></p>
        </section>
        <section class="ogc-card"><h3>3. When</h3>
        <fieldset class="ogc-days" hidden><legend>Choose your weekly day(s): <span class="ogc-need"></span></legend>
        <?php foreach (array_intersect_key(OGC_DAYS, ogc_hours()) as $i => $day) : ?>
            <label><input type="checkbox" name="days[]" value="<?php echo (int) $i; ?>"> <?php echo esc_html($day); ?></label><br>
        <?php endforeach; ?>
        </fieldset>
        <p><label>Date (monthly plans: start date)<br><input type="date" name="date" min="<?php echo esc_attr(wp_date('Y-m-d', $staff ? time() : time() + DAY_IN_SECONDS)); ?>" required></label></p>
        <p><strong class="ogc-full" role="status"></strong></p>
<p><label>Available times<br><select name="time"><?php foreach ((array) current(ogc_hours()) as $t) echo '<option>' . esc_html($t) . '</option>'; ?></select></label></p>
        </section>
        <?php $products = ogc_products(); if ($products) : ?>
        <section class="ogc-card"><details><summary><strong>Add cleaning products (optional)</strong></summary>
            <p>Paid in full today. We bring them on your first visit.</p>
            <?php foreach ($products as $pr) : $price = (float) wc_get_price_to_display($pr); ?>
                <p style="display:flex;gap:.75rem;align-items:center">
                    <?php echo wp_kses_post($pr->get_image([60, 60])); ?>
                    <span style="flex:1"><?php echo esc_html($pr->get_name()); ?><br><strong>R<?php echo esc_html(number_format($price, 2)); ?></strong></span>
                    <input type="number" style="width:5rem" min="0" max="20" value="0" name="qty[<?php echo (int) $pr->get_id(); ?>]" data-product="<?php echo esc_attr($price); ?>" aria-label="<?php echo esc_attr('Quantity of ' . $pr->get_name()); ?>">
                </p>
            <?php endforeach; ?>
        </details></section>
        <?php endif; ?>
        <section class="ogc-card"><h3>4. Your details</h3>
        <div class="ogc-grid"><p><label>Name<br><input name="client" maxlength="80" required></label></p>
        <p><label>Phone<br><input type="tel" name="phone" maxlength="20" required></label></p>
        <p><label>Email<br><input type="email" name="email" required></label></p>
        </div><p><label>Address<br><textarea name="address" maxlength="300" required></textarea></label></p>
        <p style="position:absolute;left:-9999px" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></p>
        <p><label><input type="checkbox" name="consent" value="1" required> <?php echo $staff ? 'The client agreed that their details may be used for this booking.' : 'I agree that my details may be used to arrange this booking.'; ?></label></p>
        <?php if ($staff) : ?><p><label>Deposit<br><select name="pay"><option value="link">Email a payment link (24 hours to pay)</option><option value="cash">Received in cash</option><option value="eft">Received by EFT</option></select></label></p><?php endif; ?>
        <p><label><input type="checkbox" name="marketing" value="1"> Send me offers and reminders (optional)</label></p>
        </section>
        <section class="ogc-card ogc-sum"><h3>Your total</h3>
        <p style="white-space:pre-line"><?php echo esc_html(ogc_opt()['policy']); ?></p>
        <p><strong>Estimate: R<span class="ogc-total">0</span></strong> <br>Deposit now (50%): R<span class="ogc-dep">0</span><br>Balance still to pay: R<span class="ogc-bal">0</span><br><span class="ogc-month"></span><br><strong class="ogc-now"></strong></p>
        <p><button type="submit"><?php echo $staff ? 'Save booking' : (function_exists('wc_create_order') ? 'Continue to pay deposit' : 'Request booking'); ?></button></p>
        </section>
    </form>
    <script>
    document.querySelectorAll('.ogc-form').forEach(function (f) {
        var pick = f.querySelector('.ogc-client');
        if (pick) pick.addEventListener('change', function () {
            var v = pick.value ? JSON.parse(pick.value) : ['', '', '', ''];
            ['client', 'phone', 'email', 'address'].forEach(function (n, i) { f.elements[n].value = v[i]; });
        });
        var hours = <?php echo wp_json_encode((object) ogc_hours()); ?>;
        var open = {}, url = <?php echo wp_json_encode(admin_url('admin-ajax.php')); ?>;
        function perWeek() { var m = f.service.selectedOptions[0].text.match(/(\d+) visits? a week/i); return m ? +m[1] : 0; }
        function picked() { return perWeek() ? Array.from(f.querySelectorAll('[name="days[]"]:checked'), function (e) { return +e.value; }) : []; }
        function key() { return f.date.value + '|' + picked().join(','); }
        function load() {
            var date = f.date.value, k = key();
            if (!date || (perWeek() && picked().length !== perWeek())) return;
            fetch(url + '?action=ogc_slots&date=' + date + '&days=' + picked().join(','), { cache: 'no-store' })
                .then(function (r) { return r.json(); })
                .then(function (j) { if (j.success) { open[k] = j.data; calc(); } })
                .catch(function () {});
        }
        f.addEventListener('change', load);
        function limit() {
            // Only offer sizes that have a price for this service.
            var p = f.service.selectedOptions[0].dataset.prices.split(',');
            Array.from(f.size.options).forEach(function (o, i) { o.disabled = o.hidden = isNaN(parseFloat(p[i])); });
            if (f.size.selectedOptions[0].disabled) f.size.value = p.findIndex(function (x) { return !isNaN(parseFloat(x)); });
            Array.from(f.size.options).forEach(function (o, i) { o.textContent = o.dataset.name + (isNaN(parseFloat(p[i])) ? '' : ' - R' + p[i] + (perWeek() ? ' per month (' + perWeek() * 4 + ' visits, R' + Math.round(p[i] / (perWeek() * 4)) + ' each)' : '')); });
            var n = perWeek(), boxes = f.querySelectorAll('[name="days[]"]');
            f.querySelector('.ogc-days').hidden = !n;
            f.querySelector('.ogc-need').textContent = n;
            f.querySelector('.ogc-month').textContent = n ? 'Monthly price: ' + n * 4 + ' visits over 4 weeks.' : '';
            boxes.forEach(function (e) { e.disabled = !!n && !e.checked && picked().length >= n; });
            if (boxes[0]) boxes[0].setCustomValidity(n && picked().length !== n ? 'Choose ' + n + ' day(s) a week.' : '');
            var w = f.windows;
            if (w) { var wp = w.dataset.windows.split(',')[+f.size.value]; f.querySelector('.ogc-win').textContent = isNaN(parseFloat(wp)) ? '(not offered for this size)' : '(R' + wp + ')'; }
            if (w) { w.disabled = isNaN(parseFloat(w.dataset.windows.split(',')[+f.size.value])); if (w.disabled) w.checked = false; }
            // Only offer start times for the chosen weekday.
            var day = f.date.value ? new Date(f.date.value + 'T12:00').getDay() || 7 : +Object.keys(hours)[0];
            var chosen = picked(), base = hours[day] || [];
            if (n) base = hours[chosen[0] || Object.keys(hours)[0]] || [];
            var times = open[key()] || base, old = f.time.value;
            // Site time, not the visitor's clock. Monthly plans are filtered by the server.
            var now = <?php echo wp_json_encode(wp_date('Y-m-d H:i')); ?>;
            if (!n && f.date.value) times = times.filter(function (t) { return f.date.value + ' ' + t > now; });
            f.time.innerHTML = '';
            times.forEach(function (t) { f.time.add(new Option(t, t, false, t === old)); });
            f.date.setCustomValidity(times.length ? '' : (n || hours[day] ? 'No times are left on this date. Please choose another.' : 'We are closed on that day. Please choose another.'));
            f.querySelector('.ogc-full').textContent = f.date.value && !times.length ? f.date.validationMessage : '';
        }
        function calc() {
            limit();
            var z = +f.size.value, t = parseFloat(f.service.selectedOptions[0].dataset.prices.split(',')[z]), w = f.windows;
            f.querySelectorAll('[data-price]:checked').forEach(function (e) { t += +e.dataset.price; });
            if (w && w.checked) t += parseFloat(w.dataset.windows.split(',')[z]);
            if (f.supplies.checked) t *= 0.9;
            f.querySelector('.ogc-total').textContent = isNaN(t) ? ' on request' : t.toFixed(2);
            var goods = 0;
            f.querySelectorAll('[data-product]').forEach(function (e) { goods += e.dataset.product * Math.max(0, Math.floor(e.value || 0)); });
            f.querySelector('.ogc-now').textContent = goods && !isNaN(t) ? 'Products: R' + goods.toFixed(2) + '. Pay today: R' + (Math.round(t * 50) / 100 + goods).toFixed(2) : '';
            f.querySelector('.ogc-bal').textContent = isNaN(t) ? ' on request' : (t - Math.round(t * 50) / 100).toFixed(2);
            f.querySelector('.ogc-dep').textContent = isNaN(t) ? ' on request' : (t / 2).toFixed(2);
        }
        f.addEventListener('input', calc); f.addEventListener('change', calc);
        // Keep the customer's answers in this tab in case the server sends them back.
        var store = 'ogcForm', skip = ['action', '_wpnonce', '_wp_http_referer', 'website'];
        f.addEventListener('submit', function () {
            var data = Array.from(new FormData(f)).filter(function (p) { return skip.indexOf(p[0]) < 0; });
            try { sessionStorage.setItem(store, JSON.stringify(data)); } catch (e) {}
        });
        var saved = null;
        try {
            if (/[?&]ogc=(full|bad|stock|wait)/.test(location.search)) saved = JSON.parse(sessionStorage.getItem(store));
            else sessionStorage.removeItem(store);
        } catch (e) {}
        if (saved) {
            Array.from(f.elements).forEach(function (el) {
                if (!el.name || skip.indexOf(el.name) >= 0) return;
                var mine = saved.filter(function (p) { return p[0] === el.name; });
                if (el.type === 'checkbox') el.checked = mine.some(function (p) { return p[1] === el.value; });
                else if (mine.length) el.value = mine[0][1];
            });
        }
        calc();
        if (saved) {
            var t = saved.filter(function (p) { return p[0] === 'time'; })[0];
            if (t && Array.from(f.time.options).some(function (o) { return o.value === t[1]; })) f.time.value = t[1];
            load();
        }
    });
    </script>
    <?php return ob_get_clean();
});

function ogc_back($state) {
    wp_safe_redirect(add_query_arg('ogc', $state, wp_get_referer() ?: home_url('/')));
    exit;
}
function ogc_field($k) {
    return isset($_POST[$k]) && is_string($_POST[$k]) ? sanitize_text_field(wp_unslash($_POST[$k])) : '';
}
// Monthly plans are 4 weeks of visits: 4, 8 or 12.
function ogc_per_week($name) { return preg_match('/(\d+) visits? a week/i', $name, $m) ? min(5, (int) $m[1]) : 0; }
function ogc_visit_dates($start, $days) {
    $out = [];
    $d = new DateTime($start);
    // Four visits per chosen day. A closed date moves that visit later.
    for ($i = 0; $i < 120 && count($out) < 4 * count($days); $i++, $d->modify('+1 day')) {
        if (in_array((int) $d->format('N'), $days, true) && !ogc_closed($d->format('Y-m-d'))) $out[] = $d->format('Y-m-d');
    }
    return $out;
}
function ogc_days($raw) { return array_values(array_intersect(array_keys(ogc_hours()), array_map('intval', (array) $raw))); }
function ogc_times_for($dates) {
    $times = null;
    foreach ($dates as $date) {
        $free = array_filter(ogc_closed($date) ? [] : (ogc_hours()[(int) (new DateTime($date))->format('N')] ?? []), function ($t) use ($date) { return "$date $t" > wp_date('Y-m-d H:i') && !ogc_is_full("$date $t"); });
        $times = $times === null ? $free : array_intersect($times, $free);
    }
    return array_values($times ?? []);
}
// In-stock simple products from WooCommerce, optionally limited to one category.
function ogc_products() {
    if (!function_exists('wc_get_products')) return [];
    $args = ['status' => 'publish', 'type' => 'simple', 'stock_status' => 'instock', 'visibility' => 'visible', 'limit' => 50, 'orderby' => 'title', 'order' => 'ASC'];
    $cat = trim(ogc_opt()['category'] ?? '');
    if ($cat !== '') $args['category'] = [$cat];
    return array_filter(wc_get_products($args), function ($p) { return $p->get_price() !== '' && $p->is_purchasable(); });
}
function ogc_is_full($slot) {
    $same = get_posts(['post_type' => 'ogc_booking', 'post_status' => ['private', 'publish'], 'fields' => 'ids',
        'numberposts' => -1, 'meta_key' => '_ogc_slot', 'meta_value' => $slot]);
    return count(array_filter($same, 'ogc_holds_slot')) >= (int) ogc_opt()['per_slot'];
}
// The form asks which times are still open on a date. Only times are returned.
function ogc_slots() {
    $date = isset($_GET['date']) ? sanitize_text_field(wp_unslash($_GET['date'])) : '';
    $d = DateTime::createFromFormat('Y-m-d', $date);
    if (!$d || $d->format('Y-m-d') !== $date) wp_send_json_error();
    $days = ogc_days(explode(',', isset($_GET['days']) ? sanitize_text_field(wp_unslash($_GET['days'])) : ''));
    wp_send_json_success(ogc_times_for($days ? ogc_visit_dates($date, $days) : [$date]));
}
add_action('wp_ajax_ogc_slots', 'ogc_slots');
add_action('wp_ajax_nopriv_ogc_slots', 'ogc_slots');
function ogc_book() {
    check_admin_referer('ogc_book');
    if (ogc_field('website') !== '') ogc_back('ok'); // spam trap
    $key = 'ogc_' . md5($_SERVER['REMOTE_ADDR'] ?? '');
    $hits = (int) get_transient($key);
    $staff = ogc_field('staff') === '1' && current_user_can('ogc_book');
    $pay = $staff && in_array(ogc_field('pay'), ['cash', 'eft'], true) ? ogc_field('pay') : 'link';
    if (!$staff && $hits >= 5) ogc_back('wait');

    $services = ogc_rows('services');
    $s = $services[(int) ogc_field('service')] ?? null;
    $size = absint(ogc_field('size'));
    $date = ogc_field('date');
    $time = ogc_field('time');
    $name = ogc_field('client');
    $phone = ogc_field('phone');
    $email = sanitize_email(ogc_field('email'));
    $address = ogc_field('address');
    $d = DateTime::createFromFormat('Y-m-d', $date);
    if (!$s || !$d || $d->format('Y-m-d') !== $date || ($staff ? $date < wp_date('Y-m-d') : $date <= wp_date('Y-m-d'))
        || ($date === wp_date('Y-m-d') && $time <= wp_date('H:i'))
        || !is_numeric($s[$size + 1] ?? null)
        || !$name || !$phone || !is_email($email) || !$address || ogc_field('consent') !== '1') ogc_back('bad');

    $n = ogc_per_week($s[0]);
    $days = ogc_days($_POST['days'] ?? []);
    if ($n && count($days) !== $n) ogc_back('bad');
    $visits = $n ? ogc_visit_dates($date, $days) : [$date];
    // One booking at a time from the availability check until the slots are saved.
    global $wpdb;
    $lock = $wpdb->prefix . 'ogc_book';
    if ((string) $wpdb->get_var($wpdb->prepare('SELECT GET_LOCK(%s, 10)', $lock)) !== '1') ogc_back('wait');
    $unlock = function () use ($wpdb, $lock) { $wpdb->query($wpdb->prepare('SELECT RELEASE_LOCK(%s)', $lock)); };
    register_shutdown_function($unlock); // also covers the early exits below
    foreach ($visits as $v) {
        if (ogc_closed($v) || !in_array($time, ogc_hours()[(int) (new DateTime($v))->format('N')] ?? [], true)) ogc_back('bad');
        if (ogc_is_full("$v $time")) ogc_back('full');
    }
    $date = $visits[0];

    $total = (float) $s[$size + 1];
    $chosen = [];
    $extras = ogc_rows('extras');
    foreach (array_unique(array_map('absint', (array) ($_POST['extras'] ?? []))) as $i) {
        if (isset($extras[$i])) { $total += (float) $extras[$i][1]; $chosen[] = $extras[$i][0]; }
    }
    if (ogc_field('windows') === '1') {
        $w = ogc_rows('windows')[0] ?? [];
        if (!is_numeric($w[$size + 1] ?? null)) ogc_back('bad');
        $total += (float) $w[$size + 1];
        $chosen[] = $w[0];
    }
    $own = ogc_field('supplies') === '1';
    if ($own) $total *= 0.9;
    $o = ogc_opt();
    $lines = [];
    $goods = 0;
    $qty = isset($_POST['qty']) && is_array($_POST['qty']) ? $_POST['qty'] : [];
    foreach (ogc_products() as $pr) {
        $q = isset($qty[$pr->get_id()]) ? min(20, absint($qty[$pr->get_id()])) : 0;
        if (!$q) continue;
        if (!$pr->has_enough_stock($q)) ogc_back('stock');
        $amount = round((float) wc_get_price_to_display($pr) * $q, 2);
        $lines[] = [$pr, $q, $amount];
        $goods += $amount;
    }
    $body = "Service: {$s[0]}\nHome size: " . OGC_SIZES[$size] . "\nWhen: $date $time\nExtras: " . (implode(', ', $chosen) ?: 'none')
        . "\nOwn supplies: " . ($own ? 'yes (10% off)' : 'no') . "\nEstimate: R" . number_format($total, 2) . "\nDeposit (50%): R" . number_format(round($total / 2, 2), 2) . "\nBalance still to pay: R" . number_format($total - round($total / 2, 2), 2)
        . "\nName: $name\nPhone: $phone\nEmail: $email\nAddress: $address";
    if ($n) $body .= "\nPrice is per month. " . count($visits) . " visits at $time: " . implode(', ', $visits);
    if ($lines) {
        $body .= "\n\nProducts (paid in full with the deposit):";
        foreach ($lines as $l) $body .= "\n" . $l[1] . " x " . $l[0]->get_name() . " - R" . number_format($l[2], 2);
        $body .= "\nPay today: R" . number_format(round($total / 2, 2) + $goods, 2) . "\n";
    }
    if ($staff) $body .= "\nBooked by: " . wp_get_current_user()->display_name . "\nDeposit: " . ['link' => 'payment link sent', 'cash' => 'received in cash', 'eft' => 'received by EFT'][$pay];
    if ($s[0] === 'Spring cleaning') $body .= "\n\nChecklist:\n" . $o['checklist'];
    $id = wp_insert_post(['post_type' => 'ogc_booking', 'post_status' => 'private',
        'post_title' => "$date $time - $name", 'post_content' => $body]);
    if (!$id || is_wp_error($id)) ogc_back('bad');
    update_post_meta($id, '_ogc_client', ['name' => $name, 'phone' => $phone, 'email' => $email, 'address' => $address,
        'value' => round($total + $goods, 2), 'marketing' => ogc_field('marketing') === '1']);
    foreach ($visits as $v) add_post_meta($id, '_ogc_slot', "$v $time");
    $unlock();
    if (!$staff) set_transient($key, $hits + 1, HOUR_IN_SECONDS);
    $order = function_exists('wc_create_order') ? ogc_order($id, round($total / 2, 2), round($total, 2), $s[0], "$date $time", $name, $email, $phone, $address, $lines, $staff) : null;
    wp_mail(ogc_opt()['email'], 'New cleaning booking', $body);
    if ($staff && $pay !== 'link') {
        if ($order) {
            $order->set_payment_method_title($pay === 'cash' ? 'Cash' : 'EFT');
            $order->update_status('processing', 'Deposit recorded by ' . wp_get_current_user()->display_name . '.');
        }
        wp_mail($email, 'Your cleaning booking is confirmed', "We have received your deposit.\n\n$body\n\n{$o['policy']}");
        ogc_back('ok');
    }
    if ($order) {
        $url = $order->get_checkout_payment_url();
        wp_mail($email, 'Pay your booking deposit', "Your booking is not confirmed until the deposit is paid. Pay within " . ($staff ? 24 : 2) . " hours here:\n$url\n\n$body\n\n{$o['policy']}");
        if ($staff) ogc_back('ok');
        wp_safe_redirect($url);
        exit;
    }
    wp_mail($email, 'We received your booking request', "This is not yet confirmed. Pay the deposit to secure it, using your name as reference.\n\n$body\n\n" . ($o['payment'] ?: 'We will send you our payment details.') . "\n\n{$o['policy']}");
    ogc_back('ok');
}
// WooCommerce: one order per booking, for the 50% deposit
function ogc_order($booking, $deposit, $total, $service, $slot, $name, $email, $phone, $address, $lines = [], $staff = false) {
    // Never put a client's order on a staff member's own account.
    $user = $staff ? get_user_by('email', $email) : null;
    $customer = $staff ? ($user ? $user->ID : 0) : (current_user_can('ogc_book') ? 0 : get_current_user_id());
    $order = wc_create_order(['customer_id' => $customer]);
    if (is_wp_error($order)) return null;
    $item = new WC_Order_Item_Product();
    $item->set_name("50% deposit: $service, $slot");
    $item->set_quantity(1);
    $item->set_subtotal($deposit);
    $item->set_total($deposit);
    $item->set_tax_class('');
    // Shown under the item at checkout, on the order page and in order emails.
    $item->add_meta_data('Full price', 'R' . number_format($total, 2));
    $item->add_meta_data('Deposit due now', 'R' . number_format($deposit, 2));
    $item->add_meta_data('Balance still to pay', 'R' . number_format($total - $deposit, 2));
    $order->add_item($item);
    foreach ($lines as $l) $order->add_product($l[0], $l[1], ['subtotal' => $l[2], 'total' => $l[2]]);
    $order->set_address(['first_name' => $name, 'email' => $email, 'phone' => $phone, 'address_1' => $address, 'country' => 'ZA'], 'billing');
    $order->update_meta_data('_ogc_booking', $booking);
    if ($staff) $order->update_meta_data('_ogc_hold_hours', 24);
    $order->calculate_totals(false);
    $order->save();
    update_post_meta($booking, '_ogc_order', $order->get_id());
    return $order;
}
// An unpaid order holds its time for 2 hours, then it is cancelled.
function ogc_holds_slot($booking) {
    $order = function_exists('wc_get_order') ? wc_get_order((int) get_post_meta($booking, '_ogc_order', true)) : false;
    if (!$order) return true;
    if ($order->has_status(['cancelled', 'refunded'])) return false;
    $made = $order->get_date_created();
    if ($order->has_status(['pending', 'failed']) && $made && $made->getTimestamp() < time() - ($hours = (int) $order->get_meta('_ogc_hold_hours') ?: 2) * HOUR_IN_SECONDS) {
        $order->update_status('cancelled', "Deposit not paid within $hours hours.");
        return false;
    }
    return true;
}
// Confirmed: deposit paid, or a request taken without an online order.
function ogc_confirmed($booking) {
    $order = function_exists('wc_get_order') ? wc_get_order((int) get_post_meta($booking, '_ogc_order', true)) : false;
    return !$order || $order->has_status(['processing', 'completed']);
}
function ogc_mark($order_id, $label) {
    $order = wc_get_order($order_id);
    $booking = $order ? (int) $order->get_meta('_ogc_booking') : 0;
    if ($booking && get_post_type($booking) === 'ogc_booking') {
        $title = preg_replace('/^\[[^\]]*\] /', '', get_post_field('post_title', $booking));
        wp_update_post(['ID' => $booking, 'post_title' => "[$label] $title"]);
    }
}
foreach (['processing' => 'Deposit paid', 'completed' => 'Deposit paid', 'on-hold' => 'Check payment', 'cancelled' => 'Cancelled', 'refunded' => 'Refunded'] as $status => $label) {
    add_action("woocommerce_order_status_$status", function ($order_id) use ($label) { ogc_mark($order_id, $label); });
}
add_action('before_woocommerce_init', function () {
    if (class_exists('\Automattic\WooCommerce\Utilities\FeaturesUtil')) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility('custom_order_tables', __FILE__, true);
    }
});

add_action('admin_post_nopriv_ogc_book', 'ogc_book');
add_action('admin_post_ogc_book', 'ogc_book');

add_action('admin_init', function () {
    register_setting('ogc', 'ogc_options2', ['sanitize_callback' => function ($in) {
        $out = [];
        foreach (['services', 'extras', 'windows', 'policy', 'payment', 'checklist'] as $k) $out[$k] = sanitize_textarea_field($in[$k] ?? '');
        $out['category'] = sanitize_title($in['category'] ?? '');
        $out['email'] = sanitize_email($in['email'] ?? '');
        $out['per_slot'] = max(1, absint($in['per_slot'] ?? 1));
        $out['work_days'] = array_values(array_intersect(array_keys(OGC_DAYS), array_map('intval', (array) ($in['work_days'] ?? [])))) ?: [1, 2, 3, 4, 5];
        foreach (['start' => '09:00', 'end' => '17:00'] as $k => $default) $out[$k] = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $in[$k] ?? '') ? $in[$k] : $default;
        $out['gap'] = min(720, max(30, absint($in['gap'] ?? 120)));
        $out['closed'] = sanitize_textarea_field($in['closed'] ?? '');
        return $out;
    }]);
});
add_action('admin_menu', function () {
    add_submenu_page('edit.php?post_type=ogc_booking', 'Settings', 'Settings', 'manage_options', 'ogc-settings', function () {
        $o = ogc_opt(); ?>
        <div class="wrap"><h1>Cleaning booking settings</h1><form method="post" action="options.php">
        <?php settings_fields('ogc'); ?>
        <h2>Availability</h2>
        <p>Working days:
        <?php foreach (OGC_DAYS as $i => $day) echo '<label style="margin-right:1rem"><input type="checkbox" name="ogc_options2[work_days][]" value="' . $i . '"' . checked(in_array($i, array_map('intval', (array) $o['work_days']), true), true, false) . '> ' . esc_html($day) . '</label>'; ?></p>
        <p><label>Opens <input type="time" name="ogc_options2[start]" value="<?php echo esc_attr($o['start']); ?>"></label> <label>Closes <input type="time" name="ogc_options2[end]" value="<?php echo esc_attr($o['end']); ?>"></label></p>
        <p><label>Minutes between start times (allow for the clean and travel) <input type="number" min="30" max="720" step="15" name="ogc_options2[gap]" value="<?php echo (int) $o['gap']; ?>"></label></p>
        <p>Start times offered: <strong><?php echo esc_html(implode(', ', (array) current(ogc_hours())) ?: 'none, check your hours'); ?></strong></p>
        <p><label>Closed dates such as public holidays, one per line (YYYY-MM-DD)<br><textarea name="ogc_options2[closed]" rows="5" cols="20"><?php echo esc_textarea($o['closed']); ?></textarea></label></p>
        <h2>Services and messages</h2>
        <?php foreach (['services' => 'Services: Name|Bachelor|1|2|3|4|5+ bedrooms (use - if not offered)', 'extras' => 'Extras: Name|Price', 'windows' => 'Windows: Name|price for each home size', 'policy' => 'Booking policy', 'payment' => 'Payment details (sent in the client email)', 'checklist' => 'Spring cleaning checklist'] as $k => $label) : ?>
            <p><?php echo esc_html($label); ?></p>
            <textarea name="ogc_options2[<?php echo esc_attr($k); ?>]" rows="6" class="large-text"><?php echo esc_textarea($o[$k]); ?></textarea>
        <?php endforeach; ?>
        <p><label>Product category slug shown on the booking form (empty shows all) <input name="ogc_options2[category]" value="<?php echo esc_attr($o['category'] ?? ''); ?>"></label></p>
        <p><label>Notification email <input type="email" name="ogc_options2[email]" value="<?php echo esc_attr($o['email']); ?>"></label></p>
        <p><label>Bookings allowed per time slot (number of teams) <input type="number" min="1" name="ogc_options2[per_slot]" value="<?php echo (int) $o['per_slot']; ?>"></label></p>
        <?php submit_button(); ?></form></div><?php
    });
});

// CRM: one row per client, built from bookings, with a stage, notes and follow-up date.
function ogc_clients() {
    $out = [];
    foreach (get_posts(['post_type' => 'ogc_booking', 'post_status' => ['private', 'publish'], 'numberposts' => 500]) as $b) {
        $c = get_post_meta($b->ID, '_ogc_client', true);
        if (!is_array($c)) { // bookings made before this version
            $c = ['value' => 0, 'marketing' => false];
            foreach (['name' => 'Name', 'phone' => 'Phone', 'email' => 'Email', 'address' => 'Address'] as $k => $label) {
                $c[$k] = preg_match('/^' . $label . ': (.*)$/m', $b->post_content, $m) ? trim($m[1]) : '';
            }
            if (preg_match('/^Estimate: R([\d,.]+)/m', $b->post_content, $m)) $c['value'] = (float) str_replace(',', '', $m[1]);
        }
        $key = md5(strtolower($c['email']));
        if (!isset($out[$key])) $out[$key] = $c + ['count' => 0, 'total' => 0, 'last' => $b->post_title];
        if (strpos($b->post_title, '[Cancelled]') !== 0 && strpos($b->post_title, '[Refunded]') !== 0 && ogc_confirmed($b->ID)) {
            $out[$key]['count']++;
            $out[$key]['total'] += $c['value'];
        }
    }
    return $out;
}
const OGC_STAGES = ['New', 'Contacted', 'Confirmed', 'Completed', 'Regular', 'Lost'];
add_action('admin_menu', function () {
    add_submenu_page('edit.php?post_type=ogc_booking', 'Clients', 'Clients (CRM)', 'manage_options', 'ogc-crm', function () {
        $saved = get_option('ogc_crm', []);
        $find = isset($_GET['find']) ? sanitize_text_field(wp_unslash($_GET['find'])) : '';
        echo '<div class="wrap"><h1>Clients</h1><form method="get"><input type="hidden" name="post_type" value="ogc_booking"><input type="hidden" name="page" value="ogc-crm">';
        echo '<input type="search" name="find" value="' . esc_attr($find) . '" placeholder="Name, phone or email"> <button class="button">Search</button></form><br>';
        echo '<table class="widefat striped"><thead><tr><th>Client</th><th>Bookings</th><th>Follow up</th></tr></thead><tbody>';
        foreach (ogc_clients() as $key => $c) {
            if ($find !== '' && stripos($c['name'] . ' ' . $c['phone'] . ' ' . $c['email'], $find) === false) continue;
            $s = $saved[$key] ?? ['stage' => 'New', 'notes' => '', 'follow' => ''];
            $wa = preg_replace('/^0/', '27', preg_replace('/\D/', '', $c['phone']));
            $due = $s['follow'] && $s['follow'] <= wp_date('Y-m-d');
            echo '<tr><td><strong>' . esc_html($c['name']) . '</strong><br>' . esc_html($c['email']) . '<br>' . esc_html($c['address']);
            echo '<br><a href="' . esc_url('tel:' . $c['phone']) . '">' . esc_html($c['phone']) . '</a> | <a href="' . esc_url('https://wa.me/' . $wa) . '" target="_blank" rel="noopener">WhatsApp</a>';
            echo '<br>Offers: ' . ($c['marketing'] ? 'yes' : 'no') . '</td>';
            echo '<td>' . (int) $c['count'] . ' booked<br>R' . esc_html(number_format($c['total'], 2)) . ' value<br>Latest: ' . esc_html($c['last']) . '</td>';
            echo '<td><form method="post" action="' . esc_url(admin_url('admin-post.php')) . '"><input type="hidden" name="action" value="ogc_crm"><input type="hidden" name="client" value="' . esc_attr($key) . '">';
            wp_nonce_field('ogc_crm');
            echo '<select name="stage">';
            foreach (OGC_STAGES as $st) echo '<option' . selected($s['stage'], $st, false) . '>' . esc_html($st) . '</option>';
            echo '</select> <input type="date" name="follow" value="' . esc_attr($s['follow']) . '">' . ($due ? ' <strong>Due</strong>' : '');
            echo '<br><textarea name="notes" rows="2" cols="40">' . esc_textarea($s['notes']) . '</textarea><br><button class="button button-primary">Save</button></form></td></tr>';
        }
        echo '</tbody></table></div>';
    });
});
add_action('admin_post_ogc_crm', function () {
    if (!current_user_can('manage_options')) wp_die('Not allowed');
    check_admin_referer('ogc_crm');
    $all = get_option('ogc_crm', []);
    $stage = ogc_field('stage');
    $all[sanitize_key(ogc_field('client'))] = ['stage' => in_array($stage, OGC_STAGES, true) ? $stage : 'New', 'follow' => ogc_field('follow'),
        'notes' => isset($_POST['notes']) ? sanitize_textarea_field(wp_unslash($_POST['notes'])) : ''];
    update_option('ogc_crm', $all, false);
    wp_safe_redirect(admin_url('edit.php?post_type=ogc_booking&page=ogc-crm'));
    exit;
});

// Job workflow: one job per visit. Admins assign; cleaners see only their own jobs.
const OGC_JOB = ['To assign', 'Assigned', 'On the way', 'In progress', 'Quality check', 'Done'];
add_action('init', function () {
    if (!get_role('ogc_cleaner')) add_role('ogc_cleaner', 'Cleaner', ['read' => true, 'ogc_jobs' => true]);
});
function ogc_steps() {
    $list = array_filter(array_map('trim', preg_split('/\r?\n/', ogc_opt()['checklist'])));
    return array_values(array_merge(['Arrived and confirmed the scope with the client'], $list, ['Extras completed', 'Walk-through done with the client']));
}
function ogc_jobs_list() {
    $jobs = [];
    foreach (get_posts(['post_type' => 'ogc_booking', 'post_status' => ['private', 'publish'], 'numberposts' => 500]) as $b) {
        if (strpos($b->post_title, '[Cancelled]') === 0 || strpos($b->post_title, '[Refunded]') === 0 || !ogc_confirmed($b->ID)) continue;
        $saved = get_post_meta($b->ID, '_ogc_jobs', true);
        foreach ((array) get_post_meta($b->ID, '_ogc_slot', false) as $slot) {
            if ($slot < wp_date('Y-m-d', time() - 7 * DAY_IN_SECONDS)) continue;
            $job = (is_array($saved) && isset($saved[$slot]) ? $saved[$slot] : []) + ['staff' => 0, 'status' => 'To assign', 'done' => [], 'note' => '', 'balance' => false];
            $jobs[] = ['booking' => $b, 'slot' => $slot, 'job' => $job];
        }
    }
    usort($jobs, function ($a, $b) { return strcmp($a['slot'], $b['slot']); });
    return $jobs;
}
function ogc_job_screen($admin) {
    $staff = $admin ? get_users(['role' => 'ogc_cleaner']) : [];
    echo '<div class="wrap"><h1>' . ($admin ? 'Jobs' : 'My jobs') . '</h1>';
    if ($admin && !$staff) echo '<p>Add your team under Users, Add New, with the role Cleaner.</p>';
    $shown = 0;
    foreach (ogc_jobs_list() as $r) {
        $job = $r['job'];
        if (!$admin && (int) $job['staff'] !== get_current_user_id()) continue;
        $shown++;
        $text = $r['booking']->post_content;
        $text = preg_split('/\n\nChecklist:/', $text)[0];
        if (!$admin) $text = preg_replace(['/^(Estimate|Deposit|Balance|Pay today|Price is|Email).*$\n?/m', '/ - R[\d,.]+$/m'], '', $text);
        echo '<div class="card" style="max-width:40rem"><h2>' . esc_html($r['slot']) . ' - ' . esc_html($job['status']) . '</h2>';
        if ($admin) echo '<p><strong>' . esc_html($r['booking']->post_title) . '</strong></p>';
        echo '<details><summary>Job details</summary><p style="white-space:pre-line">' . esc_html($text) . '</p></details>';
        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '"><input type="hidden" name="action" value="ogc_job"><input type="hidden" name="booking" value="' . (int) $r['booking']->ID . '"><input type="hidden" name="slot" value="' . esc_attr($r['slot']) . '">';
        wp_nonce_field('ogc_job');
        if ($admin) {
            echo '<p>Cleaner <select name="staff"><option value="0">Not assigned</option>';
            foreach ($staff as $u) echo '<option value="' . (int) $u->ID . '"' . selected((int) $job['staff'], (int) $u->ID, false) . '>' . esc_html($u->display_name) . '</option>';
            echo '</select> <label><input type="checkbox" name="balance" value="1"' . checked($job['balance'], true, false) . '> Balance received</label></p>';
        }
        echo '<p>Status <select name="status">';
        foreach (OGC_JOB as $st) echo '<option' . selected($job['status'], $st, false) . '>' . esc_html($st) . '</option>';
        echo '</select></p><p>';
        foreach (ogc_steps() as $i => $step) echo '<label style="display:block;padding:.25rem 0"><input type="checkbox" name="done[]" value="' . (int) $i . '"' . checked(in_array($i, $job['done'], true), true, false) . '> ' . esc_html($step) . '</label>';
        echo '</p><textarea name="note" rows="2" style="width:100%" placeholder="Notes: damage, missing supplies, follow-up">' . esc_textarea($job['note']) . '</textarea><p><button class="button button-primary">Save job</button></p></form></div>';
    }
    if (!$shown) echo '<p>No jobs to show.</p>';
    echo '</div>';
}
add_action('admin_menu', function () {
    add_submenu_page('edit.php?post_type=ogc_booking', 'Jobs', 'Jobs', 'manage_options', 'ogc-jobs', function () { ogc_job_screen(true); });
    if (!current_user_can('manage_options')) add_menu_page('My jobs', 'My jobs', 'ogc_jobs', 'ogc-my-jobs', function () { ogc_job_screen(false); }, 'dashicons-clipboard');
});
add_action('admin_post_ogc_job', function () {
    $admin = current_user_can('manage_options');
    if (!$admin && !current_user_can('ogc_jobs')) wp_die('Not allowed');
    check_admin_referer('ogc_job');
    $id = absint(ogc_field('booking'));
    $slot = ogc_field('slot');
    if (get_post_type($id) !== 'ogc_booking' || !in_array($slot, (array) get_post_meta($id, '_ogc_slot', false), true)) wp_die('Job not found');
    $all = get_post_meta($id, '_ogc_jobs', true);
    if (!is_array($all)) $all = [];
    $job = ($all[$slot] ?? []) + ['staff' => 0, 'status' => 'To assign', 'done' => [], 'note' => '', 'balance' => false];
    if (!$admin && (int) $job['staff'] !== get_current_user_id()) wp_die('Not your job');
    $old = (int) $job['staff'];
    if ($admin) {
        $job['staff'] = absint(ogc_field('staff'));
        $job['balance'] = ogc_field('balance') === '1';
    }
    $status = ogc_field('status');
    if (in_array($status, OGC_JOB, true)) $job['status'] = $status;
    if ($job['staff'] && $job['status'] === 'To assign') $job['status'] = 'Assigned';
    $job['done'] = array_map('absint', (array) ($_POST['done'] ?? []));
    $job['note'] = isset($_POST['note']) ? sanitize_textarea_field(wp_unslash($_POST['note'])) : '';
    $incomplete = $job['status'] === 'Done' && count($job['done']) < count(ogc_steps());
    if ($incomplete) $job['status'] = 'Quality check';
    $all[$slot] = $job;
    update_post_meta($id, '_ogc_jobs', $all);
    if ($admin && $job['staff'] && $job['staff'] !== $old && ($u = get_userdata($job['staff']))) {
        wp_mail($u->user_email, "New cleaning job: $slot", "You have a job on $slot. Log in to see it:\n" . ogc_jobs_url());
    }
    if ($incomplete) wp_die('Saved as Quality check: tick every checklist item before marking the job Done.', 'Checklist', ['back_link' => true]);
    wp_safe_redirect($admin ? admin_url('edit.php?post_type=ogc_booking&page=ogc-jobs') : ogc_jobs_url());
    exit;
});

// WooCommerce My Account: "My jobs" for cleaners, "My cleanings" for customers.
function ogc_jobs_url() {
    return function_exists('wc_get_account_endpoint_url') ? wc_get_account_endpoint_url('ogc-jobs') : admin_url('admin.php?page=ogc-my-jobs');
}
add_filter('woocommerce_get_query_vars', function ($vars) { return $vars + ['ogc-jobs' => 'ogc-jobs', 'ogc-cleanings' => 'ogc-cleanings']; });
add_action('init', function () {
    add_rewrite_endpoint('ogc-jobs', EP_ROOT | EP_PAGES);
    add_rewrite_endpoint('ogc-cleanings', EP_ROOT | EP_PAGES);
    if (get_option('ogc_endpoints') !== '1') { flush_rewrite_rules(); update_option('ogc_endpoints', '1'); }
}, 99);
add_filter('woocommerce_account_menu_items', function ($items) {
    $logout = $items['customer-logout'] ?? null;
    unset($items['customer-logout']);
    if (current_user_can('ogc_jobs')) $items['ogc-jobs'] = 'My jobs';
    $items['ogc-cleanings'] = 'My cleanings';
    if ($logout) $items['customer-logout'] = $logout;
    return $items;
});
add_action('woocommerce_account_ogc-jobs_endpoint', function () {
    if (current_user_can('ogc_jobs')) ogc_job_screen(false);
});
// Customers are matched by the account on the order, never by a typed email address.
add_action('woocommerce_account_ogc-cleanings_endpoint', function () {
    $shown = 0;
    foreach (wc_get_orders(['customer_id' => get_current_user_id(), 'limit' => 50]) as $order) {
        $id = (int) $order->get_meta('_ogc_booking');
        if (!$id || get_post_type($id) !== 'ogc_booking') continue;
        $shown++;
        $jobs = get_post_meta($id, '_ogc_jobs', true);
        $c = get_post_meta($id, '_ogc_client', true);
        echo '<h3>Booking, order #' . esc_html($order->get_order_number()) . '</h3><p>Payment: ' . esc_html(wc_get_order_status_name($order->get_status())) . '</p><ul>';
        $paid = false;
        foreach ((array) get_post_meta($id, '_ogc_slot', false) as $slot) {
            $job = is_array($jobs) && isset($jobs[$slot]) ? $jobs[$slot] : [];
            $paid = $paid || !empty($job['balance']);
            echo '<li>' . esc_html($slot . ' - ' . (!ogc_confirmed($id) ? 'Not confirmed' : (($job['status'] ?? 'To assign') === 'To assign' ? 'Scheduled' : $job['status']))) . '</li>';
        }
        echo '</ul>';
        foreach ($order->get_items() as $item) {
            foreach (['Full price', 'Balance still to pay'] as $k) {
                $v = $item->get_meta($k);
                if ($v) echo '<p>' . esc_html($k . ': ' . ($paid && $k !== 'Full price' ? 'received' : $v)) . '</p>';
            }
        }
        if ($order->needs_payment()) echo '<p><a class="button" href="' . esc_url($order->get_checkout_payment_url()) . '">Pay deposit</a></p>';
        echo '<p><a href="' . esc_url($order->get_view_order_url()) . '">View order</a></p>';
    }
    if (!$shown) echo '<p>No cleaning bookings on this account yet.</p>';
});

// Office staff can add bookings for clients. Administrators can too.
add_action('init', function () {
    if (!get_role('ogc_office')) add_role('ogc_office', 'Office staff', ['read' => true, 'ogc_book' => true]);
});
add_filter('user_has_cap', function ($caps) {
    if (!empty($caps['manage_options'])) $caps['ogc_book'] = true;
    return $caps;
});
// WooCommerce otherwise keeps users like these out of wp-admin.
add_filter('woocommerce_prevent_admin_access', function ($block) { return current_user_can('ogc_book') ? false : $block; });
add_action('admin_menu', function () {
    add_menu_page('Add booking', 'Add booking', 'ogc_book', 'ogc-add', function () {
        echo '<div class="wrap"><h1>Add booking</h1>' . do_shortcode('[cleaning_booking staff="1"]') . '</div>';
    }, 'dashicons-plus-alt', 57);
});
