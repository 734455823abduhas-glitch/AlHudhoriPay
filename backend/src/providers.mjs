import crypto from 'node:crypto';

/**
 * Provider Adapter Registry
 * Each telecom source/wholesaler/aggregator implements:
 *  - dispatchRecharge({ orderRef, operatorCode, targetPhone, amountFils, packageId, provider })
 *  - queryOrderStatus({ providerDispatchId, orderRef, provider })
 * Never triggers live carrier charging without official configured connector credentials.
 */
export class ProviderAdapterRegistry {
  constructor() {
    this.adapters = new Map();
    this.registerDefaults();
  }

  register(key, adapter) {
    this.adapters.set(key, adapter);
  }

  get(key) {
    return this.adapters.get(key) || null;
  }

  registerDefaults() {
    // 1. Sandbox Success Adapter (for testing financial flows without live carrier)
    this.register('SANDBOX_SUCCESS', {
      isLive: false,
      async dispatchRecharge({ orderRef, operatorCode, targetPhone, amountFils }) {
        return {
          status: 'SUCCESS',
          providerDispatchId: `SBX-${orderRef}`,
          messageAr: `تم تنفيذ العملية في بيئة الاختبار التجريبية (${operatorCode} - ${targetPhone} - ${amountFils / 100} ر.ي)`
        };
      },
      async queryOrderStatus({ providerDispatchId }) {
        return { status: 'SUCCESS', providerDispatchId, messageAr: 'العملية ناجحة في بيئة الاختبار' };
      }
    });

    // 2. Sandbox Pending Adapter (simulates carrier timeout -> requires status inquiry before retry/failover)
    this.register('SANDBOX_PENDING', {
      isLive: false,
      async dispatchRecharge({ orderRef }) {
        return {
          status: 'PENDING',
          providerDispatchId: `SBX-PEND-${orderRef}`,
          messageAr: 'العملية معلقة لدى المزود وبانتظار نتيجة الاستعلام'
        };
      },
      async queryOrderStatus({ providerDispatchId }) {
        return { status: 'PENDING', providerDispatchId, messageAr: 'لا تزال العملية قيد المعالجة لدى المزود' };
      }
    });

    // 3. Sandbox Failed Adapter (simulates confirmed rejection by provider -> safe auto-refund)
    this.register('SANDBOX_FAIL', {
      isLive: false,
      async dispatchRecharge({ orderRef }) {
        return {
          status: 'FAILED',
          providerDispatchId: `SBX-FAIL-${orderRef}`,
          messageAr: 'رفض المزود العملية لعدم التوفر (بيئة اختبار)'
        };
      },
      async queryOrderStatus({ providerDispatchId }) {
        return { status: 'FAILED', providerDispatchId, messageAr: 'مؤكد فشل العملية' };
      }
    });

    // 4. Manual Wholesaler Dispatch Adapter (marks order PENDING for operator confirmation)
    this.register('MANUAL_DISPATCH', {
      isLive: false,
      async dispatchRecharge({ orderRef }) {
        return {
          status: 'PENDING',
          providerDispatchId: `MAN-${orderRef}`,
          messageAr: 'تم تحويل الطلب إلى طابور التاجر/الموزع بانتظار تأكيد التنفيذ'
        };
      },
      async queryOrderStatus({ providerDispatchId }) {
        return { status: 'PENDING', providerDispatchId, messageAr: 'بانتظار تأكيد الموزع اليدوي' };
      }
    });

    // 5. Official Carrier API Adapter (blocks live dispatch until official credentials & endpoint exist)
    this.register('OFFICIAL_API_REQUIRED', {
      isLive: true,
      async dispatchRecharge({ provider }) {
        const apiKey = process.env[`PROVIDER_KEY_${provider.id.toUpperCase()}`];
        if (!provider.api_endpoint || !apiKey) {
          return {
            status: 'FAILED',
            providerDispatchId: null,
            messageAr: `لم يتم ربط مفاتيح API الرسمية للمزود (${provider.name_ar}) بعد — يرجى إكمال إعدادات الربط من لوحة الإدارة`
          };
        }
        const response = await fetch(`${provider.api_endpoint}/recharge`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
            'X-Request-Id': crypto.randomUUID()
          },
          body: JSON.stringify({ providerId: provider.id })
        });
        if (!response.ok) {
          return { status: 'PENDING', providerDispatchId: null, messageAr: `استجابة غير حاسمة من المزود HTTP ${response.status}` };
        }
        const json = await response.json();
        return {
          status: json.status || 'PENDING',
          providerDispatchId: json.dispatchId || null,
          messageAr: json.message || 'تم الإرسال للمزود الرسمي'
        };
      },
      async queryOrderStatus({ providerDispatchId }) {
        return { status: 'PENDING', providerDispatchId, messageAr: 'يرجى الاستعلام عبر نقطة API الرسمية' };
      }
    });
  }
}

/**
 * Selects optimal enabled provider based on:
 *  1. Supports operatorCode
 *  2. Order amount within [min_order_fils, max_order_fils]
 *  3. Sufficient prepaid balance (or wholesaler credit)
 *  4. Lowest priority number, highest reliability score, lowest wholesale cost rate
 */
export function selectBestProvider(db, operatorCode, amountFils, excludeIds = []) {
  const providers = db.prepare(`
    SELECT * FROM providers
    WHERE is_enabled = 1
      AND min_order_fils <= ?
      AND max_order_fils >= ?
      AND balance_fils >= ?
  `).all(amountFils, amountFils, amountFils);

  const candidates = providers.filter((p) => {
    if (excludeIds.includes(p.id)) return false;
    const ops = String(p.supported_operators || '').split(',').map((s) => s.trim());
    return ops.includes(operatorCode);
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aTotal = a.success_count + a.failure_count;
    const bTotal = b.success_count + b.failure_count;
    const aRel = aTotal === 0 ? 1 : a.success_count / aTotal;
    const bRel = bTotal === 0 ? 1 : b.success_count / bTotal;
    if (Math.abs(bRel - aRel) > 0.05) return bRel - aRel;
    return a.cost_rate_bps - b.cost_rate_bps;
  });

  return candidates[0];
}
