import crypto from 'node:crypto';

export function yerToFils(yerAmount) {
  const num = Number(yerAmount);
  if (!Number.isFinite(num)) {
    throw new Error('قيمة المبلغ غير صالحة');
  }
  return Math.round(num * 100);
}

export function filsToYer(fils) {
  return Math.round(Number(fils)) / 100;
}

export function generateRef(prefix = 'TX') {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${ts}-${rnd}`;
}

/**
 * Posts an immutable Double-Entry journal transaction.
 * Enforces SUM(DEBIT) === SUM(CREDIT) > 0 before committing any line.
 */
export function postJournalEntry(db, { referenceNo, txType, userId = null, descriptionAr, metadata = {}, entries }) {
  if (!Array.isArray(entries) || entries.length < 2) {
    throw new Error('القيد المحاسبي المزدوج يجب أن يحتوي على طرفين على الأقل');
  }

  let debitTotal = 0;
  let creditTotal = 0;

  for (const entry of entries) {
    const amount = Number(entry.amountFils);
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new Error(`مبلغ القيد يجب أن يكون عدداً صحيحاً موجباً: ${entry.amountFils}`);
    }
    if (entry.side === 'DEBIT') {
      debitTotal += amount;
    } else if (entry.side === 'CREDIT') {
      creditTotal += amount;
    } else {
      throw new Error(`نوع طرف القيد غير معروف: ${entry.side}`);
    }
  }

  if (debitTotal !== creditTotal || debitTotal <= 0) {
    throw new Error(`اختلال توازن القيد المزدوج: المدين=${debitTotal} الدائن=${creditTotal}`);
  }

  const now = new Date().toISOString();
  const txId = crypto.randomUUID();

  db.prepare(`
    INSERT INTO ledger_transactions (id, reference_no, tx_type, user_id, description_ar, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(txId, referenceNo || generateRef('JRN'), txType, userId, descriptionAr, JSON.stringify(metadata), now);

  const insertLine = db.prepare(`
    INSERT INTO ledger_entries (id, transaction_id, account_id, entry_side, amount_fils, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const entry of entries) {
    insertLine.run(crypto.randomUUID(), txId, entry.accountId, entry.side, entry.amountFils, now);
  }

  return txId;
}

/**
 * Computes account balance directly from immutable ledger entries.
 * For LIABILITY/REVENUE/EQUITY: CREDIT - DEBIT.
 * For ASSET/EXPENSE: DEBIT - CREDIT.
 */
export function getLedgerAccountBalanceFils(db, accountId) {
  const row = db.prepare(`
    SELECT
      a.account_type,
      COALESCE(SUM(CASE WHEN e.entry_side = 'DEBIT' THEN e.amount_fils ELSE 0 END), 0) AS debits,
      COALESCE(SUM(CASE WHEN e.entry_side = 'CREDIT' THEN e.amount_fils ELSE 0 END), 0) AS credits
    FROM ledger_accounts a
    LEFT JOIN ledger_entries e ON e.account_id = a.id
    WHERE a.id = ?
    GROUP BY a.id
  `).get(accountId);

  if (!row) return 0;
  if (row.account_type === 'ASSET' || row.account_type === 'EXPENSE') {
    return Number(row.debits) - Number(row.credits);
  }
  return Number(row.credits) - Number(row.debits);
}

/**
 * Auditing invariant check: verifies global Debits == Credits and every user wallet matches its ledger entries.
 */
export function verifyTrialBalance(db) {
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN entry_side = 'DEBIT' THEN amount_fils ELSE 0 END), 0) AS total_debits,
      COALESCE(SUM(CASE WHEN entry_side = 'CREDIT' THEN amount_fils ELSE 0 END), 0) AS total_credits
    FROM ledger_entries
  `).get();

  const totalDebits = Number(totals?.total_debits || 0);
  const totalCredits = Number(totals?.total_credits || 0);
  const balanced = totalDebits === totalCredits;

  const wallets = db.prepare('SELECT user_id, available_fils, held_fils FROM wallets').all();
  const walletMismatches = [];

  for (const w of wallets) {
    const ledgerAvail = getLedgerAccountBalanceFils(db, `LIABILITY_USER_AVAILABLE:${w.user_id}`);
    const ledgerHeld = getLedgerAccountBalanceFils(db, `LIABILITY_USER_HELD:${w.user_id}`);
    if (ledgerAvail !== Number(w.available_fils) || ledgerHeld !== Number(w.held_fils)) {
      walletMismatches.push({
        userId: w.user_id,
        walletAvailable: w.available_fils,
        ledgerAvailable: ledgerAvail,
        walletHeld: w.held_fils,
        ledgerHeld: ledgerHeld
      });
    }
  }

  return {
    balanced,
    totalDebitsFils: totalDebits,
    totalCreditsFils: totalCredits,
    walletMismatches,
    isHealthy: balanced && walletMismatches.length === 0
  };
}
