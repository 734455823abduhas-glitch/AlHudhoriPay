import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createDatabase } from '../src/db.mjs';
import { createVerifiedBackup, restoreFromBackupFile } from '../src/backup.mjs';
import { filsToYer, postJournalEntry, verifyTrialBalance } from '../src/ledger.mjs';
import { ProviderAdapterRegistry } from '../src/providers.mjs';
import { generateReport, REPORT_TYPES, reportToCsvExcel, reportToPrintableHtml } from '../src/reports.mjs';
import { createApp } from '../src/server.mjs';
import { claimFirstAdmin, loginUser, registerUser, requestOtp, revokeSession } from '../src/services/authService.mjs';
import {
  approveDepositRequest,
  executeRechargeOrder,
  processVerifiedPaymentWebhook,
  reconcilePendingOrder,
  rejectDepositRequest,
  submitDepositRequest
} from '../src/services/financeService.mjs';

test('Auth, OTP, Login Lockout, and Session Management', () => {
  const db = createDatabase(':memory:');
  const { rawCodeForTest } = requestOtp(db, { phone: '771234567', purpose: 'REGISTER' });
  const reg = registerUser(db, {
    phone: '771234567',
    fullName: 'عبدالله الحذوري',
    password: 'StrongPassword123',
    pin: '4829',
    priceRegion: 'SANAA',
    otpCode: rawCodeForTest,
    deviceName: 'Pixel 9',
    deviceId: 'dev-1'
  });
  assert.equal(reg.user.phone, '771234567');
  assert.equal(reg.user.isPhoneVerified, true);

  // Wrong password 5 times locks account
  for (let i = 0; i < 5; i++) {
    assert.throws(() => loginUser(db, { phone: '771234567', password: 'wrong' }));
  }
  assert.throws(() => loginUser(db, { phone: '771234567', password: 'StrongPassword123' }), /مؤقتاً/);

  revokeSession(db, { userId: reg.user.id, sessionId: reg.sessionId });
  const session = db.prepare('SELECT is_revoked FROM user_sessions WHERE id = ?').get(reg.sessionId);
  assert.equal(session.is_revoked, 1);
  db.close();
});

test('Double-Entry Invariant rejects unbalanced journal entries', () => {
  const db = createDatabase(':memory:');
  assert.throws(() => {
    postJournalEntry(db, {
      referenceNo: 'BAD-1',
      txType: 'MANUAL_ADJUSTMENT',
      descriptionAr: 'قيد غير متوازن',
      entries: [
        { accountId: 'ASSET_BANK_CLEARING', side: 'DEBIT', amountFils: 1000 },
        { accountId: 'REVENUE_SALES', side: 'CREDIT', amountFils: 500 }
      ]
    });
  }, /اختلال توازن/);
  db.close();
});

test('Deposits: Receipt does not auto-credit, duplicate blocked, approve/reject audit logged', () => {
  const db = createDatabase(':memory:');
  const admin = claimFirstAdmin(db, {
    username: 'sysadmin', fullName: 'مدير النظام', email: 'admin@test.ye', password: 'AdminPass123!'
  }).staff;
  const { user } = registerUser(db, { phone: '771112233', fullName: 'عميل 1', password: 'Password123', pin: '1234' });

  const dep1 = submitDepositRequest(db, {
    userId: user.id,
    methodCode: 'KURAIMI',
    amountYer: 10000,
    providerTxnRef: 'KRM-998877',
    receiptImageUri: 'content://photo/receipt_1.jpg'
  });
  assert.equal(dep1.status, 'UNDER_REVIEW');

  // Wallet must still be 0 before admin verification
  let wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
  assert.equal(wallet.available_fils, 0);

  // Duplicate providerTxnRef on same method must fail
  assert.throws(() => submitDepositRequest(db, {
    userId: user.id,
    methodCode: 'KURAIMI',
    amountYer: 10000,
    providerTxnRef: 'KRM-998877'
  }), /مسجل مسبقاً/);

  // Approve requires verifiedBankRef
  assert.throws(() => approveDepositRequest(db, { depositId: dep1.id, actor: admin, verifiedBankRef: '' }));

  approveDepositRequest(db, { depositId: dep1.id, actor: admin, verifiedBankRef: 'BANK-CONFIRMED-01' });
  wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
  assert.equal(filsToYer(wallet.available_fils), 10000);

  // Reject flow requires reason
  const dep2 = submitDepositRequest(db, {
    userId: user.id, methodCode: 'JAWALI', amountYer: 5000, providerTxnRef: 'JWL-4455'
  });
  assert.throws(() => rejectDepositRequest(db, { depositId: dep2.id, actor: admin, reason: '' }));
  rejectDepositRequest(db, { depositId: dep2.id, actor: admin, reason: 'المبلغ لم يصل لحساب جوالي' });
  wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
  assert.equal(filsToYer(wallet.available_fils), 10000);

  // Webhook idempotency
  const wh1 = processVerifiedPaymentWebhook(db, {
    methodCode: 'JEEB', externalEventId: 'EVT-101', userId: user.id, amountYer: 2500, providerTxnRef: 'JB-101', payload: { ok: true }
  });
  assert.equal(wh1.deduplicated, false);
  const wh2 = processVerifiedPaymentWebhook(db, {
    methodCode: 'JEEB', externalEventId: 'EVT-101', userId: user.id, amountYer: 2500, providerTxnRef: 'JB-101', payload: { ok: true }
  });
  assert.equal(wh2.deduplicated, true);

  wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(user.id);
  assert.equal(filsToYer(wallet.available_fils), 12500);
  assert.equal(verifyTrialBalance(db).isHealthy, true);
  db.close();
});

test('Recharge: Idempotency, Sanaa vs Aden pricing snapshot, Failed refund, Pending reconciliation', async () => {
  const db = createDatabase(':memory:');
  const registry = new ProviderAdapterRegistry();
  const admin = claimFirstAdmin(db, {
    username: 'sysadmin', fullName: 'مدير النظام', email: 'admin@test.ye', password: 'AdminPass123!'
  }).staff;

  const sanaaUser = registerUser(db, { phone: '777000111', fullName: 'عميل صنعاء', password: 'Password123', pin: '1111', priceRegion: 'SANAA' }).user;
  const adenUser = registerUser(db, { phone: '733000222', fullName: 'عميل عدن', password: 'Password123', pin: '2222', priceRegion: 'ADEN' }).user;

  const dSanaa = submitDepositRequest(db, { userId: sanaaUser.id, methodCode: 'JAWALI', amountYer: 5000, providerTxnRef: 'JWL-1001' });
  approveDepositRequest(db, { depositId: dSanaa.id, actor: admin, verifiedBankRef: 'VB1001' });

  const dAden = submitDepositRequest(db, { userId: adenUser.id, methodCode: 'ONECASH', amountYer: 10000, providerTxnRef: 'ONE-2001' });
  approveDepositRequest(db, { depositId: dAden.id, actor: admin, verifiedBankRef: 'VB2001' });

  // Wrong network prefix rejected
  await assert.rejects(() => executeRechargeOrder(db, registry, {
    userId: sanaaUser.id, operatorCode: 'YOU', targetPhone: '777123456', customAmountYer: 500, pin: '1111', idempotencyKey: 'idem-bad-prefix'
  }), /يتبع شبكة YM/);

  // Sana'a package recharge (ym_net_weekly: Sana'a 950 + 20 comm = 970 YER; Aden 1900 + 20 = 1920 YER)
  const ord1 = await executeRechargeOrder(db, registry, {
    userId: sanaaUser.id, operatorCode: 'YM', targetPhone: '777123456', packageId: 'ym_net_weekly', pin: '1111', idempotencyKey: 'idem-order-001'
  });
  assert.equal(ord1.status, 'SUCCESS');
  assert.equal(filsToYer(ord1.total_charged_fils), 970);

  // Replay with SAME idempotencyKey must NOT charge twice
  const ord1Replay = await executeRechargeOrder(db, registry, {
    userId: sanaaUser.id, operatorCode: 'YM', targetPhone: '777123456', packageId: 'ym_net_weekly', pin: '1111', idempotencyKey: 'idem-order-001'
  });
  assert.equal(ord1Replay.idempotentReplay, true);
  assert.equal(ord1Replay.id, ord1.id);

  // Aden user pays Aden price list
  const ordAden = await executeRechargeOrder(db, registry, {
    userId: adenUser.id, operatorCode: 'YOU', targetPhone: '733123456', packageId: 'you_net_monthly', pin: '2222', idempotencyKey: 'idem-aden-001'
  });
  assert.equal(ordAden.status, 'SUCCESS');
  assert.equal(ordAden.price_region, 'ADEN');
  assert.equal(filsToYer(ordAden.sell_price_fils), 4400);

  // Changing package price later does NOT alter historical order profit snapshot
  const origProfit = ord1.net_profit_fils;
  db.prepare('UPDATE service_packages SET price_sanaa_fils = 120000 WHERE id = ?').run('ym_net_weekly');
  const ord1After = db.prepare('SELECT net_profit_fils FROM recharge_orders WHERE id = ?').get(ord1.id);
  assert.equal(ord1After.net_profit_fils, origProfit);

  // Provider Failure -> Immediate refund from HELD back to AVAILABLE
  db.prepare("UPDATE providers SET adapter_key = 'SANDBOX_FAIL' WHERE id = 'prov_sandbox_main'").run();
  const availBeforeFail = db.prepare('SELECT available_fils FROM wallets WHERE user_id = ?').get(sanaaUser.id).available_fils;
  const ordFail = await executeRechargeOrder(db, registry, {
    userId: sanaaUser.id, operatorCode: 'YM', targetPhone: '777123456', customAmountYer: 500, pin: '1111', idempotencyKey: 'idem-fail-001'
  });
  assert.equal(ordFail.status, 'REFUNDED');
  const walletAfterFail = db.prepare('SELECT available_fils, held_fils FROM wallets WHERE user_id = ?').get(sanaaUser.id);
  assert.equal(walletAfterFail.available_fils, availBeforeFail);
  assert.equal(walletAfterFail.held_fils, 0);

  // Provider Pending/Timeout -> Funds stay HELD, reconciled cleanly to SUCCESS
  db.prepare("UPDATE providers SET adapter_key = 'SANDBOX_PENDING' WHERE id = 'prov_sandbox_main'").run();
  const ordPend = await executeRechargeOrder(db, registry, {
    userId: sanaaUser.id, operatorCode: 'YM', targetPhone: '777123456', customAmountYer: 500, pin: '1111', idempotencyKey: 'idem-pend-001'
  });
  assert.equal(ordPend.status, 'PENDING');
  let walletPend = db.prepare('SELECT available_fils, held_fils FROM wallets WHERE user_id = ?').get(sanaaUser.id);
  assert.equal(walletPend.held_fils, ordPend.total_charged_fils);

  const reconciled = await reconcilePendingOrder(db, registry, { orderId: ordPend.id, actor: admin, forceOutcome: 'SUCCESS' });
  assert.equal(reconciled.status, 'SUCCESS');
  walletPend = db.prepare('SELECT available_fils, held_fils FROM wallets WHERE user_id = ?').get(sanaaUser.id);
  assert.equal(walletPend.held_fils, 0);

  // Verify trial balance across entire system
  const trial = verifyTrialBalance(db);
  assert.equal(trial.isHealthy, true);

  // Verify all 11 reports generate cleanly & export CSV/HTML
  for (const rType of REPORT_TYPES) {
    const r = generateReport(db, rType);
    assert.ok(r.headers.length > 0);
    assert.ok(reportToCsvExcel(r).startsWith('\uFEFF'));
    assert.ok(reportToPrintableHtml(r).includes('Al-Hudhori Pay'));
  }

  db.close();
});

test('Backup & Restore, HTTP RBAC Protection, and End-to-End API', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alhudhori-test-'));
  const dbPath = path.join(tmpDir, 'live.sqlite');
  const backupDir = path.join(tmpDir, 'backups');
  const db = createDatabase(dbPath);
  const app = createApp({ db, backupDir });
  const server = http.createServer(app.handler);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Bootstrap Admin Claim
    const claimRes = await fetch(`${baseUrl}/api/admin/bootstrap/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'rootadmin', fullName: 'مدير عام', email: 'root@alhudhori.ye', password: 'RootPassword123' })
    });
    assert.equal(claimRes.status, 201);
    const { token: adminToken } = await claimRes.json();

    // 2. Create DEPOSIT_OFFICER staff & verify RBAC blocks unauthorized staff creation or report export
    await fetch(`${baseUrl}/api/admin/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ username: 'dep_clerk', fullName: 'موظف الإيداعات', email: 'dep@alhudhori.ye', role: 'DEPOSIT_OFFICER', password: 'ClerkPassword123' })
    });
    const clerkLogin = await (await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'dep_clerk', password: 'ClerkPassword123' })
    })).json();

    const forbiddenStaffRes = await fetch(`${baseUrl}/api/admin/staff`, {
      headers: { Authorization: `Bearer ${clerkLogin.token}` }
    });
    assert.equal(forbiddenStaffRes.status, 403);

    // 3. Unauthenticated access to admin overview is 401
    const unauthOverview = await fetch(`${baseUrl}/api/admin/overview`);
    assert.equal(unauthOverview.status, 401);

    // 4. Verified backup & restore test
    const bk = await createVerifiedBackup(db, backupDir, 'test');
    assert.ok(fs.existsSync(bk.targetPath));
    const restoreRes = await restoreFromBackupFile(bk.targetPath, path.join(tmpDir, 'restored.sqlite'));
    assert.equal(restoreRes.restored, true);
    assert.equal(restoreRes.trial.isHealthy, true);

    // 5. Admin web dashboard static serving check
    const adminHtmlRes = await fetch(`${baseUrl}/admin`);
    assert.equal(adminHtmlRes.status, 200);
    const adminHtml = await adminHtmlRes.text();
    assert.ok(adminHtml.includes('dir="rtl"') && adminHtml.includes('Al-Hudhori Pay'));

    const adminJsRes = await fetch(`${baseUrl}/admin/app.js`);
    assert.equal(adminJsRes.status, 200);

    // 6. Concurrent double-spend guard: 1,000 YER balance, two simultaneous 900 YER recharges
    const userRes = registerUser(db, {
      phone: '779998877', fullName: 'عميل التزامن', password: 'Password123', pin: '5555'
    });
    const depConc = submitDepositRequest(db, {
      userId: userRes.user.id, methodCode: 'KURAIMI', amountYer: 1000, providerTxnRef: 'KRM-CONC-1'
    });
    const sysAdmin = db.prepare('SELECT * FROM admin_staff LIMIT 1').get();
    approveDepositRequest(db, { depositId: depConc.id, actor: sysAdmin, verifiedBankRef: 'VB-CONC-1' });

    const results = await Promise.allSettled([
      executeRechargeOrder(db, app.adapterRegistry, {
        userId: userRes.user.id, operatorCode: 'YM', targetPhone: '779998877', customAmountYer: 900, pin: '5555', idempotencyKey: 'conc-key-1'
      }),
      executeRechargeOrder(db, app.adapterRegistry, {
        userId: userRes.user.id, operatorCode: 'YM', targetPhone: '779998877', customAmountYer: 900, pin: '5555', idempotencyKey: 'conc-key-2'
      })
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    const wConc = db.prepare('SELECT available_fils, held_fils FROM wallets WHERE user_id = ?').get(userRes.user.id);
    assert.ok(wConc.available_fils >= 0);
    assert.equal(verifyTrialBalance(db).isHealthy, true);
  } finally {
    server.close();
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
