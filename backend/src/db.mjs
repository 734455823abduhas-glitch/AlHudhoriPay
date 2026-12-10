import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './security.mjs';

export function createDatabase(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA busy_timeout = 5000;');
  initSchema(db);
  seedInitialCatalog(db);
  return db;
}

export function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction already closed
    }
    throw err;
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT,
      firebase_uid TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      pin_hash TEXT,
      price_region TEXT NOT NULL DEFAULT 'SANAA' CHECK (price_region IN ('SANAA', 'ADEN')),
      custom_price_tier TEXT,
      is_phone_verified INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BLOCKED', 'SUSPENDED')),
      block_reason TEXT,
      failed_login_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_name TEXT NOT NULL,
      device_id TEXT NOT NULL,
      ip_address TEXT,
      token_hash TEXT NOT NULL,
      is_revoked INTEGER NOT NULL DEFAULT 0,
      last_active_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK (purpose IN ('REGISTER', 'RESET_PASSWORD', 'VERIFY_PHONE')),
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      is_used INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_staff (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('SYSTEM_ADMIN', 'FINANCE_MANAGER', 'DEPOSIT_OFFICER', 'SUPPORT_AGENT', 'AUDITOR')),
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ledger_accounts (
      id TEXT PRIMARY KEY,
      account_type TEXT NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'REVENUE', 'EXPENSE', 'EQUITY')),
      owner_user_id TEXT REFERENCES users(id),
      label_ar TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'YER',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wallets (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      currency TEXT NOT NULL DEFAULT 'YER',
      available_fils INTEGER NOT NULL DEFAULT 0 CHECK (available_fils >= 0),
      held_fils INTEGER NOT NULL DEFAULT 0 CHECK (held_fils >= 0),
      total_deposited_fils INTEGER NOT NULL DEFAULT 0 CHECK (total_deposited_fils >= 0),
      total_spent_fils INTEGER NOT NULL DEFAULT 0 CHECK (total_spent_fils >= 0),
      total_refunded_fils INTEGER NOT NULL DEFAULT 0 CHECK (total_refunded_fils >= 0),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ledger_transactions (
      id TEXT PRIMARY KEY,
      reference_no TEXT UNIQUE NOT NULL,
      tx_type TEXT NOT NULL CHECK (tx_type IN ('DEPOSIT_CREDIT', 'RECHARGE_HOLD', 'RECHARGE_COMMIT', 'RECHARGE_REFUND', 'MANUAL_ADJUSTMENT', 'COMMISSION')),
      user_id TEXT REFERENCES users(id),
      description_ar TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id TEXT PRIMARY KEY,
      transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id),
      account_id TEXT NOT NULL REFERENCES ledger_accounts(id),
      entry_side TEXT NOT NULL CHECK (entry_side IN ('DEBIT', 'CREDIT')),
      amount_fils INTEGER NOT NULL CHECK (amount_fils > 0),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      idempotency_key TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id),
      endpoint TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
      response_code INTEGER,
      response_body TEXT,
      created_at TEXT NOT NULL,
      PRIMARY KEY (idempotency_key, user_id, endpoint)
    );

    CREATE TABLE IF NOT EXISTS telecom_operators (
      code TEXT PRIMARY KEY,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      prefixes TEXT NOT NULL,
      connector_mode TEXT NOT NULL DEFAULT 'SANDBOX' CHECK (connector_mode IN ('SANDBOX', 'MANUAL_DISPATCH', 'OFFICIAL_API')),
      is_enabled INTEGER NOT NULL DEFAULT 1,
      min_amount_fils INTEGER NOT NULL DEFAULT 10000,
      max_amount_fils INTEGER NOT NULL DEFAULT 10000000,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS service_packages (
      id TEXT PRIMARY KEY,
      operator_code TEXT NOT NULL REFERENCES telecom_operators(code),
      category TEXT NOT NULL CHECK (category IN ('BALANCE', 'INTERNET', 'CALLS')),
      period TEXT NOT NULL CHECK (period IN ('INSTANT', 'DAILY', 'WEEKLY', 'MONTHLY', 'FEATURED')),
      name_ar TEXT NOT NULL,
      description_ar TEXT NOT NULL,
      quota_label TEXT NOT NULL,
      validity_label TEXT NOT NULL,
      price_sanaa_fils INTEGER NOT NULL CHECK (price_sanaa_fils > 0),
      price_aden_fils INTEGER NOT NULL CHECK (price_aden_fils > 0),
      wholesale_cost_fils INTEGER NOT NULL CHECK (wholesale_cost_fils >= 0),
      commission_fils INTEGER NOT NULL DEFAULT 0 CHECK (commission_fils >= 0),
      discount_fils INTEGER NOT NULL DEFAULT 0 CHECK (discount_fils >= 0),
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_custom_prices (
      user_id TEXT NOT NULL REFERENCES users(id),
      package_id TEXT NOT NULL REFERENCES service_packages(id),
      custom_price_fils INTEGER NOT NULL CHECK (custom_price_fils > 0),
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, package_id)
    );

    CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY,
      name_ar TEXT NOT NULL,
      provider_type TEXT NOT NULL CHECK (provider_type IN ('WHOLESALER', 'AGGREGATOR_API', 'DIRECT_CARRIER')),
      adapter_key TEXT NOT NULL,
      supported_operators TEXT NOT NULL,
      priority INTEGER NOT NULL DEFAULT 100,
      balance_fils INTEGER NOT NULL DEFAULT 0,
      min_order_fils INTEGER NOT NULL DEFAULT 10000,
      max_order_fils INTEGER NOT NULL DEFAULT 10000000,
      cost_rate_bps INTEGER NOT NULL DEFAULT 9700,
      success_count INTEGER NOT NULL DEFAULT 0,
      failure_count INTEGER NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      api_endpoint TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      code TEXT PRIMARY KEY,
      name_ar TEXT NOT NULL,
      account_holder_name TEXT NOT NULL,
      account_number TEXT NOT NULL,
      instructions_ar TEXT NOT NULL,
      supports_webhook INTEGER NOT NULL DEFAULT 0,
      is_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS deposit_requests (
      id TEXT PRIMARY KEY,
      reference_no TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id),
      method_code TEXT NOT NULL REFERENCES payment_methods(code),
      amount_fils INTEGER NOT NULL CHECK (amount_fils > 0),
      provider_txn_ref TEXT NOT NULL,
      receipt_image_uri TEXT,
      sender_note TEXT,
      status TEXT NOT NULL DEFAULT 'UNDER_REVIEW' CHECK (status IN ('UNDER_REVIEW', 'APPROVED', 'REJECTED')),
      reviewed_by TEXT REFERENCES admin_staff(id),
      verified_bank_ref TEXT,
      rejection_reason TEXT,
      ledger_tx_id TEXT REFERENCES ledger_transactions(id),
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      UNIQUE (method_code, provider_txn_ref)
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      id TEXT PRIMARY KEY,
      method_code TEXT NOT NULL,
      external_event_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      processed_at TEXT NOT NULL,
      UNIQUE (method_code, external_event_id)
    );

    CREATE TABLE IF NOT EXISTS recharge_orders (
      id TEXT PRIMARY KEY,
      reference_no TEXT UNIQUE NOT NULL,
      idempotency_key TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id),
      operator_code TEXT NOT NULL REFERENCES telecom_operators(code),
      package_id TEXT REFERENCES service_packages(id),
      service_category TEXT NOT NULL,
      target_phone TEXT NOT NULL,
      price_region TEXT NOT NULL,
      sell_price_fils INTEGER NOT NULL CHECK (sell_price_fils > 0),
      commission_fils INTEGER NOT NULL DEFAULT 0,
      discount_fils INTEGER NOT NULL DEFAULT 0,
      total_charged_fils INTEGER NOT NULL CHECK (total_charged_fils > 0),
      wholesale_cost_fils INTEGER NOT NULL CHECK (wholesale_cost_fils >= 0),
      net_profit_fils INTEGER NOT NULL,
      provider_id TEXT REFERENCES providers(id),
      provider_dispatch_id TEXT,
      status TEXT NOT NULL CHECK (status IN ('NEW', 'PROCESSING', 'SUCCESS', 'FAILED', 'PENDING', 'SETTLING', 'REFUNDED')),
      failure_reason TEXT,
      hold_ledger_tx_id TEXT REFERENCES ledger_transactions(id),
      settle_ledger_tx_id TEXT REFERENCES ledger_transactions(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      title_ar TEXT NOT NULL,
      body_ar TEXT NOT NULL,
      category TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      subject_ar TEXT NOT NULL,
      message_ar TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED')),
      admin_reply TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      reason TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );

    -- Enforce immutability of double-entry lines and audit logs at the database layer
    CREATE TRIGGER IF NOT EXISTS trg_no_update_ledger_entries
    BEFORE UPDATE ON ledger_entries
    BEGIN
      SELECT RAISE(ABORT, 'Immutable ledger_entries cannot be updated');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_no_delete_ledger_entries
    BEFORE DELETE ON ledger_entries
    BEGIN
      SELECT RAISE(ABORT, 'Immutable ledger_entries cannot be deleted');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_no_update_audit_logs
    BEFORE UPDATE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Immutable audit_logs cannot be updated');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_no_delete_audit_logs
    BEFORE DELETE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Immutable audit_logs cannot be deleted');
    END;
  `);
}

function seedInitialCatalog(db) {
  const now = new Date().toISOString();

  // 1. System General Ledger Accounts
  const glAccounts = [
    ['ASSET_BANK_CLEARING', 'ASSET', null, 'حساب المقاصة والتحصيل البنكي والمحافظ'],
    ['EXPENSE_PROVIDER_COST', 'EXPENSE', null, 'تكلفة شراء الرصيد والباقات من المزودين'],
    ['REVENUE_SALES', 'REVENUE', null, 'إيرادات مبيعات الشحن والباقات'],
    ['REVENUE_COMMISSION', 'REVENUE', null, 'إيرادات العمولات والرسوم'],
    ['EQUITY_SYSTEM_CAPITAL', 'EQUITY', null, 'رأس المال التشغيلي للنظام']
  ];
  const insertAcc = db.prepare(`
    INSERT OR IGNORE INTO ledger_accounts (id, account_type, owner_user_id, label_ar, currency, created_at)
    VALUES (?, ?, ?, ?, 'YER', ?)
  `);
  for (const [id, type, owner, label] of glAccounts) {
    insertAcc.run(id, type, owner, label, now);
  }

  // 2. Telecom Operators (Yemen)
  const operators = [
    ['YM', 'يمن موبايل', 'Yemen Mobile', '77,78', 'SANAA' === 'SANAA' ? 'SANDBOX' : 'SANDBOX', 10000, 10000000],
    ['YOU', 'YOU (يو)', 'YOU Yemen', '73', 'SANDBOX', 10000, 10000000],
    ['SABAFON', 'سبأفون', 'SabaFon', '71', 'SANDBOX', 10000, 10000000],
    ['Y', 'واي (Y)', 'Y Telecom', '70', 'SANDBOX', 10000, 5000000]
  ];
  const insertOp = db.prepare(`
    INSERT OR IGNORE INTO telecom_operators (code, name_ar, name_en, prefixes, connector_mode, is_enabled, min_amount_fils, max_amount_fils, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);
  for (const [code, ar, en, prefixes, mode, minF, maxF] of operators) {
    insertOp.run(code, ar, en, prefixes, mode, minF, maxF, now);
  }

  // 3. Payment / Deposit Methods
  const methods = [
    ['JAWALI', 'جوالي', 'مؤسسة الحذوري للخدمات المالية', '770001001 (يرجى التعديل من لوحة الإدارة)', 'قم بالتحويل عبر تطبيق جوالي ثم أدخل رقم العملية المرجعي وأرفق صورة الإشعار.', 1],
    ['JEEB', 'جيب', 'مؤسسة الحذوري للخدمات المالية', '770002002 (يرجى التعديل من لوحة الإدارة)', 'حوّل المبلغ إلى محفظة جيب المعتمدة وأدخل رقم الحوالة بدقة.', 1],
    ['ONECASH', 'ون كاش', 'مؤسسة الحذوري للخدمات المالية', '770003003 (يرجى التعديل من لوحة الإدارة)', 'استخدم الدفع أو التحويل عبر ون كاش ثم ارفع إشعار العملية للمراجعة.', 1],
    ['MOBILE_MONEY', 'موبايل موني', 'مؤسسة الحذوري للخدمات المالية', '770004004 (يرجى التعديل من لوحة الإدارة)', 'أرسل الحوالة عبر موبايل موني وأرفق رقم المرجع وصورة الإيصال.', 0],
    ['KURAIMI', 'بنك الكريمي (مباشر/حاسب)', 'شركة الحذوري للتجارة والخدمات', '3000123456 (يرجى التعديل من لوحة الإدارة)', 'حوّل عبر تطبيق الكريمي جوال أو الإيداع النقدي مع ذكر رقم السند.', 1]
  ];
  const insertMethod = db.prepare(`
    INSERT OR IGNORE INTO payment_methods (code, name_ar, account_holder_name, account_number, instructions_ar, supports_webhook, is_enabled)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `);
  for (const [code, name, holder, acc, instr, wh] of methods) {
    insertMethod.run(code, name, holder, acc, instr, wh);
  }

  // 4. Telecom Packages (Sana'a & Aden dual pricing)
  const packages = [
    ['ym_net_daily', 'YM', 'INTERNET', 'DAILY', 'باقة يمن موبايل اليومية 500 ميجا', 'إنترنت 4G يومي فائق السرعة', '500 MB', '24 ساعة', 30000, 60000, 28500, 1000, 0, 0],
    ['ym_net_weekly', 'YM', 'INTERNET', 'WEEKLY', 'باقة يمن موبايل الأسبوعية 2 جيجا', 'تصفح أسبوعي شامل', '2 GB', '7 أيام', 95000, 190000, 91000, 2000, 0, 1],
    ['ym_net_monthly', 'YM', 'INTERNET', 'MONTHLY', 'باقة مزايا الشهرية 8 جيجا + دقائق', 'إنترنت شهري + مكالمات داخل الشبكة', '8 GB + 300 دقيقة', '30 يوم', 260000, 520000, 250000, 5000, 5000, 1],
    ['ym_calls_monthly', 'YM', 'CALLS', 'MONTHLY', 'باقة المكالمات الشهرية يمن موبايل', '600 دقيقة داخل الشبكة + 60 رسالة', '600 دقيقة', '30 يوم', 150000, 300000, 144000, 3000, 0, 0],
    ['you_net_daily', 'YOU', 'INTERNET', 'DAILY', 'باقة YOU اليومية 400 ميجا', 'باقة يومية سريعة', '400 MB', '24 ساعة', 28000, 55000, 26800, 800, 0, 0],
    ['you_net_monthly', 'YOU', 'INTERNET', 'MONTHLY', 'باقة YOU الشهرية 6 جيجا', 'إنترنت شهري مفتوح السرعة', '6 GB', '30 يوم', 220000, 440000, 211000, 4000, 0, 1],
    ['you_calls_weekly', 'YOU', 'CALLS', 'WEEKLY', 'باقة مكالمات YOU الأسبوعية', '250 دقيقة لجميع الشبكات المحلية', '250 دقيقة', '7 أيام', 80000, 160000, 76500, 1500, 0, 0],
    ['sabafon_net_weekly', 'SABAFON', 'INTERNET', 'WEEKLY', 'باقة سبأفون الأسبوعية 1.5 جيجا', 'تصفح وتواصل اجتماعي', '1.5 GB', '7 أيام', 85000, 170000, 81500, 1500, 0, 0],
    ['sabafon_featured', 'SABAFON', 'INTERNET', 'FEATURED', 'عرض سبأفون المميز 10 جيجا', 'أقوى باقة إنترنت شهرية مميزة', '10 GB', '30 يوم', 310000, 610000, 297000, 6000, 10000, 1],
    ['sabafon_calls_daily', 'SABAFON', 'CALLS', 'DAILY', 'باقة مكالمات سبأفون اليومية', '80 دقيقة داخل الشبكة', '80 دقيقة', '24 ساعة', 25000, 50000, 23800, 700, 0, 0],
    ['y_net_weekly', 'Y', 'INTERNET', 'WEEKLY', 'باقة Y الأسبوعية 1 جيجا', 'إنترنت أسبوعي اقتصادي', '1 GB', '7 أيام', 60000, 120000, 57500, 1000, 0, 0],
    ['y_calls_monthly', 'Y', 'CALLS', 'MONTHLY', 'باقة مكالمات Y الشهرية', '400 دقيقة اتصال محلي', '400 دقيقة', '30 يوم', 120000, 240000, 115000, 2500, 0, 0]
  ];
  const insertPkg = db.prepare(`
    INSERT OR IGNORE INTO service_packages (
      id, operator_code, category, period, name_ar, description_ar, quota_label, validity_label,
      price_sanaa_fils, price_aden_fils, wholesale_cost_fils, commission_fils, discount_fils, is_featured, is_enabled, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const p of packages) {
    insertPkg.run(...p, now);
  }

  // 5. Providers (Multi-Source Adapters + Ledger Account)
  const providers = [
    ['prov_sandbox_main', 'مزود الاختبار التجريبي (Sandbox Adapter)', 'AGGREGATOR_API', 'SANDBOX_SUCCESS', 'YM,YOU,SABAFON,Y', 10, 500000000, 10000, 10000000, 9600, null],
    ['prov_wholesaler_sanaa', 'موزع الجملة الرئيسي - صنعاء (يحتاج ربط)', 'WHOLESALER', 'MANUAL_DISPATCH', 'YM,YOU,SABAFON,Y', 20, 250000000, 10000, 10000000, 9650, null],
    ['prov_direct_ym', 'الحساب التجاري المباشر - يمن موبايل (غير مفعل)', 'DIRECT_CARRIER', 'OFFICIAL_API_REQUIRED', 'YM', 5, 0, 10000, 10000000, 9500, 'https://api.yemenmobile.example/v1']
  ];
  const insertProv = db.prepare(`
    INSERT OR IGNORE INTO providers (
      id, name_ar, provider_type, adapter_key, supported_operators, priority,
      balance_fils, min_order_fils, max_order_fils, cost_rate_bps, is_enabled, api_endpoint, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const [id, name, type, adapter, ops, prio, bal, minO, maxO, rate, ep] of providers) {
    const enabled = adapter === 'SANDBOX_SUCCESS' ? 1 : 0;
    insertProv.run(id, name, type, adapter, ops, prio, bal, minO, maxO, rate, enabled, ep, now, now);
    insertAcc.run(`ASSET_PROVIDER_PREPAID:${id}`, 'ASSET', null, `رصيد الموزع: ${name}`, now);
  }

  // 6. Optional Bootstrap Admin ONLY when ADMIN_BOOTSTRAP_PASSCODE env var is explicitly provided
  const envAdminPass = process.env.ADMIN_BOOTSTRAP_PASSCODE;
  if (envAdminPass && envAdminPass.trim().length >= 8) {
    const existingAdmin = db.prepare('SELECT id FROM admin_staff LIMIT 1').get();
    if (!existingAdmin) {
      db.prepare(`
        INSERT INTO admin_staff (id, username, full_name, email, role, password_hash, is_active, created_at, updated_at)
        VALUES (?, 'admin', 'مدير النظام الرئيسي', 'admin@alhudhori.ye', 'SYSTEM_ADMIN', ?, 1, ?, ?)
      `).run(crypto.randomUUID(), hashPassword(envAdminPass.trim()), now, now);
    }
  }
}

export function ensureUserFinancialAccounts(db, userId, fullName) {
  const now = new Date().toISOString();
  const insertAcc = db.prepare(`
    INSERT OR IGNORE INTO ledger_accounts (id, account_type, owner_user_id, label_ar, currency, created_at)
    VALUES (?, 'LIABILITY', ?, ?, 'YER', ?)
  `);
  insertAcc.run(`LIABILITY_USER_AVAILABLE:${userId}`, userId, `المحفظة المتاحة: ${fullName}`, now);
  insertAcc.run(`LIABILITY_USER_HELD:${userId}`, userId, `الرصيد المحجوز: ${fullName}`, now);
  db.prepare(`
    INSERT OR IGNORE INTO wallets (user_id, currency, available_fils, held_fils, total_deposited_fils, total_spent_fils, total_refunded_fils, updated_at)
    VALUES (?, 'YER', 0, 0, 0, 0, 0, ?)
  `).run(userId, now);
}
