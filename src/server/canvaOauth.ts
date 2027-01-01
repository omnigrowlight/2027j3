import crypto from 'node:crypto';
import type { Request } from 'express';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 500;
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours (Canva access tokens expire ~4h)
const MAX_SESSIONS = 1000;

export const CANVA_STATE_COOKIE = 'canva_oauth_state';
export const CANVA_SESSION_COOKIE = 'canva_oauth_session';

export const CANVA_AUTHORIZE_URL = 'https://www.canva.com/api/oauth/authorize';
export const CANVA_TOKEN_URL = 'https://api.canva.com/rest/v1/oauth/token';
export const CANVA_API_BASE = 'https://api.canva.com/rest/v1';
export const CANVA_SCOPES = 'design:meta:read design:content:read';

interface PendingCanvaState {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

interface CanvaSessionEntry {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  profileName?: string;
}

const globalStore = globalThis as typeof globalThis & {
  __canvaPendingStates?: Map<string, PendingCanvaState>;
  __canvaSessions?: Map<string, CanvaSessionEntry>;
};

const pendingStates = (globalStore.__canvaPendingStates ??= new Map());
const sessions = (globalStore.__canvaSessions ??= new Map());

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin();
}

export function getCanvaRedirectUri(callbackPath = '/auth/canva/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

export function isCanvaOAuthConfigured(): boolean {
  return Boolean(
    process.env['CANVA_CLIENT_ID']?.trim() &&
      process.env['CANVA_CLIENT_SECRET']?.trim()
  );
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function getCookie(req: Request, name: string): string | undefined {
  return parseCookies(req.headers.cookie)[name];
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function createCanvaOAuthState(): {
  state: string;
  nonce: string;
  codeChallenge: string;
} {
  const now = Date.now();
  for (const [k, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = base64Url(crypto.randomBytes(32));
  const nonce = base64Url(crypto.randomBytes(32));
  const codeVerifier = base64Url(crypto.randomBytes(64));
  const codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());

  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeCanvaOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { ok: true; codeVerifier: string } | { ok: false } {
  if (!incomingState || !cookieNonce) return { ok: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { ok: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { ok: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { ok: false };
  }
  return { ok: true, codeVerifier: entry.codeVerifier };
}

export function saveCanvaSession(
  sessionId: string,
  entry: { accessToken: string; refreshToken?: string; expiresInSec?: number; profileName?: string }
): void {
  const now = Date.now();
  for (const [k, existing] of sessions.entries()) {
    if (existing.expiresAt <= now) sessions.delete(k);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  const ttlMs = entry.expiresInSec ? Math.min(entry.expiresInSec * 1000, 24 * 60 * 60 * 1000) : SESSION_TTL_MS;
  sessions.set(sessionId, {
    accessToken: entry.accessToken,
    refreshToken: entry.refreshToken,
    expiresAt: now + ttlMs,
    profileName: entry.profileName,
  });
}

export function getCanvaSession(sessionId: string | undefined): CanvaSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function deleteCanvaSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

/**
 * Only allow fetching exported artwork from Canva's official HTTPS download hosts.
 */
export function isAllowedCanvaDownloadUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return (
      host === 'export-download.canva.com' ||
      host.endsWith('.canva.com') ||
      host.endsWith('.canva-static.com')
    );
  } catch {
    return false;
  }
}

export function renderCanvaOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: 'canva' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: 'canva',
        error: errorMessage || 'Canva connection failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Canva connected. This window will close automatically.'
    : 'Canva connection could not finish. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Canva Connection</title></head>
  <body style="font-family:system-ui,sans-serif;padding:2rem;text-align:center;color:#0f172a">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
