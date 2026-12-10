import crypto from 'node:crypto';
import { runInTransaction, ensureUserFinancialAccounts } from '../db.mjs';
import {
  postJournalEntry,
  generateRef,
  yerToFils,
  filsToYer
} from '../ledger.mjs';
import {
  sha256,
  validateYemeniPhone,
  verifyPassword,
  writeAuditLog
} from '../security.mjs';
import { selectBestProvider } from '../providers.mjs';

export function createNotification(db, { userId, titleAr, bodyAr, category }) {
  db.prepare(`
    INSERT INTO notifications (id, user_id, title_ar, body_ar, category, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).run(crypto.randomUUID(), userId, titleAr, bodyAr, category, new Date().toISOString());
}

/**
 * Resolves package or top-up price for user region (SANAA / ADEN), custom price overrides, discounts & commission.
 */
export function resolveOrderPricing(db, { userId, operatorCode, packageId = null, customAmountYer = null }) {
  const user = db.prepare('SELECT id, price_region, status FROM users WHERE id = ?').get(userId);
  if (!user) throw new Error('المستخدم غير موجود');
  if (user.status !== 'ACTIVE') throw new Error('الحساب موقوف أو محظور ولا يمكنه إجراء عمليات مالية');

  const operator = db.prepare('SELECT * FROM telecom_operators WHERE code = ?').get(operatorCode);
  if (!operator || !operator.is_enabled) {
    throw new Error('شركة الاتصالات غير متاحة حالياً');
  }

  if (packageId) {
    const pkg = db.prepare('SELECT * FROM service_packages WHERE id = ? AND operator_code = ?').get(packageId, operatorCode);
    if (!pkg || !pkg.is_enabled) throw new Error('الباقة المطلوبة غير متوفرة حالياً');

    const customPrice = db.prepare('SELECT custom_price_fils FROM user_custom_prices WHERE user_id = ? AND package_id = ?').get(userId, packageId);
    const baseSellFils = customPrice
      ? Number(customPrice.custom_price_fils)
      : user.price_region === 'ADEN'
        ? Number(pkg.price_aden_fils)
        : Number(pkg.price_sanaa_fils);

    const discountFils = Number(pkg.discount_fils || 0);
    const commissionFils = Number(pkg.commission_fils || 0);
    const totalChargedFils = Math.max(100, baseSellFils - discountFils + commissionFils);
    const wholesaleCostFils = Number(pkg.wholesale_cost_fils);
    const netProfitFils = totalChargedFils - wholesaleCostFils;

    return {
      priceRegion: user.price_region,
      serviceCategory: pkg.category,
      packageId: pkg.id,
      packageNameAr: pkg.name_ar,
      sellPriceFils: baseSellFils,
      discountFils,
      commissionFils,
      totalChargedFils,
      wholesaleCostFils,
      netProfitFils
    };
  }

  // Balance Top-up (رصيد فوري)
  const amountFils = yerToFils(customAmountYer);
  if (amountFils < Number(operator.min_amount_fils) || amountFils > Number(operator.max_amount_fils)) {
    throw new Error(
      `مبلغ الشحن يجب أن يكون بين ${filsToYer(operator.min_amount_fils)} و ${filsToYer(operator.max_amount_fils)} ر.ي`
    );
  }
  const regionMultiplierBps = user.price_region === 'ADEN' ? 10000 : 10000;
  const sellPriceFils = Math.round((amountFils * regionMultiplierBps) / 10000);
  const commissionFils = Math.max(1000, Math.round(sellPriceFils * 0.015)); // 1.5% service fee (min 10 YER)
  const totalChargedFils = sellPriceFils + commissionFils;
  const wholesaleCostFils = Math.round(sellPriceFils * 0.96);
  const netProfitFils = totalChargedFils - wholesaleCostFils;

  return {
    priceRegion: user.price_region,
    serviceCategory: 'BALANCE',
    packageId: null,
    packageNameAr: `شحن رصيد ${operator.name_ar}`,
    sellPriceFils,
    discountFils: 0,
    commissionFils,
    totalChargedFils,
    wholesaleCostFils,
    netProfitFils
  };
}

/**
 * Manual deposit submission (NEVER credits wallet directly or on receipt image alone).
 */
export function submitDepositRequest(db, { userId, methodCode, amountYer, providerTxnRef, receiptImageUri = null, senderNote = null, idempotencyKey = null }) {
  const user = db.prepare('SELECT id, status FROM users WHERE id = ?').get(userId);
  if (!user || user.status !== 'ACTIVE') {
    throw new Error('لا يمكن تقديم طلب إيداع لهذا الحساب');
  }
  const method = db.prepare('SELECT * FROM payment_methods WHERE code = ? AND is_enabled = 1').get(methodCode);
  if (!method) {
    throw new Error('وسيلة الإيداع غير مدعومة أو معطلة');
  }

  const amountFils = yerToFils(amountYer);
  if (amountFils <= 0) throw new Error('مبلغ الإيداع يجب أن يكون أكبر من صفر');

  const cleanRef = String(providerTxnRef || '').trim();
  if (cleanRef.length < 4) throw new Error('يرجى إدخال رقم العملية المرجعي بشكل صحيح');

  return runInTransaction(db, () => {
    if (idempotencyKey) {
      const existingIdem = db.prepare(`
        SELECT response_body FROM idempotency_keys WHERE idempotency_key = ? AND user_id = ? AND endpoint = 'DEPOSIT_CREATE'
      `).get(idempotencyKey, userId);
      if (existingIdem?.response_body) {
        return JSON.parse(existingIdem.response_body);
      }
    }

    const dup = db.prepare(`
      SELECT id FROM deposit_requests WHERE method_code = ? AND provider_txn_ref = ?
    `).get(methodCode, cleanRef);
    if (dup) {
      throw new Error('رقم العملية مسجل مسبقاً — لا يمكن تكرار نفس الحوالة');
    }

    const id = crypto.randomUUID();
    const referenceNo = generateRef('DEP');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO deposit_requests (
        id, reference_no, user_id, method_code, amount_fils, provider_txn_ref,
        receipt_image_uri, sender_note, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UNDER_REVIEW', ?)
    `).run(id, referenceNo, userId, methodCode, amountFils, cleanRef, receiptImageUri, senderNote, now);

    createNotification(db, {
      userId,
      titleAr: 'تم استلام طلب الإيداع',
      bodyAr: `طلب الإيداع رقم ${referenceNo} بمبلغ ${filsToYer(amountFils)} ر.ي قيد المراجعة المالية.`,
      category: 'DEPOSIT'
    });

    const created = db.prepare('SELECT * FROM deposit_requests WHERE id = ?').get(id);
    if (idempotencyKey) {
      db.prepare(`
        INSERT INTO idempotency_keys (idempotency_key, user_id, endpoint, request_hash, status, response_code, response_body, created_at)
        VALUES (?, ?, 'DEPOSIT_CREATE', ?, 'COMPLETED', 201, ?, ?)
      `).run(idempotencyKey, userId, sha256(`${methodCode}:${cleanRef}:${amountFils}`), JSON.stringify(created), now);
    }
    return created;
  });
}

/**
 * Admin approves deposit ONLY after verifying actual bank/wallet transfer reference.
 * Posts Double-Entry: DR ASSET_BANK_CLEARING / CR LIABILITY_USER_AVAILABLE:{userId}
 */
export function approveDepositRequest(db, { depositId, actor, verifiedBankRef, ipAddress = null }) {
  const cleanVerifiedRef = String(verifiedBankRef || '').trim();
  if (cleanVerifiedRef.length < 4) {
    throw new Error('يجب إدخال رقم المرجع البنكي المؤكد قبل اعتماد الإيداع');
  }

  return runInTransaction(db, () => {
    const dep = db.prepare('SELECT * FROM deposit_requests WHERE id = ?').get(depositId);
    if (!dep) throw new Error('طلب الإيداع غير موجود');
    if (dep.status !== 'UNDER_REVIEW') {
      throw new Error(`لا يمكن اعتماد طلب حالته الحالية: ${dep.status}`);
    }

    const user = db.prepare('SELECT id, full_name FROM users WHERE id = ?').get(dep.user_id);
    ensureUserFinancialAccounts(db, user.id, user.full_name);

    const amountFils = Number(dep.amount_fils);
    const ledgerTxId = postJournalEntry(db, {
      referenceNo: generateRef('DEP-CR'),
      txType: 'DEPOSIT_CREDIT',
      userId: user.id,
      descriptionAr: `اعتماد إيداع ${dep.method_code} مرجع ${dep.reference_no}`,
      metadata: { depositId: dep.id, methodCode: dep.method_code, verifiedBankRef: cleanVerifiedRef },
      entries: [
        { accountId: 'ASSET_BANK_CLEARING', side: 'DEBIT', amountFils },
        { accountId: `LIABILITY_USER_AVAILABLE:${user.id}`, side: 'CREDIT', amountFils }
      ]
    });

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE wallets
      SET available_fils = available_fils + ?,
          total_deposited_fils = total_deposited_fils + ?,
          updated_at = ?
      WHERE user_id = ?
    `).run(amountFils, amountFils, now, user.id);

    db.prepare(`
      UPDATE deposit_requests
      SET status = 'APPROVED',
          reviewed_by = ?,
          verified_bank_ref = ?,
          ledger_tx_id = ?,
          reviewed_at = ?
      WHERE id = ?
    `).run(actor.id, cleanVerifiedRef, ledgerTxId, now, dep.id);

    writeAuditLog(db, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'APPROVE_DEPOSIT',
      targetType: 'DEPOSIT_REQUEST',
      targetId: dep.id,
      before: { status: 'UNDER_REVIEW' },
      after: { status: 'APPROVED', verifiedBankRef: cleanVerifiedRef, amountFils },
      ipAddress
    });

    createNotification(db, {
      userId: user.id,
      titleAr: 'تم اعتماد الإيداع',
      bodyAr: `تمت إضافة ${filsToYer(amountFils)} ر.ي إلى محفظتك (مرجع: ${dep.reference_no}).`,
      category: 'DEPOSIT'
    });

    return db.prepare('SELECT * FROM deposit_requests WHERE id = ?').get(dep.id);
  });
}

export function rejectDepositRequest(db, { depositId, actor, reason, ipAddress = null }) {
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 3) {
    throw new Error('يجب كتابة سبب واضح لرفض طلب الإيداع');
  }

  return runInTransaction(db, () => {
    const dep = db.prepare('SELECT * FROM deposit_requests WHERE id = ?').get(depositId);
    if (!dep) throw new Error('طلب الإيداع غير موجود');
    if (dep.status !== 'UNDER_REVIEW') {
      throw new Error(`لا يمكن رفض طلب حالته الحالية: ${dep.status}`);
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE deposit_requests
      SET status = 'REJECTED',
          reviewed_by = ?,
          rejection_reason = ?,
          reviewed_at = ?
      WHERE id = ?
    `).run(actor.id, cleanReason, now, dep.id);

    writeAuditLog(db, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'REJECT_DEPOSIT',
      targetType: 'DEPOSIT_REQUEST',
      targetId: dep.id,
      before: { status: 'UNDER_REVIEW' },
      after: { status: 'REJECTED', rejectionReason: cleanReason },
      reason: cleanReason,
      ipAddress
    });

    createNotification(db, {
      userId: dep.user_id,
      titleAr: 'تم رفض طلب الإيداع',
      bodyAr: `تم رفض طلب الإيداع ${dep.reference_no}. السبب: ${cleanReason}`,
      category: 'DEPOSIT'
    });

    return db.prepare('SELECT * FROM deposit_requests WHERE id = ?').get(dep.id);
  });
}

/**
 * Automated Payment Gateway Webhook handler (idempotent on external_event_id).
 */
export function processVerifiedPaymentWebhook(db, { methodCode, externalEventId, userId, amountYer, providerTxnRef, payload }) {
  const amountFils = yerToFils(amountYer);
  if (amountFils <= 0) throw new Error('مبلغ Webhook غير صالح');

  return runInTransaction(db, () => {
    const existingEvent = db.prepare(`
      SELECT id FROM webhook_events WHERE method_code = ? AND external_event_id = ?
    `).get(methodCode, externalEventId);
    if (existingEvent) {
      return { deduplicated: true, message: 'تمت معالجة إشعار البوابة مسبقاً' };
    }

    const user = db.prepare('SELECT id, full_name, status FROM users WHERE id = ?').get(userId);
    if (!user) throw new Error('المستخدم المستهدف في Webhook غير موجود');
    ensureUserFinancialAccounts(db, user.id, user.full_name);

    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO webhook_events (id, method_code, external_event_id, payload_json, processed_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), methodCode, externalEventId, JSON.stringify(payload), now);

    const depId = crypto.randomUUID();
    const referenceNo = generateRef('WH-DEP');
    const ledgerTxId = postJournalEntry(db, {
      referenceNo: generateRef('WH-CR'),
      txType: 'DEPOSIT_CREDIT',
      userId: user.id,
      descriptionAr: `إيداع آلي مؤكد via ${methodCode} مرجع ${providerTxnRef}`,
      metadata: { externalEventId, methodCode, providerTxnRef },
      entries: [
        { accountId: 'ASSET_BANK_CLEARING', side: 'DEBIT', amountFils },
        { accountId: `LIABILITY_USER_AVAILABLE:${user.id}`, side: 'CREDIT', amountFils }
      ]
    });

    db.prepare(`
      INSERT INTO deposit_requests (
        id, reference_no, user_id, method_code, amount_fils, provider_txn_ref,
        status, verified_bank_ref, ledger_tx_id, created_at, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?, ?, ?)
    `).run(depId, referenceNo, user.id, methodCode, amountFils, providerTxnRef, externalEventId, ledgerTxId, now, now);

    db.prepare(`
      UPDATE wallets
      SET available_fils = available_fils + ?,
          total_deposited_fils = total_deposited_fils + ?,
          updated_at = ?
      WHERE user_id = ?
    `).run(amountFils, amountFils, now, user.id);

    createNotification(db, {
      userId: user.id,
      titleAr: 'إيداع إلكتروني فوري',
      bodyAr: `تمت إضافة ${filsToYer(amountFils)} ر.ي إلى محفظتك عبر الدفع الإلكتروني المباشر.`,
      category: 'DEPOSIT'
    });

    return { deduplicated: false, depositId: depId, referenceNo, amountFils };
  });
}

/**
 * Full 13-Step Atomic Recharge Execution with Hold -> Dispatch -> Commit/Refund/Pending + Idempotency.
 */
export async function executeRechargeOrder(db, adapterRegistry, {
  userId,
  operatorCode,
  targetPhone,
  packageId = null,
  customAmountYer = null,
  pin = null,
  idempotencyKey
}) {
  if (!idempotencyKey || String(idempotencyKey).trim().length < 8) {
    throw new Error('مفتاح منع التكرار (Idempotency-Key) مطلوب للعمليات المالية');
  }

  const phoneCheck = validateYemeniPhone(targetPhone, operatorCode);
  if (!phoneCheck.valid) {
    throw new Error(phoneCheck.reason);
  }

  const requestHash = sha256(`${userId}:${operatorCode}:${phoneCheck.normalized}:${packageId || customAmountYer}`);

  // Phase 1: Idempotency Check + PIN Verification + Pricing Snapshot + Atomic Hold
  const prep = runInTransaction(db, () => {
    const existingIdem = db.prepare(`
      SELECT * FROM idempotency_keys WHERE idempotency_key = ? AND user_id = ? AND endpoint = 'RECHARGE_EXECUTE'
    `).get(idempotencyKey, userId);

    if (existingIdem) {
      if (existingIdem.request_hash !== requestHash) {
        throw new Error('تم استخدام مفتاح الطلب نفسه لعملية مختلفة');
      }
      if (existingIdem.status === 'COMPLETED' && existingIdem.response_body) {
        return { replay: true, order: JSON.parse(existingIdem.response_body) };
      }
      const inFlightOrder = db.prepare('SELECT * FROM recharge_orders WHERE user_id = ? AND idempotency_key = ?').get(userId, idempotencyKey);
      if (inFlightOrder) {
        return { replay: true, order: inFlightOrder };
      }
      throw new Error('العملية قيد التنفيذ حالياً — يرجى الانتظار وعدم تكرار الإرسال');
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user || user.status !== 'ACTIVE') {
      throw new Error('الحساب غير نشط أو محظور');
    }
    if (user.pin_hash) {
      if (!pin || !verifyPassword(pin, user.pin_hash)) {
        throw new Error('رمز PIN للعمليات غير صحيح');
      }
    }

    ensureUserFinancialAccounts(db, user.id, user.full_name);
    const pricing = resolveOrderPricing(db, { userId, operatorCode, packageId, customAmountYer });

    const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
    if (Number(wallet.available_fils) < pricing.totalChargedFils) {
      throw new Error(`الرصيد المتاح غير كافٍ. المطلوب ${filsToYer(pricing.totalChargedFils)} ر.ي والمتاح ${filsToYer(wallet.available_fils)} ر.ي`);
    }

    const provider = selectBestProvider(db, operatorCode, pricing.wholesaleCostFils);
    if (!provider) {
      throw new Error('لا يوجد مزود شحن متاح ومفعل لهذه الشبكة حالياً');
    }

    const now = new Date().toISOString();
    const orderId = crypto.randomUUID();
    const referenceNo = generateRef('ORD');

    db.prepare(`
      INSERT INTO idempotency_keys (idempotency_key, user_id, endpoint, request_hash, status, created_at)
      VALUES (?, ?, 'RECHARGE_EXECUTE', ?, 'IN_PROGRESS', ?)
    `).run(idempotencyKey, userId, requestHash, now);

    // Hold funds in double-entry ledger: DR Available Liability / CR Held Liability
    const holdLedgerTxId = postJournalEntry(db, {
      referenceNo: generateRef('HLD'),
      txType: 'RECHARGE_HOLD',
      userId,
      descriptionAr: `حجز مبلغ عملية شحن ${referenceNo} للرقم ${phoneCheck.normalized}`,
      metadata: { orderId, referenceNo, operatorCode },
      entries: [
        { accountId: `LIABILITY_USER_AVAILABLE:${userId}`, side: 'DEBIT', amountFils: pricing.totalChargedFils },
        { accountId: `LIABILITY_USER_HELD:${userId}`, side: 'CREDIT', amountFils: pricing.totalChargedFils }
      ]
    });

    db.prepare(`
      UPDATE wallets
      SET available_fils = available_fils - ?,
          held_fils = held_fils + ?,
          updated_at = ?
      WHERE user_id = ?
    `).run(pricing.totalChargedFils, pricing.totalChargedFils, now, userId);

    db.prepare(`
      INSERT INTO recharge_orders (
        id, reference_no, idempotency_key, user_id, operator_code, package_id,
        service_category, target_phone, price_region, sell_price_fils, commission_fils,
        discount_fils, total_charged_fils, wholesale_cost_fils, net_profit_fils,
        provider_id, status, hold_ledger_tx_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROCESSING', ?, ?, ?)
    `).run(
      orderId, referenceNo, idempotencyKey, userId, operatorCode, pricing.packageId,
      pricing.serviceCategory, phoneCheck.normalized, pricing.priceRegion,
      pricing.sellPriceFils, pricing.commissionFils, pricing.discountFils,
      pricing.totalChargedFils, pricing.wholesaleCostFils, pricing.netProfitFils,
      provider.id, holdLedgerTxId, now, now
    );

    return {
      replay: false,
      orderId,
      referenceNo,
      pricing,
      provider,
      targetPhone: phoneCheck.normalized
    };
  });

  if (prep.replay) {
    return { ...prep.order, idempotentReplay: true };
  }

  // Phase 2: Dispatch to Provider Adapter OUTSIDE DB lock
  const adapter = adapterRegistry.get(prep.provider.adapter_key);
  let providerResult;
  try {
    if (!adapter) {
      providerResult = { status: 'FAILED', providerDispatchId: null, messageAr: 'موصل المزود غير معرف' };
    } else {
      providerResult = await adapter.dispatchRecharge({
        orderRef: prep.referenceNo,
        operatorCode,
        targetPhone: prep.targetPhone,
        amountFils: prep.pricing.sellPriceFils,
        packageId,
        provider: prep.provider
      });
    }
  } catch (err) {
    // Network drop / timeout after dispatch -> MUST stay PENDING (never auto-switch provider!)
    providerResult = {
      status: 'PENDING',
      providerDispatchId: `TIMEOUT-${prep.referenceNo}`,
      messageAr: `انقطاع اتصال أثناء تنفيذ الطلب — تم تعليق العملية للتحقق قبل أي إجراء: ${err.message}`
    };
  }

  // Phase 3: Atomic Settlement (COMMIT on SUCCESS, REFUND on confirmed FAILED, HOLD on PENDING)
  return settleOrderOutcome(db, {
    orderId: prep.orderId,
    idempotencyKey,
    userId,
    providerResult
  });
}

export function settleOrderOutcome(db, { orderId, idempotencyKey = null, userId, providerResult, actor = null }) {
  return runInTransaction(db, () => {
    const order = db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(orderId);
    if (!order) throw new Error('الطلب غير موجود');
    if (order.status === 'SUCCESS' || order.status === 'REFUNDED') {
      return order;
    }

    const now = new Date().toISOString();
    const totalChargedFils = Number(order.total_charged_fils);
    const wholesaleCostFils = Number(order.wholesale_cost_fils);
    const commissionFils = Number(order.commission_fils);
    const salesRevenueFils = totalChargedFils - commissionFils;

    let finalOrder;

    if (providerResult.status === 'SUCCESS') {
      const entries = [
        { accountId: `LIABILITY_USER_HELD:${order.user_id}`, side: 'DEBIT', amountFils: totalChargedFils },
        { accountId: 'REVENUE_SALES', side: 'CREDIT', amountFils: salesRevenueFils }
      ];
      if (commissionFils > 0) {
        entries.push({ accountId: 'REVENUE_COMMISSION', side: 'CREDIT', amountFils: commissionFils });
      }
      if (wholesaleCostFils > 0) {
        entries.push({ accountId: 'EXPENSE_PROVIDER_COST', side: 'DEBIT', amountFils: wholesaleCostFils });
        entries.push({ accountId: `ASSET_PROVIDER_PREPAID:${order.provider_id}`, side: 'CREDIT', amountFils: wholesaleCostFils });
      }

      const settleTxId = postJournalEntry(db, {
        referenceNo: generateRef('STL'),
        txType: 'RECHARGE_COMMIT',
        userId: order.user_id,
        descriptionAr: `اعتماد خصم شحن ${order.reference_no} (${order.operator_code}) للرقم ${order.target_phone}`,
        metadata: { orderId: order.id, providerDispatchId: providerResult.providerDispatchId },
        entries
      });

      db.prepare(`
        UPDATE wallets
        SET held_fils = held_fils - ?,
            total_spent_fils = total_spent_fils + ?,
            updated_at = ?
        WHERE user_id = ?
      `).run(totalChargedFils, totalChargedFils, now, order.user_id);

      db.prepare(`
        UPDATE providers
        SET balance_fils = balance_fils - ?,
            success_count = success_count + 1,
            updated_at = ?
        WHERE id = ?
      `).run(wholesaleCostFils, now, order.provider_id);

      db.prepare(`
        UPDATE recharge_orders
        SET status = 'SUCCESS',
            provider_dispatch_id = ?,
            settle_ledger_tx_id = ?,
            failure_reason = NULL,
            updated_at = ?
        WHERE id = ?
      `).run(providerResult.providerDispatchId, settleTxId, now, order.id);

      createNotification(db, {
        userId: order.user_id,
        titleAr: 'تمت عملية الشحن بنجاح',
        bodyAr: `تم شحن ${order.target_phone} بمبلغ ${filsToYer(order.sell_price_fils)} ر.ي (مرجع: ${order.reference_no}).`,
        category: 'RECHARGE'
      });
    } else if (providerResult.status === 'FAILED') {
      const refundTxId = postJournalEntry(db, {
        referenceNo: generateRef('RFD'),
        txType: 'RECHARGE_REFUND',
        userId: order.user_id,
        descriptionAr: `إعادة مبلغ محجوز لعملية شحن فاشلة ${order.reference_no}`,
        metadata: { orderId: order.id, reason: providerResult.messageAr },
        entries: [
          { accountId: `LIABILITY_USER_HELD:${order.user_id}`, side: 'DEBIT', amountFils: totalChargedFils },
          { accountId: `LIABILITY_USER_AVAILABLE:${order.user_id}`, side: 'CREDIT', amountFils: totalChargedFils }
        ]
      });

      db.prepare(`
        UPDATE wallets
        SET held_fils = held_fils - ?,
            available_fils = available_fils + ?,
            total_refunded_fils = total_refunded_fils + ?,
            updated_at = ?
        WHERE user_id = ?
      `).run(totalChargedFils, totalChargedFils, totalChargedFils, now, order.user_id);

      db.prepare(`
        UPDATE providers
        SET failure_count = failure_count + 1,
            updated_at = ?
        WHERE id = ?
      `).run(now, order.provider_id);

      db.prepare(`
        UPDATE recharge_orders
        SET status = 'REFUNDED',
            provider_dispatch_id = COALESCE(?, provider_dispatch_id),
            settle_ledger_tx_id = ?,
            failure_reason = ?,
            updated_at = ?
        WHERE id = ?
      `).run(providerResult.providerDispatchId, refundTxId, providerResult.messageAr, now, order.id);

      createNotification(db, {
        userId: order.user_id,
        titleAr: 'تعذرت العملية وتم استرداد المبلغ',
        bodyAr: `فشلت عملية ${order.reference_no} وتمت إعادة ${filsToYer(totalChargedFils)} ر.ي إلى رصيدك المتاح.`,
        category: 'REFUND'
      });
    } else {
      // PENDING — keep funds safely in HELD until status inquiry resolves
      db.prepare(`
        UPDATE recharge_orders
        SET status = 'PENDING',
            provider_dispatch_id = COALESCE(?, provider_dispatch_id),
            failure_reason = ?,
            updated_at = ?
        WHERE id = ?
      `).run(providerResult.providerDispatchId, providerResult.messageAr, now, order.id);

      createNotification(db, {
        userId: order.user_id,
        titleAr: 'العملية قيد المتابعة',
        bodyAr: `العملية ${order.reference_no} معلقة لدى المزود والمبلغ محجوز بأمان لحين التحقق النهائي.`,
        category: 'RECHARGE'
      });
    }

    if (actor) {
      writeAuditLog(db, {
        actorId: actor.id,
        actorRole: actor.role,
        action: `SETTLE_ORDER_${providerResult.status}`,
        targetType: 'RECHARGE_ORDER',
        targetId: order.id,
        before: { status: order.status },
        after: { status: providerResult.status, message: providerResult.messageAr }
      });
    }

    finalOrder = db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(order.id);
    if (idempotencyKey) {
      db.prepare(`
        UPDATE idempotency_keys
        SET status = 'COMPLETED', response_code = 200, response_body = ?
        WHERE idempotency_key = ? AND user_id = ? AND endpoint = 'RECHARGE_EXECUTE'
      `).run(JSON.stringify(finalOrder), idempotencyKey, userId);
    }

    return finalOrder;
  });
}

/**
 * Reconciles an ambiguous/PENDING order by querying the SAME provider first (never double-charges via failover).
 */
export async function reconcilePendingOrder(db, adapterRegistry, { orderId, actor, forceOutcome = null }) {
  const order = db.prepare('SELECT * FROM recharge_orders WHERE id = ?').get(orderId);
  if (!order) throw new Error('الطلب غير موجود');
  if (order.status !== 'PENDING' && order.status !== 'SETTLING') {
    throw new Error(`الطلب ليس في حالة معلقة (${order.status})`);
  }

  let outcome;
  if (forceOutcome === 'SUCCESS' || forceOutcome === 'FAILED') {
    outcome = {
      status: forceOutcome,
      providerDispatchId: order.provider_dispatch_id || `REC-${order.reference_no}`,
      messageAr: forceOutcome === 'SUCCESS' ? 'تم التأكيد من التسوية المالية بنجاح التنفيذ' : 'تم التأكيد من التسوية بفشل العملية وإعادة الرصيد'
    };
  } else {
    const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(order.provider_id);
    const adapter = provider ? adapterRegistry.get(provider.adapter_key) : null;
    if (!adapter) {
      throw new Error('موصل المزود غير متاح للاستعلام');
    }
    outcome = await adapter.queryOrderStatus({
      providerDispatchId: order.provider_dispatch_id,
      orderRef: order.reference_no,
      provider
    });
  }

  return settleOrderOutcome(db, {
    orderId: order.id,
    idempotencyKey: order.idempotency_key,
    userId: order.user_id,
    providerResult: outcome,
    actor
  });
}
