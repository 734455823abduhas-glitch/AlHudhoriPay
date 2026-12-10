(() => {
  // Security rule: keep admin bearer token strictly in JS memory, never localStorage/sessionStorage.
  let authToken = null;
  let currentStaff = null;
  let activeTab = 'overview';

  const els = {
    authGate: document.getElementById('authGate'),
    appShell: document.getElementById('appShell'),
    setupPanel: document.getElementById('setupPanel'),
    loginPanel: document.getElementById('loginPanel'),
    setupForm: document.getElementById('setupForm'),
    loginForm: document.getElementById('loginForm'),
    authError: document.getElementById('authError'),
    staffBadge: document.getElementById('staffBadge'),
    logoutBtn: document.getElementById('logoutBtn'),
    refreshBtn: document.getElementById('refreshBtn'),
    ledgerBadge: document.getElementById('ledgerBadge'),
    pageTitle: document.getElementById('pageTitle'),
    pageSubtitle: document.getElementById('pageSubtitle'),
    globalNotice: document.getElementById('globalNotice'),
    navList: document.getElementById('navList'),
    kpiGrid: document.getElementById('kpiGrid'),
    depositsTableWrap: document.getElementById('depositsTableWrap'),
    ordersTableWrap: document.getElementById('ordersTableWrap'),
    usersTableWrap: document.getElementById('usersTableWrap'),
    packagesTableWrap: document.getElementById('packagesTableWrap'),
    providersTableWrap: document.getElementById('providersTableWrap'),
    staffTableWrap: document.getElementById('staffTableWrap'),
    auditLogsTableWrap: document.getElementById('auditLogsTableWrap'),
    reportSummary: document.getElementById('reportSummary'),
    reportTableWrap: document.getElementById('reportTableWrap'),
    backupStatusText: document.getElementById('backupStatusText'),
    actionModal: document.getElementById('actionModal'),
    modalTitle: document.getElementById('modalTitle'),
    modalBody: document.getElementById('modalBody'),
    modalForm: document.getElementById('modalForm'),
    modalCancelBtn: document.getElementById('modalCancelBtn')
  };

  const TAB_META = {
    overview: { title: 'المؤشرات المالية العامة', subtitle: 'رقابة فورية على دفتر الأستاذ المزدوج والأرصدة بالريال اليمني' },
    deposits: { title: 'مراجعة واعتماد الإيداعات', subtitle: 'التحقق من إشعارات التحويل قبل إضافة أي رصيد للمحافظ' },
    orders: { title: 'طلبات الشحن والمطابقة', subtitle: 'متابعة الحالات المعلقة وتسوية المعاملات بأمان مزدوج' },
    users: { title: 'إدارة المستخدمين والمحافظ', subtitle: 'مراجعة الأرصدة المتاحة والمحجوزة وحظر الحسابات المخالفة' },
    packages: { title: 'الباقات والتسعير الإقليمي', subtitle: 'إدارة أسعار صنعاء وعدن وتكلفة الجملة والعمولات والخصومات' },
    providers: { title: 'المزودون وموصلات الشبكات', subtitle: 'تكوين الموصلات المستقلة لكل شركة ومزود مع الالتزام بالربط الرسمي' },
    reports: { title: 'التقارير المالية والتصدير', subtitle: 'جميع التقارير الإحصائية والمحاسبية قابلة للتصدير بصيغة Excel و PDF' },
    governance: { title: 'الصلاحيات والتدقيق والنسخ', subtitle: 'إدارة الموظفين RBAC وسجل التدقيق والنسخ الاحتياطي' }
  };

  function formatYerFromFils(fils) {
    const yer = Number(fils || 0) / 100;
    return `${yer.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ر.ي`;
  }

  function showNotice(message, isError = false) {
    els.globalNotice.textContent = message;
    els.globalNotice.className = `alert ${isError ? 'alert-danger' : 'alert-success'}`;
  }

  function clearNotice() {
    els.globalNotice.className = 'alert hidden';
    els.globalNotice.textContent = '';
  }

  function showAuthError(message) {
    els.authError.textContent = message;
    els.authError.classList.remove('hidden');
  }

  function clearAuthError() {
    els.authError.textContent = '';
    els.authError.classList.add('hidden');
  }

  async function apiFetch(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const resp = await fetch(path, { ...options, headers });
    const contentType = resp.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'تعذر تنفيذ الطلب');
      return data;
    }
    if (!resp.ok) throw new Error('تعذر تحميل الملف المطلوب');
    return resp;
  }

  function statusPill(text, tone = 'neutral') {
    const span = document.createElement('span');
    span.className = `status-pill status-${tone}`;
    span.textContent = text;
    return span;
  }

  function buildTable(headers, rows) {
    if (!rows.length) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'لا توجد سجلات متاحة حالياً.';
      return p;
    }
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const trHead = document.createElement('tr');
    headers.forEach((h) => {
      const th = document.createElement('th');
      th.textContent = h;
      trHead.appendChild(th);
    });
    thead.appendChild(trHead);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    rows.forEach((cells) => {
      const tr = document.createElement('tr');
      cells.forEach((cell) => {
        const td = document.createElement('td');
        if (cell instanceof Node) {
          td.appendChild(cell);
        } else {
          td.textContent = cell == null ? '—' : String(cell);
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    return table;
  }

  function replaceContainer(container, node) {
    container.replaceChildren(node);
  }

  function openModal({ title, fields, onSubmit }) {
    els.modalTitle.textContent = title;
    const frag = document.createDocumentFragment();
    const inputs = {};
    fields.forEach((f) => {
      const label = document.createElement('label');
      const span = document.createElement('span');
      span.textContent = f.label;
      label.appendChild(span);

      let input;
      if (f.type === 'select') {
        input = document.createElement('select');
        f.options.forEach((opt) => {
          const option = document.createElement('option');
          option.value = opt.value;
          option.textContent = opt.label;
          if (opt.value === f.value) option.selected = true;
          input.appendChild(option);
        });
      } else if (f.type === 'checkbox') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = Boolean(f.value);
      } else {
        input = document.createElement('input');
        input.type = f.type || 'text';
        input.value = f.value == null ? '' : String(f.value);
        if (f.required) input.required = true;
        if (f.placeholder) input.placeholder = f.placeholder;
      }
      inputs[f.name] = input;
      label.appendChild(input);
      frag.appendChild(label);
    });
    els.modalBody.replaceChildren(frag);

    els.modalForm.onsubmit = async (e) => {
      e.preventDefault();
      const payload = {};
      Object.entries(inputs).forEach(([key, el]) => {
        payload[key] = el.type === 'checkbox' ? el.checked : el.value;
      });
      try {
        await onSubmit(payload);
        els.actionModal.close();
      } catch (err) {
        showNotice(err.message, true);
      }
    };
    els.actionModal.showModal();
  }

  els.modalCancelBtn.addEventListener('click', () => els.actionModal.close());

  async function initAuthGate() {
    clearAuthError();
    try {
      const status = await apiFetch('/api/admin/bootstrap/status');
      if (status.needsSetup) {
        els.setupPanel.classList.remove('hidden');
        els.loginPanel.classList.add('hidden');
      } else {
        els.setupPanel.classList.add('hidden');
        els.loginPanel.classList.remove('hidden');
      }
    } catch (err) {
      showAuthError(err.message);
      els.loginPanel.classList.remove('hidden');
    }
  }

  function enterDashboard(token, staff) {
    authToken = token;
    currentStaff = staff;
    els.authGate.classList.add('hidden');
    els.appShell.classList.remove('hidden');
    els.staffBadge.textContent = `${staff.fullName || staff.full_name} (${staff.role})`;
    switchTab('overview');
  }

  els.setupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthError();
    try {
      const data = await apiFetch('/api/admin/bootstrap/claim', {
        method: 'POST',
        body: JSON.stringify({
          username: document.getElementById('setupUsername').value.trim(),
          fullName: document.getElementById('setupFullName').value.trim(),
          email: document.getElementById('setupEmail').value.trim(),
          password: document.getElementById('setupPassword').value,
          bootstrapPasscode: document.getElementById('setupPasscode').value
        })
      });
      enterDashboard(data.token, data.staff);
    } catch (err) {
      showAuthError(err.message);
    }
  });

  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthError();
    try {
      const data = await apiFetch('/api/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: document.getElementById('loginUsername').value.trim(),
          password: document.getElementById('loginPassword').value
        })
      });
      enterDashboard(data.token, data.staff);
    } catch (err) {
      showAuthError(err.message);
    }
  });

  els.logoutBtn.addEventListener('click', () => {
    authToken = null;
    currentStaff = null;
    els.appShell.classList.add('hidden');
    els.authGate.classList.remove('hidden');
    initAuthGate();
  });

  async function loadOverview() {
    const data = await apiFetch('/api/admin/overview');
    const m = data.metrics;
    els.ledgerBadge.textContent = data.ledgerHealthy ? 'توازن الأستاذ المزدوج: سليم 100%' : 'تنبيه: عدم توازن بالأستاذ!';
    els.ledgerBadge.className = `status-pill ${data.ledgerHealthy ? 'status-success' : 'status-danger'}`;

    const items = [
      { label: 'إجمالي الإيداعات المعتمدة', value: formatYerFromFils(m.total_deposits_fils), cls: '' },
      { label: 'إجمالي المبيعات (العمليات الناجحة)', value: formatYerFromFils(m.total_sales_fils), cls: '' },
      { label: 'تكلفة المشتريات (الجملة)', value: formatYerFromFils(m.total_purchases_fils), cls: 'accent-navy' },
      { label: 'صافي الربح المحاسبي الحقيقي', value: formatYerFromFils(m.total_profit_fils), cls: '' },
      { label: 'إجمالي العمولات', value: formatYerFromFils(m.total_commissions_fils), cls: 'accent-navy' },
      { label: 'الأرصدة المحجوزة المعلقة', value: formatYerFromFils(m.total_held_fils), cls: 'accent-red' },
      { label: 'إيداعات بانتظار المراجعة', value: String(m.pending_deposits_count || 0), cls: 'accent-red' },
      { label: 'عمليات شحن قيد المطابقة', value: String(m.pending_orders_count || 0), cls: 'accent-red' }
    ];

    const frag = document.createDocumentFragment();
    items.forEach((it) => {
      const card = document.createElement('div');
      card.className = `kpi-card ${it.cls}`;
      const lbl = document.createElement('div');
      lbl.className = 'kpi-label';
      lbl.textContent = it.label;
      const val = document.createElement('div');
      val.className = 'kpi-value';
      val.textContent = it.value;
      card.appendChild(lbl);
      card.appendChild(val);
      frag.appendChild(card);
    });
    els.kpiGrid.replaceChildren(frag);
  }

  async function loadDeposits() {
    const { deposits } = await apiFetch('/api/admin/deposits');
    const rows = deposits.map((d) => {
      const statusTone = d.status === 'APPROVED' ? 'success' : d.status === 'REJECTED' ? 'danger' : 'warning';
      const statusLabel = d.status === 'APPROVED' ? 'معتمد' : d.status === 'REJECTED' ? 'مرفوض' : 'قيد المراجعة';
      const actions = document.createElement('div');
      actions.className = 'btn-group';
      if (d.status === 'UNDER_REVIEW') {
        const approveBtn = document.createElement('button');
        approveBtn.className = 'btn btn-primary btn-sm';
        approveBtn.textContent = 'اعتماد';
        approveBtn.onclick = () => openModal({
          title: `اعتماد الإيداع (${d.reference_no})`,
          fields: [{ name: 'verifiedBankRef', label: 'الرقم المرجعي المؤكد في كشف البنك/المحفظة', value: d.provider_txn_ref, required: true }],
          onSubmit: async ({ verifiedBankRef }) => {
            await apiFetch(`/api/admin/deposits/${d.id}/approve`, {
              method: 'POST',
              body: JSON.stringify({ verifiedBankRef })
            });
            showNotice(`تم اعتماد الإيداع ${d.reference_no} وإضافة الرصيد عبر قيد مزدوج.`);
            await loadDeposits();
          }
        });

        const rejectBtn = document.createElement('button');
        rejectBtn.className = 'btn btn-danger btn-sm';
        rejectBtn.textContent = 'رفض';
        rejectBtn.onclick = () => openModal({
          title: `رفض الإيداع (${d.reference_no})`,
          fields: [{ name: 'reason', label: 'سبب الرفض', required: true, placeholder: 'عدم مطابقة رقم العملية أو المبلغ' }],
          onSubmit: async ({ reason }) => {
            await apiFetch(`/api/admin/deposits/${d.id}/reject`, {
              method: 'POST',
              body: JSON.stringify({ reason })
            });
            showNotice(`تم رفض الإيداع ${d.reference_no}.`);
            await loadDeposits();
          }
        });
        actions.appendChild(approveBtn);
        actions.appendChild(rejectBtn);
      } else {
        actions.appendChild(document.createTextNode(d.verified_bank_ref || d.rejection_reason || 'مكتمل'));
      }

      return [
        d.reference_no,
        `${d.full_name} (${d.phone})`,
        d.method_code,
        formatYerFromFils(d.amount_fils),
        d.provider_txn_ref,
        statusPill(statusLabel, statusTone),
        actions
      ];
    });
    replaceContainer(
      els.depositsTableWrap,
      buildTable(['المرجع', 'المستخدم', 'الوسيلة', 'المبلغ', 'رقم الحوالة', 'الحالة', 'إجراء المراجعة'], rows)
    );
  }

  async function loadOrders() {
    const { orders } = await apiFetch('/api/admin/orders');
    const rows = orders.map((o) => {
      const tone = o.status === 'SUCCESS' ? 'success' : (o.status === 'FAILED' || o.status === 'REFUNDED') ? 'danger' : 'warning';
      const actionWrap = document.createElement('div');
      actionWrap.className = 'btn-group';
      if (o.status === 'PENDING' || o.status === 'SETTLING') {
        const reconcileBtn = document.createElement('button');
        reconcileBtn.className = 'btn btn-primary btn-sm';
        reconcileBtn.textContent = 'مطابقة / تسوية';
        reconcileBtn.onclick = () => openModal({
          title: `مطابقة العملية المعلقة (${o.reference_no})`,
          fields: [{
            name: 'forceOutcome',
            label: 'نتيجة التسوية النهائية',
            type: 'select',
            value: '',
            options: [
              { value: '', label: 'استعلام تلقائي من المزود' },
              { value: 'SUCCESS', label: 'اعتماد نجاح التنفيذ (تأكيد الخصم)' },
              { value: 'FAILED', label: 'فشل التنفيذ (إلغاء الحجز واسترداد كامل)' }
            ]
          }],
          onSubmit: async ({ forceOutcome }) => {
            await apiFetch(`/api/admin/orders/${o.id}/reconcile`, {
              method: 'POST',
              body: JSON.stringify({ forceOutcome: forceOutcome || null })
            });
            showNotice(`تمت مطابقة الطلب ${o.reference_no} وتحديث القيود المحاسبية.`);
            await loadOrders();
          }
        });
        actionWrap.appendChild(reconcileBtn);
      } else {
        actionWrap.textContent = o.provider_order_ref || o.failure_reason || 'نهائي';
      }

      return [
        o.reference_no,
        `${o.full_name} (${o.phone})`,
        `${o.operator_code} -> ${o.target_phone}`,
        o.price_region === 'ADEN' ? 'عدن' : 'صنعاء',
        formatYerFromFils(o.total_charged_fils),
        formatYerFromFils(o.net_profit_fils),
        statusPill(o.status, tone),
        actionWrap
      ];
    });
    replaceContainer(
      els.ordersTableWrap,
      buildTable(['المرجع', 'المشتري', 'الشبكة والرقم', 'التسعيرة', 'المبلغ', 'صافي الربح', 'الحالة', 'المطابقة'], rows)
    );
  }

  async function loadUsers(q = '') {
    const { users } = await apiFetch(`/api/admin/users?q=${encodeURIComponent(q)}`);
    const rows = users.map((u) => {
      const btn = document.createElement('button');
      const isBlocked = u.status === 'BLOCKED';
      btn.className = `btn btn-sm ${isBlocked ? 'btn-primary' : 'btn-danger'}`;
      btn.textContent = isBlocked ? 'إلغاء الحظر' : 'حظر الحساب';
      btn.onclick = () => openModal({
        title: `${isBlocked ? 'إلغاء حظر' : 'حظر'} حساب ${u.full_name}`,
        fields: [{ name: 'reason', label: 'السبب الإداري (يُسجل في سجل التدقيق)', required: true }],
        onSubmit: async ({ reason }) => {
          await apiFetch(`/api/admin/users/${u.id}/status`, {
            method: 'POST',
            body: JSON.stringify({ status: isBlocked ? 'ACTIVE' : 'BLOCKED', reason })
          });
          showNotice(`تم تحديث حالة حساب ${u.full_name}.`);
          await loadUsers(q);
        }
      });

      return [
        u.full_name,
        u.phone,
        u.price_region === 'ADEN' ? 'عدن' : 'صنعاء',
        formatYerFromFils(u.available_fils),
        formatYerFromFils(u.held_fils),
        statusPill(isBlocked ? 'محظور' : 'نشط', isBlocked ? 'danger' : 'success'),
        btn
      ];
    });
    replaceContainer(
      els.usersTableWrap,
      buildTable(['الاسم', 'الهاتف', 'التسعيرة', 'المتاح', 'المحجوز', 'الحالة', 'الإجراء'], rows)
    );
  }

  document.getElementById('userSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    loadUsers(document.getElementById('userSearchInput').value.trim()).catch((err) => showNotice(err.message, true));
  });

  async function loadPackages() {
    const { packages } = await apiFetch('/api/admin/packages');
    const rows = packages.map((p) => {
      const editBtn = document.createElement('button');
      editBtn.className = 'btn btn-secondary btn-sm';
      editBtn.textContent = 'تعديل الأسعار';
      editBtn.onclick = () => openModal({
        title: `تعديل تسعيرة: ${p.name_ar}`,
        fields: [
          { name: 'priceSanaaYer', label: 'سعر صنعاء (ر.ي)', type: 'number', value: p.price_sanaa_fils / 100, required: true },
          { name: 'priceAdenYer', label: 'سعر عدن (ر.ي)', type: 'number', value: p.price_aden_fils / 100, required: true },
          { name: 'wholesaleCostYer', label: 'التكلفة من المزود (ر.ي)', type: 'number', value: p.wholesale_cost_fils / 100, required: true },
          { name: 'commissionYer', label: 'العمولة (ر.ي)', type: 'number', value: p.commission_fils / 100 },
          { name: 'discountYer', label: 'الخصم (ر.ي)', type: 'number', value: p.discount_fils / 100 },
          { name: 'isEnabled', label: 'الباقة مفعّلة بالنظام', type: 'checkbox', value: Boolean(p.is_enabled) }
        ],
        onSubmit: async (form) => {
          await apiFetch(`/api/admin/packages/${p.id}`, {
            method: 'PUT',
            body: JSON.stringify({
              priceSanaaYer: Number(form.priceSanaaYer),
              priceAdenYer: Number(form.priceAdenYer),
              wholesaleCostYer: Number(form.wholesaleCostYer),
              commissionYer: Number(form.commissionYer || 0),
              discountYer: Number(form.discountYer || 0),
              isEnabled: Boolean(form.isEnabled)
            })
          });
          showNotice(`تم تحديث تسعيرة الباقة (${p.name_ar}).`);
          await loadPackages();
        }
      });

      return [
        p.operator_code,
        p.name_ar,
        p.category,
        formatYerFromFils(p.price_sanaa_fils),
        formatYerFromFils(p.price_aden_fils),
        formatYerFromFils(p.wholesale_cost_fils),
        statusPill(p.is_enabled ? 'مفعّلة' : 'معطّلة', p.is_enabled ? 'success' : 'danger'),
        editBtn
      ];
    });
    replaceContainer(
      els.packagesTableWrap,
      buildTable(['الشبكة', 'الباقة', 'التصنيف', 'صنعاء', 'عدن', 'التكلفة', 'الحالة', 'تعديل'], rows)
    );
  }

  async function loadProviders() {
    const { providers } = await apiFetch('/api/admin/providers');
    const rows = providers.map((pr) => [
      pr.name_ar,
      pr.adapter_key,
      pr.supported_operators,
      String(pr.priority),
      formatYerFromFils(pr.balance_fils),
      statusPill(pr.is_enabled ? 'نشط' : 'بانتظار الاعتماد الرسمي', pr.is_enabled ? 'success' : 'warning')
    ]);
    replaceContainer(
      els.providersTableWrap,
      buildTable(['اسم المزود', 'الموصل', 'الشبكات', 'الأولوية', 'الرصيد', 'الحالة'], rows)
    );
  }

  document.getElementById('addProviderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await apiFetch('/api/admin/providers', {
        method: 'POST',
        body: JSON.stringify({
          nameAr: fd.get('nameAr'),
          providerType: fd.get('providerType'),
          adapterKey: fd.get('adapterKey'),
          supportedOperators: fd.get('supportedOperators'),
          priority: Number(fd.get('priority')),
          balanceYer: Number(fd.get('balanceYer') || 0),
          apiEndpoint: fd.get('apiEndpoint') || null,
          isEnabled: fd.get('isEnabled') === 'on'
        })
      });
      e.target.reset();
      showNotice('تم تسجيل المزود وإنشاء حساب أصوله في دفتر الأستاذ.');
      await loadProviders();
    } catch (err) {
      showNotice(err.message, true);
    }
  });

  async function loadReport() {
    const reportType = document.getElementById('reportTypeSelect').value;
    const from = document.getElementById('reportFromDate').value;
    const to = document.getElementById('reportToDate').value;
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const report = await apiFetch(`/api/admin/reports/${reportType}?${qs.toString()}`);

    const summaryFrag = document.createDocumentFragment();
    Object.entries(report.summary || {}).forEach(([k, v]) => {
      const card = document.createElement('div');
      card.className = 'kpi-card accent-navy';
      const lbl = document.createElement('div');
      lbl.className = 'kpi-label';
      lbl.textContent = k;
      const val = document.createElement('div');
      val.className = 'kpi-value';
      val.textContent = typeof v === 'boolean' ? (v ? 'سليم' : 'غير سليم') : String(v);
      card.appendChild(lbl);
      card.appendChild(val);
      summaryFrag.appendChild(card);
    });
    els.reportSummary.replaceChildren(summaryFrag);

    if (!report.rows || !report.rows.length) {
      replaceContainer(els.reportTableWrap, buildTable([], []));
      return;
    }
    const cols = Object.keys(report.rows[0]);
    const rows = report.rows.map((r) => cols.map((c) => r[c]));
    replaceContainer(els.reportTableWrap, buildTable(cols, rows));
  }

  async function exportReport(format) {
    const reportType = document.getElementById('reportTypeSelect').value;
    const from = document.getElementById('reportFromDate').value;
    const to = document.getElementById('reportToDate').value;
    const qs = new URLSearchParams({ format });
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const resp = await apiFetch(`/api/admin/reports/${reportType}?${qs.toString()}`);
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    if (format === 'csv') {
      const a = document.createElement('a');
      a.href = url;
      a.download = `alhudhori-${reportType}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      window.open(url, '_blank', 'noopener');
    }
  }

  document.getElementById('reportFilterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    loadReport().catch((err) => showNotice(err.message, true));
  });
  document.getElementById('exportCsvBtn').addEventListener('click', () => exportReport('csv').catch((e) => showNotice(e.message, true)));
  document.getElementById('exportPdfBtn').addEventListener('click', () => exportReport('html').catch((e) => showNotice(e.message, true)));

  async function loadGovernance() {
    const [{ staff }, { logs }] = await Promise.all([
      apiFetch('/api/admin/staff'),
      apiFetch('/api/admin/audit-logs')
    ]);
    replaceContainer(
      els.staffTableWrap,
      buildTable(
        ['المستخدم', 'الاسم', 'البريد', 'الدور', 'الحالة'],
        staff.map((s) => [s.username, s.full_name, s.email, s.role, statusPill(s.is_active ? 'نشط' : 'معطل', s.is_active ? 'success' : 'danger')])
      )
    );
    replaceContainer(
      els.auditLogsTableWrap,
      buildTable(
        ['الوقت', 'المنفّذ', 'الدور', 'الإجراء', 'الهدف', 'السبب'],
        logs.map((l) => [l.created_at, l.actor_id, l.actor_role, l.action, `${l.target_type}:${l.target_id}`, l.reason || '—'])
      )
    );
  }

  document.getElementById('addStaffForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await apiFetch('/api/admin/staff', {
        method: 'POST',
        body: JSON.stringify({
          username: fd.get('username'),
          fullName: fd.get('fullName'),
          email: fd.get('email'),
          role: fd.get('role'),
          password: fd.get('password')
        })
      });
      e.target.reset();
      showNotice('تمت إضافة الموظف بصلاحياته المحددة بنجاح.');
      await loadGovernance();
    } catch (err) {
      showNotice(err.message, true);
    }
  });

  document.getElementById('createBackupBtn').addEventListener('click', async () => {
    try {
      const info = await apiFetch('/api/admin/backups', { method: 'POST' });
      els.backupStatusText.textContent = `تم إنشاء النسخة (${info.fileName}) بحجم ${info.bytes} بايت | SHA-256: ${info.sha256}`;
      showNotice('تم إنشاء النسخة الاحتياطية والتحقق من سلامتها بنجاح.');
    } catch (err) {
      showNotice(err.message, true);
    }
  });

  async function refreshCurrentTab() {
    clearNotice();
    try {
      if (activeTab === 'overview') await loadOverview();
      else if (activeTab === 'deposits') await loadDeposits();
      else if (activeTab === 'orders') await loadOrders();
      else if (activeTab === 'users') await loadUsers(document.getElementById('userSearchInput').value.trim());
      else if (activeTab === 'packages') await loadPackages();
      else if (activeTab === 'providers') await loadProviders();
      else if (activeTab === 'reports') await loadReport();
      else if (activeTab === 'governance') await loadGovernance();
    } catch (err) {
      showNotice(err.message, true);
    }
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${tab}`);
    });
    const meta = TAB_META[tab] || TAB_META.overview;
    els.pageTitle.textContent = meta.title;
    els.pageSubtitle.textContent = meta.subtitle;
    refreshCurrentTab();
  }

  els.navList.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item');
    if (btn && btn.dataset.tab) switchTab(btn.dataset.tab);
  });

  els.refreshBtn.addEventListener('click', refreshCurrentTab);

  initAuthGate();
})();
