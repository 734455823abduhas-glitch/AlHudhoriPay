import crypto from 'node:crypto';
import { ensureUserFinancialAccounts, runInTransaction } from '../db.mjs';
import {
  hashPassword,
  sha256,
  signToken,
  validateYemeniPhone,
  verifyPassword,
  writeAuditLog
} from '../security.mjs';

export function requestOtp(db, { phone, purpose }) {
  const check = validateYemeniPhone(phone);
  if (!check.valid) throw new Error(check.reason);

  const code = String(crypto.randomInt(100000, 999999));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
  const id = crypto.randomUUID();

  db.prepare(`
    INSERT INTO otp_challenges (id, phone, purpose, code_hash, attempts, is_used, expires_at, created_at)
    VALUES (?, ?, ?, ?, 0, 0, ?, ?)
  `).run(id, check.normalized, purpose, sha256(code), expiresAt, now.toISOString());

  const result = { challengeId: id, phone: check.normalized, expiresAt };
  if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_SANDBOX_OTP === 'true') {
    result.sandboxOtpPreview = code;
  }
  return { result, rawCodeForTest: code };
}

export function verifyOtpChallenge(db, { phone, purpose, code }) {
  const check = validateYemeniPhone(phone);
  const normalized = check.normalized;
  const challenge = db.prepare(`
    SELECT * FROM otp_challenges
    WHERE phone = ? AND purpose = ? AND is_used = 0
    ORDER BY created_at DESC LIMIT 1
  `).get(normalized, purpose);

  if (!challenge) throw new Error('لا يوجد رمز تحقق صالح لهذا الرقم');
  if (new Date(challenge.expires_at).getTime() < Date.now()) {
    throw new Error('انتهت صلاحية رمز التحقق OTP');
  }
  if (Number(challenge.attempts) >= 3) {
    throw new Error('تم تجاوز الحد الأقصى لمحاولات إدخال رمز OTP');
  }

  if (challenge.code_hash !== sha256(String(code).trim())) {
    db.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(challenge.id);
    throw new Error('رمز التحقق OTP غير صحيح');
  }

  db.prepare('UPDATE otp_challenges SET is_used = 1 WHERE id = ?').run(challenge.id);
  return true;
}

export function registerUser(db, { phone, fullName, password, pin = null, priceRegion = 'SANAA', otpCode = null, firebaseUid = null, deviceName = 'Android Device', deviceId = 'default' }) {
  const check = validateYemeniPhone(phone);
  if (!check.valid) throw new Error(check.reason);
  if (!fullName || fullName.trim().length < 3) throw new Error('يرجى إدخال الاسم الكامل');
  if (!password || String(password).length < 6) throw new Error('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
  if (pin && !/^\d{4,6}$/.test(String(pin))) throw new Error('رمز العمليات PIN يجب أن يكون 4 إلى 6 أرقام');

  return runInTransaction(db, () => {
    const existing = db.prepare('SELECT id FROM users WHERE phone = ?').get(check.normalized);
    if (existing) throw new Error('رقم الهاتف مسجل مسبقاً');

    if (otpCode) {
      verifyOtpChallenge(db, { phone: check.normalized, purpose: 'REGISTER', code: otpCode });
    }

    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    const region = priceRegion === 'ADEN' ? 'ADEN' : 'SANAA';

    db.prepare(`
      INSERT INTO users (
        id, phone, full_name, firebase_uid, password_hash, pin_hash,
        price_region, is_phone_verified, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
    `).run(
      userId,
      check.normalized,
      fullName.trim(),
      firebaseUid,
      hashPassword(password),
      pin ? hashPassword(pin) : null,
      region,
      otpCode ? 1 : 0,
      now,
      now
    );

    ensureUserFinancialAccounts(db, userId, fullName.trim());
    const session = createUserSession(db, { userId, deviceName, deviceId, ipAddress: null });
    const user = sanitizeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
    return { user, token: session.token, sessionId: session.sessionId };
  });
}

export function loginUser(db, { phone, password, deviceName = 'Android Device', deviceId = 'default', ipAddress = null }) {
  const check = validateYemeniPhone(phone);
  if (!check.valid) throw new Error(check.reason);

  const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(check.normalized);
  if (!user) throw new Error('بيانات الدخول غير صحيحة');
  if (user.status !== 'ACTIVE') {
    throw new Error(`الحساب ${user.status === 'BLOCKED' ? 'محظور' : 'موقوف'}: ${user.block_reason || 'يرجى التواصل مع الدعم الفني'}`);
  }

  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    throw new Error('تم قفل تسجيل الدخول مؤقتاً بسبب محاولات خاطئة متكررة — حاول لاحقاً');
  }

  if (!verifyPassword(password, user.password_hash)) {
    const attempts = Number(user.failed_login_attempts || 0) + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?')
      .run(attempts, lockedUntil, new Date().toISOString(), user.id);
    throw new Error('كلمة المرور غير صحيحة');
  }

  db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?')
    .run(new Date().toISOString(), user.id);

  const session = createUserSession(db, { userId: user.id, deviceName, deviceId, ipAddress });
  return { user: sanitizeUser(user), token: session.token, sessionId: session.sessionId };
}

export function createUserSession(db, { userId, deviceName, deviceId, ipAddress }) {
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const token = signToken({ sub: userId, sid: sessionId, type: 'USER' });

  db.prepare(`
    INSERT INTO user_sessions (id, user_id, device_name, device_id, ip_address, token_hash, is_revoked, last_active_at, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `).run(sessionId, userId, deviceName, deviceId, ipAddress, sha256(token), now.toISOString(), expiresAt, now.toISOString());

  return { sessionId, token, expiresAt };
}

export function revokeSession(db, { userId, sessionId }) {
  db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE id = ? AND user_id = ?').run(sessionId, userId);
}

export function claimFirstAdmin(db, { username, fullName, email, password }) {
  const existing = db.prepare('SELECT id FROM admin_staff LIMIT 1').get();
  if (existing) {
    throw new Error('تم تفعيل مدير النظام مسبقاً — يرجى تسجيل الدخول');
  }
  if (!username || username.length < 3 || !password || password.length < 8) {
    throw new Error('اسم المستخدم (3+ أحرف) وكلمة المرور (8+ أحرف) مطلوبان');
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO admin_staff (id, username, full_name, email, role, password_hash, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'SYSTEM_ADMIN', ?, 1, ?, ?)
  `).run(id, username.trim(), fullName.trim(), email.trim(), hashPassword(password), now, now);

  writeAuditLog(db, {
    actorId: id,
    actorRole: 'SYSTEM_ADMIN',
    action: 'BOOTSTRAP_ADMIN_CLAIM',
    targetType: 'ADMIN_STAFF',
    targetId: id,
    after: { username, role: 'SYSTEM_ADMIN' }
  });

  const staff = db.prepare('SELECT id, username, full_name, email, role, is_active FROM admin_staff WHERE id = ?').get(id);
  const token = signToken({ sub: staff.id, role: staff.role, type: 'ADMIN' });
  return { staff, token };
}

export function loginAdmin(db, { username, password }) {
  const staff = db.prepare('SELECT * FROM admin_staff WHERE username = ?').get(String(username || '').trim());
  if (!staff || !staff.is_active) {
    throw new Error('حساب الموظف غير موجود أو معطل');
  }
  if (!verifyPassword(password, staff.password_hash)) {
    throw new Error('بيانات دخول الإدارة غير صحيحة');
  }
  const token = signToken({ sub: staff.id, role: staff.role, type: 'ADMIN' });
  return {
    staff: { id: staff.id, username: staff.username, full_name: staff.full_name, email: staff.email, role: staff.role },
    token
  };
}

export function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash, pin_hash, ...safe } = user;
  return {
    ...safe,
    hasPin: Boolean(pin_hash),
    isPhoneVerified: Boolean(user.is_phone_verified)
  };
}
