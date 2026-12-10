import crypto from 'node:crypto';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export const ROLES = {
  SYSTEM_ADMIN: 'SYSTEM_ADMIN',
  FINANCE_MANAGER: 'FINANCE_MANAGER',
  DEPOSIT_OFFICER: 'DEPOSIT_OFFICER',
  SUPPORT_AGENT: 'SUPPORT_AGENT',
  AUDITOR: 'AUDITOR'
};

export const ROLE_PERMISSIONS = {
  SYSTEM_ADMIN: new Set([
    'VIEW_DASHBOARD', 'MANAGE_USERS', 'REVIEW_DEPOSITS', 'MANAGE_SERVICES',
    'MANAGE_PROVIDERS', 'VIEW_FINANCE', 'EXPORT_REPORTS', 'MANAGE_STAFF',
    'VIEW_AUDIT_LOGS', 'MANAGE_BACKUPS', 'RECONCILE_ORDERS', 'RESOLVE_TICKETS'
  ]),
  FINANCE_MANAGER: new Set([
    'VIEW_DASHBOARD', 'REVIEW_DEPOSITS', 'VIEW_FINANCE', 'EXPORT_REPORTS',
    'VIEW_AUDIT_LOGS', 'RECONCILE_ORDERS', 'MANAGE_SERVICES'
  ]),
  DEPOSIT_OFFICER: new Set([
    'VIEW_DASHBOARD', 'REVIEW_DEPOSITS', 'VIEW_AUDIT_LOGS'
  ]),
  SUPPORT_AGENT: new Set([
    'VIEW_DASHBOARD', 'MANAGE_USERS', 'RESOLVE_TICKETS', 'RECONCILE_ORDERS'
  ]),
  AUDITOR: new Set([
    'VIEW_DASHBOARD', 'VIEW_FINANCE', 'EXPORT_REPORTS', 'VIEW_AUDIT_LOGS'
  ])
};

export function hasPermission(role, permission) {
  const perms = ROLE_PERMISSIONS[role];
  return Boolean(perms && perms.has(permission));
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const actualBuf = crypto.scryptSync(String(password), salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function signToken(payload, ttlSeconds = 60 * 60 * 24 * 7) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signatureHeader.replace(/^sha256=/i, '').trim();
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function writeAuditLog(db, { actorId, actorRole, action, targetType, targetId, before = null, after = null, reason = null, ipAddress = null }) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, before_json, after_json, reason, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    actorId,
    actorRole,
    action,
    targetType,
    targetId,
    before ? JSON.stringify(before) : null,
    after ? JSON.stringify(after) : null,
    reason,
    ipAddress,
    new Date().toISOString()
  );
}

export function validateYemeniPhone(phone, expectedOperatorCode = null) {
  const cleaned = String(phone || '').replace(/[\s\-+]/g, '').replace(/^967/, '');
  if (!/^7[01378]\d{7}$/.test(cleaned)) {
    return { valid: false, normalized: cleaned, detectedOperator: null, reason: 'رقم الهاتف اليمني غير صحيح (يجب أن يتكون من 9 أرقام يبدأ بـ 77 أو 78 أو 73 أو 71 أو 70)' };
  }
  const prefix = cleaned.slice(0, 2);
  const detectedOperator =
    prefix === '77' || prefix === '78' ? 'YM' :
    prefix === '73' ? 'YOU' :
    prefix === '71' ? 'SABAFON' :
    prefix === '70' ? 'Y' : null;
  if (expectedOperatorCode && detectedOperator && detectedOperator !== expectedOperatorCode) {
    return {
      valid: false,
      normalized: cleaned,
      detectedOperator,
      reason: `الرقم ${cleaned} يتبع شبكة ${detectedOperator} وليس ${expectedOperatorCode}`
    };
  }
  return { valid: true, normalized: cleaned, detectedOperator, reason: null };
}
