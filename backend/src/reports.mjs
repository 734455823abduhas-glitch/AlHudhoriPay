import { filsToYer, verifyTrialBalance } from './ledger.mjs';

export const REPORT_TYPES = [
  'sales',
  'profit',
  'deposits',
  'refunds',
  'operators',
  'providers',
  'customers',
  'commissions',
  'balances',
  'failed_pending',
  'financial_statement'
];

export function generateReport(db, reportType, { fromDate = null, toDate = null } = {}) {
  const dateFilter = (col) => {
    const clauses = [];
    const params = [];
    if (fromDate) {
      clauses.push(`${col} >= ?`);
      params.push(fromDate);
    }
    if (toDate) {
      clauses.push(`${col} <= ?`);
      params.push(toDate);
    }
    return { sql: clauses.length ? `AND ${clauses.join(' AND ')}` : '', params };
  };

  switch (reportType) {
    case 'sales': {
      const f = dateFilter('o.created_at');
      const rows = db.prepare(`
        SELECT o.reference_no, o.created_at, u.full_name, u.phone, o.operator_code,
               o.target_phone, o.price_region, o.sell_price_fils, o.commission_fils,
               o.discount_fils, o.total_charged_fils, o.status
        FROM recharge_orders o
        JOIN users u ON u.id = o.user_id
        WHERE o.status = 'SUCCESS' ${f.sql}
        ORDER BY o.created_at DESC
      `).all(...f.params);
      return formatReport('تقرير المبيعات', ['المرجع', 'التاريخ', 'العميل', 'الشبكة', 'الرقم المستهدف', 'المنطقة', 'المبلغ (ر.ي)', 'العمولة (ر.ي)', 'الإجمالي (ر.ي)'],
        rows.map((r) => [r.reference_no, r.created_at, r.full_name, r.operator_code, r.target_phone, r.price_region, filsToYer(r.sell_price_fils), filsToYer(r.commission_fils), filsToYer(r.total_charged_fils)]),
        { count: rows.length, totalSalesYer: filsToYer(rows.reduce((s, r) => s + Number(r.total_charged_fils), 0)) }
      );
    }

    case 'profit': {
      const f = dateFilter('o.created_at');
      const rows = db.prepare(`
        SELECT o.reference_no, o.created_at, o.operator_code, o.price_region,
               o.total_charged_fils, o.wholesale_cost_fils, o.net_profit_fils
        FROM recharge_orders o
        WHERE o.status = 'SUCCESS' ${f.sql}
        ORDER BY o.created_at DESC
      `).all(...f.params);
      return formatReport('تقرير الأرباح الفعلية', ['المرجع', 'التاريخ', 'الشبكة', 'القائمة', 'سعر البيع (ر.ي)', 'تكلفة الشراء (ر.ي)', 'صافي الربح (ر.ي)'],
        rows.map((r) => [r.reference_no, r.created_at, r.operator_code, r.price_region, filsToYer(r.total_charged_fils), filsToYer(r.wholesale_cost_fils), filsToYer(r.net_profit_fils)]),
        {
          count: rows.length,
          totalRevenueYer: filsToYer(rows.reduce((s, r) => s + Number(r.total_charged_fils), 0)),
          totalCostYer: filsToYer(rows.reduce((s, r) => s + Number(r.wholesale_cost_fils), 0)),
          netProfitYer: filsToYer(rows.reduce((s, r) => s + Number(r.net_profit_fils), 0))
        }
      );
    }

    case 'deposits': {
      const f = dateFilter('d.created_at');
      const rows = db.prepare(`
        SELECT d.reference_no, d.created_at, u.full_name, u.phone, d.method_code,
               d.amount_fils, d.provider_txn_ref, d.verified_bank_ref, d.status, d.rejection_reason
        FROM deposit_requests d
        JOIN users u ON u.id = d.user_id
        WHERE 1=1 ${f.sql}
        ORDER BY d.created_at DESC
      `).all(...f.params);
      return formatReport('تقرير الإيداعات', ['المرجع', 'التاريخ', 'العميل', 'الوسيلة', 'المبلغ (ر.ي)', 'مرجع العميل', 'مرجع التحقق', 'الحالة', 'ملاحظة'],
        rows.map((r) => [r.reference_no, r.created_at, r.full_name, r.method_code, filsToYer(r.amount_fils), r.provider_txn_ref, r.verified_bank_ref || '-', r.status, r.rejection_reason || '-']),
        {
          totalApprovedYer: filsToYer(rows.filter((r) => r.status === 'APPROVED').reduce((s, r) => s + Number(r.amount_fils), 0)),
          pendingCount: rows.filter((r) => r.status === 'UNDER_REVIEW').length
        }
      );
    }

    case 'refunds': {
      const f = dateFilter('o.updated_at');
      const rows = db.prepare(`
        SELECT o.reference_no, o.updated_at, u.full_name, o.operator_code, o.target_phone, o.total_charged_fils, o.failure_reason
        FROM recharge_orders o
        JOIN users u ON u.id = o.user_id
        WHERE o.status = 'REFUNDED' ${f.sql}
        ORDER BY o.updated_at DESC
      `).all(...f.params);
      return formatReport('تقرير الاستردادات والسحوبات', ['المرجع', 'التاريخ', 'العميل', 'الشبكة', 'الرقم', 'المبلغ المسترد (ر.ي)', 'السبب'],
        rows.map((r) => [r.reference_no, r.updated_at, r.full_name, r.operator_code, r.target_phone, filsToYer(r.total_charged_fils), r.failure_reason || '-']),
        { count: rows.length, totalRefundedYer: filsToYer(rows.reduce((s, r) => s + Number(r.total_charged_fils), 0)) }
      );
    }

    case 'operators': {
      const rows = db.prepare(`
        SELECT op.code, op.name_ar,
               COUNT(o.id) AS total_orders,
               COALESCE(SUM(CASE WHEN o.status = 'SUCCESS' THEN 1 ELSE 0 END), 0) AS success_orders,
               COALESCE(SUM(CASE WHEN o.status = 'SUCCESS' THEN o.total_charged_fils ELSE 0 END), 0) AS volume_fils,
               COALESCE(SUM(CASE WHEN o.status = 'SUCCESS' THEN o.net_profit_fils ELSE 0 END), 0) AS profit_fils
        FROM telecom_operators op
        LEFT JOIN recharge_orders o ON o.operator_code = op.code
        GROUP BY op.code
      `).all();
      return formatReport('تقرير عمليات شركات الاتصالات', ['الكود', 'الشركة', 'إجمالي الطلبات', 'الناجحة', 'إجمالي المبيعات (ر.ي)', 'الأرباح (ر.ي)'],
        rows.map((r) => [r.code, r.name_ar, r.total_orders, r.success_orders, filsToYer(r.volume_fils), filsToYer(r.profit_fils)]),
        { operators: rows.length }
      );
    }

    case 'providers': {
      const rows = db.prepare(`
        SELECT id, name_ar, provider_type, priority, balance_fils, success_count, failure_count, is_enabled
        FROM providers ORDER BY priority ASC
      `).all();
      return formatReport('تقرير أداء مزودي الشحن', ['المعرف', 'المزود', 'النوع', 'الأولوية', 'الرصيد المتاح (ر.ي)', 'الناجحة', 'الفاشلة', 'الحالة'],
        rows.map((r) => [r.id, r.name_ar, r.provider_type, r.priority, filsToYer(r.balance_fils), r.success_count, r.failure_count, r.is_enabled ? 'مفعل' : 'معطل']),
        { totalProviders: rows.length }
      );
    }

    case 'customers': {
      const rows = db.prepare(`
        SELECT u.full_name, u.phone, u.price_region, u.status, w.available_fils, w.held_fils, w.total_deposited_fils, w.total_spent_fils
        FROM users u
        LEFT JOIN wallets w ON w.user_id = u.id
        ORDER BY u.created_at DESC
      `).all();
      return formatReport('تقرير العملاء', ['الاسم', 'الهاتف', 'القائمة', 'الحالة', 'المتاح (ر.ي)', 'المحجوز (ر.ي)', 'الإيداعات (ر.ي)', 'المشتريات (ر.ي)'],
        rows.map((r) => [r.full_name, r.phone, r.price_region, r.status, filsToYer(r.available_fils || 0), filsToYer(r.held_fils || 0), filsToYer(r.total_deposited_fils || 0), filsToYer(r.total_spent_fils || 0)]),
        { totalCustomers: rows.length }
      );
    }

    case 'commissions': {
      const rows = db.prepare(`
        SELECT o.reference_no, o.created_at, o.operator_code, o.sell_price_fils, o.commission_fils
        FROM recharge_orders o
        WHERE o.status = 'SUCCESS'
        ORDER BY o.created_at DESC
      `).all();
      return formatReport('تقرير العمولات', ['المرجع', 'التاريخ', 'الشبكة', 'سعر الخدمة (ر.ي)', 'العمولة (ر.ي)'],
        rows.map((r) => [r.reference_no, r.created_at, r.operator_code, filsToYer(r.sell_price_fils), filsToYer(r.commission_fils)]),
        { totalCommissionYer: filsToYer(rows.reduce((s, r) => s + Number(r.commission_fils), 0)) }
      );
    }

    case 'balances': {
      const rows = db.prepare(`
        SELECT u.full_name, u.phone, w.available_fils, w.held_fils, (w.available_fils + w.held_fils) AS total_fils
        FROM wallets w
        JOIN users u ON u.id = w.user_id
        ORDER BY total_fils DESC
      `).all();
      const trial = verifyTrialBalance(db);
      return formatReport('تقرير الأرصدة والمطابقة', ['العميل', 'الهاتف', 'المتاح (ر.ي)', 'المحجوز (ر.ي)', 'الإجمالي (ر.ي)'],
        rows.map((r) => [r.full_name, r.phone, filsToYer(r.available_fils), filsToYer(r.held_fils), filsToYer(r.total_fils)]),
        {
          totalAvailableYer: filsToYer(rows.reduce((s, r) => s + Number(r.available_fils), 0)),
          totalHeldYer: filsToYer(rows.reduce((s, r) => s + Number(r.held_fils), 0)),
          ledgerBalanced: trial.isHealthy
        }
      );
    }

    case 'failed_pending': {
      const rows = db.prepare(`
        SELECT o.reference_no, o.created_at, u.full_name, o.operator_code, o.target_phone, o.total_charged_fils, o.status, o.failure_reason
        FROM recharge_orders o
        JOIN users u ON u.id = o.user_id
        WHERE o.status IN ('FAILED', 'PENDING', 'SETTLING', 'REFUNDED')
        ORDER BY o.created_at DESC
      `).all();
      return formatReport('تقرير العمليات الفاشلة والمعلقة', ['المرجع', 'التاريخ', 'العميل', 'الشبكة', 'الرقم', 'المبلغ (ر.ي)', 'الحالة', 'السبب'],
        rows.map((r) => [r.reference_no, r.created_at, r.full_name, r.operator_code, r.target_phone, filsToYer(r.total_charged_fils), r.status, r.failure_reason || '-']),
        { count: rows.length }
      );
    }

    case 'financial_statement': {
      const rows = db.prepare(`
        SELECT t.reference_no, t.created_at, t.tx_type, t.description_ar, e.account_id, e.entry_side, e.amount_fils
        FROM ledger_entries e
        JOIN ledger_transactions t ON t.id = e.transaction_id
        ORDER BY t.created_at DESC, e.id ASC
      `).all();
      const trial = verifyTrialBalance(db);
      return formatReport('كشف الحساب المالي العام (دفتر الأستاذ المزدوج)', ['المرجع', 'التاريخ', 'النوع', 'البيان', 'الحساب', 'الطرف', 'المبلغ (ر.ي)'],
        rows.map((r) => [r.reference_no, r.created_at, r.tx_type, r.description_ar, r.account_id, r.entry_side === 'DEBIT' ? 'مدين' : 'دائن', filsToYer(r.amount_fils)]),
        {
          totalDebitsYer: filsToYer(trial.totalDebitsFils),
          totalCreditsYer: filsToYer(trial.totalCreditsFils),
          balanced: trial.isHealthy
        }
      );
    }

    default:
      throw new Error(`نوع التقرير غير معروف: ${reportType}`);
  }
}

function formatReport(titleAr, headers, rows, summary) {
  return {
    titleAr,
    generatedAt: new Date().toISOString(),
    headers,
    rows,
    summary
  };
}

export function reportToCsvExcel(report) {
  const escape = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
    return str;
  };
  const lines = [
    report.headers.map(escape).join(','),
    ...report.rows.map((row) => row.map(escape).join(','))
  ];
  // UTF-8 BOM ensures Microsoft Excel opens Arabic RTL text cleanly
  return `\uFEFF${lines.join('\r\n')}`;
}

export function reportToPrintableHtml(report) {
  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ths = report.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const trs = report.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.titleAr)} - الحذوري</title>
<style>
  body { font-family: Arial, Tahoma, sans-serif; margin: 24px; color: #0A1F44; }
  header { border-bottom: 3px solid #155EEF; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; }
  h1 { margin: 0; font-size: 20px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { background: #0A1F44; color: #fff; padding: 8px; text-align: right; }
  td { border: 1px solid #d5dfec; padding: 7px; }
  tr:nth-child(even) { background: #f4f7fc; }
  @media print { .no-print { display: none; } }
</style>
</head>
<body>
  <header>
    <div>
      <h1>تطبيق الحذوري – Al-Hudhori Pay</h1>
      <div>${escapeHtml(report.titleAr)}</div>
    </div>
    <div>
      <div>تاريخ التوليد: ${escapeHtml(report.generatedAt)}</div>
      <button class="no-print" onclick="window.print()">طباعة / حفظ كـ PDF</button>
    </div>
  </header>
  <table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>
</body>
</html>`;
}
