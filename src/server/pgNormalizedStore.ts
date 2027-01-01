// Normalized PostgreSQL runtime store + Double-Entry Accounting Ledger engine.
// When DATABASE_URL is configured, reads/writes use real normalized tables
// (tenants, workspaces, users, platform_settings, audit_logs, saas_sessions,
// gl_accounts, journal_entries, journal_lines) with parameterized SQL & transactions.
// When DATABASE_URL is unset, falls back seamlessly to atomic local JSON files.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  normalBalanceForType,
  type AccountingOverview,
  type CreateGlAccountInput,
  type CreateJournalEntryInput,
  type GlAccount,
  type GlAccountBalance,
  type GlAccountType,
  type JournalEntry,
  type JournalLine,
  type JournalSourceType,
} from '../types/accounting';

let pool: pg.Pool | null = null;
let ready = false;
let accountingFilePath = '';

export function isNormalizedPgActive(): boolean {
  return Boolean(pool && ready);
}

export function getNormalizedPgPool(): pg.Pool | null {
  return ready ? pool : null;
}

export function getActiveStorageMode(): 'postgresql_normalized' | 'json_file_fallback' {
  return isNormalizedPgActive() ? 'postgresql_normalized' : 'json_file_fallback';
}

export const NORMALIZED_TABLES = [
  'platform_settings',
  'tenants',
  'workspaces',
  'users',
  'sector_templates',
  'audit_logs',
  'saas_sessions',
  'gl_accounts',
  'journal_entries',
  'journal_lines',
];

function acctUid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function isValidYmd(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

function toIntCents(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n));
}

function amountToCents(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

export async function initNormalizedPgStore(dataDir: string): Promise<boolean> {
  accountingFilePath = path.resolve(dataDir, 'accounting-ledger.json');
  const url = (process.env.DATABASE_URL || '').trim();
  if (!url) {
    console.log('Normalized DB: JSON fallback active (DATABASE_URL not set)');
    return false;
  }
  try {
    const candidate = new pg.Pool({
      connectionString: url,
      max: 8,
      connectionTimeoutMillis: 5000,
    });
    candidate.on('error', (err) => {
      console.error('PostgreSQL pool error:', err.message);
    });
    await candidate.query('SELECT 1');
    pool = candidate;
    await ensureNormalizedSchema(candidate);
    ready = true;
    console.log('Normalized DB: PostgreSQL tables & double-entry ledger ready');
    return true;
  } catch (err) {
    console.warn('Normalized DB unavailable — using JSON fallback:', (err as Error).message);
    ready = false;
    pool = null;
    return false;
  }
}

async function ensureNormalizedSchema(db: pg.Pool): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS platform_settings (
      id                  TEXT PRIMARY KEY,
      platform_name       VARCHAR(120) NOT NULL DEFAULT 'OmniGrow SaaS',
      support_email       VARCHAR(160) NOT NULL DEFAULT '',
      support_whatsapp    VARCHAR(40)  NOT NULL DEFAULT '',
      default_country     CHAR(2)      NOT NULL DEFAULT 'ZA',
      default_trial_days  INTEGER      NOT NULL DEFAULT 14 CHECK (default_trial_days >= 0),
      allow_self_signup   BOOLEAN      NOT NULL DEFAULT TRUE,
      maintenance_banner  VARCHAR(400) NOT NULL DEFAULT '',
      default_dam_plan    VARCHAR(60)  NOT NULL DEFAULT 'starter_500mb',
      super_admin_json    JSONB,
      updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS tenants (
      id                TEXT PRIMARY KEY,
      slug              VARCHAR(120)  NOT NULL UNIQUE,
      business_name     VARCHAR(160)  NOT NULL,
      sector            VARCHAR(40)   NOT NULL,
      country           CHAR(2)       NOT NULL DEFAULT 'ZA',
      plan              VARCHAR(40)   NOT NULL DEFAULT 'free',
      status            VARCHAR(40)   NOT NULL DEFAULT 'active',
      owner_name        VARCHAR(160)  NOT NULL DEFAULT '',
      owner_email       VARCHAR(160)  NOT NULL DEFAULT '',
      whatsapp_number   VARCHAR(40)   NOT NULL DEFAULT '',
      domain            VARCHAR(160)  NOT NULL DEFAULT '',
      estimated_size    VARCHAR(60)   NOT NULL DEFAULT '',
      dam_storage_plan  VARCHAR(60)   NOT NULL DEFAULT 'starter_500mb',
      pilot_ends_at     VARCHAR(40),
      chair_count       INTEGER CHECK (chair_count IS NULL OR chair_count >= 0),
      suspended_reason  VARCHAR(240),
      notes             VARCHAR(1000) NOT NULL DEFAULT '',
      created_at        TEXT          NOT NULL DEFAULT '',
      updated_at        TEXT          NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_tenants_status_sector ON tenants (status, sector);

    CREATE TABLE IF NOT EXISTS workspaces (
      tenant_id       TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
      business_name   VARCHAR(160) NOT NULL,
      sector          VARCHAR(40)  NOT NULL,
      country         CHAR(2)      NOT NULL DEFAULT 'ZA',
      schema_version  INTEGER      NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
      payload         JSONB        NOT NULL DEFAULT '{}'::jsonb,
      created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
      updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS users (
      id              TEXT PRIMARY KEY,
      tenant_id       TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name            VARCHAR(160) NOT NULL,
      email           VARCHAR(160) NOT NULL,
      role            VARCHAR(40)  NOT NULL DEFAULT 'clerk',
      status          VARCHAR(20)  NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
      password_hash   TEXT,
      last_active_at  TEXT,
      created_at      TEXT         NOT NULL DEFAULT '',
      UNIQUE (tenant_id, email)
    );

    CREATE INDEX IF NOT EXISTS idx_users_tenant_role ON users (tenant_id, role);

    CREATE TABLE IF NOT EXISTS sector_templates (
      id                  TEXT PRIMARY KEY,
      slug                VARCHAR(120)  NOT NULL UNIQUE,
      name                VARCHAR(160)  NOT NULL,
      category            VARCHAR(60)   NOT NULL,
      tagline             VARCHAR(240)  NOT NULL DEFAULT '',
      description         VARCHAR(1000) NOT NULL DEFAULT '',
      base_sector         VARCHAR(40)   NOT NULL,
      enabled             BOOLEAN       NOT NULL DEFAULT TRUE,
      is_built_in         BOOLEAN       NOT NULL DEFAULT FALSE,
      terminology         JSONB         NOT NULL DEFAULT '{}'::jsonb,
      reservation_config  JSONB         NOT NULL DEFAULT '{}'::jsonb,
      billing_config      JSONB         NOT NULL DEFAULT '{}'::jsonb,
      enabled_modules     JSONB         NOT NULL DEFAULT '{}'::jsonb,
      roles               JSONB         NOT NULL DEFAULT '[]'::jsonb,
      wizard_steps        JSONB         NOT NULL DEFAULT '[]'::jsonb,
      updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id                  TEXT PRIMARY KEY,
      event_timestamp     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
      actor_email         VARCHAR(160) NOT NULL DEFAULT '',
      actor_role          VARCHAR(40)  NOT NULL DEFAULT '',
      action              VARCHAR(120) NOT NULL,
      target_tenant_id    TEXT,
      target_tenant_name  VARCHAR(160) NOT NULL DEFAULT '',
      detail              VARCHAR(600) NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_ts ON audit_logs (target_tenant_id, event_timestamp DESC);

    CREATE TABLE IF NOT EXISTS saas_sessions (
      token_hash  TEXT PRIMARY KEY,
      user_json   JSONB        NOT NULL,
      credential  TEXT         NOT NULL DEFAULT '',
      expires_at  BIGINT       NOT NULL,
      created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_saas_sessions_expires ON saas_sessions (expires_at);

    CREATE TABLE IF NOT EXISTS gl_accounts (
      id              TEXT PRIMARY KEY,
      tenant_id       TEXT NOT NULL,
      code            VARCHAR(24)  NOT NULL,
      name            VARCHAR(160) NOT NULL,
      type            VARCHAR(20)  NOT NULL CHECK (type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
      normal_balance  VARCHAR(10)  NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
      currency        CHAR(3)      NOT NULL DEFAULT 'ZAR',
      description     VARCHAR(300) NOT NULL DEFAULT '',
      is_system       BOOLEAN      NOT NULL DEFAULT FALSE,
      active          BOOLEAN      NOT NULL DEFAULT TRUE,
      created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
      UNIQUE (tenant_id, code)
    );

    CREATE INDEX IF NOT EXISTS idx_gl_accounts_tenant_type ON gl_accounts (tenant_id, type);

    CREATE TABLE IF NOT EXISTS journal_entries (
      id                    TEXT PRIMARY KEY,
      tenant_id             TEXT NOT NULL,
      entry_number          VARCHAR(40)  NOT NULL,
      entry_date            DATE         NOT NULL,
      memo                  VARCHAR(400) NOT NULL,
      reference             VARCHAR(120) NOT NULL DEFAULT '',
      source_type           VARCHAR(30)  NOT NULL DEFAULT 'manual'
                            CHECK (source_type IN ('manual', 'invoice', 'payment', 'bill', 'bill_payment', 'wallet', 'reversal')),
      source_id             VARCHAR(120),
      idempotency_key       VARCHAR(160),
      currency              CHAR(3)      NOT NULL DEFAULT 'ZAR',
      status                VARCHAR(20)  NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
      reversed_by_entry_id  TEXT,
      reversal_of_entry_id  TEXT,
      created_by            VARCHAR(160) NOT NULL DEFAULT '',
      posted_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_journal_entries_tenant_date ON journal_entries (tenant_id, entry_date DESC, posted_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_journal_entries_idemp
      ON journal_entries (tenant_id, idempotency_key)
      WHERE idempotency_key IS NOT NULL AND idempotency_key <> '';

    CREATE TABLE IF NOT EXISTS journal_lines (
      id            TEXT PRIMARY KEY,
      entry_id      TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
      tenant_id     TEXT NOT NULL,
      account_id    TEXT NOT NULL REFERENCES gl_accounts(id) ON DELETE RESTRICT,
      debit_cents   BIGINT NOT NULL DEFAULT 0 CHECK (debit_cents >= 0),
      credit_cents  BIGINT NOT NULL DEFAULT 0 CHECK (credit_cents >= 0),
      memo          VARCHAR(240) NOT NULL DEFAULT '',
      contact_ref   VARCHAR(120),
      CHECK ((debit_cents > 0 AND credit_cents = 0) OR (credit_cents > 0 AND debit_cents = 0))
    );

    CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines (entry_id);
    CREATE INDEX IF NOT EXISTS idx_journal_lines_tenant_account ON journal_lines (tenant_id, account_id);

    CREATE OR REPLACE VIEW gl_account_balances AS
    SELECT
      a.id,
      a.tenant_id,
      a.code,
      a.name,
      a.type,
      a.normal_balance,
      a.currency,
      a.description,
      a.is_system,
      a.active,
      a.created_at,
      COALESCE(SUM(l.debit_cents), 0)::BIGINT  AS debit_total_cents,
      COALESCE(SUM(l.credit_cents), 0)::BIGINT AS credit_total_cents,
      CASE
        WHEN a.normal_balance = 'debit'
          THEN (COALESCE(SUM(l.debit_cents), 0) - COALESCE(SUM(l.credit_cents), 0))::BIGINT
        ELSE
          (COALESCE(SUM(l.credit_cents), 0) - COALESCE(SUM(l.debit_cents), 0))::BIGINT
      END AS balance_cents
    FROM gl_accounts a
    LEFT JOIN journal_lines l
      ON l.account_id = a.id AND l.tenant_id = a.tenant_id
    GROUP BY a.id;

    CREATE OR REPLACE VIEW gl_trial_balance AS
    SELECT
      tenant_id,
      COALESCE(SUM(debit_total_cents), 0)::BIGINT  AS total_debit_cents,
      COALESCE(SUM(credit_total_cents), 0)::BIGINT AS total_credit_cents,
      (COALESCE(SUM(debit_total_cents), 0) - COALESCE(SUM(credit_total_cents), 0))::BIGINT AS difference_cents
    FROM gl_account_balances
    GROUP BY tenant_id;
  `);
}

// ---------------------------------------------------------------------------
// Normalized SaaS store synchronization (PostgreSQL real tables)
// ---------------------------------------------------------------------------
export interface SyncSaasStoreShape {
  superAdmin?: { email: string; name: string; passwordHash: string; claimedAt: string };
  platformSettings: {
    platformName: string;
    supportEmail: string;
    supportWhatsapp: string;
    defaultCountry: 'ZA' | 'UG';
    defaultTrialDays: number;
    allowSelfSignup: boolean;
    maintenanceBanner: string;
    defaultDamPlan: string;
  };
  tenants: Array<{
    id: string;
    slug: string;
    businessName: string;
    sector: string;
    country: 'ZA' | 'UG';
    plan: string;
    status: string;
    ownerName: string;
    ownerEmail: string;
    whatsappNumber: string;
    domain?: string;
    estimatedSize?: string;
    chairCount?: number;
    damStoragePlan: string;
    pilotEndsAt?: string;
    createdAt: string;
    updatedAt: string;
    notes?: string;
    suspendedReason?: string;
  }>;
  users: Array<{
    id: string;
    tenantId: string;
    name: string;
    email: string;
    role: string;
    status: 'active' | 'disabled';
    passwordHash?: string;
    lastActiveAt?: string;
    createdAt: string;
  }>;
  workspaces: Record<string, Record<string, unknown>>;
  audit: Array<{
    id: string;
    timestamp: string;
    actorEmail: string;
    actorRole: string;
    action: string;
    targetTenantId?: string;
    targetTenantName?: string;
    detail: string;
  }>;
}

let pgSyncQueue: Promise<void> = Promise.resolve();

export function enqueueNormalizedSaasSync(store: SyncSaasStoreShape): void {
  const db = getNormalizedPgPool();
  if (!db) return;
  const snapshot = structuredClone(store);
  pgSyncQueue = pgSyncQueue.then(async () => {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO platform_settings (
           id, platform_name, support_email, support_whatsapp, default_country,
           default_trial_days, allow_self_signup, maintenance_banner, default_dam_plan,
           super_admin_json, updated_at
         ) VALUES ('default', $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET
           platform_name = EXCLUDED.platform_name,
           support_email = EXCLUDED.support_email,
           support_whatsapp = EXCLUDED.support_whatsapp,
           default_country = EXCLUDED.default_country,
           default_trial_days = EXCLUDED.default_trial_days,
           allow_self_signup = EXCLUDED.allow_self_signup,
           maintenance_banner = EXCLUDED.maintenance_banner,
           default_dam_plan = EXCLUDED.default_dam_plan,
           super_admin_json = EXCLUDED.super_admin_json,
           updated_at = NOW()`,
        [
          snapshot.platformSettings.platformName,
          snapshot.platformSettings.supportEmail,
          snapshot.platformSettings.supportWhatsapp,
          snapshot.platformSettings.defaultCountry,
          snapshot.platformSettings.defaultTrialDays,
          snapshot.platformSettings.allowSelfSignup,
          snapshot.platformSettings.maintenanceBanner,
          snapshot.platformSettings.defaultDamPlan,
          snapshot.superAdmin ? JSON.stringify(snapshot.superAdmin) : null,
        ]
      );

      const tenantIds = snapshot.tenants.map((t) => t.id);
      for (const t of snapshot.tenants) {
        await client.query(
          `INSERT INTO tenants (
             id, slug, business_name, sector, country, plan, status,
             owner_name, owner_email, whatsapp_number, domain, estimated_size,
             dam_storage_plan, pilot_ends_at, chair_count, suspended_reason,
             notes, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
           ON CONFLICT (id) DO UPDATE SET
             slug = EXCLUDED.slug,
             business_name = EXCLUDED.business_name,
             sector = EXCLUDED.sector,
             country = EXCLUDED.country,
             plan = EXCLUDED.plan,
             status = EXCLUDED.status,
             owner_name = EXCLUDED.owner_name,
             owner_email = EXCLUDED.owner_email,
             whatsapp_number = EXCLUDED.whatsapp_number,
             domain = EXCLUDED.domain,
             estimated_size = EXCLUDED.estimated_size,
             dam_storage_plan = EXCLUDED.dam_storage_plan,
             pilot_ends_at = EXCLUDED.pilot_ends_at,
             chair_count = EXCLUDED.chair_count,
             suspended_reason = EXCLUDED.suspended_reason,
             notes = EXCLUDED.notes,
             updated_at = EXCLUDED.updated_at`,
          [
            t.id,
            t.slug,
            t.businessName,
            t.sector,
            t.country,
            t.plan,
            t.status,
            t.ownerName,
            t.ownerEmail,
            t.whatsappNumber,
            t.domain || '',
            t.estimatedSize || '',
            t.damStoragePlan,
            t.pilotEndsAt ?? null,
            t.chairCount ?? null,
            t.suspendedReason ?? null,
            t.notes || '',
            t.createdAt,
            t.updatedAt,
          ]
        );
        const ws = snapshot.workspaces[t.id];
        if (ws) {
          await client.query(
            `INSERT INTO workspaces (tenant_id, business_name, sector, country, schema_version, payload, updated_at)
             VALUES ($1, $2, $3, $4, 1, $5::jsonb, NOW())
             ON CONFLICT (tenant_id) DO UPDATE SET
               business_name = EXCLUDED.business_name,
               sector = EXCLUDED.sector,
               country = EXCLUDED.country,
               payload = EXCLUDED.payload,
               updated_at = NOW()`,
            [t.id, t.businessName, t.sector, t.country, JSON.stringify(ws)]
          );
        }
      }

      if (tenantIds.length > 0) {
        await client.query('DELETE FROM tenants WHERE NOT (id = ANY($1::text[]))', [tenantIds]);
      }

      const userIds = snapshot.users.map((u) => u.id);
      for (const u of snapshot.users) {
        await client.query(
          `INSERT INTO users (id, tenant_id, name, email, role, status, password_hash, last_active_at, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (id) DO UPDATE SET
             tenant_id = EXCLUDED.tenant_id,
             name = EXCLUDED.name,
             email = EXCLUDED.email,
             role = EXCLUDED.role,
             status = EXCLUDED.status,
             password_hash = EXCLUDED.password_hash,
             last_active_at = EXCLUDED.last_active_at`,
          [
            u.id,
            u.tenantId,
            u.name,
            u.email,
            u.role,
            u.status,
            u.passwordHash ?? null,
            u.lastActiveAt ?? null,
            u.createdAt,
          ]
        );
      }
      if (userIds.length > 0) {
        await client.query('DELETE FROM users WHERE NOT (id = ANY($1::text[]))', [userIds]);
      }

      for (const a of snapshot.audit.slice(0, 50)) {
        await client.query(
          `INSERT INTO audit_logs (id, event_timestamp, actor_email, actor_role, action, target_tenant_id, target_tenant_name, detail)
           VALUES ($1, $2::timestamptz, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO NOTHING`,
          [
            a.id,
            a.timestamp,
            a.actorEmail,
            a.actorRole,
            a.action,
            a.targetTenantId ?? null,
            a.targetTenantName || '',
            a.detail.slice(0, 600),
          ]
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('Normalized PostgreSQL sync error:', (err as Error).message);
    } finally {
      client.release();
    }
  });
}

export async function loadNormalizedSaasStore(): Promise<SyncSaasStoreShape | null> {
  const db = getNormalizedPgPool();
  if (!db) return null;
  try {
    const [settingsRes, tenantsRes, wsRes, usersRes, auditRes] = await Promise.all([
      db.query(`SELECT * FROM platform_settings WHERE id = 'default'`),
      db.query(`SELECT * FROM tenants ORDER BY created_at DESC`),
      db.query(`SELECT tenant_id, payload FROM workspaces`),
      db.query(`SELECT * FROM users ORDER BY created_at DESC`),
      db.query(`SELECT * FROM audit_logs ORDER BY event_timestamp DESC LIMIT 250`),
    ]);
    if (!tenantsRes.rows.length && !settingsRes.rows.length) {
      return null; // Empty DB — caller should seed from existing JSON store
    }
    const s = settingsRes.rows[0] ?? {};
    const workspaces: Record<string, Record<string, unknown>> = {};
    for (const row of wsRes.rows) {
      workspaces[String(row.tenant_id)] = (row.payload ?? {}) as Record<string, unknown>;
    }
    return {
      superAdmin: s.super_admin_json ?? undefined,
      platformSettings: {
        platformName: String(s.platform_name || 'OmniGrow SaaS'),
        supportEmail: String(s.support_email || ''),
        supportWhatsapp: String(s.support_whatsapp || ''),
        defaultCountry: s.default_country === 'UG' ? 'UG' : 'ZA',
        defaultTrialDays: Number(s.default_trial_days ?? 14),
        allowSelfSignup: s.allow_self_signup !== false,
        maintenanceBanner: String(s.maintenance_banner || ''),
        defaultDamPlan: String(s.default_dam_plan || 'starter_500mb'),
      },
      tenants: tenantsRes.rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        businessName: String(r.business_name),
        sector: String(r.sector),
        country: r.country === 'UG' ? 'UG' : 'ZA',
        plan: String(r.plan),
        status: String(r.status),
        ownerName: String(r.owner_name || ''),
        ownerEmail: String(r.owner_email || ''),
        whatsappNumber: String(r.whatsapp_number || ''),
        domain: r.domain ? String(r.domain) : undefined,
        estimatedSize: String(r.estimated_size || 'small'),
        chairCount: r.chair_count === null || r.chair_count === undefined ? undefined : Number(r.chair_count),
        damStoragePlan: String(r.dam_storage_plan || 'starter_500mb'),
        pilotEndsAt: r.pilot_ends_at ? String(r.pilot_ends_at) : undefined,
        createdAt: String(r.created_at || ''),
        updatedAt: String(r.updated_at || ''),
        notes: r.notes ? String(r.notes) : undefined,
        suspendedReason: r.suspended_reason ? String(r.suspended_reason) : undefined,
      })),
      users: usersRes.rows.map((u) => ({
        id: String(u.id),
        tenantId: String(u.tenant_id),
        name: String(u.name),
        email: String(u.email),
        role: String(u.role),
        status: u.status === 'disabled' ? 'disabled' : 'active',
        passwordHash: u.password_hash ? String(u.password_hash) : undefined,
        lastActiveAt: u.last_active_at ? String(u.last_active_at) : undefined,
        createdAt: String(u.created_at || ''),
      })),
      workspaces,
      audit: auditRes.rows.map((a) => ({
        id: String(a.id),
        timestamp: new Date(a.event_timestamp).toISOString(),
        actorEmail: String(a.actor_email || ''),
        actorRole: String(a.actor_role || ''),
        action: String(a.action || ''),
        targetTenantId: a.target_tenant_id ? String(a.target_tenant_id) : undefined,
        targetTenantName: a.target_tenant_name ? String(a.target_tenant_name) : undefined,
        detail: String(a.detail || ''),
      })),
    };
  } catch (err) {
    console.error('Could not load normalized PostgreSQL store:', (err as Error).message);
    return null;
  }
}

export function syncSessionToPg(
  tokenHash: string,
  user: unknown,
  credential: string,
  expiresAt: number
): void {
  const db = getNormalizedPgPool();
  if (!db) return;
  void db
    .query(
      `INSERT INTO saas_sessions (token_hash, user_json, credential, expires_at)
       VALUES ($1, $2::jsonb, $3, $4)
       ON CONFLICT (token_hash) DO UPDATE SET
         user_json = EXCLUDED.user_json,
         credential = EXCLUDED.credential,
         expires_at = EXCLUDED.expires_at`,
      [tokenHash, JSON.stringify(user), credential, expiresAt]
    )
    .catch((err) => console.error('Could not save session to PG:', (err as Error).message));
}

export function deleteSessionFromPg(tokenHash: string): void {
  const db = getNormalizedPgPool();
  if (!db) return;
  void db
    .query('DELETE FROM saas_sessions WHERE token_hash = $1', [tokenHash])
    .catch((err) => console.error('Could not delete session from PG:', (err as Error).message));
}

// ---------------------------------------------------------------------------
// Local JSON fallback for double-entry ledger (preview without DATABASE_URL)
// ---------------------------------------------------------------------------
interface LocalAccountingStore {
  accounts: GlAccount[];
  entries: JournalEntry[];
}

function readLocalAccounting(): LocalAccountingStore {
  try {
    if (accountingFilePath && fs.existsSync(accountingFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(accountingFilePath, 'utf8')) as Partial<LocalAccountingStore>;
      return {
        accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      };
    }
  } catch {
    // Fallback to empty store
  }
  return { accounts: [], entries: [] };
}

function writeLocalAccounting(store: LocalAccountingStore): void {
  if (!accountingFilePath) return;
  fs.mkdirSync(path.dirname(accountingFilePath), { recursive: true });
  const tmp = `${accountingFilePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, accountingFilePath);
}

function computeOverviewFromLists(
  tenantId: string,
  currency: string,
  accounts: GlAccount[],
  entries: JournalEntry[]
): AccountingOverview {
  const debitMap = new Map<string, number>();
  const creditMap = new Map<string, number>();
  for (const e of entries) {
    for (const l of e.lines) {
      debitMap.set(l.accountId, (debitMap.get(l.accountId) ?? 0) + l.debitCents);
      creditMap.set(l.accountId, (creditMap.get(l.accountId) ?? 0) + l.creditCents);
    }
  }
  const balances: GlAccountBalance[] = accounts
    .slice()
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((a) => {
      const d = debitMap.get(a.id) ?? 0;
      const c = creditMap.get(a.id) ?? 0;
      const balanceCents = a.normalBalance === 'debit' ? d - c : c - d;
      return {
        ...a,
        debitTotalCents: d,
        creditTotalCents: c,
        balanceCents,
      };
    });

  let totalDebitCents = 0;
  let totalCreditCents = 0;
  let assetsCents = 0;
  let liabilitiesCents = 0;
  let equityBaseCents = 0;
  let revenueCents = 0;
  let expenseCents = 0;

  for (const b of balances) {
    totalDebitCents += b.debitTotalCents;
    totalCreditCents += b.creditTotalCents;
    if (b.type === 'asset') assetsCents += b.balanceCents;
    else if (b.type === 'liability') liabilitiesCents += b.balanceCents;
    else if (b.type === 'equity') equityBaseCents += b.balanceCents;
    else if (b.type === 'revenue') revenueCents += b.balanceCents;
    else if (b.type === 'expense') expenseCents += b.balanceCents;
  }
  const netIncomeCents = revenueCents - expenseCents;
  const equityCents = equityBaseCents + netIncomeCents;
  const eqDiff = assetsCents - (liabilitiesCents + equityCents);

  const sortedEntries = entries
    .slice()
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.postedAt.localeCompare(a.postedAt));

  return {
    storageMode: getActiveStorageMode(),
    currency,
    accounts: balances,
    entries: sortedEntries.filter((e) => e.tenantId === tenantId).slice(0, 200),
    trialBalance: {
      totalDebitCents,
      totalCreditCents,
      differenceCents: totalDebitCents - totalCreditCents,
      balanced: totalDebitCents === totalCreditCents,
    },
    profitAndLoss: {
      revenueCents,
      expenseCents,
      netIncomeCents,
    },
    balanceSheet: {
      assetsCents,
      liabilitiesCents,
      equityCents,
      equationBalanced: eqDiff === 0,
      equationDifferenceCents: eqDiff,
    },
    tables: NORMALIZED_TABLES,
  };
}

// ---------------------------------------------------------------------------
// Public Double-Entry Accounting Operations (PostgreSQL or JSON fallback)
// ---------------------------------------------------------------------------
export async function ensureDefaultChartOfAccounts(
  tenantId: string,
  currency: string
): Promise<GlAccount[]> {
  const cur = currency === 'UGX' ? 'UGX' : 'ZAR';
  const db = getNormalizedPgPool();
  if (db) {
    const existing = await db.query(
      'SELECT * FROM gl_accounts WHERE tenant_id = $1 ORDER BY code ASC',
      [tenantId]
    );
    if (existing.rows.length > 0) {
      return existing.rows.map(rowToGlAccount);
    }
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      for (const def of DEFAULT_CHART_OF_ACCOUNTS) {
        const id = `gla_${crypto.createHash('sha256').update(`${tenantId}:${def.code}`).digest('hex').slice(0, 12)}`;
        await client.query(
          `INSERT INTO gl_accounts (id, tenant_id, code, name, type, normal_balance, currency, description, is_system, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,TRUE)
           ON CONFLICT (tenant_id, code) DO NOTHING`,
          [id, tenantId, def.code, def.name, def.type, normalBalanceForType(def.type), cur, def.description]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    const seeded = await db.query(
      'SELECT * FROM gl_accounts WHERE tenant_id = $1 ORDER BY code ASC',
      [tenantId]
    );
    return seeded.rows.map(rowToGlAccount);
  }

  const store = readLocalAccounting();
  const mine = store.accounts.filter((a) => a.tenantId === tenantId);
  if (mine.length > 0) return mine;
  const now = new Date().toISOString();
  const created: GlAccount[] = DEFAULT_CHART_OF_ACCOUNTS.map((def) => ({
    id: `gla_${crypto.createHash('sha256').update(`${tenantId}:${def.code}`).digest('hex').slice(0, 12)}`,
    tenantId,
    code: def.code,
    name: def.name,
    type: def.type,
    normalBalance: normalBalanceForType(def.type),
    currency: cur,
    description: def.description,
    isSystem: true,
    active: true,
    createdAt: now,
  }));
  store.accounts.push(...created);
  writeLocalAccounting(store);
  return created;
}

function rowToGlAccount(r: Record<string, unknown>): GlAccount {
  const type = String(r.type) as GlAccountType;
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    code: String(r.code),
    name: String(r.name),
    type,
    normalBalance: r.normal_balance === 'credit' ? 'credit' : 'debit',
    currency: String(r.currency || 'ZAR').trim(),
    description: String(r.description || ''),
    isSystem: Boolean(r.is_system),
    active: r.active !== false,
    createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : new Date().toISOString(),
  };
}

export async function getAccountingOverview(
  tenantId: string,
  currency: string
): Promise<AccountingOverview> {
  const cur = currency === 'UGX' ? 'UGX' : 'ZAR';
  const accounts = await ensureDefaultChartOfAccounts(tenantId, cur);
  const db = getNormalizedPgPool();
  if (db) {
    const entriesRes = await db.query(
      `SELECT * FROM journal_entries
       WHERE tenant_id = $1
       ORDER BY entry_date DESC, posted_at DESC
       LIMIT 200`,
      [tenantId]
    );
    const linesRes = await db.query(
      `SELECT l.*, a.code AS account_code, a.name AS account_name
       FROM journal_lines l
       JOIN gl_accounts a ON a.id = l.account_id
       WHERE l.tenant_id = $1`,
      [tenantId]
    );
    const linesByEntry = new Map<string, JournalLine[]>();
    for (const r of linesRes.rows) {
      const eid = String(r.entry_id);
      const list = linesByEntry.get(eid) ?? [];
      list.push({
        id: String(r.id),
        entryId: eid,
        accountId: String(r.account_id),
        accountCode: String(r.account_code),
        accountName: String(r.account_name),
        debitCents: toIntCents(r.debit_cents),
        creditCents: toIntCents(r.credit_cents),
        memo: String(r.memo || ''),
        contactRef: r.contact_ref ? String(r.contact_ref) : undefined,
      });
      linesByEntry.set(eid, list);
    }
    const entries: JournalEntry[] = entriesRes.rows.map((e) => {
      const lines = linesByEntry.get(String(e.id)) ?? [];
      const totalDebitCents = lines.reduce((s, l) => s + l.debitCents, 0);
      const totalCreditCents = lines.reduce((s, l) => s + l.creditCents, 0);
      return {
        id: String(e.id),
        tenantId: String(e.tenant_id),
        entryNumber: String(e.entry_number),
        entryDate: e.entry_date instanceof Date ? e.entry_date.toISOString().slice(0, 10) : String(e.entry_date).slice(0, 10),
        memo: String(e.memo || ''),
        reference: String(e.reference || ''),
        sourceType: String(e.source_type || 'manual') as JournalSourceType,
        sourceId: e.source_id ? String(e.source_id) : undefined,
        idempotencyKey: e.idempotency_key ? String(e.idempotency_key) : undefined,
        currency: String(e.currency || cur).trim(),
        status: e.status === 'reversed' ? 'reversed' : 'posted',
        reversedByEntryId: e.reversed_by_entry_id ? String(e.reversed_by_entry_id) : undefined,
        reversalOfEntryId: e.reversal_of_entry_id ? String(e.reversal_of_entry_id) : undefined,
        createdBy: String(e.created_by || ''),
        postedAt: new Date(String(e.posted_at)).toISOString(),
        totalDebitCents,
        totalCreditCents,
        lines,
      };
    });
    return computeOverviewFromLists(tenantId, cur, accounts, entries);
  }

  const store = readLocalAccounting();
  const tenantEntries = store.entries.filter((e) => e.tenantId === tenantId);
  return computeOverviewFromLists(tenantId, cur, accounts, tenantEntries);
}

export async function createGlAccount(
  tenantId: string,
  currency: string,
  input: CreateGlAccountInput
): Promise<GlAccount> {
  const code = String(input.code || '').trim().toUpperCase().slice(0, 24);
  const name = String(input.name || '').trim().slice(0, 160);
  const type = input.type;
  const description = String(input.description || '').trim().slice(0, 300);
  const cur = (input.currency || currency || 'ZAR').trim().toUpperCase().slice(0, 3);
  if (!/^[A-Z0-9.-]{2,24}$/.test(code)) {
    throw new Error('Account code must be 2–24 letters, digits, dots, or hyphens.');
  }
  if (!name) throw new Error('Account name is required.');
  if (!['asset', 'liability', 'equity', 'revenue', 'expense'].includes(type)) {
    throw new Error('Invalid account type.');
  }
  await ensureDefaultChartOfAccounts(tenantId, cur);
  const id = acctUid('gla');
  const normalBalance = normalBalanceForType(type);
  const db = getNormalizedPgPool();
  if (db) {
    const res = await db.query(
      `INSERT INTO gl_accounts (id, tenant_id, code, name, type, normal_balance, currency, description, is_system, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,FALSE,TRUE)
       RETURNING *`,
      [id, tenantId, code, name, type, normalBalance, cur, description]
    );
    return rowToGlAccount(res.rows[0]);
  }
  const store = readLocalAccounting();
  if (store.accounts.some((a) => a.tenantId === tenantId && a.code === code)) {
    throw new Error(`Account code ${code} already exists.`);
  }
  const acct: GlAccount = {
    id,
    tenantId,
    code,
    name,
    type,
    normalBalance,
    currency: cur,
    description,
    isSystem: false,
    active: true,
    createdAt: new Date().toISOString(),
  };
  store.accounts.push(acct);
  writeLocalAccounting(store);
  return acct;
}

export async function updateGlAccount(
  tenantId: string,
  accountId: string,
  patch: { name?: string; description?: string; active?: boolean }
): Promise<GlAccount> {
  const db = getNormalizedPgPool();
  if (db) {
    const found = await db.query(
      'SELECT * FROM gl_accounts WHERE id = $1 AND tenant_id = $2',
      [accountId, tenantId]
    );
    if (!found.rows.length) throw new Error('Account not found.');
    const cur = found.rows[0];
    const nextName = typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 160) : String(cur.name);
    const nextDesc = typeof patch.description === 'string' ? patch.description.trim().slice(0, 300) : String(cur.description || '');
    const nextActive = typeof patch.active === 'boolean' ? patch.active : Boolean(cur.active);
    const updated = await db.query(
      `UPDATE gl_accounts SET name = $1, description = $2, active = $3
       WHERE id = $4 AND tenant_id = $5 RETURNING *`,
      [nextName, nextDesc, nextActive, accountId, tenantId]
    );
    return rowToGlAccount(updated.rows[0]);
  }
  const store = readLocalAccounting();
  const acct = store.accounts.find((a) => a.id === accountId && a.tenantId === tenantId);
  if (!acct) throw new Error('Account not found.');
  if (typeof patch.name === 'string' && patch.name.trim()) acct.name = patch.name.trim().slice(0, 160);
  if (typeof patch.description === 'string') acct.description = patch.description.trim().slice(0, 300);
  if (typeof patch.active === 'boolean') acct.active = patch.active;
  writeLocalAccounting(store);
  return acct;
}

export async function postJournalEntry(
  tenantId: string,
  currency: string,
  createdBy: string,
  input: CreateJournalEntryInput
): Promise<{ entry: JournalEntry; duplicate: boolean }> {
  const cur = (input.currency || currency || 'ZAR').trim().toUpperCase().slice(0, 3);
  const entryDate = isValidYmd(String(input.entryDate || '')) ? input.entryDate : todayYmd();
  const memo = String(input.memo || '').trim().slice(0, 400);
  const reference = String(input.reference || '').trim().slice(0, 120);
  const sourceType: JournalSourceType =
    input.sourceType &&
    ['manual', 'invoice', 'payment', 'bill', 'bill_payment', 'wallet', 'reversal'].includes(input.sourceType)
      ? input.sourceType
      : 'manual';
  const idempotencyKey = input.idempotencyKey ? String(input.idempotencyKey).trim().slice(0, 160) : undefined;
  if (!memo) throw new Error('Journal entry memo is required.');
  if (!Array.isArray(input.lines) || input.lines.length < 2) {
    throw new Error('A double-entry journal requires at least 2 lines (one debit and one credit).');
  }

  const normalizedLines = input.lines.map((l) => {
    const debitCents = toIntCents(l.debitCents);
    const creditCents = toIntCents(l.creditCents);
    if ((debitCents > 0 && creditCents > 0) || (debitCents === 0 && creditCents === 0)) {
      throw new Error('Each journal line must have either a positive debit OR a positive credit.');
    }
    return {
      accountId: String(l.accountId || '').trim(),
      debitCents,
      creditCents,
      memo: String(l.memo || '').trim().slice(0, 240),
      contactRef: l.contactRef ? String(l.contactRef).trim().slice(0, 120) : undefined,
    };
  });

  const totalDebitCents = normalizedLines.reduce((s, l) => s + l.debitCents, 0);
  const totalCreditCents = normalizedLines.reduce((s, l) => s + l.creditCents, 0);
  if (totalDebitCents <= 0 || totalDebitCents !== totalCreditCents) {
    throw new Error(
      `Entry is out of balance: debits (${totalDebitCents}¢) must equal credits (${totalCreditCents}¢).`
    );
  }

  const accounts = await ensureDefaultChartOfAccounts(tenantId, cur);
  const acctMap = new Map(accounts.map((a) => [a.id, a]));
  for (const l of normalizedLines) {
    const acct = acctMap.get(l.accountId);
    if (!acct) throw new Error('One or more selected accounts do not exist in this workspace.');
    if (!acct.active) throw new Error(`Account ${acct.code} (${acct.name}) is inactive.`);
  }

  const db = getNormalizedPgPool();
  if (db) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      if (idempotencyKey) {
        const dup = await client.query(
          'SELECT id FROM journal_entries WHERE tenant_id = $1 AND idempotency_key = $2',
          [tenantId, idempotencyKey]
        );
        if (dup.rows.length > 0) {
          await client.query('COMMIT');
          const overview = await getAccountingOverview(tenantId, cur);
          const found = overview.entries.find((e) => e.id === String(dup.rows[0].id));
          if (found) return { entry: found, duplicate: true };
        }
      }
      const seqRes = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM journal_entries WHERE tenant_id = $1',
        [tenantId]
      );
      const nextNum = Number(seqRes.rows[0]?.cnt ?? 0) + 1;
      const entryNumber = `JE-${String(nextNum).padStart(5, '0')}`;
      const entryId = acctUid('jrn');
      const postedAt = new Date().toISOString();

      await client.query(
        `INSERT INTO journal_entries (
           id, tenant_id, entry_number, entry_date, memo, reference, source_type,
           source_id, idempotency_key, currency, status, created_by, posted_at
         ) VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,'posted',$11,$12::timestamptz)`,
        [
          entryId,
          tenantId,
          entryNumber,
          entryDate,
          memo,
          reference,
          sourceType,
          input.sourceId ?? null,
          idempotencyKey ?? null,
          cur,
          createdBy,
          postedAt,
        ]
      );

      const savedLines: JournalLine[] = [];
      for (const l of normalizedLines) {
        const lineId = acctUid('jln');
        const acct = acctMap.get(l.accountId)!;
        await client.query(
          `INSERT INTO journal_lines (id, entry_id, tenant_id, account_id, debit_cents, credit_cents, memo, contact_ref)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [lineId, entryId, tenantId, l.accountId, l.debitCents, l.creditCents, l.memo, l.contactRef ?? null]
        );
        savedLines.push({
          id: lineId,
          entryId,
          accountId: acct.id,
          accountCode: acct.code,
          accountName: acct.name,
          debitCents: l.debitCents,
          creditCents: l.creditCents,
          memo: l.memo,
          contactRef: l.contactRef,
        });
      }
      await client.query('COMMIT');
      return {
        duplicate: false,
        entry: {
          id: entryId,
          tenantId,
          entryNumber,
          entryDate,
          memo,
          reference,
          sourceType,
          sourceId: input.sourceId,
          idempotencyKey,
          currency: cur,
          status: 'posted',
          createdBy,
          postedAt,
          totalDebitCents,
          totalCreditCents,
          lines: savedLines,
        },
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const store = readLocalAccounting();
  if (idempotencyKey) {
    const existing = store.entries.find(
      (e) => e.tenantId === tenantId && e.idempotencyKey === idempotencyKey
    );
    if (existing) return { entry: existing, duplicate: true };
  }
  const count = store.entries.filter((e) => e.tenantId === tenantId).length;
  const entryId = acctUid('jrn');
  const postedAt = new Date().toISOString();
  const savedLines: JournalLine[] = normalizedLines.map((l) => {
    const acct = acctMap.get(l.accountId)!;
    return {
      id: acctUid('jln'),
      entryId,
      accountId: acct.id,
      accountCode: acct.code,
      accountName: acct.name,
      debitCents: l.debitCents,
      creditCents: l.creditCents,
      memo: l.memo,
      contactRef: l.contactRef,
    };
  });
  const entry: JournalEntry = {
    id: entryId,
    tenantId,
    entryNumber: `JE-${String(count + 1).padStart(5, '0')}`,
    entryDate,
    memo,
    reference,
    sourceType,
    sourceId: input.sourceId,
    idempotencyKey,
    currency: cur,
    status: 'posted',
    createdBy,
    postedAt,
    totalDebitCents,
    totalCreditCents,
    lines: savedLines,
  };
  store.entries.unshift(entry);
  writeLocalAccounting(store);
  return { entry, duplicate: false };
}

export async function reverseJournalEntry(
  tenantId: string,
  entryId: string,
  createdBy: string,
  reason?: string
): Promise<JournalEntry> {
  const overview = await getAccountingOverview(tenantId, 'ZAR');
  const original = overview.entries.find((e) => e.id === entryId);
  if (!original) throw new Error('Journal entry not found.');
  if (original.status === 'reversed') throw new Error('This journal entry has already been reversed.');

  const { entry: reversal } = await postJournalEntry(tenantId, original.currency, createdBy, {
    entryDate: todayYmd(),
    memo: `Reversal of ${original.entryNumber}: ${reason?.trim() || original.memo}`.slice(0, 400),
    reference: original.entryNumber,
    currency: original.currency,
    sourceType: 'reversal',
    sourceId: original.id,
    idempotencyKey: `rev:${original.id}`,
    lines: original.lines.map((l) => ({
      accountId: l.accountId,
      debitCents: l.creditCents,
      creditCents: l.debitCents,
      memo: `Reversal — ${l.memo || original.memo}`.slice(0, 240),
      contactRef: l.contactRef,
    })),
  });

  const db = getNormalizedPgPool();
  if (db) {
    await db.query(
      `UPDATE journal_entries SET status = 'reversed', reversed_by_entry_id = $1
       WHERE id = $2 AND tenant_id = $3`,
      [reversal.id, original.id, tenantId]
    );
    await db.query(
      `UPDATE journal_entries SET reversal_of_entry_id = $1
       WHERE id = $2 AND tenant_id = $3`,
      [original.id, reversal.id, tenantId]
    );
  } else {
    const store = readLocalAccounting();
    const o = store.entries.find((e) => e.id === original.id && e.tenantId === tenantId);
    const r = store.entries.find((e) => e.id === reversal.id && e.tenantId === tenantId);
    if (o) {
      o.status = 'reversed';
      o.reversedByEntryId = reversal.id;
    }
    if (r) r.reversalOfEntryId = original.id;
    writeLocalAccounting(store);
  }
  return { ...reversal, reversalOfEntryId: original.id };
}

export async function syncWorkspaceToAccounting(
  tenantId: string,
  workspace: Record<string, unknown>,
  currency: string,
  createdBy: string
): Promise<{ postedCount: number; skippedCount: number }> {
  const cur = currency === 'UGX' ? 'UGX' : 'ZAR';
  const accounts = await ensureDefaultChartOfAccounts(tenantId, cur);
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  const cash = byCode.get('1000');
  const verto = byCode.get('1020');
  const ar = byCode.get('1100');
  const ap = byCode.get('2000');
  const rev = byCode.get('4000');
  const expGeneral = byCode.get('5000');
  const expTravel = byCode.get('5100');
  const expSupplies = byCode.get('5200');
  if (!cash || !verto || !ar || !ap || !rev || !expGeneral || !expTravel || !expSupplies) {
    throw new Error('Default chart of accounts is incomplete.');
  }

  let postedCount = 0;
  let skippedCount = 0;
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

  // 1. School invoices + payments
  for (const inv of list(workspace.invoices)) {
    const id = String(inv.id || '');
    const total = amountToCents(inv.total ?? inv.amount ?? inv.amountDue);
    if (!id || total <= 0) continue;
    const dueDate = isValidYmd(String(inv.dueDate || inv.issueDate || ''))
      ? String(inv.dueDate || inv.issueDate)
      : todayYmd();
    const label = String(inv.invoiceNumber || inv.reference || id);
    const res = await postJournalEntry(tenantId, cur, createdBy, {
      entryDate: dueDate,
      memo: `Invoice ${label}${inv.learnerName ? ` — ${inv.learnerName}` : ''}`,
      reference: label,
      currency: cur,
      sourceType: 'invoice',
      sourceId: id,
      idempotencyKey: `ws_inv:${id}`,
      lines: [
        { accountId: ar.id, debitCents: total, creditCents: 0, memo: `Receivable for ${label}` },
        { accountId: rev.id, debitCents: 0, creditCents: total, memo: `Revenue for ${label}` },
      ],
    });
    if (res.duplicate) skippedCount += 1;
    else postedCount += 1;

    const paid = amountToCents(inv.amountPaid ?? inv.paidAmount);
    if (paid > 0) {
      const pRes = await postJournalEntry(tenantId, cur, createdBy, {
        entryDate: todayYmd(),
        memo: `Payment received for ${label}`,
        reference: label,
        currency: cur,
        sourceType: 'payment',
        sourceId: id,
        idempotencyKey: `ws_inv_pay:${id}:${paid}`,
        lines: [
          { accountId: cash.id, debitCents: paid, creditCents: 0, memo: `Deposit for ${label}` },
          { accountId: ar.id, debitCents: 0, creditCents: paid, memo: `Clear AR for ${label}` },
        ],
      });
      if (pRes.duplicate) skippedCount += 1;
      else postedCount += 1;
    }
  }

  // 2. Salon / Booking payments
  for (const bk of list(workspace.bookings)) {
    const id = String(bk.id || '');
    const payments = list(bk.payments);
    for (const p of payments) {
      const pid = String(p.id || '');
      const amt = amountToCents(p.amount);
      if (!id || !pid || amt <= 0) continue;
      const dt = isValidYmd(String(p.date || '').slice(0, 10)) ? String(p.date).slice(0, 10) : todayYmd();
      const res = await postJournalEntry(tenantId, cur, createdBy, {
        entryDate: dt,
        memo: `Booking payment — ${String(bk.serviceName || bk.clientName || id)}`,
        reference: String(p.reference || pid),
        currency: cur,
        sourceType: 'payment',
        sourceId: pid,
        idempotencyKey: `ws_bk_pay:${id}:${pid}`,
        lines: [
          { accountId: cash.id, debitCents: amt, creditCents: 0, memo: 'Cash/bank received' },
          { accountId: rev.id, debitCents: 0, creditCents: amt, memo: 'Service revenue' },
        ],
      });
      if (res.duplicate) skippedCount += 1;
      else postedCount += 1;
    }
  }

  // 3. Bills & Expenses (AP) — including Verto card-linked bills
  for (const bill of list(workspace.bills)) {
    const id = String(bill.id || '');
    const amt = amountToCents(bill.amount ?? bill.total);
    if (!id || amt <= 0) continue;
    const cat = String(bill.category || '').toLowerCase();
    const expAcct =
      cat.includes('fuel') || cat.includes('travel') || cat.includes('driver') || cat.includes('transport')
        ? expTravel
        : cat.includes('suppl') || cat.includes('stock') || cat.includes('inventory')
        ? expSupplies
        : expGeneral;
    const paidByCard = Boolean(bill.vertoCardId || String(bill.paymentMethod || '').toLowerCase().includes('card'));
    const creditAcct = paidByCard ? verto : ap;
    const dt = isValidYmd(String(bill.dueDate || bill.date || '').slice(0, 10))
      ? String(bill.dueDate || bill.date).slice(0, 10)
      : todayYmd();
    const vendor = String(bill.vendorName || bill.supplier || 'Supplier');
    const res = await postJournalEntry(tenantId, cur, createdBy, {
      entryDate: dt,
      memo: `Bill / Expense — ${vendor}${bill.description ? ` (${String(bill.description).slice(0, 80)})` : ''}`,
      reference: String(bill.invoiceRef || bill.reference || id),
      currency: cur,
      sourceType: 'bill',
      sourceId: id,
      idempotencyKey: `ws_bill:${id}`,
      lines: [
        { accountId: expAcct.id, debitCents: amt, creditCents: 0, memo: vendor },
        { accountId: creditAcct.id, debitCents: 0, creditCents: amt, memo: paidByCard ? 'Verto virtual card spend' : 'Accounts payable' },
      ],
    });
    if (res.duplicate) skippedCount += 1;
    else postedCount += 1;

    if (String(bill.status || '').toLowerCase() === 'paid' && !paidByCard) {
      const pRes = await postJournalEntry(tenantId, cur, createdBy, {
        entryDate: todayYmd(),
        memo: `Bill paid — ${vendor}`,
        reference: String(bill.invoiceRef || id),
        currency: cur,
        sourceType: 'bill_payment',
        sourceId: id,
        idempotencyKey: `ws_bill_paid:${id}`,
        lines: [
          { accountId: ap.id, debitCents: amt, creditCents: 0, memo: `Settle AP for ${vendor}` },
          { accountId: cash.id, debitCents: 0, creditCents: amt, memo: 'Bank payment' },
        ],
      });
      if (pRes.duplicate) skippedCount += 1;
      else postedCount += 1;
    }
  }

  return { postedCount, skippedCount };
}
