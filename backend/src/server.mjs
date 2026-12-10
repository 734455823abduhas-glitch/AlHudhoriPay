import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase, runInTransaction } from './db.mjs';
import {
  hasPermission,
  hashPassword,
  ROLES,
  sha256,
  verifyPassword,
  verifyToken,
  verifyWebhookSignature,
  writeAuditLog
} from './security.mjs';
import {
  claimFirstAdmin,
  loginAdmin,
  loginUser,
  registerUser,
  requestOtp,
  revokeSession,
  sanitizeUser,
  verifyOtpChallenge
} from './services/authService.mjs';
import {
  approveDepositRequest,
  executeRechargeOrder,
  processVerifiedPaymentWebhook,
  reconcilePendingOrder,
  rejectDepositRequest,
  resolveOrderPricing,
  submitDepositRequest
} from './services/financeService.mjs';
import { ProviderAdapterRegistry } from './providers.mjs';
import { filsToYer, verifyTrialBalance, yerToFils } from './ledger.mjs';
import { generateReport, REPORT_TYPES, reportToCsvExcel, reportToPrintableHtml } from './reports.mjs';
import { createVerifiedBackup } from './backup.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw new Error('حجم الطلب تجاوز الحد المسموح (2MB)');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return { raw, json: raw ? JSON.parse(raw) : {} };
}

export function createApp({
  db = createDatabase(process.env.DB_PATH || path.join(__dirname, '..', 'data', 'alhudhori.sqlite')),
  adapterRegistry = new ProviderAdapterRegistry(),
  backupDir = path.join(__dirname, '..', 'backups'),
  adminWebDir = path.join(__dirname, '..', '..', 'admin-web')
} = {}) {
  function requireUserAuth(req) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const decoded = verifyToken(token);
    if (!decoded || decoded.type !== 'USER') return null;

    const session = db.prepare(`
      SELECT * FROM user_sessions WHERE id = ? AND user_id = ? AND is_revoked = 0
    `).get(decoded.sid, decoded.sub);
    if (!session || new Date(session.expires_at).getTime() < Date.now()) return null;

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(decoded.sub);
    if (!user || user.status !== 'ACTIVE') return null;

    db.prepare('UPDATE user_sessions SET last_active_at = ? WHERE id = ?').run(new Date().toISOString(), session.id);
    return { user, sessionId: session.id };
  }

  function requireAdminAuth(req, requiredPermission = null) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const decoded = verifyToken(token);
    if (!decoded || decoded.type !== 'ADMIN') return { error: 'غير مصرح للوصول إلى لوحة الإدارة', status: 401 };

    const staff = db.prepare('SELECT * FROM admin_staff WHERE id = ? AND is_active = 1').get(decoded.sub);
    if (!staff) return { error: 'حساب الموظف غير نشط', status: 401 };

    if (requiredPermission && !hasPermission(staff.role, requiredPermission)) {
      return { error: `ليس لدى دور (${staff.role}) صلاحية تنفيذ: ${requiredPermission}`, status: 403 };
    }
    return { staff };
  }

  async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const method = req.method;
    const ip = req.socket?.remoteAddress || null;

    // Serve Admin Web Dashboard static files cleanly without wildcard CORS
    if (method === 'GET' && (pathname === '/' || pathname === '/admin' || pathname.startsWith('/admin/'))) {
      const rel = pathname === '/' || pathname === '/admin' || pathname === '/admin/' ? 'index.html' : pathname.replace(/^\/admin\//, '');
      const resolved = path.resolve(adminWebDir, rel);
      if (!resolved.startsWith(path.resolve(adminWebDir) + path.sep) && resolved !== path.resolve(adminWebDir, 'index.html')) {
        return sendJson(res, 403, { error: 'Access denied' });
      }
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        const ext = path.extname(resolved);
        const mime = ext === '.html' ? 'text/html; charset=utf-8'
          : ext === '.css' ? 'text/css; charset=utf-8'
          : ext === '.js' ? 'application/javascript; charset=utf-8'
          : 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime });
        return fs.createReadStream(resolved).pipe(res);
      }
    }

    try {
      // --- HEALTH & SYSTEM STATUS ---
      if (method === 'GET' && pathname === '/api/health') {
        const trial = verifyTrialBalance(db);
        return sendJson(res, 200, { status: 'ok', service: 'Al-Hudhori Pay Backend', ledgerHealthy: trial.isHealthy });
      }

      // --- CLIENT AUTH & ACCOUNT ENDPOINTS ---
      if (method === 'POST' && pathname === '/api/auth/otp/request') {
        const { json } = await readBody(req);
        const { result } = requestOtp(db, { phone: json.phone, purpose: json.purpose || 'REGISTER' });
        return sendJson(res, 200, result);
      }

      if (method === 'POST' && pathname === '/api/auth/register') {
        const { json } = await readBody(req);
        const out = registerUser(db, json);
        return sendJson(res, 201, out);
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const { json } = await readBody(req);
        const out = loginUser(db, { ...json, ipAddress: ip });
        return sendJson(res, 200, out);
      }

      if (method === 'POST' && pathname === '/api/auth/recover') {
        const { json } = await readBody(req);
        verifyOtpChallenge(db, { phone: json.phone, purpose: 'RESET_PASSWORD', code: json.otpCode });
        if (!json.newPassword || String(json.newPassword).length < 6) {
          return sendJson(res, 400, { error: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل' });
        }
        db.prepare('UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE phone = ?')
          .run(hashPassword(json.newPassword), new Date().toISOString(), String(json.phone).replace(/[\s\-+]/g, '').replace(/^967/, ''));
        return sendJson(res, 200, { message: 'تمت استعادة الحساب وتحديث كلمة المرور بنجاح' });
      }

      // --- PUBLIC CATALOG ---
      if (method === 'GET' && pathname === '/api/catalog') {
        const operators = db.prepare('SELECT * FROM telecom_operators WHERE is_enabled = 1').all();
        const packages = db.prepare('SELECT * FROM service_packages WHERE is_enabled = 1').all();
        const paymentMethods = db.prepare('SELECT * FROM payment_methods WHERE is_enabled = 1').all();
        return sendJson(res, 200, { operators, packages, paymentMethods });
      }

      // --- PAYMENT GATEWAY WEBHOOKS ---
      if (method === 'POST' && pathname.startsWith('/api/webhooks/payment/')) {
        const methodCode = pathname.split('/').pop().toUpperCase();
        const { raw, json } = await readBody(req);
        const secret = process.env[`WEBHOOK_SECRET_${methodCode}`];
        const sig = req.headers['x-webhook-signature'];
        if (!verifyWebhookSignature(raw, sig, secret)) {
          return sendJson(res, 401, { error: 'توقيع Webhook غير صالح' });
        }
        const out = processVerifiedPaymentWebhook(db, {
          methodCode,
          externalEventId: json.eventId,
          userId: json.userId,
          amountYer: json.amountYer,
          providerTxnRef: json.providerTxnRef,
          payload: json
        });
        return sendJson(res, 200, out);
      }

      // --- AUTHENTICATED USER ROUTES ---
      if (pathname.startsWith('/api/user/') || pathname.startsWith('/api/wallet') || pathname.startsWith('/api/deposits') || pathname.startsWith('/api/recharge') || pathname.startsWith('/api/notifications') || pathname.startsWith('/api/support')) {
        const auth = requireUserAuth(req);
        if (!auth) return sendJson(res, 401, { error: 'يرجى تسجيل الدخول للمتابعة' });
        const { user, sessionId } = auth;

        if (method === 'GET' && pathname === '/api/user/profile') {
          const sessions = db.prepare('SELECT id, device_name, device_id, ip_address, last_active_at, is_revoked FROM user_sessions WHERE user_id = ? ORDER BY last_active_at DESC').all(user.id);
          return sendJson(res, 200, { user: sanitizeUser(user), sessions });
        }

        if (method === 'PATCH' && pathname === '/api/user/profile') {
          const { json } = await readBody(req);
          const now = new Date().toISOString();
          if (json.fullName) {
            db.prepare('UPDATE users SET full_name = ?, email = COALESCE(?, email), updated_at = ? WHERE id = ?')
              .run(String(json.fullName).trim(), json.email || null, now, user.id);
          }
          const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
          return sendJson(res, 200, { user: sanitizeUser(updated) });
        }

        if (method === 'POST' && pathname === '/api/user/password') {
          const { json } = await readBody(req);
          if (!verifyPassword(json.currentPassword, user.password_hash)) {
            return sendJson(res, 400, { error: 'كلمة المرور الحالية غير صحيحة' });
          }
          if (!json.newPassword || String(json.newPassword).length < 6) {
            return sendJson(res, 400, { error: 'كلمة المرور الجديدة قصيرة جداً' });
          }
          db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
            .run(hashPassword(json.newPassword), new Date().toISOString(), user.id);
          return sendJson(res, 200, { message: 'تم تغيير كلمة المرور بنجاح' });
        }

        if (method === 'POST' && pathname === '/api/user/logout') {
          revokeSession(db, { userId: user.id, sessionId });
          return sendJson(res, 200, { message: 'تم تسجيل الخروج من هذا الجهاز' });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/user/sessions/')) {
          const targetSessionId = pathname.split('/').pop();
          revokeSession(db, { userId: user.id, sessionId: targetSessionId });
          return sendJson(res, 200, { message: 'تم إنهاء الجلسة بنجاح' });
        }

        if (method === 'GET' && pathname === '/api/wallet') {
          const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
          const ledgerStatement = db.prepare(`
            SELECT t.reference_no, t.tx_type, t.description_ar, t.created_at, e.entry_side, e.amount_fils, e.account_id
            FROM ledger_entries e
            JOIN ledger_transactions t ON t.id = e.transaction_id
            WHERE e.account_id LIKE ?
            ORDER BY t.created_at DESC
            LIMIT 100
          `).all(`LIABILITY_USER_%:${user.id}`);
          return sendJson(res, 200, { wallet, ledgerStatement });
        }

        if (method === 'GET' && pathname === '/api/deposits') {
          const deposits = db.prepare('SELECT * FROM deposit_requests WHERE user_id = ? ORDER BY created_at DESC').all(user.id);
          return sendJson(res, 200, { deposits });
        }

        if (method === 'POST' && pathname === '/api/deposits') {
          const { json } = await readBody(req);
          const dep = submitDepositRequest(db, {
            userId: user.id,
            methodCode: json.methodCode,
            amountYer: json.amountYer,
            providerTxnRef: json.providerTxnRef,
            receiptImageUri: json.receiptImageUri || null,
            senderNote: json.senderNote || null,
            idempotencyKey: req.headers['idempotency-key'] || json.idempotencyKey || null
          });
          return sendJson(res, 201, { deposit: dep });
        }

        if (method === 'POST' && pathname === '/api/recharge/quote') {
          const { json } = await readBody(req);
          const quote = resolveOrderPricing(db, {
            userId: user.id,
            operatorCode: json.operatorCode,
            packageId: json.packageId || null,
            customAmountYer: json.customAmountYer || null
          });
          return sendJson(res, 200, { quote });
        }

        if (method === 'POST' && pathname === '/api/recharge/execute') {
          const { json } = await readBody(req);
          const idempotencyKey = req.headers['idempotency-key'] || json.idempotencyKey;
          const order = await executeRechargeOrder(db, adapterRegistry, {
            userId: user.id,
            operatorCode: json.operatorCode,
            targetPhone: json.targetPhone,
            packageId: json.packageId || null,
            customAmountYer: json.customAmountYer || null,
            pin: json.pin || null,
            idempotencyKey
          });
          return sendJson(res, 200, { order });
        }

        if (method === 'GET' && pathname === '/api/recharge/orders') {
          const orders = db.prepare('SELECT * FROM recharge_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100').all(user.id);
          return sendJson(res, 200, { orders });
        }

        if (method === 'GET' && pathname === '/api/notifications') {
          const notifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(user.id);
          return sendJson(res, 200, { notifications });
        }

        if (method === 'POST' && pathname === '/api/support/tickets') {
          const { json } = await readBody(req);
          const now = new Date().toISOString();
          const id = crypto.randomUUID();
          db.prepare('INSERT INTO support_tickets (id, user_id, subject_ar, message_ar, status, created_at, updated_at) VALUES (?, ?, ?, ?, \'OPEN\', ?, ?)')
            .run(id, user.id, String(json.subject || 'استفسار'), String(json.message || ''), now, now);
          return sendJson(res, 201, { ticketId: id });
        }
      }

      // --- ADMIN DASHBOARD API (RBAC PROTECTED) ---
      if (pathname === '/api/admin/bootstrap/status' && method === 'GET') {
        const existing = db.prepare('SELECT id FROM admin_staff LIMIT 1').get();
        return sendJson(res, 200, { needsSetup: !existing });
      }

      if (pathname === '/api/admin/bootstrap/claim' && method === 'POST') {
        const { json } = await readBody(req);
        const result = claimFirstAdmin(db, json);
        return sendJson(res, 201, result);
      }

      if (pathname === '/api/admin/auth/login' && method === 'POST') {
        const { json } = await readBody(req);
        const result = loginAdmin(db, json);
        return sendJson(res, 200, result);
      }

      if (pathname.startsWith('/api/admin/')) {
        if (method === 'GET' && pathname === '/api/admin/overview') {
          const gate = requireAdminAuth(req, 'VIEW_DASHBOARD');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const metrics = db.prepare(`
            SELECT
              (SELECT COALESCE(SUM(amount_fils), 0) FROM deposit_requests WHERE status = 'APPROVED') AS total_deposits_fils,
              (SELECT COALESCE(SUM(total_charged_fils), 0) FROM recharge_orders WHERE status = 'SUCCESS') AS total_sales_fils,
              (SELECT COALESCE(SUM(wholesale_cost_fils), 0) FROM recharge_orders WHERE status = 'SUCCESS') AS total_purchases_fils,
              (SELECT COALESCE(SUM(net_profit_fils), 0) FROM recharge_orders WHERE status = 'SUCCESS') AS total_profit_fils,
              (SELECT COALESCE(SUM(commission_fils), 0) FROM recharge_orders WHERE status = 'SUCCESS') AS total_commissions_fils,
              (SELECT COALESCE(SUM(held_fils), 0) FROM wallets) AS total_held_fils,
              (SELECT COUNT(*) FROM deposit_requests WHERE status = 'UNDER_REVIEW') AS pending_deposits_count,
              (SELECT COUNT(*) FROM recharge_orders WHERE status IN ('PENDING', 'SETTLING')) AS pending_orders_count
          `).get();
          const trial = verifyTrialBalance(db);
          return sendJson(res, 200, { staff: gate.staff, metrics, ledgerHealthy: trial.isHealthy });
        }

        if (method === 'GET' && pathname === '/api/admin/users') {
          const gate = requireAdminAuth(req, 'MANAGE_USERS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const q = (url.searchParams.get('q') || '').trim();
          const users = db.prepare(`
            SELECT u.id, u.phone, u.full_name, u.email, u.price_region, u.status, u.block_reason, u.created_at,
                   COALESCE(w.available_fils, 0) AS available_fils, COALESCE(w.held_fils, 0) AS held_fils
            FROM users u
            LEFT JOIN wallets w ON w.user_id = u.id
            WHERE (? = '' OR u.phone LIKE ? OR u.full_name LIKE ?)
            ORDER BY u.created_at DESC
          `).all(q, `%${q}%`, `%${q}%`);
          return sendJson(res, 200, { users });
        }

        if (method === 'POST' && pathname.match(/^\/api\/admin\/users\/[^/]+\/status$/)) {
          const gate = requireAdminAuth(req, 'MANAGE_USERS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const userId = pathname.split('/')[4];
          const { json } = await readBody(req);
          const nextStatus = json.status === 'BLOCKED' ? 'BLOCKED' : 'ACTIVE';
          const before = db.prepare('SELECT status FROM users WHERE id = ?').get(userId);
          db.prepare('UPDATE users SET status = ?, block_reason = ?, updated_at = ? WHERE id = ?')
            .run(nextStatus, json.reason || null, new Date().toISOString(), userId);
          if (nextStatus === 'BLOCKED') {
            db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(userId);
          }
          writeAuditLog(db, {
            actorId: gate.staff.id, actorRole: gate.staff.role, action: `USER_${nextStatus}`,
            targetType: 'USER', targetId: userId, before, after: { status: nextStatus }, reason: json.reason, ipAddress: ip
          });
          return sendJson(res, 200, { message: 'تم تحديث حالة الحساب' });
        }

        if (method === 'GET' && pathname === '/api/admin/deposits') {
          const gate = requireAdminAuth(req, 'REVIEW_DEPOSITS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const deposits = db.prepare(`
            SELECT d.*, u.full_name, u.phone
            FROM deposit_requests d
            JOIN users u ON u.id = d.user_id
            ORDER BY CASE WHEN d.status = 'UNDER_REVIEW' THEN 0 ELSE 1 END, d.created_at DESC
          `).all();
          return sendJson(res, 200, { deposits });
        }

        if (method === 'POST' && pathname.match(/^\/api\/admin\/deposits\/[^/]+\/approve$/)) {
          const gate = requireAdminAuth(req, 'REVIEW_DEPOSITS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const depositId = pathname.split('/')[4];
          const { json } = await readBody(req);
          const updated = approveDepositRequest(db, {
            depositId, actor: gate.staff, verifiedBankRef: json.verifiedBankRef, ipAddress: ip
          });
          return sendJson(res, 200, { deposit: updated });
        }

        if (method === 'POST' && pathname.match(/^\/api\/admin\/deposits\/[^/]+\/reject$/)) {
          const gate = requireAdminAuth(req, 'REVIEW_DEPOSITS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const depositId = pathname.split('/')[4];
          const { json } = await readBody(req);
          const updated = rejectDepositRequest(db, {
            depositId, actor: gate.staff, reason: json.reason, ipAddress: ip
          });
          return sendJson(res, 200, { deposit: updated });
        }

        if (method === 'GET' && pathname === '/api/admin/packages') {
          const gate = requireAdminAuth(req, 'MANAGE_SERVICES');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const packages = db.prepare('SELECT * FROM service_packages ORDER BY operator_code, category').all();
          const operators = db.prepare('SELECT * FROM telecom_operators').all();
          return sendJson(res, 200, { operators, packages });
        }

        if (method === 'PUT' && pathname.match(/^\/api\/admin\/packages\/[^/]+$/)) {
          const gate = requireAdminAuth(req, 'MANAGE_SERVICES');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const pkgId = pathname.split('/').pop();
          const { json } = await readBody(req);
          const before = db.prepare('SELECT * FROM service_packages WHERE id = ?').get(pkgId);
          if (!before) return sendJson(res, 404, { error: 'الباقة غير موجودة' });
          db.prepare(`
            UPDATE service_packages
            SET price_sanaa_fils = ?, price_aden_fils = ?, wholesale_cost_fils = ?, commission_fils = ?, discount_fils = ?, is_enabled = ?, updated_at = ?
            WHERE id = ?
          `).run(
            yerToFils(json.priceSanaaYer ?? filsToYer(before.price_sanaa_fils)),
            yerToFils(json.priceAdenYer ?? filsToYer(before.price_aden_fils)),
            yerToFils(json.wholesaleCostYer ?? filsToYer(before.wholesale_cost_fils)),
            yerToFils(json.commissionYer ?? filsToYer(before.commission_fils)),
            yerToFils(json.discountYer ?? filsToYer(before.discount_fils)),
            json.isEnabled === false ? 0 : 1,
            new Date().toISOString(),
            pkgId
          );
          const after = db.prepare('SELECT * FROM service_packages WHERE id = ?').get(pkgId);
          writeAuditLog(db, {
            actorId: gate.staff.id, actorRole: gate.staff.role, action: 'UPDATE_PACKAGE_PRICING',
            targetType: 'SERVICE_PACKAGE', targetId: pkgId, before, after, ipAddress: ip
          });
          return sendJson(res, 200, { package: after });
        }

        if (method === 'GET' && pathname === '/api/admin/providers') {
          const gate = requireAdminAuth(req, 'MANAGE_PROVIDERS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const providers = db.prepare('SELECT * FROM providers ORDER BY priority ASC').all();
          return sendJson(res, 200, { providers });
        }

        if (method === 'POST' && pathname === '/api/admin/providers') {
          const gate = requireAdminAuth(req, 'MANAGE_PROVIDERS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const { json } = await readBody(req);
          const id = json.id || `prov_${crypto.randomBytes(4).toString('hex')}`;
          const now = new Date().toISOString();
          runInTransaction(db, () => {
            db.prepare(`
              INSERT INTO providers (id, name_ar, provider_type, adapter_key, supported_operators, priority, balance_fils, min_order_fils, max_order_fils, cost_rate_bps, is_enabled, api_endpoint, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              id, json.nameAr, json.providerType || 'WHOLESALER', json.adapterKey || 'MANUAL_DISPATCH',
              json.supportedOperators || 'YM,YOU,SABAFON,Y', Number(json.priority || 50),
              yerToFils(json.balanceYer || 0), yerToFils(json.minOrderYer || 100), yerToFils(json.maxOrderYer || 100000),
              Number(json.costRateBps || 9650), json.isEnabled ? 1 : 0, json.apiEndpoint || null, now, now
            );
            db.prepare(`INSERT OR IGNORE INTO ledger_accounts (id, account_type, owner_user_id, label_ar, currency, created_at) VALUES (?, 'ASSET', NULL, ?, 'YER', ?)`)
              .run(`ASSET_PROVIDER_PREPAID:${id}`, `رصيد الموزع: ${json.nameAr}`, now);
            writeAuditLog(db, {
              actorId: gate.staff.id, actorRole: gate.staff.role, action: 'CREATE_PROVIDER',
              targetType: 'PROVIDER', targetId: id, after: json, ipAddress: ip
            });
          });
          return sendJson(res, 201, { provider: db.prepare('SELECT * FROM providers WHERE id = ?').get(id) });
        }

        if (method === 'POST' && pathname.match(/^\/api\/admin\/orders\/[^/]+\/reconcile$/)) {
          const gate = requireAdminAuth(req, 'RECONCILE_ORDERS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const orderId = pathname.split('/')[4];
          const { json } = await readBody(req);
          const updated = await reconcilePendingOrder(db, adapterRegistry, {
            orderId, actor: gate.staff, forceOutcome: json.forceOutcome || null
          });
          return sendJson(res, 200, { order: updated });
        }

        if (method === 'GET' && pathname === '/api/admin/orders') {
          const gate = requireAdminAuth(req, 'VIEW_DASHBOARD');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const orders = db.prepare(`
            SELECT o.*, u.full_name, u.phone
            FROM recharge_orders o JOIN users u ON u.id = o.user_id
            ORDER BY o.created_at DESC LIMIT 200
          `).all();
          return sendJson(res, 200, { orders });
        }

        if (method === 'GET' && pathname === '/api/admin/audit-logs') {
          const gate = requireAdminAuth(req, 'VIEW_AUDIT_LOGS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200').all();
          return sendJson(res, 200, { logs });
        }

        if (method === 'GET' && pathname.startsWith('/api/admin/reports/')) {
          const gate = requireAdminAuth(req, 'EXPORT_REPORTS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const reportType = pathname.split('/').pop();
          if (!REPORT_TYPES.includes(reportType)) {
            return sendJson(res, 404, { error: 'نوع التقرير غير موجود' });
          }
          const report = generateReport(db, reportType, {
            fromDate: url.searchParams.get('from'),
            toDate: url.searchParams.get('to')
          });
          const format = url.searchParams.get('format') || 'json';
          if (format === 'csv' || format === 'excel') {
            res.writeHead(200, {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="alhudhori-${reportType}.csv"`
            });
            return res.end(reportToCsvExcel(report));
          }
          if (format === 'html' || format === 'pdf') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return res.end(reportToPrintableHtml(report));
          }
          return sendJson(res, 200, report);
        }

        if (method === 'POST' && pathname === '/api/admin/backups') {
          const gate = requireAdminAuth(req, 'MANAGE_BACKUPS');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const info = await createVerifiedBackup(db, backupDir, 'admin');
          writeAuditLog(db, {
            actorId: gate.staff.id, actorRole: gate.staff.role, action: 'CREATE_BACKUP',
            targetType: 'SYSTEM', targetId: info.fileName, after: info, ipAddress: ip
          });
          return sendJson(res, 201, info);
        }

        if (method === 'GET' && pathname === '/api/admin/staff') {
          const gate = requireAdminAuth(req, 'MANAGE_STAFF');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const staffList = db.prepare('SELECT id, username, full_name, email, role, is_active, created_at FROM admin_staff').all();
          return sendJson(res, 200, { staff: staffList, availableRoles: Object.values(ROLES) });
        }

        if (method === 'POST' && pathname === '/api/admin/staff') {
          const gate = requireAdminAuth(req, 'MANAGE_STAFF');
          if (gate.error) return sendJson(res, gate.status, { error: gate.error });
          const { json } = await readBody(req);
          if (!Object.values(ROLES).includes(json.role)) {
            return sendJson(res, 400, { error: 'الصلاحية غير معروفة' });
          }
          const id = crypto.randomUUID();
          const now = new Date().toISOString();
          db.prepare(`
            INSERT INTO admin_staff (id, username, full_name, email, role, password_hash, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
          `).run(id, json.username, json.fullName, json.email, json.role, hashPassword(json.password), now, now);
          writeAuditLog(db, {
            actorId: gate.staff.id, actorRole: gate.staff.role, action: 'CREATE_ADMIN_STAFF',
            targetType: 'ADMIN_STAFF', targetId: id, after: { username: json.username, role: json.role }, ipAddress: ip
          });
          return sendJson(res, 201, { id });
        }
      }

      return sendJson(res, 404, { error: 'المسار غير موجود' });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || 'خطأ في معالجة الطلب' });
    }
  }

  return { db, adapterRegistry, handler };
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const port = Number(process.env.PORT || 8787);
  const app = createApp();
  const server = http.createServer(app.handler);
  server.listen(port, () => {
    console.log(`Al-Hudhori Pay Backend listening on http://127.0.0.1:${port}`);
  });
}
