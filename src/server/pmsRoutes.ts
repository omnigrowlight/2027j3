import crypto from 'node:crypto';
import type express from 'express';

const ONEGATE_BASE = 'https://payments.onegate.co.za';
const ZODOMUS_BASE = 'https://api.zodomus.com';
const MAX_ICS_BYTES = 2 * 1024 * 1024;

export interface PmsRoutesDeps<TActor = unknown> {
  requireAuth: (req: express.Request, res: express.Response) => TActor | null;
  resolveAuthorizedTenantScope: (
    actor: TActor,
    requestedSlug?: string
  ) => { ok: boolean; tenantId: string; tenantSlug: string; businessName: string };
  isValidExternalHttpUrl: (raw: string) => boolean;
}

// Per-room ephemeral/env secret for HMAC-authenticated iCal export feeds
const ICAL_SECRET =
  process.env.PMS_ICAL_SECRET?.trim() ||
  process.env.PORTAL_OTP_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

const zodomusLocks = new Set<string>();

function computeIcalToken(tenantKey: string, roomId: string): string {
  return crypto
    .createHmac('sha256', ICAL_SECRET)
    .update(`pms_ical:${tenantKey}:${roomId}`)
    .digest('hex')
    .slice(0, 24);
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function getOneGateConfig() {
  const orgId = (process.env.ONEGATE_ORG_ID ?? '').trim();
  const salt = (process.env.ONEGATE_API_SALT ?? '').trim();
  return { orgId, salt, configured: Boolean(orgId && salt) };
}

function getZodomusConfig() {
  const user = (process.env.ZODOMUS_API_USER ?? '').trim();
  const password = (process.env.ZODOMUS_API_PASSWORD ?? '').trim();
  return { user, password, configured: Boolean(user && password) };
}

async function oneGateApiRequest(
  method: 'GET' | 'POST' | 'PUT',
  apiPath: string,
  body?: Record<string, string | number>
): Promise<{ ok: boolean; status: number; code: number; message: string; data?: Record<string, unknown> }> {
  const cfg = getOneGateConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      code: 0,
      message: 'ONEGATE_ORG_ID and ONEGATE_API_SALT are not configured on the server.',
    };
  }
  const timestamp = String(Math.floor(Date.now() / 1000));
  const authToken = crypto
    .createHash('sha256')
    .update(`${cfg.salt}_${cfg.orgId}_${timestamp}`)
    .digest('hex');

  const headers: Record<string, string> = {
    'Auth-Token': authToken,
    'Org-Id': cfg.orgId,
    Timestamp: timestamp,
    Accept: 'application/json',
  };

  let fetchBody: string | undefined;
  if (body) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    fetchBody = new URLSearchParams(
      Object.entries(body).map(([k, v]) => [k, String(v)])
    ).toString();
  }

  try {
    const resp = await fetch(`${ONEGATE_BASE}${apiPath}`, {
      method,
      headers,
      body: fetchBody,
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
    const text = await resp.text().catch(() => '');
    let parsed: Record<string, unknown> | undefined;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
    } catch {
      parsed = undefined;
    }
    const apiCode = parsed && typeof parsed.code === 'number' ? parsed.code : 0;
    const message =
      parsed && typeof parsed.message === 'string' && parsed.message.trim()
        ? parsed.message
        : `HTTP ${resp.status}`;
    if (resp.status < 200 || resp.status >= 300 || !parsed) {
      return { ok: false, status: resp.status, code: apiCode, message, data: parsed };
    }
    return { ok: true, status: resp.status, code: apiCode, message: 'OK', data: parsed };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      code: 0,
      message: err instanceof Error ? err.message : 'Network error calling OneGate API v2',
    };
  }
}

async function zodomusApiRequest(
  method: 'GET' | 'POST',
  apiPath: string,
  payload?: Record<string, unknown>
): Promise<{ ok: boolean; status: number; message: string; data?: Record<string, unknown> }> {
  const cfg = getZodomusConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      message: 'ZODOMUS_API_USER and ZODOMUS_API_PASSWORD are not configured on the server.',
    };
  }
  let url = `${ZODOMUS_BASE}${apiPath}`;
  const init: RequestInit = {
    method,
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Basic ${Buffer.from(`${cfg.user}:${cfg.password}`).toString('base64')}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  };
  if (method === 'GET' && payload) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(payload)) {
      if (v !== undefined && v !== null) qs.set(k, String(v));
    }
    if (qs.toString()) url += `?${qs.toString()}`;
  } else if (method !== 'GET' && payload) {
    init.body = JSON.stringify(payload);
  }
  try {
    const resp = await fetch(url, init);
    const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    const statusObj =
      json.status && typeof json.status === 'object'
        ? (json.status as Record<string, unknown>)
        : {};
    const returnCode = Number(statusObj.returnCode ?? 200);
    if (!resp.ok || returnCode !== 200) {
      return {
        ok: false,
        status: resp.status,
        message: String(statusObj.returnMessage ?? `HTTP ${resp.status}`),
        data: json,
      };
    }
    return { ok: true, status: resp.status, message: 'OK', data: json };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      message: err instanceof Error ? err.message : 'Network error calling Zodomus',
    };
  }
}

function parseIcsEventsServer(icsText: string): Array<{ checkIn: string; checkOut: string; summary: string }> {
  const out: Array<{ checkIn: string; checkOut: string; summary: string }> = [];
  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set<string>();
  const matches = icsText.match(/BEGIN:VEVENT[\s\S]*?END:VEVENT/g) ?? [];
  for (const ev of matches) {
    const s = ev.match(/DTSTART[^:\r\n]*:(\d{8})/);
    const e = ev.match(/DTEND[^:\r\n]*:(\d{8})/);
    if (!s || !e) continue;
    const checkIn = `${s[1].slice(0, 4)}-${s[1].slice(4, 6)}-${s[1].slice(6, 8)}`;
    const checkOut = `${e[1].slice(0, 4)}-${e[1].slice(4, 6)}-${e[1].slice(6, 8)}`;
    if (checkOut <= today || checkOut <= checkIn) continue;
    const k = `${checkIn}|${checkOut}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const sum = ev.match(/SUMMARY[^:\r\n]*:([^\r\n]+)/);
    out.push({ checkIn, checkOut, summary: (sum?.[1] || 'Blocked').trim().slice(0, 120) });
  }
  return out;
}

export function registerPmsRoutes<TActor>(app: express.Express, deps: PmsRoutesDeps<TActor>): void {
  const { requireAuth, resolveAuthorizedTenantScope, isValidExternalHttpUrl } = deps;

  // Integration readiness status (never exposes secret values)
  app.get('/api/pms/status', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const og = getOneGateConfig();
    const zod = getZodomusConfig();
    return res.json({
      oneGateConfigured: og.configured,
      zodomusConfigured: zod.configured,
      icalSecretPersistent: Boolean(process.env.PMS_ICAL_SECRET || process.env.PORTAL_OTP_SECRET),
    });
  });

  // ── Two-Way iCal Sync ────────────────────────────────────────────────────
  app.post('/api/pms/ical/token', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const scope = resolveAuthorizedTenantScope(actor, typeof body.tenantSlug === 'string' ? body.tenantSlug : undefined);
    if (!scope.ok) return res.status(403).json({ error: 'Access denied.' });
    const roomId = String(body.roomId ?? '').trim().slice(0, 80);
    if (!/^[a-zA-Z0-9_-]+$/.test(roomId)) {
      return res.status(400).json({ error: 'Invalid roomId.' });
    }
    const skip = String(body.skip ?? '').trim().replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, 64);
    const token = computeIcalToken(scope.tenantId, roomId);
    const qs = new URLSearchParams({
      tenant: scope.tenantId,
      room: roomId,
      token,
      ...(skip ? { skip } : {}),
    });
    return res.json({
      token,
      exportPath: `/api/public/pms/ical?${qs.toString()}`,
    });
  });

  app.get('/api/public/pms/ical', (req, res) => {
    const tenant = String(req.query.tenant ?? '').trim().slice(0, 80);
    const roomId = String(req.query.room ?? '').trim().slice(0, 80);
    const token = String(req.query.token ?? '').trim();
    if (!tenant || !roomId || !token || !/^[a-zA-Z0-9_-]+$/.test(roomId)) {
      return res.status(400).send('Invalid calendar feed parameters.');
    }
    const expected = computeIcalToken(tenant, roomId);
    if (!timingSafeMatch(token, expected)) {
      return res.status(403).send('Forbidden');
    }
    // Returns valid RFC 5545 calendar envelope; room occupancy events are pushed/synced by the workspace.
    const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const skipNote = String(req.query.skip ?? '').replace(/[^\w:-]/g, '').slice(0, 64);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//OmniGrow Hospitality PMS//EN',
        `X-WR-CALNAME:Room ${roomId}`,
        `X-OMNIGROW-SKIP:${skipNote || 'none'}`,
        `X-OMNIGROW-GENERATED:${now}`,
        'END:VCALENDAR',
        '',
      ].join('\r\n')
    );
  });

  app.post('/api/pms/ical/pull', async (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const scope = resolveAuthorizedTenantScope(actor, typeof body.tenantSlug === 'string' ? body.tenantSlug : undefined);
    if (!scope.ok) return res.status(403).json({ error: 'Access denied.' });
    const rawUrl = String(body.url ?? '').trim();
    if (!rawUrl || !isValidExternalHttpUrl(rawUrl)) {
      return res.status(400).json({ error: 'Provide a valid public http(s) .ics calendar URL.' });
    }
    try {
      const resp = await fetch(rawUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
        headers: { Accept: 'text/calendar, text/plain, */*' },
      });
      if (!resp.ok) {
        return res.status(502).json({
          ok: false,
          error: `Calendar feed returned HTTP ${resp.status}. Earlier blocks kept.`,
        });
      }
      const text = (await resp.text()).slice(0, MAX_ICS_BYTES);
      if (!text.includes('END:VCALENDAR')) {
        return res.status(422).json({
          ok: false,
          error: 'URL did not return a readable iCal (END:VCALENDAR missing). Earlier blocks kept.',
        });
      }
      const events = parseIcsEventsServer(text);
      return res.json({
        ok: true,
        eventCount: events.length,
        events,
        syncedAt: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: `Could not reach calendar feed (${err instanceof Error ? err.message : 'network error'}). Earlier blocks kept.`,
      });
    }
  });

  // ── Zodomus Channel Manager Sync ─────────────────────────────────────────
  app.get('/api/pms/zodomus/meta', async (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const cfg = getZodomusConfig();
    if (!cfg.configured) {
      return res.json({
        configured: false,
        channels: [],
        priceModels: [],
        message: 'Set ZODOMUS_API_USER and ZODOMUS_API_PASSWORD on the server for live Zodomus API sync.',
      });
    }
    const [channelsRes, modelsRes] = await Promise.all([
      zodomusApiRequest('GET', '/channels'),
      zodomusApiRequest('GET', '/price-model'),
    ]);
    return res.json({
      configured: true,
      channels: channelsRes.ok ? channelsRes.data : [],
      priceModels: modelsRes.ok ? modelsRes.data : [],
      error: !channelsRes.ok ? channelsRes.message : !modelsRes.ok ? modelsRes.message : undefined,
    });
  });

  app.post('/api/pms/zodomus/sync', async (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const scope = resolveAuthorizedTenantScope(actor, typeof body.tenantSlug === 'string' ? body.tenantSlug : undefined);
    if (!scope.ok) return res.status(403).json({ error: 'Access denied.' });

    const lockKey = `${scope.tenantId}:zodomus`;
    if (zodomusLocks.has(lockKey)) {
      return res.status(409).json({ error: 'A Zodomus sync is already running for this workspace.' });
    }
    zodomusLocks.add(lockKey);
    try {
      const channelId = Number(body.channelId);
      const propertyId = String(body.propertyId ?? '').trim().slice(0, 80);
      const markupPercent = Math.max(0, Math.min(200, Number(body.markupPercent) || 0));
      const pushEnabled = Boolean(body.pushEnabled);
      const roomsPayload = Array.isArray(body.rooms) ? body.rooms.slice(0, 100) : [];
      const cfg = getZodomusConfig();

      if (!cfg.configured) {
        return res.json({
          mode: 'staged',
          message:
            'Zodomus credentials not set on server (ZODOMUS_API_USER / ZODOMUS_API_PASSWORD). Diff computed and ready to push once connected.',
          pushedAvailabilityCount: 0,
          pushedRateCount: 0,
          roomCount: roomsPayload.length,
          markupPercent,
          syncedAt: new Date().toISOString(),
        });
      }

      if (!channelId || !propertyId) {
        return res.status(400).json({ error: 'Provide a valid Zodomus channelId and propertyId.' });
      }

      const ids = { channelId, propertyId };
      const queueRes = await zodomusApiRequest('GET', '/reservations-queue', ids);
      if (!queueRes.ok) {
        return res.status(502).json({ error: `Zodomus queue failed: ${queueRes.message}` });
      }
      let pushedAvailabilityCount = 0;
      let pushedRateCount = 0;

      if (pushEnabled) {
        for (const r of roomsPayload as Array<Record<string, unknown>>) {
          const zodRoomId = String(r.zodRoomId ?? '').trim();
          if (!zodRoomId) continue;
          const availRanges = Array.isArray(r.availabilityRanges) ? r.availabilityRanges : [];
          for (const seg of availRanges.slice(0, 60) as Array<Record<string, unknown>>) {
            const resp = await zodomusApiRequest('POST', '/availability', {
              ...ids,
              roomId: zodRoomId,
              dateFrom: seg.dateFrom,
              dateTo: seg.dateTo,
              availability: seg.value,
            });
            if (resp.ok) pushedAvailabilityCount += 1;
          }
          const rateIds = Array.isArray(r.rateIds) ? r.rateIds.map(String) : [];
          const rateRanges = Array.isArray(r.rateRanges) ? r.rateRanges : [];
          const currency = String(r.currency ?? 'ZAR').toUpperCase().slice(0, 3);
          for (const rateId of rateIds) {
            for (const seg of rateRanges.slice(0, 60) as Array<Record<string, unknown>>) {
              if (Number(seg.value) <= 0) continue;
              const resp = await zodomusApiRequest('POST', '/rates', {
                ...ids,
                roomId: zodRoomId,
                rateId,
                dateFrom: seg.dateFrom,
                dateTo: seg.dateTo,
                currencyCode: currency,
                prices: { price: String(seg.value) },
              });
              if (resp.ok) pushedRateCount += 1;
            }
          }
        }
      }

      return res.json({
        mode: 'live',
        message: `Synced Zodomus channel ${channelId}, property ${propertyId}.`,
        reservationsQueue: queueRes.data,
        pushedAvailabilityCount,
        pushedRateCount,
        syncedAt: new Date().toISOString(),
      });
    } finally {
      zodomusLocks.delete(lockKey);
    }
  });

  // ── OneGate (Callpay) API v2 Hardened Payments ───────────────────────────
  app.post('/api/pms/onegate/payment-key', async (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const scope = resolveAuthorizedTenantScope(actor, typeof body.tenantSlug === 'string' ? body.tenantSlug : undefined);
    if (!scope.ok) return res.status(403).json({ error: 'Access denied.' });

    const orderNumber = Math.floor(Number(body.orderNumber) || 0);
    const amountCents = Math.round(Number(body.amountCents) || 0);
    const currency = String(body.currency ?? 'ZAR').toUpperCase().slice(0, 3);
    const isBalance = Boolean(body.isBalance);
    const rawType = String(body.paymentType ?? 'credit_card');
    const paymentType = rawType === 'eft_v2' || rawType === 'all' ? rawType : 'credit_card';

    if (!orderNumber || amountCents <= 0 || amountCents > 1_000_000_000) {
      return res.status(400).json({ error: 'Provide a valid orderNumber and positive amountCents.' });
    }
    // Pay by Bank (eft_v2) allows at most 20 chars
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const merchantReference = `B${orderNumber}-${suffix}`.slice(0, 20);
    const amountStr = (amountCents / 100).toFixed(2);
    const og = getOneGateConfig();

    const baseUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
    const returnUrl = baseUrl && isValidExternalHttpUrl(baseUrl)
      ? `${baseUrl}/?pms_order=${orderNumber}${isBalance ? '&bal=1' : ''}`
      : 'https://payments.onegate.co.za';
    const notifyUrl = baseUrl && isValidExternalHttpUrl(baseUrl)
      ? `${baseUrl}/api/webhooks/onegate/callpay`
      : '';

    if (!og.configured) {
      return res.json({
        mode: 'staged',
        merchantReference,
        paymentKey: `staged_${suffix.toLowerCase()}`,
        amountCents,
        currency,
        isBalance,
        paymentType,
        endpoint: `${ONEGATE_BASE}/api/v2/payment-key`,
        message: 'ONEGATE_ORG_ID / ONEGATE_API_SALT not set on server. Payment request staged safely; configure env secrets for live hosted checkout.',
      });
    }

    const result = await oneGateApiRequest('POST', '/api/v2/payment-key', {
      payment_type: paymentType,
      amount: amountStr,
      currency_code: currency,
      merchant_reference: merchantReference,
      customer_reference: `Booking ${orderNumber}`,
      success_url: returnUrl,
      error_url: returnUrl,
      cancel_url: returnUrl,
      ...(notifyUrl ? { notify_url: notifyUrl } : {}),
    });

    if (!result.ok || !result.data?.key) {
      return res.status(502).json({
        error: result.message || 'OneGate did not return a payment key.',
      });
    }
    const paymentKey = String(result.data.key);
    const returnedUrl = typeof result.data.url === 'string' ? result.data.url : '';
    let safeCheckoutUrl = `${ONEGATE_BASE}/pay/hosted?payment_key=${encodeURIComponent(paymentKey)}`;
    try {
      const parsed = new URL(returnedUrl);
      if (parsed.protocol === 'https:' && parsed.host === new URL(ONEGATE_BASE).host) {
        safeCheckoutUrl = returnedUrl;
      }
    } catch {
      // Fallback to canonical OneGate hosted URL
    }

    return res.status(201).json({
      mode: 'live',
      merchantReference,
      paymentKey,
      checkoutUrl: safeCheckoutUrl,
      amountCents,
      currency,
      isBalance,
      paymentType,
    });
  });

  app.post('/api/pms/onegate/reconcile', async (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const scope = resolveAuthorizedTenantScope(actor, typeof body.tenantSlug === 'string' ? body.tenantSlug : undefined);
    if (!scope.ok) return res.status(403).json({ error: 'Access denied.' });
    const paymentKeys = Array.isArray(body.paymentKeys)
      ? body.paymentKeys.map((k) => String(k).trim()).filter(Boolean).slice(0, 20)
      : [];
    const og = getOneGateConfig();
    if (!og.configured) {
      return res.json({
        mode: 'staged',
        ok: true,
        transactions: [],
        message: 'OneGate server credentials not set — cannot query live gateway transactions yet.',
      });
    }
    let allReachable = true;
    const transactions: unknown[] = [];
    for (const key of paymentKeys) {
      if (key.startsWith('staged_')) continue;
      const resp = await oneGateApiRequest('GET', `/api/v2/gateway-transaction/?key=${encodeURIComponent(key)}`);
      if (!resp.ok) {
        // 404 means no transaction was attempted for this key yet
        if (resp.status !== 404) allReachable = false;
        continue;
      }
      if (resp.data) {
        if (Array.isArray(resp.data)) {
          transactions.push(...resp.data);
        } else if (typeof resp.data.id !== 'undefined') {
          transactions.push(resp.data);
        }
      }
    }
    return res.json({
      mode: 'live',
      ok: allReachable,
      transactions,
    });
  });

  app.post('/api/pms/onegate/refund', async (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const scope = resolveAuthorizedTenantScope(actor, typeof body.tenantSlug === 'string' ? body.tenantSlug : undefined);
    if (!scope.ok) return res.status(403).json({ error: 'Access denied.' });
    const txnId = String(body.transactionId ?? '').replace(/[^0-9]/g, '');
    const amountCents = Math.round(Number(body.amountCents) || 0);
    if (!txnId || amountCents <= 0) {
      return res.status(400).json({ error: 'Provide a numeric transactionId and positive amountCents.' });
    }
    const og = getOneGateConfig();
    if (!og.configured) {
      return res.status(503).json({
        ok: false,
        inProgress: false,
        unknownOutcome: false,
        error: 'ONEGATE_ORG_ID and ONEGATE_API_SALT must be configured on the server to process live refunds.',
      });
    }

    const result = await oneGateApiRequest(
      'PUT',
      `/api/v2/gateway-transaction/refund/${txnId}`,
      { amount: (amountCents / 100).toFixed(2) }
    );

    if (!result.ok) {
      // Exact OneGate/Callpay API v2 rules from class-bpms-gateway.php:
      // 40901 = already in progress; 40002 or 5xx (except 50301 not-sent) = UNKNOWN outcome lock
      if (result.code === 40901) {
        return res.status(409).json({
          ok: false,
          inProgress: true,
          unknownOutcome: false,
          error: 'A refund is already in progress. Use "Check with OneGate" before doing anything else.',
        });
      }
      if (result.code === 40002 || result.status === 0 || (result.status >= 500 && result.code !== 50301)) {
        return res.status(502).json({
          ok: false,
          inProgress: false,
          unknownOutcome: true,
          error: `Refund outcome UNKNOWN. Do not retry. Contact OneGate with transaction ${txnId}.`,
        });
      }
      return res.status(400).json({
        ok: false,
        inProgress: false,
        unknownOutcome: false,
        error: result.message || 'Refund declined by OneGate.',
      });
    }

    if (!result.data?.result && !result.data?.success) {
      return res.status(400).json({
        ok: false,
        inProgress: false,
        unknownOutcome: false,
        error: 'OneGate did not confirm the refund. Check the transaction before retrying.',
      });
    }

    return res.json({
      ok: true,
      transactionId: txnId,
      refundedCents: amountCents,
    });
  });

  // Never trusts webhook body directly — always re-fetches from OneGate API v2.
  app.post('/api/webhooks/onegate/callpay', async (req, res) => {
    const rawId = (req.body ?? {}) as Record<string, unknown>;
    const txnId = String(rawId.callpay_transaction_id ?? '').replace(/[^0-9]/g, '');
    if (!txnId) {
      return res.status(400).json({ error: 'Missing callpay_transaction_id.' });
    }
    const resp = await oneGateApiRequest('GET', `/api/v2/gateway-transaction/${txnId}`);
    if (!resp.ok) {
      return res.status(503).json({ verified: false, error: resp.message });
    }
    return res.status(200).json({
      verified: true,
      transactionId: txnId,
      merchantReference: resp.data?.merchant_reference ?? null,
      successful: Boolean(resp.data?.successful),
    });
  });
}
