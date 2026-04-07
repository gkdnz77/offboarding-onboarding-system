const API = "/api";

document.addEventListener("DOMContentLoaded", () => {

  console.log("");


  let authUser = null;
  let currentEmp = null;
  let employees = [];
  let announcements = [];
  let editAnnId = null;
  let selectedPriority = 'normal';
  let selectedDepartmentFilter = '';
  let selectedStatusFilter = '';

  let onboardingActiveTab = 'all';
  let onboardingNetworkCategory = 'all';
  let onboardingHelpdeskCategory = 'all';
  let onboardingAdminCategory = 'in_progress';
  let onboardingRecordsCache = [];
  const ONBOARDING_COMPLETED_STATUSES = ['delivery_done', 'assigned'];
  const ONBOARDING_CANCELLED_STATUSES = ['training_failed', 'delivery_failed'];
  const ONBOARDING_IN_PROGRESS_STATUSES = ['new', 'sent_to_network', 'training_scheduled', 'delivery_pending'];

  let onboardingFilters = {
    q: '',
    location: '',
    overall_status: '',
    date_year: '',
    date_month: '',
    date_day: ''
  };

  let logFilters = {
    q: ''
  };

  let globalLogsCache = [];

  let employeeDateFilter = {
    year: '',
    month: '',
    day: ''
  };

  let trainingModalState = {
    id: null,
    action: null
  };

  const DEPARTMENTS = [
  'A',
  'B',
  'C',
  'D'
];

  function getDepartmentOptions(selected = '') {
    return ['<option value="">Departman seç</option>']
      .concat(DEPARTMENTS.map(dep => `<option value="${escapeHtml(dep)}" ${selected === dep ? 'selected' : ''}>${escapeHtml(dep)}</option>`))
      .join('');
  }

  function padDatePart(value) {
    return String(value).padStart(2, '0');
  }

  function normalizeSingleDateFilterInput(value) {
    return (value || '')
      .toString()
      .trim()
      .replace(/[\/\-\s]+/g, '.')
      .replace(/\.+/g, '.')
      .replace(/^\.+|\.+$/g, '');
  }

  function isValidCalendarDate(year, month, day) {
    if (!year || !month || !day) return false;

    const yearNum = Number(year);
    const monthNum = Number(month);
    const dayNum = Number(day);

    if (!Number.isInteger(yearNum) || !Number.isInteger(monthNum) || !Number.isInteger(dayNum)) return false;
    if (monthNum < 1 || monthNum > 12) return false;
    if (dayNum < 1 || dayNum > 31) return false;

    const date = new Date(yearNum, monthNum - 1, dayNum);
    return (
      date.getFullYear() === yearNum &&
      date.getMonth() === monthNum - 1 &&
      date.getDate() === dayNum
    );
  }

  function parseSingleDateFilter(value) {
    const normalized = normalizeSingleDateFilterInput(value);

    if (!normalized) {
      return { year: '', month: '', day: '', valid: true, normalized: '' };
    }

    const parts = normalized.split('.');

    if (parts.length === 1) {
      const [year] = parts;
      const valid = /^\d{4}$/.test(year);

      return {
        year: valid ? year : '',
        month: '',
        day: '',
        valid,
        normalized: valid ? year : normalized
      };
    }

    if (parts.length === 2) {
      const [year, month] = parts;
      const valid = /^\d{4}$/.test(year) && /^\d{1,2}$/.test(month) && Number(month) >= 1 && Number(month) <= 12;

      return {
        year: valid ? year : '',
        month: valid ? padDatePart(month) : '',
        day: '',
        valid,
        normalized: valid ? `${year}.${padDatePart(month)}` : normalized
      };
    }

    if (parts.length === 3) {
      const [year, month, day] = parts;
      const monthPadded = padDatePart(month);
      const dayPadded = padDatePart(day);
      const valid =
        /^\d{4}$/.test(year) &&
        /^\d{1,2}$/.test(month) &&
        /^\d{1,2}$/.test(day) &&
        isValidCalendarDate(year, monthPadded, dayPadded);

      return {
        year: valid ? year : '',
        month: valid ? monthPadded : '',
        day: valid ? dayPadded : '',
        valid,
        normalized: valid ? `${year}.${monthPadded}.${dayPadded}` : normalized
      };
    }

    return { year: '', month: '', day: '', valid: false, normalized };
  }

  function getTopbarDateParts() {
    const input = document.getElementById('date-filter-input');
    return parseSingleDateFilter(input?.value || '');
  }

  function setTopbarDateParts(parts = {}) {
    const input = document.getElementById('date-filter-input');
    if (!input) return;

    const year = parts.year ? String(parts.year) : '';
    const month = parts.month ? padDatePart(parts.month) : '';
    const day = parts.day ? padDatePart(parts.day) : '';

    if (!year) {
      input.value = '';
      input.dataset.valid = 'true';
      return;
    }

    if (!month) {
      input.value = year;
      input.dataset.valid = 'true';
      return;
    }

    if (!day) {
      input.value = `${year}.${month}`;
      input.dataset.valid = 'true';
      return;
    }

    input.value = `${year}.${month}.${day}`;
    input.dataset.valid = 'true';
  }

  function clearInvalidTopbarDateParts() {
    const input = document.getElementById('date-filter-input');
    if (!input) return;

    const parsed = parseSingleDateFilter(input.value || '');
    input.dataset.valid = parsed.valid ? 'true' : 'false';
  }

  function syncDepartmentSelects(departments = DEPARTMENTS) {
    const selectConfigs = [
      { id: 'new-department', placeholder: 'Departman seç' },
      { id: 'edit-department', placeholder: 'Departman seç' },
      { id: 'ob-department', placeholder: 'Departman seç' }
    ];

    selectConfigs.forEach(({ id, placeholder }) => {
      const select = document.getElementById(id);
      if (!select) return;

      const current = select.value || '';
      select.innerHTML = [`<option value="">${placeholder}</option>`]
        .concat((departments || []).map(dep => `<option value="${escapeHtml(dep)}" ${current === dep ? 'selected' : ''}>${escapeHtml(dep)}</option>`))
        .join('');
      select.value = current;
    });
  }


  function closeCustomDeptMenu() {
    const menu = document.getElementById('custom-dept-menu');
    if (menu) menu.classList.add('hidden');
  }

  function renderCustomDeptFilter(departments = []) {
    const root = document.getElementById('custom-dept-select');
    const trigger = document.getElementById('custom-dept-trigger');
    const label = document.getElementById('custom-dept-label');
    const menu = document.getElementById('custom-dept-menu');

    if (!root || !trigger || !label || !menu) return;

    label.textContent = selectedDepartmentFilter || 'Tüm Departmanlar';
    menu.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `custom-dept-option ${selectedDepartmentFilter === '' ? 'active' : ''}`;
    allBtn.dataset.value = '';
    allBtn.textContent = 'Tüm Departmanlar';
    menu.appendChild(allBtn);

    departments.forEach(dep => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `custom-dept-option ${selectedDepartmentFilter === dep ? 'active' : ''}`;
      btn.dataset.value = dep;
      btn.textContent = dep;
      menu.appendChild(btn);
    });

    trigger.onclick = (e) => {
      e.stopPropagation();
      menu.classList.toggle('hidden');
    };

    menu.querySelectorAll('.custom-dept-option').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        selectedDepartmentFilter = btn.dataset.value || '';
        label.textContent = selectedDepartmentFilter || 'Tüm Departmanlar';
        menu.querySelectorAll('.custom-dept-option').forEach(x => x.classList.remove('active'));
        btn.classList.add('active');
        closeCustomDeptMenu();
        await reloadFeed();
      };
    });
  }

  function closeCustomStatusMenu() {
    const menu = document.getElementById('custom-status-menu');
    if (menu) menu.classList.add('hidden');
  }

  function renderCustomStatusFilter() {
    const root = document.getElementById('custom-status-select');
    const trigger = document.getElementById('custom-status-trigger');
    const label = document.getElementById('custom-status-label');
    const menu = document.getElementById('custom-status-menu');

    if (!root || !trigger || !label || !menu) return;

    const labels = {
      '': 'Tüm Durumlar',
      completed: 'Tamamlandı',
      pending: 'Bekliyor',
      missing: 'Eksik'
    };

    label.textContent = labels[selectedStatusFilter] || 'Tüm Durumlar';

    trigger.onclick = (e) => {
      e.stopPropagation();
      menu.classList.toggle('hidden');
    };

    menu.querySelectorAll('.custom-status-option').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        selectedStatusFilter = btn.dataset.value || '';
        label.textContent = labels[selectedStatusFilter] || 'Tüm Durumlar';
        menu.querySelectorAll('.custom-status-option').forEach(x => x.classList.remove('active'));
        btn.classList.add('active');
        closeCustomStatusMenu();
        await reloadFeed();
      };
    });
  }






  // ===== GENERIC CUSTOM SELECT ENHANCER =====
  function closeAllEnhancedSelects(exceptRoot = null) {
    document.querySelectorAll('.ui-select-root.open').forEach(root => {
      if (exceptRoot && root === exceptRoot) return;
      root.classList.remove('open');
    });
  }

  function buildEnhancedSelect(select) {
    if (!select || select.dataset.enhanced === 'true') return;

    const wrapper = document.createElement('div');
    wrapper.className = 'ui-select-root';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'ui-select-trigger';

    const label = document.createElement('span');
    label.className = 'ui-select-label';

    const arrow = document.createElement('span');
    arrow.className = 'ui-select-arrow';
    arrow.textContent = '▾';

    trigger.appendChild(label);
    trigger.appendChild(arrow);

    const menu = document.createElement('div');
    menu.className = 'ui-select-menu';

    const syncFromSelect = () => {
      const currentOption = select.options[select.selectedIndex];
      label.textContent = currentOption ? currentOption.textContent : 'Seç';
      menu.innerHTML = '';

      Array.from(select.options).forEach((opt) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ui-select-option' + (select.value === opt.value ? ' active' : '');
        btn.textContent = opt.textContent;
        btn.dataset.value = opt.value;

        btn.addEventListener('click', () => {
          select.value = opt.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          syncFromSelect();
          wrapper.classList.remove('open');
        });

        menu.appendChild(btn);
      });
    };

    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(select);
    wrapper.appendChild(trigger);
    wrapper.appendChild(menu);

    select.classList.add('ui-native-select');
    select.dataset.enhanced = 'true';

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = wrapper.classList.contains('open');
      closeAllEnhancedSelects();
      wrapper.classList.toggle('open', !isOpen);
    });

    select.addEventListener('change', syncFromSelect);
    syncFromSelect();
  }

  function enhanceAllSelects() {
    const selectors = [
      '#new-department',
      '#edit-department',
      '#ob-department',
      '#new-location',
      '#edit-location',
      '#ob-location',
      '#ob-location-filter',
      '#ob-status-filter',
      '#user-role',
      '#user-is-active',
      '#edit-user-role',
      '#edit-user-is-active'
    ];

    selectors.forEach((selector) => {
      document.querySelectorAll(selector).forEach(buildEnhancedSelect);
    });
  }

  document.addEventListener('click', (e) => {
    const deptRoot = document.getElementById('custom-dept-select');
    if (deptRoot && !deptRoot.contains(e.target)) closeCustomDeptMenu();

    const statusRoot = document.getElementById('custom-status-select');
    if (statusRoot && !statusRoot.contains(e.target)) closeCustomStatusMenu();

    if (!e.target.closest('.ui-select-root')) {
      closeAllEnhancedSelects();
    }
  });


  const LOADER_COPY = {
    enter: {
      admin: {
        kicker: 'Admin paneli',
        title: 'Yönetim ekranı hazırlanıyor',
        subtitle: 'Duyurular, kullanıcı yetkileri ve süreç verileri güvenli şekilde yükleniyor.',
        meta: 'Admin yetkileri uygulanıyor'
      },
      helpdesk: {
        kicker: 'Helpdesk paneli',
        title: 'Destek ekranı hazırlanıyor',
        subtitle: 'Atamalar, talepler ve cihaz işlemleri görünümüne geçiliyor.',
        meta: 'Helpdesk görünümü hazırlanıyor'
      },
      network: {
        kicker: 'Network paneli',
        title: 'Network ekranı hazırlanıyor',
        subtitle: 'Ağ teslim, zimmet ve erişim süreçleri senkronize ediliyor.',
        meta: 'Network akışı hazırlanıyor'
      },
      default: {
        kicker: 'Sistem geçişi',
        title: 'Panel hazırlanıyor',
        subtitle: 'Yetkiler kontrol ediliyor ve ekran düzenleniyor.',
        meta: 'Oturum hazırlanıyor'
      }
    },
    exit: {
      default: {
        kicker: 'Güvenli çıkış',
        title: 'Oturum kapatılıyor',
        subtitle: 'Çalışma oturumunuz temizleniyor ve giriş ekranına güvenli dönüş yapılıyor.',
        meta: 'Çıkış işlemi tamamlanıyor'
      }
    },
    session: {
      default: {
        kicker: 'Oturum bulundu',
        title: 'Kaldığınız yer açılıyor',
        subtitle: 'Kayıtlı oturum doğrulanıyor ve son görünüm geri yükleniyor.',
        meta: 'Oturum doğrulanıyor'
      }
    }
  };

  let appLoaderTimer = null;

  function getLoaderElements() {
    return {
      root: document.getElementById('app-loader'),
      kicker: document.getElementById('app-loader-kicker'),
      title: document.getElementById('app-loader-title'),
      subtitle: document.getElementById('app-loader-subtitle'),
      meta: document.getElementById('app-loader-meta')
    };
  }

  function getLoaderCopy(mode = 'enter', role = 'default') {
    const scope = LOADER_COPY[mode] || LOADER_COPY.enter;
    return scope[role] || scope.default || LOADER_COPY.enter.default;
  }

  function showAppLoader({ mode = 'enter', role = 'default' } = {}) {
    const els = getLoaderElements();
    const copy = getLoaderCopy(mode, role);
    if (!els.root) return;

    if (appLoaderTimer) {
      clearTimeout(appLoaderTimer);
      appLoaderTimer = null;
    }

    els.kicker.textContent = copy.kicker;
    els.title.textContent = copy.title;
    els.subtitle.textContent = copy.subtitle;
    els.meta.innerHTML = `<span>Durum</span><strong>${copy.meta}</strong>`;
    els.root.classList.remove('hidden');
    els.root.setAttribute('aria-hidden', 'false');
  }

  function hideAppLoader(delay = 180) {
    const els = getLoaderElements();
    if (!els.root) return;
    if (appLoaderTimer) clearTimeout(appLoaderTimer);
    appLoaderTimer = setTimeout(() => {
      els.root.classList.add('hidden');
      els.root.setAttribute('aria-hidden', 'true');
    }, delay);
  }

  async function runAppTransition(options = {}) {
    const { mode = 'enter', role = 'default', minDuration = 1450 } = options;
    showAppLoader({ mode, role });
    await new Promise(resolve => setTimeout(resolve, minDuration));
  }

  function showLogin() {
    document.getElementById('login-screen').classList.remove('hidden');
  }

  function hideLogin() {
    document.getElementById('login-screen').classList.add('hidden');
  }

  function initials(name = '') {
    return name
      .trim()
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map(n => n[0])
      .join('')
      .toUpperCase() || 'U';
  }

  function formatRole(role = 'user') {
    return String(role).toUpperCase();
  }

  function prettyOverallStatus(status) {
    const map = {
      new: 'Yeni',
      sent_to_network: 'Network\'e İletildi',
      training_scheduled: 'Eğitim Verilecek',
      training_done: 'Eğitim Verildi',
      training_failed: 'Eğitim Verilemedi',
      delivery_pending: 'Teslim Bekliyor',
      delivery_done: 'Bilgisayar Teslim Edildi',
      assigned: 'Zimmet Yapıldı',
      delivery_failed: 'Teslim Edilemedi'
    };
    return map[status] || status;
  }

  function prettyTrainingStatus(status) {
    const map = {
      pending: 'Eğitim Bekliyor',
      scheduled: 'Eğitim Verilecek',
      completed: 'Eğitim Verildi',
      failed: 'Eğitim Verilemedi'
    };
    return map[status] || status || 'Bekliyor';
  }

  function prettyDeliveryStatus(status) {
    const map = {
      pending: 'Teslim / Zimmet Bekliyor',
      delivered: 'Teslim / Zimmet Tamamlandı',
      assigned: 'Teslim / Zimmet Tamamlandı',
      failed: 'Teslim Edilemedi'
    };
    return map[status] || status || 'Bekliyor';
  }

  function formatTimeValue(value) {
    if (!value) return '';
    const str = String(value).trim();
    if (!str) return '';
    const hm = str.match(/^(\d{2}:\d{2})/);
    if (hm) return hm[1];
    const iso = str.match(/T(\d{2}:\d{2})/);
    if (iso) return iso[1];
    return str;
  }

  function formatDateTimeHuman(value) {
    if (!value) return '';
    const str = String(value).trim();
    if (!str) return '';
    const date = new Date(str);
    if (!Number.isNaN(date.getTime())) {
      const dd = String(date.getDate()).padStart(2, '0');
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const yyyy = date.getFullYear();
      const hh = String(date.getHours()).padStart(2, '0');
      const mi = String(date.getMinutes()).padStart(2, '0');
      return `${dd}.${mm}.${yyyy} ${hh}:${mi}`;
    }
    return str;
  }

  function renderInlineFilterTabs(items, activeKey, setterName) {
    return `
      <div style="display:flex; gap:8px; margin-bottom:16px; flex-wrap:wrap;">
        ${items.map(item => `
          <button
            type="button"
            class="modal-tab ${activeKey === item.key ? 'active' : ''}"
            onclick="${setterName}('${item.key}')"
          >
            ${item.label}
          </button>
        `).join('')}
      </div>
    `;
  }

  function setNetworkCategory(key) {
    onboardingNetworkCategory = key || 'all';
    loadOnboarding();
  }

  function setHelpdeskCategory(key) {
    onboardingHelpdeskCategory = key || 'all';
    loadOnboarding();
  }

  function setAdminOnboardingCategory(key) {
    onboardingAdminCategory = key || 'in_progress';
    loadOnboarding();
  }

  function setAdminOnboardingTab(tab, category) {
    onboardingActiveTab = tab || 'all';
    onboardingAdminCategory = category || 'in_progress';
    setOnboardingTab(onboardingActiveTab);
    loadOnboarding();
  }

  function filterOnboardingByNamePrefix(records = []) {
    return (records || []).filter(item => matchesNamePrefix(item?.full_name, onboardingFilters.q));
  }

  function getAdminCategory(item = {}) {
    const overall = String(item.overall_status || '').trim();

    if (ONBOARDING_COMPLETED_STATUSES.includes(overall)) return 'completed';
    if (ONBOARDING_CANCELLED_STATUSES.includes(overall)) return 'cancelled';
    return 'in_progress';
  }

  function getAdminPhase(item = {}) {
    const phase = String(item.current_phase || item.cancellation_phase || '').trim();
    if (phase) return phase;

    const overall = String(item.overall_status || '').trim();
    const map = {
      new: 'Helpdesk kayıt aşaması',
      sent_to_network: 'Network eğitim bekliyor',
      training_scheduled: 'Network eğitim planlandı',
      delivery_pending: 'Helpdesk teslim bekliyor',
      delivery_done: 'Teslim tamamlandı',
      assigned: 'Zimmet tamamlandı',
      training_failed: 'Network eğitim aşaması',
      delivery_failed: 'Helpdesk teslim aşaması'
    };

    return map[overall] || 'Süreç aşaması bilinmiyor';
  }

  function getAdminProgressLabel(item = {}) {
    const label = String(item.progress_label || '').trim();
    if (label) return label;

    const overall = String(item.overall_status || '').trim();
    const map = {
      new: 'Helpdesk kayıt açıldı',
      sent_to_network: 'Network ekibine iletildi',
      training_scheduled: 'Eğitim tarihi planlandı',
      delivery_pending: 'Teslim / zimmet işlemi bekleniyor',
      delivery_done: 'Bilgisayar teslim edildi',
      assigned: 'Zimmet yapıldı',
      training_failed: 'Eğitim aşamasında iptal oldu',
      delivery_failed: 'Teslim aşamasında iptal oldu'
    };

    return map[overall] || prettyOverallStatus(overall);
  }

  function getAdminCancellationReason(item = {}) {
    return String(item.cancellation_reason || item.training_failure_reason || item.delivery_failure_reason || '').trim();
  }

  function getAdminCategoryLabel(category) {
    return ({
      completed: 'Tamamlandı',
      in_progress: 'Devam Ediyor',
      cancelled: 'İptal Oldu'
    })[category] || 'Bilinmiyor';
  }

  function getAdminCategoryBadgeClass(category) {
    return ({
      completed: 'completed',
      in_progress: 'pending',
      cancelled: 'missing'
    })[category] || 'pending';
  }

  function renderAdminCard(item) {
    const category = getAdminCategory(item);
    const phase = getAdminPhase(item);
    const progressLabel = getAdminProgressLabel(item);
    const cancellationReason = getAdminCancellationReason(item);
    const adminDeleteButton = isAdmin() ? `
      <button class="ann-btn danger" onclick="deleteOnboarding(${item.id})">Kaydı Sil</button>
    ` : '';

    return `
      <div class="ann-card" style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
          <div>
            <div class="ann-title">${escapeHtml(item.full_name || '-')}</div>
            <div class="ann-content">${escapeHtml(item.department || '-')} • ${escapeHtml(item.position || '-')}</div>
            <div class="ann-date">${escapeHtml(item.location || '-')}</div>
          </div>

          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; justify-content:flex-end;">
            ${adminDeleteButton}
            <div class="status-badge ${getAdminCategoryBadgeClass(category)}">
              <span class="status-dot"></span>${escapeHtml(getAdminCategoryLabel(category))}
            </div>
          </div>
        </div>

        <div style="margin-top:12px; display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div style="background:var(--bg4); border:1px solid var(--border); border-radius:12px; padding:12px;">
            <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">SÜREÇ DURUMU</div>
            <div style="font-size:12px; color:var(--muted);">
              Aşama: <b>${escapeHtml(phase)}</b>
            </div>
            <div style="font-size:12px; color:var(--muted); margin-top:6px;">
              Durum: <b>${escapeHtml(progressLabel)}</b>
            </div>
            ${item.training_date ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Eğitim Tarihi: ${escapeHtml(item.training_date)}</div>` : ''}
            ${item.training_time ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Eğitim Saati: ${escapeHtml(formatTimeValue(item.training_time))}</div>` : ''}
            ${item.training_status === 'completed' && (item.training_completed_at || item.training_completed_time) ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Eğitim Tamamlanma: ${escapeHtml(formatDateTimeHuman(item.training_completed_at || item.training_completed_time))}</div>` : ''}
          </div>

          <div style="background:var(--bg4); border:1px solid var(--border); border-radius:12px; padding:12px;">
            <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">DETAYLAR</div>
            ${item.network_user_name ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Network: ${escapeHtml(item.network_user_name)}</div>` : ''}
            ${item.helpdesk_user_name ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Helpdesk: ${escapeHtml(item.helpdesk_user_name)}</div>` : ''}
            ${item.delivery_note ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Teslim Notu: ${escapeHtml(item.delivery_note)}</div>` : ''}
            ${item.training_note ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Eğitim Notu: ${escapeHtml(item.training_note)}</div>` : ''}
            ${category === 'cancelled' ? `<div style="font-size:12px; color:var(--red); margin-top:6px;">İptal Sebebi: ${escapeHtml(cancellationReason || 'Belirtilmedi')}</div>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function mapOverallStatus(status) {
    if (ONBOARDING_COMPLETED_STATUSES.includes(status)) return 'completed';
    if (ONBOARDING_CANCELLED_STATUSES.includes(status)) return 'missing';
    return 'pending';
  }

  function isAdmin() {
    return authUser?.role === 'admin';
  }

  function isHelpdesk() {
    return authUser?.role === 'helpdesk';
  }

  function isNetwork() {
    return authUser?.role === 'network';
  }

  function canManageEmployees() {
    return isAdmin() || isHelpdesk();
  }

  function canEditItem(item) {
    if (isAdmin() || isHelpdesk()) return true;
    if (isNetwork()) {
      return ['phone', 'vpn'].includes(item.item_key);
    }
    return false;
  }

  function applyEmployeeDetailRoleVisibility(emp) {
    const editTabButton = document.querySelector('.modal-tab[data-tab="edit"]');
    if (editTabButton) {
      editTabButton.style.display = (isAdmin() || isHelpdesk()) ? '' : 'none';
    }

    const editPanel = document.getElementById('tab-edit');
    if (editPanel) {
      editPanel.style.display = (isAdmin() || isHelpdesk()) ? '' : 'none';
    }

    if (!(isAdmin() || isHelpdesk())) {
      document.querySelectorAll('.modal-tab').forEach(btn => btn.classList.remove('active'));
      document.querySelectorAll('.modal-tab-content').forEach(el => el.classList.remove('active'));
      const itemsTabButton = document.querySelector('.modal-tab[data-tab="items"]');
      const itemsPanel = document.getElementById('tab-items');
      if (itemsTabButton) itemsTabButton.classList.add('active');
      if (itemsPanel) itemsPanel.classList.add('active');
    }
  }

  function canCreateOnboarding() {
    return isAdmin() || isHelpdesk();
  }

  function canManageTraining() {
    return isAdmin() || isNetwork();
  }

  function canManageDelivery() {
    return isAdmin() || isHelpdesk();
  }

  function canSeeTrainingPanel() {
    return isAdmin() || isNetwork();
  }

  function canSeeDeliveryPanel() {
    return isAdmin() || isHelpdesk();
  }

  function applyUserToUI() {
    if (!authUser) return;

    const fullName = authUser.full_name || authUser.username || 'Kullanıcı';
    const role = authUser.role || 'user';

    const userBox = document.getElementById('user-box');
    const nameEl = document.getElementById('user-name-display');
    const roleEl = document.getElementById('user-role-badge');
    const avatarEl = document.getElementById('user-avatar');
    const subEl = document.querySelector('#user-box .user-meta-sub');

    if (userBox) userBox.style.display = 'flex';
    if (nameEl) nameEl.textContent = fullName;
    if (roleEl) roleEl.textContent = formatRole(role);
    if (avatarEl) avatarEl.textContent = initials(fullName);
    if (subEl) subEl.textContent = 'Oturum açık';

    applyRoleVisibility();
    applyTopbarState(currentPage);
  }

  function setOnboardingTab(tab) {
    onboardingActiveTab = tab;

    const ids = [
      ['ob-tab-all', 'ob-list-all', 'all'],
      ['ob-tab-create', 'ob-list-create', 'create'],
      ['ob-tab-network', 'ob-list-network', 'network'],
      ['ob-tab-helpdesk', 'ob-list-helpdesk', 'helpdesk'],
      ['ob-tab-problem', 'ob-list-problem', 'problem']
    ];

    ids.forEach(([btnId, listId, key]) => {
      const btn = document.getElementById(btnId);
      const list = document.getElementById(listId);

      if (btn) btn.classList.toggle('active', key === tab);
      if (list) list.style.display = key === tab ? '' : 'none';
    });
  }

  function setDefaultOnboardingTabByRole(force = false) {
    const visibleTabs = [];

    if (isAdmin()) {
      visibleTabs.push('all', 'create', 'problem');
    } else {
      if (canCreateOnboarding()) visibleTabs.push('create');
      if (canSeeTrainingPanel()) visibleTabs.push('network');
      if (canSeeDeliveryPanel()) visibleTabs.push('helpdesk');
    }

    if (!force && visibleTabs.includes(onboardingActiveTab)) {
      setOnboardingTab(onboardingActiveTab);
      return;
    }

    if (isNetwork()) {
      setOnboardingTab('network');
      return;
    }

    if (isHelpdesk()) {
      setOnboardingTab('create');
      return;
    }

    if (isAdmin()) {
      onboardingAdminCategory = 'in_progress';
      setOnboardingTab('all');
      return;
    }

    if (visibleTabs.length) {
      setOnboardingTab(visibleTabs[0]);
    }
  }

  function syncOnboardingFiltersFromUI() {
    const topbarSearch = document.getElementById('search-input');
    const inlineSearch = document.getElementById('ob-search');
    const locationFilter = document.getElementById('ob-location-filter');
    const statusFilter = document.getElementById('ob-status-filter');
    const dateParts = getTopbarDateParts();

    const searchValue = (topbarSearch?.value || inlineSearch?.value || '').trim();
    onboardingFilters.q = searchValue;

    if (inlineSearch && inlineSearch.value !== searchValue) {
      inlineSearch.value = searchValue;
    }
    if (topbarSearch && currentPage === 'onboarding' && topbarSearch.value !== searchValue) {
      topbarSearch.value = searchValue;
    }

    onboardingFilters.location = locationFilter?.value || '';
    onboardingFilters.overall_status = isAdmin() ? '' : (statusFilter?.value || '');
    onboardingFilters.date_year = dateParts.year;
    onboardingFilters.date_month = dateParts.month;
    onboardingFilters.date_day = dateParts.day;
  }

  function setOnboardingLoadingState() {
    const loading = `<div style="color:var(--muted);font-size:13px;">Kayıtlar yükleniyor...</div>`;
    ['ob-list-all', 'ob-list-create', 'ob-list-network', 'ob-list-helpdesk', 'ob-list-problem'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = loading;
    });
  }

  function initOnboardingPage() {
    applyRoleVisibility();
    syncOnboardingFiltersFromUI();
    setOnboardingLoadingState();

    requestAnimationFrame(() => {
      loadOnboarding();
    });
  }


  let usersCache = [];
  let currentPage = 'feed';
  let feedSearchTerm = '';
  let previousStandardPage = 'feed';
  let onboardingStandaloneOpen = false;
  let onboardingPageHome = null;

  function getOnboardingPageElement() {
    return document.getElementById('onboarding-page');
  }

  function getStandardOnboardingAnchor() {
    if (!onboardingPageHome) {
      const page = getOnboardingPageElement();
      if (page && page.parentNode) {
        const anchor = document.createComment('onboarding-page-home');
        page.parentNode.insertBefore(anchor, page);
        onboardingPageHome = anchor;
      }
    }
    return onboardingPageHome;
  }

  function showStandalonePageLoader(
  title = 'İş Başı ekranı hazırlanıyor',
  text = 'Ayrı iş başı sayfası açılıyor.',
  kicker = 'Sistem geçişi',
  meta = 'İş Başı görünümü hazırlanıyor'
) {
  const overlay = document.getElementById('app-loader');
  const kickerEl = document.getElementById('app-loader-kicker');
  const titleEl = document.getElementById('app-loader-title');
  const subtitleEl = document.getElementById('app-loader-subtitle');
  const metaEl = document.getElementById('app-loader-meta');

  if (!overlay) return;

  if (kickerEl) kickerEl.textContent = kicker;
  if (titleEl) titleEl.textContent = title;
  if (subtitleEl) subtitleEl.textContent = text;
  if (metaEl) metaEl.innerHTML = `<span>Durum</span><strong>${meta}</strong>`;

  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
}

function hideStandalonePageLoader(delay = 0) {
  window.setTimeout(() => {
    const overlay = document.getElementById('app-loader');
    if (!overlay) return;
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }, delay);
}

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function syncStandaloneSidebarData() {
    const userBox = document.getElementById('user-box');
    const standaloneUserBox = document.getElementById('standalone-user-box');
    if (userBox && standaloneUserBox) {
      standaloneUserBox.innerHTML = userBox.outerHTML;
      const logoutClone = standaloneUserBox.querySelector('#logout-btn');
      if (logoutClone) logoutClone.addEventListener('click', handleLogout);
    }

    const recent = document.getElementById('recent-activity');
    const standaloneRecent = document.getElementById('standalone-recent-activity');
    if (recent && standaloneRecent) {
      standaloneRecent.innerHTML = recent.innerHTML;
    }

    const announcementsWrap = document.getElementById('rp-announcements');
    const standaloneAnnouncements = document.getElementById('standalone-announcements');
    if (announcementsWrap && standaloneAnnouncements) {
      standaloneAnnouncements.innerHTML = announcementsWrap.innerHTML;
    }
  }

  function moveOnboardingPageTo(container) {
    const page = getOnboardingPageElement();
    if (!page || !container) return;
    container.appendChild(page);
    page.classList.add('active');
    page.style.display = 'block';
  }

  function restoreOnboardingPageHome() {
    const page = getOnboardingPageElement();
    const anchor = getStandardOnboardingAnchor();
    if (!page || !anchor || !anchor.parentNode) return;
    anchor.parentNode.insertBefore(page, anchor.nextSibling);
    page.classList.remove('active');
    page.style.display = 'none';
  }

  function activateStandardPage(page) {
    document.querySelectorAll('.nav-item[data-page]').forEach(b => {
      b.classList.toggle('active', b.dataset.page === page);
    });

    document.querySelectorAll('.page').forEach(p => {
      p.classList.remove('active');
      if (p.dataset.page === 'onboarding' || p.dataset.page === 'users') {
        p.style.display = 'none';
      }
    });

    const pages = {
      feed: 'feed-page',
      ann: 'ann-page',
      logs: 'logs-page',
      onboarding: 'onboarding-page',
      users: 'users-page'
    };

    const titles = {
      feed: 'Çalışan Akışı',
      ann: 'Duyurular',
      logs: 'Aktivite Logu',
      onboarding: 'İş Başı',
      users: 'Kullanıcı Yönetimi'
    };

    const activePage = document.getElementById(pages[page]);
    if (activePage) {
      activePage.classList.add('active');
      if (page === 'onboarding' || page === 'users') activePage.style.display = 'block';
    }

    const titleEl = document.getElementById('page-title');
    if (titleEl) titleEl.textContent = titles[page];
    currentPage = page;
    applyTopbarState(page);
  }

  async function openOnboardingStandalone() {
    previousStandardPage = currentPage === 'onboarding' ? (previousStandardPage || 'feed') : currentPage;
    onboardingStandaloneOpen = true;
    showStandalonePageLoader('İş Başı ekranı hazırlanıyor', 'Ayrı iş başı sayfası açılıyor.');
    await wait(180);

    syncStandaloneSidebarData();
    moveOnboardingPageTo(document.getElementById('standalone-onboarding-content'));
    initOnboardingPage();

    const shell = document.getElementById('onboarding-standalone-shell');
    shell?.classList.add('active');
    shell?.setAttribute('aria-hidden', 'false');

    await wait(240);
    hideStandalonePageLoader();
  }

  async function closeOnboardingStandalone(targetPage = 'feed') {
    if (!onboardingStandaloneOpen) {
      activateStandardPage(targetPage);
      return;
    }

    showStandalonePageLoader('Ana ekrana dönülüyor', 'İş Başı sayfasından çıkılıyor.');
    await wait(180);

    const shell = document.getElementById('onboarding-standalone-shell');
    shell?.classList.remove('active');
    shell?.setAttribute('aria-hidden', 'true');
    restoreOnboardingPageHome();
    onboardingStandaloneOpen = false;

    activateStandardPage(targetPage);

    if (targetPage === 'feed') reloadFeed();
    if (targetPage === 'ann') loadAnnouncements();
    if (targetPage === 'logs') loadGlobalLogs();
    if (targetPage === 'users') loadUsers();

    await wait(140);
    hideStandalonePageLoader();
  }

  function handleHomeNavigation() {
    if (onboardingStandaloneOpen) {
      closeOnboardingStandalone(previousStandardPage || 'feed');
      return;
    }

    activateStandardPage('feed');
    reloadFeed();
  }

  function normalizeSearch(value) {
    return (value || '')
      .toString()
      .trim()
      .toLocaleLowerCase('tr-TR');
  }

  function matchesNamePrefix(fullName, query) {
    const normalizedQuery = normalizeSearch(query);
    if (!normalizedQuery) return true;

    const normalizedName = normalizeSearch(fullName);
    return normalizedName.startsWith(normalizedQuery);
  }

  function applyTopbarState(page) {
    const searchWrap = document.getElementById('topbar-search-wrap');
    const searchInput = document.getElementById('search-input');
    const deptFilter = document.getElementById('custom-dept-select');
    const statusFilter = document.getElementById('custom-status-select');
    const dateFilterGroup = document.getElementById('date-filter-group');
    const addEmpBtn = document.getElementById('add-emp-btn');

    const showSearch = page === 'feed' || page === 'logs';
    const showEmployeeFilters = page === 'feed';
    const showDateFilter = page === 'feed' || page === 'onboarding';

    if (searchWrap) searchWrap.style.display = showSearch ? 'flex' : 'none';
    if (deptFilter) deptFilter.style.display = showEmployeeFilters ? '' : 'none';
    if (statusFilter) statusFilter.style.display = showEmployeeFilters ? '' : 'none';
    if (dateFilterGroup) dateFilterGroup.style.display = showDateFilter ? 'flex' : 'none';
    if (addEmpBtn) addEmpBtn.style.display = showEmployeeFilters && canManageEmployees() ? '' : 'none';

    if (searchInput) {
      if (page === 'feed') {
        searchInput.placeholder = 'Çalışan adı';
        searchInput.value = feedSearchTerm;
      } else if (page === 'onboarding') {
        searchInput.placeholder = 'İş başı için çalışan adı ara...';
        searchInput.value = onboardingFilters.q || '';
        const obSearch = document.getElementById('ob-search');
        if (obSearch) obSearch.value = onboardingFilters.q || '';
      } else if (page === 'logs') {
        searchInput.placeholder = 'Çalışan adı veya iş başı yapan çalışan adı';
        searchInput.value = logFilters.q || '';
      } else {
        searchInput.placeholder = 'Ara...';
        searchInput.value = '';
      }
    }

    if (page === 'feed') {
      setTopbarDateParts(employeeDateFilter || {});
    } else if (page === 'onboarding') {
      setTopbarDateParts({
        year: onboardingFilters.date_year,
        month: onboardingFilters.date_month,
        day: onboardingFilters.date_day
      });
    } else {
      setTopbarDateParts({});
    }
  }

  function applyRoleVisibility() {
    if (!authUser) return;

    const annNav = document.querySelector('.nav-item[data-page="ann"]');
    const logsNav = document.querySelector('.nav-item[data-page="logs"]');
    const usersNavBtn = document.getElementById('users-nav-btn');
    const addEmpBtn = document.getElementById('add-emp-btn');
    const annFormCard = document.querySelector('#ann-page .ann-form-card');
    const obFormWrap = document.getElementById('ob-form-wrap');
    const obStatusFilter = document.getElementById('ob-status-filter');

    const obTabAll = document.getElementById('ob-tab-all');
    const obTabCreate = document.getElementById('ob-tab-create');
    const obTabNetwork = document.getElementById('ob-tab-network');
    const obTabHelpdesk = document.getElementById('ob-tab-helpdesk');
    const obTabProblem = document.getElementById('ob-tab-problem');

    if (annNav) annNav.style.display = '';
    if (logsNav) logsNav.style.display = '';
    if (usersNavBtn) usersNavBtn.style.display = isAdmin() ? '' : 'none';
    if (addEmpBtn) addEmpBtn.style.display = (currentPage === 'feed' && canManageEmployees()) ? '' : 'none';
    if (annFormCard) annFormCard.style.display = (isAdmin() || isHelpdesk() || isNetwork()) ? '' : 'none';
    if (obFormWrap) obFormWrap.style.display = canCreateOnboarding() ? '' : 'none';

    if (isAdmin()) {
      onboardingFilters.overall_status = '';

      if (obStatusFilter) {
        obStatusFilter.value = '';
        obStatusFilter.style.display = 'none';
      }

      if (obTabAll) {
        obTabAll.style.display = '';
        obTabAll.textContent = 'Devam Edenler';
      }

      if (obTabCreate) {
        obTabCreate.style.display = '';
        obTabCreate.textContent = 'Tamamlananlar';
      }

      if (obTabNetwork) obTabNetwork.style.display = 'none';
      if (obTabHelpdesk) obTabHelpdesk.style.display = 'none';

      if (obTabProblem) {
        obTabProblem.style.display = '';
        obTabProblem.textContent = 'İptal Olanlar';
      }
    } else {
      if (obStatusFilter) obStatusFilter.style.display = '';

      if (obTabAll) {
        obTabAll.style.display = 'none';
        obTabAll.textContent = 'Tüm Kayıtlar';
      }

      if (obTabCreate) {
        obTabCreate.style.display = canCreateOnboarding() ? '' : 'none';
        obTabCreate.textContent = 'Helpdesk Kayıt';
      }

      if (obTabNetwork) {
        obTabNetwork.style.display = canSeeTrainingPanel() ? '' : 'none';
        obTabNetwork.textContent = 'Network Eğitim';
      }

      if (obTabHelpdesk) {
        obTabHelpdesk.style.display = canSeeDeliveryPanel() ? '' : 'none';
        obTabHelpdesk.textContent = 'Helpdesk Teslim';
      }

      if (obTabProblem) {
        obTabProblem.style.display = 'none';
        obTabProblem.textContent = 'Sorunlu Kayıtlar';
      }
    }

    if (isNetwork() && logsNav) logsNav.style.display = 'none';
    if (isHelpdesk() && logsNav) logsNav.style.display = 'none';

    setDefaultOnboardingTabByRole();
  }


  function renderUsers(users) {
    const container = document.getElementById('users-list');
    if (!container) return;

    if (!users || !users.length) {
      container.innerHTML = `<div style="color:var(--muted);font-size:13px;">Kullanıcı bulunamadı</div>`;
      return;
    }

    document.getElementById('users-list').innerHTML = usersCache.map(user => `
      <div class="item-card">
        <div class="list-title">
          <h4>${escapeHtml(user.full_name || '-')}</h4>
          <span class="badge ${user.is_active ? 'b-done' : 'b-failed'}">${user.is_active ? 'Aktif' : 'Pasif'}</span>
        </div>
        <div class="meta">
          Kullanıcı Adı: ${escapeHtml(user.username || '-')}<br>
          E-posta: ${escapeHtml(user.email || '-')}<br>
          Rol: ${escapeHtml(user.role || '-')}<br>
          Lokasyon: ${escapeHtml(user.location || '-')}
        </div>
        <div class="actions">
          <button class="btn small" onclick="openEditUserModal(${user.id})">Düzenle</button>
          ${user.username !== 'admin' ? `<button class="btn small danger" onclick="deleteUser(${user.id})">Sil</button>` : ''}
        </div>
      </div>
    `).join('');
  }

  async function loadUsers() {
    const list = document.getElementById('users-list');
    if (!list) return;

    try {
      const res = await fetch(`${API}/users`, {
        credentials: 'include'
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        list.innerHTML = `<div style="color:var(--muted);font-size:13px;">${escapeHtml(data.error || 'Kullanıcılar yüklenemedi')}</div>`;
        return;
      }

      usersCache = Array.isArray(data.data) ? data.data : [];
      renderUsers(usersCache);
    } catch (err) {
      console.error('loadUsers error:', err);
      list.innerHTML = `<div style="color:var(--muted);font-size:13px;">Sunucuya bağlanılamadı</div>`;
    }
  }

  async function createUser() {
    if (!isAdmin()) return toast('Bu işlem için yetkiniz yok', true);

    const payload = {
      full_name: document.getElementById('user-full-name').value.trim(),
      username: document.getElementById('user-username').value.trim(),
      email: document.getElementById('user-email').value.trim(),
      password: document.getElementById('user-password').value,
      role: document.getElementById('user-role').value,
      location: document.getElementById('user-location').value.trim(),
      is_active: document.getElementById('user-is-active').value === 'true'
    };

    if (!payload.full_name || !payload.username || !payload.email || !payload.password || !payload.role) {
      return toast('Ad Soyad, kullanıcı adı, e-posta, şifre ve rol zorunlu', true);
    }

    const res = await api('/users', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (res.error) return toast(res.error, true);

    toast('Yetkili oluşturuldu');

    document.getElementById('user-full-name').value = '';
    document.getElementById('user-username').value = '';
    document.getElementById('user-email').value = '';
    document.getElementById('user-password').value = '';
    document.getElementById('user-role').value = '';
    document.getElementById('user-location').value = '';
    document.getElementById('user-is-active').value = 'true';

    await loadUsers();
  }

  function openEditUserModal(id) {
    const user = usersCache.find(u => u.id === id || String(u.id) === String(id));
    if (!user) return toast('Kullanıcı bulunamadı', true);

    document.getElementById('edit-user-id').value = user.id;
    document.getElementById('edit-user-full-name').value = user.full_name || '';
    document.getElementById('edit-user-username').value = user.username || '';
    document.getElementById('edit-user-email').value = user.email || '';
    document.getElementById('edit-user-password').value = '';
    document.getElementById('edit-user-role').value = user.role || 'helpdesk';
    document.getElementById('edit-user-location').value = user.location || '';
    document.getElementById('edit-user-is-active').value = user.is_active ? 'true' : 'false';

    document.getElementById('edit-user-overlay').style.display = 'flex';
  }

  function closeEditUserModal() {
    document.getElementById('edit-user-overlay').style.display = 'none';
  }

  async function saveUserEdit() {
    const id = document.getElementById('edit-user-id').value;

    const payload = {
      full_name: document.getElementById('edit-user-full-name').value.trim(),
      username: document.getElementById('edit-user-username').value.trim(),
      email: document.getElementById('edit-user-email').value.trim(),
      password: document.getElementById('edit-user-password').value,
      role: document.getElementById('edit-user-role').value,
      location: document.getElementById('edit-user-location').value.trim(),
      is_active: document.getElementById('edit-user-is-active').value === 'true'
    };

    const res = await api(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });

    if (res.error) return toast(res.error, true);

    toast('Kullanıcı güncellendi');
    closeEditUserModal();
    await loadUsers();
  }

  async function deleteUser(id) {
    if (!isAdmin()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    const ok = await showConfirmModal({
      title: 'Kullanıcıyı sil',
      message: 'Seçilen kullanıcı kalıcı olarak silinecek. Devam etmek istiyor musunuz?',
      confirmText: 'Kullanıcıyı Sil'
    });
    if (!ok) return;

    try {
      const res = await fetch(`${API}/users/${id}`, {
        method: 'DELETE',
        credentials: 'include'
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        toast(data.error || 'Kullanıcı silinemedi', true);
        return;
      }

      toast('Kullanıcı silindi');
      await loadUsers();
    } catch (err) {
      console.error('deleteUser error:', err);
      toast('Sunucuya bağlanılamadı', true);
    }
  }

  async function handleLogout() {
    const currentRole = String(authUser?.role || 'default').toLowerCase();
    showAppLoader({ mode: 'exit', role: currentRole });

    try {
      await Promise.all([
        fetch(`${API}/logout`, {
          method: 'POST',
          credentials: 'include'
        }).catch(() => null),
        new Promise(resolve => setTimeout(resolve, 1400))
      ]);
    } catch (e) {}

    authUser = null;
    showLogin();

    const errorEl = document.getElementById('login-error');
    if (errorEl) errorEl.textContent = '';

    const pwd = document.getElementById('login-password');
    if (pwd) pwd.value = '';

    hideAppLoader(120);
  }

  function getOperator() {
    if (authUser?.full_name) return authUser.full_name;
    if (authUser?.username) return authUser.username;
    return 'BT Admin';
  }

  function toast(msg, isErr = false) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.style.color = isErr ? 'var(--red)' : 'var(--text)';
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2500);
  }

  function formatDate(d) {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  function relativeTime(ts) {
    if (!ts) return '';
    const diff = (Date.now() - new Date(ts)) / 1000;
    if (diff < 60) return 'az önce';
    if (diff < 3600) return `${Math.floor(diff / 60)} dk önce`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} sa önce`;
    return formatDate(ts);
  }

  function statusLabel(s) {
    const map = {
      completed: 'Tamamlandı',
      pending: 'Bekliyor',
      missing: 'Eksik',
      not_received: 'Alınmadı',
      deleted: 'Silindi',
      na: 'Geçerli Değil'
    };
    return map[s] || s;
  }


  function prettyEmployeeStatus(status) {
    const map = {
      completed: 'Tamamlandı',
      pending: 'Bekliyor',
      missing: 'Eksik'
    };
    return map[status] || status;
  }

  function escapeHtml(str = '') {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  async function api(path, opts = {}) {
    try {
      const r = await fetch(API + path, {
        headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
        credentials: 'include',
        ...opts
      });

      if (r.status === 401) {
        showLogin();
        return { error: 'Oturum yok' };
      }

      const text = await r.text();
      const data = text ? JSON.parse(text) : {};

      if (!r.ok) return { error: data.error || 'İstek başarısız', status: r.status, ...data };
      return data;
    } catch (err) {
      return { error: 'Sunucuya bağlanılamadı. Ruby sunucunun çalıştığını kontrol edin.' };
    }
  }

  document.querySelectorAll('.nav-item[data-page]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const page = btn.dataset.page;

      if (page === 'onboarding') {
        document.querySelectorAll('.nav-item[data-page]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        await openOnboardingStandalone();
        return;
      }

      if (onboardingStandaloneOpen) {
        await closeOnboardingStandalone(page);
        return;
      }

      activateStandardPage(page);

      if (page === 'logs') loadGlobalLogs();
      if (page === 'ann') loadAnnouncements();
      if (page === 'users') loadUsers();
    });
  });

  document.getElementById('sidebar-home-trigger')?.addEventListener('click', handleHomeNavigation);
  document.getElementById('onboarding-home-trigger')?.addEventListener('click', () => closeOnboardingStandalone(previousStandardPage || 'feed'));

  ['sidebar-home-trigger', 'onboarding-home-trigger'].forEach(id => {
    document.getElementById(id)?.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (id === 'onboarding-home-trigger') {
          closeOnboardingStandalone(previousStandardPage || 'feed');
        } else {
          handleHomeNavigation();
        }
      }
    });
  });

  async function loadStats() {
    const res = await api('/stats');
    if (res.error || !res.data) return;

    const d = res.data;
    document.getElementById('stat-total').textContent = d.total ?? 0;
    document.getElementById('stat-completed').textContent = d.completed ?? 0;
    document.getElementById('stat-pending').textContent = d.pending ?? 0;
    document.getElementById('stat-missing').textContent = d.missing ?? 0;

    renderRecentActivity(res.data?.recent_activity || []);
  }

function renderRecentActivity(items = []) {
  const wrap = document.getElementById('recent-activity');
  if (!wrap) return;

  if (!items.length) {
    wrap.innerHTML = `<div style="color:var(--muted);font-size:13px;">Aktivite bulunamadı</div>`;
    return;
  }

  function activityColor(item) {
    const field  = (item.field_name || '').toLowerCase();
    const newVal = (item.new_value  || '').toLowerCase();

    if (field === 'eğitim süreci') {
      if (newVal === 'eğitim verildi')              return 'var(--green)';
      if (newVal.startsWith('eğitim verilemedi'))   return 'var(--red)';
      if (newVal.startsWith('eğitim verilecek'))    return 'var(--accent)';
    }
    if (field === 'teslim / zimmet') {
      if (newVal === 'bilgisayar teslim edildi')    return 'var(--green)';
      if (newVal === 'zimmet yapıldı')              return 'var(--green)';
      if (newVal.startsWith('teslim edilemedi'))    return 'var(--red)';
    }
    if (field === 'i̇şe başlatma' || field === 'işe başlatma') return 'var(--accent)';
    if (newVal === 'completed')                     return 'var(--green)';
    if (newVal === 'not_received')                  return 'var(--red)';
    if (newVal === 'pending')                       return 'var(--amber)';
    if (newVal === 'oluşturuldu')                   return 'var(--purple)';
    return 'var(--muted)';
  }

  function prettyValue(item) {
    const v = item.new_value || '-';
    const map = { completed: 'Tamamlandı', not_received: 'Alınmadı', pending: 'Beklemede', na: 'Geçerli Değil', deleted: 'Silindi' };
    return map[v] || v;
  }

  wrap.innerHTML = items.map(item => `
    <div class="activity-item">
      <div class="activity-name">${escapeHtml(item.employee_name || '-')}</div>
      <div class="activity-detail">
        <span style="color:var(--muted2);">${escapeHtml(item.field_name || '-')}:</span>
        <span style="color:${activityColor(item)}; font-weight:600;"> ${escapeHtml(prettyValue(item))}</span>
      </div>
      <div class="activity-time">${escapeHtml(item.operator_name || '-')} — ${relativeTime(item.created_at)}</div>
    </div>
  `).join('');

  if (onboardingStandaloneOpen) syncStandaloneSidebarData();
}

  async function loadDepartments() {
    let departments = [];

    try {
      const res = await api('/employees/departments');
      const apiDepartments = Array.isArray(res?.data) ? res.data.filter(Boolean) : [];
      departments = Array.from(new Set(apiDepartments));
    } catch (error) {
      console.warn('Departmanlar API üzerinden alınamadı, yerel liste kullanılacak.', error);
    }

    if (!departments.length) {
      departments = [...DEPARTMENTS];
    }

    renderCustomDeptFilter(departments);
    renderCustomStatusFilter();
    syncDepartmentSelects(departments);
  }

  async function loadEmployees(q = '', dept = '', status = '', dateFilterValue = {}) {
    const params = new URLSearchParams({
      department: dept,
      status,
      per_page: 200
    });

    if (q) params.set('q', q);
    if (dateFilterValue.year) params.set('date_year', dateFilterValue.year);
    if (dateFilterValue.month) params.set('date_month', dateFilterValue.month);
    if (dateFilterValue.day) params.set('date_day', dateFilterValue.day);

    const res = await api('/employees?' + params.toString());

    if (res.error) {
      document.getElementById('employee-feed').innerHTML = `
        <div class="empty-state">
          <div style="font-size:32px;">!</div>
          <h3>Sunucuya bağlanılamadı</h3>
          <p>${escapeHtml(res.error)}</p>
        </div>
      `;
      return;
    }

    const records = Array.isArray(res.data) ? res.data : [];

    employees = records;
    renderFeed(records);
  }

  function getEmployeeOverallStatus(employee) {
    const items = employee.items || [];
    if (!items.length) return 'pending';

    const statuses = items.map(i => i.status);

    if (statuses.some(s => s === 'missing' || s === 'not_received')) return 'missing';
    if (statuses.every(s => s === 'completed' || s === 'na')) return 'completed';
    return 'pending';
  }

  function renderFeed(list) {
    const feed = document.getElementById('employee-feed');

    if (!list.length) {
      feed.innerHTML = `
        <div class="empty-state">
          <div style="font-size:32px;">⌁</div>
          <h3>Sonuç bulunamadı</h3>
          <p>Arama kriterlerinizi değiştirin.</p>
        </div>
      `;
      return;
    }

    feed.innerHTML = list.map(emp => {
      const progress = Number(emp.progress || 0);
      const status = emp.status || 'pending';
      const safeName = JSON.stringify(emp.full_name || '-');

      const badgeMap = {
        completed: 'completed',
        pending: 'pending',
        missing: 'missing'
      };

      const barColorMap = {
        completed: 'var(--green)',
        pending: 'var(--amber)',
        missing: 'var(--red)'
      };

      return `
        <div class="emp-card" onclick="openEmployeeModal(${emp.id})">
          <div class="emp-avatar">${escapeHtml(initials(emp.full_name || 'U'))}</div>

          <div class="emp-body">
            <div class="emp-name">${escapeHtml(emp.full_name || '-')}</div>
            <div class="emp-meta">${escapeHtml(emp.position || '-')}</div>
            ${emp.location ? `<div class="emp-meta-badge"> ${escapeHtml(emp.location)}</div>` : ''}
            <div class="emp-dept">${escapeHtml(emp.department || '-')}</div>
            <div class="emp-exit">Çıkış: ${escapeHtml(formatDate(emp.exit_date))}</div>

            <div class="emp-progress">
              <div class="emp-progress-bar" style="width:${progress}%; background:${barColorMap[status] || 'var(--amber)'};"></div>
            </div>
          </div>

          <div class="emp-right">
            <div class="status-badge ${badgeMap[status] || 'pending'}">
              <span class="status-dot"></span>${escapeHtml(prettyEmployeeStatus(status))}
            </div>
            ${canManageEmployees() ? `<button class="ann-btn danger" onclick='event.stopPropagation(); deleteEmployeeFromFeed(${emp.id}, ${safeName})'>Sil</button>` : ''}
            <div style="font-size:12px;color:var(--muted);">${progress}%</div>
          </div>
        </div>
      `;
    }).join('');
  }

  async function reloadFeed() {
    const dept = selectedDepartmentFilter || '';
    const status = selectedStatusFilter || '';
    const dateFilterValue = getTopbarDateParts();

    employeeDateFilter = { ...dateFilterValue };
    await loadEmployees(feedSearchTerm, dept, status, dateFilterValue);
  }


  async function deleteEmployeeFromFeed(id, fullName) {
    if (!canManageEmployees()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    const ok = await showConfirmModal({
      title: 'Çalışanı sil',
      message: `${fullName} çalışan kaydı kalıcı olarak silinecek. Devam etmek istiyor musunuz?`,
      confirmText: 'Çalışanı Sil'
    });
    if (!ok) return;

    const res = await api('/employees/' + id, {
      method: 'DELETE'
    });

    if (res.error) {
      toast(res.error, true);
      return;
    }

    toast('Çalışan silindi');
    if (currentEmp && currentEmp.id === id) closeEmployeeModal();
    await reloadFeed();
    await loadStats();
    await loadDepartments();
  }

  function getItemActions(item, employeeId) {
    const states = [
      ['completed', 'Tamamlandı'],
      ['pending', 'Bekliyor'],
      ['not_received', 'Alınmadı'],
      ['deleted', 'Silindi'],
      ['na', 'Geçerli Değil']
    ];

    const editable = canEditItem(item);

    return states.map(([value, label]) => `
      <button
        class="item-status-btn ${value} ${item.status === value ? 'active-btn' : ''} ${!editable ? 'is-disabled' : ''}"
        ${!editable ? 'disabled' : ''}
        onclick="updateItemStatus(${employeeId}, ${item.id}, '${value}')"
      >
        ${label}
      </button>
    `).join('');
  }

  async function openEmployeeModal(id) {
    const res = await api('/employees/' + id);
    if (res.error || !res.data) {
      toast(res.error || 'Kayıt bulunamadı', true);
      return;
    }

    currentEmp = res.data;
    applyEmployeeDetailRoleVisibility(currentEmp);

    const modal = document.getElementById('modal-overlay');
    const avatar = document.getElementById('modal-avatar');
    const name = document.getElementById('modal-name');
    const sub = document.getElementById('modal-sub');
    const badge = document.getElementById('modal-status-badge');
    const grid = document.getElementById('items-grid');

    const progress = Number(currentEmp.progress || 0);
    const status = currentEmp.status || 'pending';

    avatar.textContent = initials(currentEmp.full_name || 'U');
    name.textContent = currentEmp.full_name || '-';
    sub.textContent = `${currentEmp.department || '-'} • ${currentEmp.position || '-'}${currentEmp.location ? ` • ${currentEmp.location}` : ''} • Çıkış: ${formatDate(currentEmp.exit_date)}`;

    badge.innerHTML = `
      <div class="status-badge ${status}">
        <span class="status-dot"></span>${prettyEmployeeStatus(status)} • ${progress}%
      </div>
    `;

    const items = (currentEmp.items || []).filter(item => item.item_key !== 'kutuk_zimmet');
    if (!items.length) {
      grid.innerHTML = '<div style="color:var(--muted);font-size:13px;">Kalem bulunamadı</div>';
    } else {
      grid.innerHTML = items.map(item => `
        <div class="item-card">
          <div class="item-card-name">${escapeHtml(item.name || item.item_name || '-')}</div>
          <div class="item-status-btns">
            ${getItemActions(item, currentEmp.id)}
          </div>
        </div>
      `).join('');
    }

    document.getElementById('edit-name').value = currentEmp.full_name || '';
    document.getElementById('edit-department').value = currentEmp.department || '';
    document.getElementById('edit-pos').value = currentEmp.position || '';
    document.getElementById('edit-date').value = currentEmp.exit_date || '';
    document.getElementById('edit-notes').value = currentEmp.notes || '';
    const editLocation = document.getElementById('edit-location');
    if (editLocation) {
      editLocation.value = currentEmp.location || '';
    }

    document.querySelectorAll('.modal-tab').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.modal-tab-content').forEach(el => el.classList.remove('active'));
    document.querySelector('.modal-tab[data-tab="items"]').classList.add('active');
    document.getElementById('tab-items').classList.add('active');

    const historyWrap = document.getElementById('employee-history-list');
    if (historyWrap) {
      historyWrap.innerHTML = '';
    }

    applyEmployeeDetailRoleVisibility(currentEmp);
    modal.classList.add('open');
  }

  function closeEmployeeModal() {
    document.getElementById('modal-overlay').classList.remove('open');
    currentEmp = null;
  }

  document.getElementById('modal-close-btn')?.addEventListener('click', closeEmployeeModal);
  document.getElementById('modal-overlay')?.addEventListener('click', e => {
    if (e.target === document.getElementById('modal-overlay')) closeEmployeeModal();
  });

  document.querySelectorAll('.modal-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.tab === 'edit' && !(isAdmin() || isHelpdesk())) {
        const itemsTabButton = document.querySelector('.modal-tab[data-tab="items"]');
        const itemsPanel = document.getElementById('tab-items');
        document.querySelectorAll('.modal-tab').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.modal-tab-content').forEach(c => c.classList.remove('active'));
        if (itemsTabButton) itemsTabButton.classList.add('active');
        if (itemsPanel) itemsPanel.classList.add('active');
        return;
      }

      document.querySelectorAll('.modal-tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.modal-tab-content').forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      const tabContent = document.getElementById(`tab-${btn.dataset.tab}`);
      if (tabContent) tabContent.classList.add('active');

      if (btn.dataset.tab === 'history' && currentEmp?.id) {
        loadEmployeeLogs(currentEmp.id);
      }
    });
  });

  document.getElementById('tab-history')?.addEventListener('click', () => {
    if (currentEmp?.id) {
      loadEmployeeLogs(currentEmp.id);
    }
  });

  async function loadEmployeeLogs(employeeId) {
    const historyWrap = document.getElementById('employee-history-list');
    if (!historyWrap) return;

    historyWrap.innerHTML = 'Yükleniyor...';

    try {
      const res = await fetch(`${API}/employees/${employeeId}/logs`, {
        credentials: 'include'
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.data) {
        historyWrap.innerHTML = 'Geçmiş yüklenemedi';
        return;
      }

      if (!data.data.length) {
        historyWrap.innerHTML = 'Geçmiş bulunamadı';
        return;
      }

      historyWrap.innerHTML = data.data.map(log => `
        <div class="ann-card" style="margin-bottom:10px;">
          <div class="ann-title">${escapeHtml(log.field_name || '-')}</div>
          <div class="ann-content">
            <b>${escapeHtml(log.old_value || '-')}</b> → <b>${escapeHtml(log.new_value || '-')}</b>
          </div>
          <div class="ann-date">
            ${escapeHtml(log.operator_name || '-')} • ${escapeHtml(log.created_at || '-')}
          </div>
        </div>
      `).join('');
    } catch (err) {
      console.error('loadEmployeeLogs error:', err);
      historyWrap.innerHTML = 'Sunucuya bağlanılamadı';
    }
  }

  async function updateItemStatus(employeeId, itemId, status) {
    const body = {
      status,
      operator_name: getOperator()
    };

    const res = await api(`/employees/${employeeId}/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(body)
    });

    if (res.error) {
      toast(res.error, true);
      return;
    }

    toast('Kalem güncellendi');
    await openEmployeeModal(employeeId);
    await reloadFeed();
    await loadStats();
  }

  document.getElementById('save-emp-btn')?.addEventListener('click', async () => {
    if (!canManageEmployees()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    if (!currentEmp) return;

    const body = {
      full_name: document.getElementById('edit-name').value.trim(),
      department: document.getElementById('edit-department').value.trim(),
      position: document.getElementById('edit-pos').value.trim(),
      exit_date: document.getElementById('edit-date').value,
      location: document.getElementById('edit-location')?.value || '',
      notes: document.getElementById('edit-notes').value.trim(),
      operator_name: getOperator()
    };

    const res = await api('/employees/' + currentEmp.id, {
      method: 'PATCH',
      body: JSON.stringify(body)
    });

    if (res.error) {
      toast(res.error, true);
      return;
    }

    toast('Çalışan güncellendi');
    closeEmployeeModal();
    await reloadFeed();
    await loadStats();
    await loadDepartments();
  });

  document.getElementById('delete-emp-btn')?.addEventListener('click', async () => {
    if (!canManageEmployees()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    if (!currentEmp) return;

    const ok = await showConfirmModal({
      title: 'Çalışanı sil',
      message: 'Seçilen çalışan kaydı kalıcı olarak silinecek. Devam etmek istiyor musunuz?',
      confirmText: 'Çalışanı Sil'
    });
    if (!ok) return;

    const res = await api('/employees/' + currentEmp.id, {
      method: 'DELETE'
    });

    if (res.error) {
      toast(res.error, true);
      return;
    }

    toast('Çalışan silindi');
    closeEmployeeModal();
    await reloadFeed();
    await loadStats();
    await loadDepartments();
  });

  function openAddModal() {
    syncDepartmentSelects();
    document.getElementById('add-modal-overlay').style.display = 'flex';
  }

  function closeAddModal() {
    document.getElementById('add-modal-overlay').style.display = 'none';
  }

  document.getElementById('add-emp-btn')?.addEventListener('click', () => {
    if (!canManageEmployees()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }
    openAddModal();
  });

  document.getElementById('add-modal-close')?.addEventListener('click', closeAddModal);
  document.getElementById('add-modal-cancel')?.addEventListener('click', closeAddModal);

  document.getElementById('add-modal-overlay')?.addEventListener('click', e => {
    if (e.target === document.getElementById('add-modal-overlay')) {
      closeAddModal();
    }
  });

  document.getElementById('save-new-emp-btn')?.addEventListener('click', async () => {
    if (!canManageEmployees()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    const body = {
      full_name: document.getElementById('new-name').value.trim(),
      department: document.getElementById('new-department').value.trim(),
      position: document.getElementById('new-pos').value.trim(),
      exit_date: document.getElementById('new-date').value,
      location: document.getElementById('new-location').value,
      notes: document.getElementById('new-notes').value.trim(),
      operator_name: getOperator()
    };

    if (!body.full_name || !body.department || !body.position || !body.exit_date || !body.location) {
      toast('Zorunlu alanları doldurun', true);
      return;
    }

    const res = await api('/employees', {
      method: 'POST',
      body: JSON.stringify(body)
    });

    if (res.error) {
      toast(res.error, true);
      return;
    }

    document.getElementById('new-name').value = '';
    document.getElementById('new-department').value = '';
    document.getElementById('new-pos').value = '';
    document.getElementById('new-date').value = '';
    document.getElementById('new-notes').value = '';
    document.getElementById('new-location').value = '';

    closeAddModal();
    toast('Çalışan eklendi');
    await reloadFeed();
    await loadStats();
    await loadDepartments();
  });

  function renderAnnouncementsUI() {
    const annList = document.getElementById('ann-list');
    const rpList = document.getElementById('rp-announcements');
    const ticker = document.getElementById('ticker-inner');

    if (!annList || !rpList || !ticker) return;

    if (!announcements.length) {
      annList.innerHTML = '<div style="color:var(--muted); font-size:13px;">Duyuru yok</div>';
      rpList.innerHTML = '<div style="color:var(--muted); font-size:13px;">Duyuru yok</div>';
      ticker.innerHTML = '<div class="ticker-item"><strong>Duyuru bulunmuyor</strong></div>';
      if (onboardingStandaloneOpen) syncStandaloneSidebarData();
      return;
    }

    annList.innerHTML = announcements.map(ann => `
      <div class="ann-card ${ann.is_active === false ? 'is-passive' : ''}">
        <div class="ann-priority-dot ${escapeHtml(ann.priority || 'normal')}"></div>
        <div class="ann-title">${escapeHtml(ann.title)}</div>
        <div class="ann-content">${escapeHtml(ann.content)}</div>
        <div class="ann-date">${escapeHtml(formatDate(ann.created_at))}</div>
        <div class="ann-status-chip ${ann.is_active === false ? 'passive' : 'active'}">
          ${ann.is_active === false ? 'Pasif Duyuru' : 'Aktif Duyuru'}
        </div>

        <div class="ann-actions">
          <button class="ann-btn" onclick="editAnn(${ann.id})">Düzenle</button>
          <button class="ann-btn" onclick="toggleAnn(${ann.id}, ${!ann.is_active})">
            ${ann.is_active ? 'Pasif Et' : 'Aktif Et'}
          </button>
          <button class="ann-btn danger" onclick="deleteAnn(${ann.id})">Sil</button>
        </div>
      </div>
    `).join('');

    const activeAnns = announcements.filter(a => a.is_active !== false);

    rpList.innerHTML = activeAnns.length
      ? activeAnns.slice(0, 5).map(ann => `
          <div class="ann-card">
            <div class="ann-priority-dot ${escapeHtml(ann.priority || 'normal')}"></div>
            <div class="ann-title">${escapeHtml(ann.title)}</div>
            <div class="ann-content">${escapeHtml(ann.content)}</div>
            <div class="ann-date">${escapeHtml(formatDate(ann.created_at))}</div>
          </div>
        `).join('')
      : '<div style="color:var(--muted); font-size:13px;">Aktif duyuru yok</div>';

    const tickerHtml = activeAnns.length
      ? activeAnns.map(ann => `
          <div class="ticker-item">
            <strong>${escapeHtml(ann.title)}</strong> — ${escapeHtml(ann.content)}
          </div>
        `).join('')
      : '<div class="ticker-item"><strong>Aktif duyuru bulunmuyor</strong></div>';

    ticker.innerHTML = activeAnns.length ? tickerHtml + tickerHtml : tickerHtml;

    if (onboardingStandaloneOpen) syncStandaloneSidebarData();
  }

  async function loadAnnouncements() {
    const res = await api('/announcements');
    if (res.error) return;

    announcements = res.data || [];
    renderAnnouncementsUI();
  }

  document.querySelectorAll('.priority-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.priority-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedPriority = btn.dataset.val;
    });
  });

  document.getElementById('save-ann-btn')?.addEventListener('click', async () => {
    const title = document.getElementById('ann-title').value.trim();
    const content = document.getElementById('ann-content').value.trim();

    if (!title || !content) {
      toast('Başlık ve içerik zorunlu', true);
      return;
    }

    const body = {
      title,
      content,
      priority: selectedPriority,
      is_active: true
    };

    let res;
    if (editAnnId) {
      res = await api('/announcements/' + editAnnId, {
        method: 'PATCH',
        body: JSON.stringify(body)
      });
    } else {
      res = await api('/announcements', {
        method: 'POST',
        body: JSON.stringify(body)
      });
    }

    if (res.error) {
      toast(res.error, true);
      return;
    }

    toast(editAnnId ? 'Duyuru güncellendi' : 'Duyuru yayınlandı');

    document.getElementById('ann-title').value = '';
    document.getElementById('ann-content').value = '';
    editAnnId = null;
    selectedPriority = 'normal';

    document.querySelectorAll('.priority-btn').forEach(b => b.classList.remove('active'));
    const defaultBtn = document.querySelector('.priority-btn[data-val="normal"]');
    if (defaultBtn) defaultBtn.classList.add('active');

    loadAnnouncements();
  });

  async function editAnn(id) {
    const ann = announcements.find(a => a.id === id);
    if (!ann) return;

    document.getElementById('ann-title').value = ann.title || '';
    document.getElementById('ann-content').value = ann.content || '';
    editAnnId = ann.id;
    selectedPriority = ann.priority || 'normal';

    document.querySelectorAll('.priority-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.val === selectedPriority);
    });

    toast('Duyuru düzenleme modunda');
  }

  let confirmModalResolver = null;

  function closeConfirmModal(result = false) {
    const overlay = document.getElementById('confirm-modal-overlay');
    if (overlay) overlay.style.display = 'none';

    if (confirmModalResolver) {
      const resolver = confirmModalResolver;
      confirmModalResolver = null;
      resolver(Boolean(result));
    }
  }

  function showConfirmModal({
    title = 'Kaydı sil',
    message = 'Bu işlem geri alınamaz. Devam etmek istiyor musunuz?',
    confirmText = 'Sil'
  } = {}) {
    const overlay = document.getElementById('confirm-modal-overlay');
    const titleEl = document.getElementById('confirm-modal-title');
    const messageEl = document.getElementById('confirm-modal-message');
    const confirmBtn = document.getElementById('confirm-modal-confirm');

    if (!overlay || !titleEl || !messageEl || !confirmBtn) {
      return Promise.resolve(window.confirm(message));
    }

    titleEl.textContent = title;
    messageEl.textContent = message;
    confirmBtn.textContent = confirmText;
    overlay.style.display = 'flex';

    return new Promise(resolve => {
      confirmModalResolver = resolve;
    });
  }

  async function deleteAnn(id) {
    const ok = await showConfirmModal({
      title: 'Duyuruyu sil',
      message: 'Bu duyuru kalıcı olarak silinecek. İşleme devam etmek istiyor musunuz?',
      confirmText: 'Duyuruyu Sil'
    });
    if (!ok) return;

    const res = await api('/announcements/' + id, {
      method: 'DELETE'
    });

    if (res.error) {
      toast(res.error, true);
      return;
    }

    announcements = announcements.filter(ann => ann.id !== id);
    renderAnnouncementsUI();
    toast('Duyuru silindi');
  }

  async function toggleAnn(id, active) {
    const res = await api('/announcements/' + id, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: active })
    });

    if (res.error) {
      toast(res.error, true);
      return;
    }

    announcements = announcements.map(ann => ann.id === id ? { ...ann, is_active: active } : ann);
    renderAnnouncementsUI();
    toast(active ? 'Duyuru aktif edildi' : 'Duyuru pasif edildi');
  }

  function renderProblemBlock(item) {
    if (!(item.training_status === 'failed' || item.delivery_status === 'failed')) return '';

    const reason = item.training_failure_reason || item.delivery_failure_reason || 'Sebep belirtilmedi';

    return `
      <div class="problem-box">
        <div class="problem-title">❗ Sorunlu kayıt</div>
        <div class="problem-reason">Sebep: ${escapeHtml(reason)}</div>
      </div>
    `;
  }

  function renderCreateCard(item) {
    const notifyVisible = ['new', 'training_failed'].includes(item.overall_status);
    return `
      <div class="ann-card" style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
          <div>
            <div class="ann-title">${escapeHtml(item.full_name || '-')}</div>
            <div class="ann-content">${escapeHtml(item.department || '-')} • ${escapeHtml(item.position || '-')}</div>
            <div class="ann-date"> ${escapeHtml(item.location || '-')}</div>
            <div class="ann-date">Durum: ${escapeHtml(prettyOverallStatus(item.overall_status))}</div>
          </div>

          <div class="status-badge ${mapOverallStatus(item.overall_status)}">
            <span class="status-dot"></span>${escapeHtml(prettyOverallStatus(item.overall_status))}
          </div>
        </div>

        ${notifyVisible ? `
          <div style="margin-top:12px;">
            <button class="btn-primary" onclick="notifyNetwork(${item.id}, this)">Network'e İlet</button>
          </div>
        ` : `
          <div style="margin-top:12px; font-size:12px; color:var(--muted);">
            Bu kayıt için network'e iletme aksiyonu kapalı.
          </div>
        `}
        ${renderProblemBlock(item)}
      </div>
    `;
  }

  function openTrainingModal(action, id) {
    trainingModalState = { action, id };

    const overlay = document.getElementById('training-modal-overlay');
    const title = document.getElementById('training-modal-title');
    const fields = document.getElementById('training-modal-fields');

    if (action === 'schedule') {
      const today = new Date().toISOString().split('T')[0];
      const record = onboardingRecordsCache.find(r => String(r.id) === String(id)) || {};

      title.textContent = 'Eğitim Planla';
      fields.innerHTML = `
        <div class="form-group">
          <label class="form-label">Eğitim Tarihi</label>
          <input id="tm-date" type="date" class="form-input" min="${today}" value="${escapeHtml(record.training_date || '')}">
        </div>
        <div class="form-group">
          <label class="form-label">Eğitim Saati</label>
          <input id="tm-time" type="time" class="form-input" value="${escapeHtml(record.training_time || '')}">
        </div>
        <div class="form-group full">
          <label class="form-label">Telefon Numarası</label>
          <input id="tm-phone" type="text" class="form-input" placeholder="05xxxxxxxxx" value="${escapeHtml(record.phone_number || '')}">
        </div>
        <div class="form-group full">
          <label class="form-label">Not</label>
          <textarea id="tm-note" class="form-input" rows="3" style="resize:vertical" placeholder="Opsiyonel not...">${escapeHtml(record.training_note || '')}</textarea>
        </div>
      `;
    }

    if (action === 'failed') {
      title.textContent = 'Eğitim Verilemedi';
      fields.innerHTML = `
        <div class="form-group full">
          <label class="form-label">Sebep</label>
          <textarea id="tm-reason" class="form-input" rows="4" style="resize:vertical" placeholder="Sebebi yazın..."></textarea>
        </div>
      `;
    }

    overlay.style.display = 'flex';
  }

  function closeTrainingModal() {
    document.getElementById('training-modal-overlay').style.display = 'none';
    const saveBtn = document.getElementById('training-modal-save');
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Kaydet';
    }
    trainingModalState = { id: null, action: null };
  }

  async function saveTrainingModal() {
    const { id, action } = trainingModalState;
    if (!id || !action) {
      toast('Modal durumu bulunamadı', true);
      return;
    }

    const saveBtn = document.getElementById('training-modal-save');
    const originalText = saveBtn ? saveBtn.textContent : 'Kaydet';

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Kaydediliyor...';
    }

    const resetBtn = () => {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = originalText || 'Kaydet';
      }
    };

    try {
      if (action === 'schedule') {
        const training_date = document.getElementById('tm-date')?.value?.trim();
        const training_time = document.getElementById('tm-time')?.value?.trim();
        const phone_number = document.getElementById('tm-phone')?.value?.trim();
        const training_note = document.getElementById('tm-note')?.value?.trim() || '';

        if (!training_date) { toast('Eğitim tarihi zorunlu', true); return; }
        if (!training_time) { toast('Eğitim saati zorunlu', true); return; }
        if (!phone_number) { toast('Telefon numarası zorunlu', true); return; }

        const res = await fetch(`${API}/onboarding/${id}/network`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ training_status: 'scheduled', training_date, training_time, phone_number, training_note })
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast(data.error || 'Eğitim planlama başarısız', true);
          return;
        }

        closeTrainingModal();
        toast('Eğitim planlandı');
        await Promise.all([loadOnboarding(), loadStats()]);
        return;
      }

      if (action === 'failed') {
        const reason = document.getElementById('tm-reason')?.value?.trim();
        if (!reason) {
          toast('Sebep zorunlu', true);
          return;
        }

        const res = await fetch(`${API}/onboarding/${id}/network`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ training_status: 'failed', training_failure_reason: reason, training_note: 'Eğitim verilemedi' })
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast(data.error || 'Eğitim verilemedi işlemi başarısız', true);
          return;
        }

        closeTrainingModal();
        toast('Eğitim verilemedi olarak işaretlendi');
        await Promise.all([loadOnboarding(), loadStats()]);
        return;
      }

      toast('Bilinmeyen işlem tipi', true);
    } catch (err) {
      console.error('saveTrainingModal error:', err);
      toast('Sunucuya bağlanılamadı', true);
    } finally {
      resetBtn();
    }
  }

  function isTrainingLocked(item) {
    return String(item?.training_status || '') === 'completed';
  }

  function isDeliveryLocked(item) {
    return String(item?.delivery_status || '') === 'delivered';
  }

  function renderNetworkCard(item) {
    const canUseNetwork = canManageTraining();
    const trainingLocked = isTrainingLocked(item);
    const canPlanTraining = canUseNetwork && !trainingLocked && ['sent_to_network', 'training_scheduled', 'training_failed'].includes(item.overall_status);
    const canCompleteTraining = canUseNetwork && !trainingLocked && item.training_status === 'scheduled';
    const canFailTraining = canUseNetwork && !trainingLocked && ['sent_to_network', 'training_scheduled', 'training_failed'].includes(item.overall_status);
    const smsAlreadySent = !!String(item.sms_sent_at || '').trim();
    const canSendSms =
      canUseNetwork &&
      item.training_status === 'scheduled' &&
      !!String(item.phone_number || '').trim() &&
      !smsAlreadySent;

    const networkActions = `
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
        <button class="ann-btn ${!canPlanTraining ? 'is-disabled' : ''}" onclick="markNetworkScheduled(${item.id}, this)" ${!canPlanTraining ? 'disabled' : ''}>
          Eğitim Verilecek
        </button>
        <button class="ann-btn ${!canCompleteTraining ? 'is-disabled' : ''}" onclick="markTrainingDone(${item.id}, this)" ${!canCompleteTraining ? 'disabled' : ''}>
          Verildi
        </button>
        <button class="ann-btn danger ${!canFailTraining ? 'is-disabled' : ''}" onclick="markTrainingFailed(${item.id}, this)" ${!canFailTraining ? 'disabled' : ''}>
          Verilemedi
        </button>
        <button class="ann-btn ${!canSendSms ? 'is-disabled' : ''}" onclick="sendTrainingSms(${item.id}, this)" ${!canSendSms ? 'disabled' : ''}>
          ${smsAlreadySent ? 'SMS Gönderildi' : 'SMS Gönder'}
        </button>
      </div>
    `;

    const completedAtText = formatDateTimeHuman(item.training_completed_at || item.training_completed_time || '');
    const adminDeleteButton = isAdmin() ? `
      <button class="ann-btn danger" onclick="deleteOnboarding(${item.id})">Kaydı Sil</button>
    ` : '';

    return `
      <div class="ann-card" style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
          <div>
            <div class="ann-title">${escapeHtml(item.full_name || '-')}</div>
            <div class="ann-content">${escapeHtml(item.department || '-')} • ${escapeHtml(item.position || '-')}</div>
            <div class="ann-date"> ${escapeHtml(item.location || '-')}</div>
            <div class="ann-date" style="margin-top:4px;">
              Genel Durum: <b>${escapeHtml(prettyOverallStatus(item.overall_status))}</b>
            </div>
          </div>

          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; justify-content:flex-end;">
            ${adminDeleteButton}
            <div class="status-badge ${mapOverallStatus(item.overall_status)}">
              <span class="status-dot"></span>${escapeHtml(prettyOverallStatus(item.overall_status))}
            </div>
          </div>
        </div>

        <div style="margin-top:12px; background:var(--bg4); border:1px solid var(--border); border-radius:12px; padding:12px;">
          <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">NETWORK / EĞİTİM</div>

          ${networkActions}

          <div style="font-size:12px; color:var(--muted);">
            Durum: <b>${escapeHtml(prettyTrainingStatus(item.training_status))}</b>
          </div>
          ${item.training_date ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Eğitim Tarihi: ${escapeHtml(item.training_date)}</div>` : ''}
          ${item.training_time ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Eğitim Saati: ${escapeHtml(formatTimeValue(item.training_time))}</div>` : ''}
          ${item.training_status === 'completed' && completedAtText ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Verildiği Zaman: ${escapeHtml(completedAtText)}</div>` : ''}
          ${item.network_user_name ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">İşlemi yapan: ${escapeHtml(item.network_user_name)}</div>` : ''}
          ${item.training_note ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Not: ${escapeHtml(item.training_note)}</div>` : ''}
          ${item.training_failure_reason ? `<div style="font-size:12px; color:var(--red); margin-top:6px;">Sebep: ${escapeHtml(item.training_failure_reason)}</div>` : ''}
        </div>

        ${renderProblemBlock(item)}
      </div>
    `;
  }

  function renderHelpdeskCard(item) {
    const canUseDelivery = canManageDelivery();
    const deliveryLocked = isDeliveryLocked(item);
    const canUseDeliveryActions =
      canUseDelivery &&
      item.training_status === 'completed' &&
      ['delivery_pending', 'delivery_done', 'delivery_failed'].includes(item.overall_status);

    const canCompleteDelivery = canUseDeliveryActions && !deliveryLocked;
    const canFailDelivery = canUseDeliveryActions && !deliveryLocked;

    const deliveryActions = canUseDeliveryActions ? `
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
        <button class="ann-btn ${!canCompleteDelivery ? 'is-disabled' : ''}" onclick="markDeliveryComplete(${item.id}, this)" ${!canCompleteDelivery ? 'disabled' : ''}>Teslim / Zimmet Tamamlandı</button>
        <button class="ann-btn danger ${!canFailDelivery ? 'is-disabled' : ''}" onclick="markDeliveryFailed(${item.id}, this)" ${!canFailDelivery ? 'disabled' : ''}>Teslim Edilemedi</button>
      </div>
    ` : `
      <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">Teslim/Zimmet aşaması henüz aktif değil.</div>
    `;

    const adminDeleteButton = isAdmin() ? `
      <button class="ann-btn danger" onclick="deleteOnboarding(${item.id})">Kaydı Sil</button>
    ` : '';

    return `
      <div class="ann-card" style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
          <div>
            <div class="ann-title">${escapeHtml(item.full_name || '-')}</div>
            <div class="ann-content">${escapeHtml(item.department || '-')} • ${escapeHtml(item.position || '-')}</div>
            <div class="ann-date"> ${escapeHtml(item.location || '-')}</div>
            <div class="ann-date" style="margin-top:4px;">
              Genel Durum: <b>${escapeHtml(prettyOverallStatus(item.overall_status))}</b>
            </div>
          </div>

          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; justify-content:flex-end;">
            ${adminDeleteButton}
            <div class="status-badge ${mapOverallStatus(item.overall_status)}">
              <span class="status-dot"></span>${escapeHtml(prettyOverallStatus(item.overall_status))}
            </div>
          </div>
        </div>

        <div style="margin-top:12px; background:var(--bg4); border:1px solid var(--border); border-radius:12px; padding:12px;">
          <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">HELPDESK / TESLİM</div>

          ${deliveryActions}

          <div style="font-size:12px; color:var(--muted);">
            Durum: <b>${escapeHtml(prettyDeliveryStatus(item.delivery_status))}</b>
          </div>
          ${item.helpdesk_user_name ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">İşlemi yapan: ${escapeHtml(item.helpdesk_user_name)}</div>` : ''}
          ${item.delivery_note ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Not: ${escapeHtml(item.delivery_note)}</div>` : ''}
          ${item.delivery_failure_reason ? `<div style="font-size:12px; color:var(--red); margin-top:6px;">Sebep: ${escapeHtml(item.delivery_failure_reason)}</div>` : ''}
        </div>

        ${renderProblemBlock(item)}
      </div>
    `;
  }

  function renderAllCard(item) {
    const adminDeleteButton = isAdmin() ? `
      <button class="ann-btn danger" onclick="deleteOnboarding(${item.id})">Kaydı Sil</button>
    ` : '';

    return `
      <div class="ann-card" style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
          <div>
            <div class="ann-title">${escapeHtml(item.full_name || '-')}</div>
            <div class="ann-content">${escapeHtml(item.department || '-')} • ${escapeHtml(item.position || '-')}</div>
            <div class="ann-date"> ${escapeHtml(item.location || '-')}</div>
            <div class="ann-date" style="margin-top:4px;">
              Genel Durum: <b>${escapeHtml(prettyOverallStatus(item.overall_status))}</b>
            </div>
          </div>

          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; justify-content:flex-end;">
            ${adminDeleteButton}
            <div class="status-badge ${mapOverallStatus(item.overall_status)}">
              <span class="status-dot"></span>${escapeHtml(prettyOverallStatus(item.overall_status))}
            </div>
          </div>
        </div>

        <div style="margin-top:12px; display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div style="background:var(--bg4); border:1px solid var(--border); border-radius:12px; padding:12px;">
            <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">NETWORK / EĞİTİM</div>
            <div style="font-size:12px; color:var(--muted);">
              Durum: <b>${escapeHtml(prettyTrainingStatus(item.training_status))}</b>
            </div>
            ${item.training_date ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Eğitim Tarihi: ${escapeHtml(item.training_date)}</div>` : ''}
            ${item.training_time ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Eğitim Saati: ${escapeHtml(formatTimeValue(item.training_time))}</div>` : ''}
            ${item.training_status === 'completed' && (item.training_completed_at || item.training_completed_time) ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">Verildiği Zaman: ${escapeHtml(formatDateTimeHuman(item.training_completed_at || item.training_completed_time))}</div>` : ''}
            ${item.network_user_name ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">İşlemi yapan: ${escapeHtml(item.network_user_name)}</div>` : ''}
          </div>

          <div style="background:var(--bg4); border:1px solid var(--border); border-radius:12px; padding:12px;">
            <div style="font-size:12px; color:var(--muted); margin-bottom:8px;">HELPDESK / TESLİM</div>
            <div style="font-size:12px; color:var(--muted);">
              Durum: <b>${escapeHtml(prettyDeliveryStatus(item.delivery_status))}</b>
            </div>
            ${item.helpdesk_user_name ? `<div style="font-size:12px; color:var(--muted); margin-top:6px;">İşlemi yapan: ${escapeHtml(item.helpdesk_user_name)}</div>` : ''}
          </div>
        </div>

        ${renderProblemBlock(item)}
      </div>
    `;
  }

  function renderProblemCard(item) {
    return renderAllCard(item);
  }

  async function loadOnboarding() {
    syncOnboardingFiltersFromUI();

    const params = new URLSearchParams();

    if (onboardingFilters.q) params.set('q', onboardingFilters.q);
    if (onboardingFilters.location) params.set('location', onboardingFilters.location);
    if (onboardingFilters.date_year) params.set('date_year', onboardingFilters.date_year);
    if (onboardingFilters.date_month) params.set('date_month', onboardingFilters.date_month);
    if (onboardingFilters.date_day) params.set('date_day', onboardingFilters.date_day);
    if (isAdmin() && onboardingAdminCategory) params.set('category', onboardingAdminCategory);
    if (!isAdmin() && onboardingFilters.overall_status) params.set('overall_status', onboardingFilters.overall_status);

    let data = {};

    try {
      const res = await fetch(`${API}/onboarding?${params.toString()}`, {
        credentials: 'include'
      });

      data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || 'İş başı kayıtları alınamadı');
      }
    } catch (err) {
      console.error('loadOnboarding error:', err);
      const errorHtml = `<div style="color:var(--red);font-size:13px;">${escapeHtml(err.message || 'İş başı kayıtları yüklenemedi')}</div>`;
      ['ob-list-all', 'ob-list-create', 'ob-list-network', 'ob-list-helpdesk', 'ob-list-problem'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = errorHtml;
      });
      return;
    }

    const allData = Array.isArray(data.data) ? data.data : [];

    onboardingRecordsCache = allData;
    const filteredData = onboardingRecordsCache;

    const allList = document.getElementById('ob-list-all');
    const createList = document.getElementById('ob-list-create');
    const networkList = document.getElementById('ob-list-network');
    const helpdeskList = document.getElementById('ob-list-helpdesk');
    const problemList = document.getElementById('ob-list-problem');

    if (allList) allList.innerHTML = '';
    if (createList) createList.innerHTML = '';
    if (networkList) networkList.innerHTML = '';
    if (helpdeskList) helpdeskList.innerHTML = '';
    if (problemList) problemList.innerHTML = '';

    if (isAdmin()) {
      const inProgressRecords = filteredData.filter(item =>
        ONBOARDING_IN_PROGRESS_STATUSES.includes(String(item.overall_status || '').trim())
      );
      const completedRecords = filteredData.filter(item =>
        ONBOARDING_COMPLETED_STATUSES.includes(String(item.overall_status || '').trim())
      );
      const cancelledRecords = filteredData.filter(item =>
        ONBOARDING_CANCELLED_STATUSES.includes(String(item.overall_status || '').trim())
      );

      if (allList) {
        allList.innerHTML = inProgressRecords.length
          ? inProgressRecords.map(item => renderAdminCard(item)).join('')
          : `<div style="color:var(--muted);font-size:13px;">Devam eden kayıt yok</div>`;
      }

      if (createList) {
        createList.innerHTML = completedRecords.length
          ? completedRecords.map(item => renderAdminCard(item)).join('')
          : `<div style="color:var(--muted);font-size:13px;">Tamamlanan kayıt yok</div>`;
      }

      if (problemList) {
        problemList.innerHTML = cancelledRecords.length
          ? cancelledRecords.map(item => renderAdminCard(item)).join('')
          : `<div style="color:var(--muted);font-size:13px;">İptal olan kayıt yok</div>`;
      }

      setOnboardingTab(onboardingActiveTab || 'all');
      return;
    }

    if (!filteredData.length) {
      const empty = `<div style="color:var(--muted);font-size:13px;">Kayıt bulunamadı</div>`;
      if (allList) allList.innerHTML = empty;
      if (createList) createList.innerHTML = empty;
      if (networkList) networkList.innerHTML = renderInlineFilterTabs([
        { key: 'all', label: 'Tümü' },
        { key: 'scheduled', label: 'Planlanan Eğitimler' },
        { key: 'failed', label: 'İptal Olan Eğitimler' },
        { key: 'completed', label: 'Tamamlanan Eğitimler' }
      ], onboardingNetworkCategory, 'setNetworkCategory') + empty;
      if (helpdeskList) helpdeskList.innerHTML = renderInlineFilterTabs([
        { key: 'all', label: 'Tümü' },
        { key: 'delivered', label: 'Teslim Edilenler' },
        { key: 'failed', label: 'Teslim Edilemeyenler' }
      ], onboardingHelpdeskCategory, 'setHelpdeskCategory') + empty;
      if (problemList) problemList.innerHTML = empty;
      return;
    }

    const allRecords = filteredData;
    const createRecords = filteredData.filter(item =>
      [
        'new',
        'sent_to_network',
        'training_scheduled',
        'training_failed',
        'delivery_pending'
      ].includes(String(item.overall_status || '').trim())
    );

    const allNetworkRecords = filteredData.filter(item =>
      [
        'sent_to_network',
        'training_scheduled',
        'training_failed',
        'delivery_pending',
        'delivery_done',
        'assigned',
        'delivery_failed'
      ].includes(String(item.overall_status || '').trim())
    );

    const networkRecords = allNetworkRecords.filter(item => {
      if (onboardingNetworkCategory === 'scheduled') return item.training_status === 'scheduled';
      if (onboardingNetworkCategory === 'failed') return item.training_status === 'failed';
      if (onboardingNetworkCategory === 'completed') return item.training_status === 'completed';
      return true;
    });

    if (onboardingNetworkCategory === 'scheduled') {
      networkRecords.sort((a, b) => {
        return new Date(`${a.training_date || ''} ${a.training_time || ''}`) -
               new Date(`${b.training_date || ''} ${b.training_time || ''}`);
      });
    }

    const allHelpdeskRecords = filteredData.filter(item =>
      [
        'delivery_pending',
        'delivery_done',
        'assigned',
        'delivery_failed'
      ].includes(String(item.overall_status || '').trim()) ||
      [
        'pending',
        'delivered',
        'assigned',
        'failed'
      ].includes(String(item.delivery_status || '').trim())
    );

    const helpdeskRecords = allHelpdeskRecords.filter(item => {
      if (onboardingHelpdeskCategory === 'delivered') {
        return item.delivery_status === 'delivered' ||
               item.delivery_status === 'assigned' ||
               item.overall_status === 'delivery_done' ||
               item.overall_status === 'assigned';
      }
      if (onboardingHelpdeskCategory === 'failed') {
        return item.delivery_status === 'failed' || item.overall_status === 'delivery_failed';
      }
      return true;
    });

    const problemRecords = filteredData.filter(item =>
      item.overall_status === 'training_failed' ||
      item.overall_status === 'delivery_failed' ||
      item.training_status === 'failed' ||
      item.delivery_status === 'failed'
    );

    if (allList) {
      allList.innerHTML = allRecords.length
        ? allRecords.map(item => renderAllCard(item)).join('')
        : `<div style="color:var(--muted);font-size:13px;">Kayıt bulunamadı</div>`;
    }

    if (createList) {
      createList.innerHTML = createRecords.length
        ? createRecords.map(item => renderCreateCard(item)).join('')
        : `<div style="color:var(--muted);font-size:13px;">Helpdesk kayıt bekleyen personel yok</div>`;
    }

    if (networkList) {
      networkList.innerHTML =
        renderInlineFilterTabs([
          { key: 'all', label: 'Tümü' },
          { key: 'scheduled', label: 'Planlanan Eğitimler' },
          { key: 'failed', label: 'İptal Olan Eğitimler' },
          { key: 'completed', label: 'Tamamlanan Eğitimler' }
        ], onboardingNetworkCategory, 'setNetworkCategory') +
        (networkRecords.length
          ? networkRecords.map(item => renderNetworkCard(item)).join('')
          : `<div style="color:var(--muted);font-size:13px;">Network için kayıt bulunamadı</div>`);
    }

    if (helpdeskList) {
      helpdeskList.innerHTML =
        renderInlineFilterTabs([
          { key: 'all', label: 'Tümü' },
          { key: 'delivered', label: 'Teslim Edilenler' },
          { key: 'failed', label: 'Teslim Edilemeyenler' }
        ], onboardingHelpdeskCategory, 'setHelpdeskCategory') +
        (helpdeskRecords.length
          ? helpdeskRecords.map(item => renderHelpdeskCard(item)).join('')
          : `<div style="color:var(--muted);font-size:13px;">Helpdesk için kayıt bulunamadı</div>`);
    }

    if (problemList) {
      problemList.innerHTML = problemRecords.length
        ? problemRecords.map(item => renderProblemCard(item)).join('')
        : `<div style="color:var(--muted);font-size:13px;">Sorunlu kayıt bulunamadı</div>`;
    }

    setOnboardingTab(onboardingActiveTab || (isNetwork() ? 'network' : isHelpdesk() ? 'create' : 'create'));
  }

  async function notifyNetwork(id, btn) {
    if (btn) btn.disabled = true;

    const res = await api(`/onboarding/${id}/notify-network`, { method: 'POST' });

    if (btn) btn.disabled = false;

    if (res.error) {
      toast(res.error || 'Kayıt network ekibine iletilemedi.', true);
      return;
    }

    toast(res.message || 'Kayıt network ekibine iletildi.');
    await loadOnboarding();
  }

  function markNetworkScheduled(id, btn = null) {
    if (!canManageTraining()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }
    if (btn && btn.disabled) return;
    openTrainingModal('schedule', id);
  }

  async function markTrainingDone(id, btn = null) {
    if (!canManageTraining()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    if (btn) btn.disabled = true;

    try {
      const res = await fetch(`${API}/onboarding/${id}/network`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          training_status: 'completed',
          training_note: 'Eğitim verildi',
          training_completed_at: new Date().toISOString()
        })
      });

      const data = await res.json().catch(() => ({}));
      console.log('completed response', res.status, data);

      if (!res.ok) {
        if (btn) btn.disabled = false;
        toast(data.error || 'İşlem başarısız', true);
        return;
      }

      toast('Eğitim verildi, kayıt helpdesk ekranına aktarıldı');
      await Promise.all([loadOnboarding(), loadStats()]);
    } catch (err) {
      console.error('markTrainingDone error:', err);
      toast('Sunucuya bağlanılamadı', true);
    }
  }

  function markTrainingFailed(id, btn = null) {
    if (!canManageTraining()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }
    if (btn && btn.disabled) return;
    openTrainingModal('failed', id);
  }


  async function sendTrainingSms(id, btn = null) {
    if (!canManageTraining()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    const originalText = btn ? btn.textContent : 'SMS Gönder';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Gönderiliyor...';
    }

    try {
      const res = await fetch(`${API}/onboarding/${id}/send-training-sms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include'
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = originalText;
        }
        toast(data.error || 'SMS gönderilemedi', true);
        return;
      }

      if (btn) {
        btn.disabled = true;
        btn.textContent = 'SMS Gönderildi';
      }

      toast(data.message || 'SMS gönderildi');
      await loadOnboarding();
    } catch (err) {
      console.error('sendTrainingSms error:', err);
      if (btn) {
        btn.disabled = false;
        btn.textContent = originalText;
      }
      toast('Sunucuya bağlanılamadı', true);
    }
  }

  async function setDelivery(id, status, btn = null) {
    if (btn) btn.disabled = true;

    if (status === 'failed') {
      openDeliveryFailModal(id);
      if (btn) btn.disabled = false;
      return;
    }

    try {
      const res = await fetch(`${API}/onboarding/${id}/delivery`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ delivery_status: status })
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (btn) btn.disabled = false;
        toast(data.error || 'İşlem başarısız', true);
        return;
      }

      toast('Teslim / zimmet tamamlandı');
      await Promise.all([loadOnboarding(), loadStats()]);
    } catch (err) {
      if (btn) btn.disabled = false;
      console.error('setDelivery error:', err);
      toast('Sunucuya bağlanılamadı', true);
    }
  }

  let deliveryFailState = { id: null };

  function openDeliveryFailModal(id) {
    deliveryFailState.id = id;
    const overlay = document.getElementById('delivery-fail-modal-overlay');
    const reasonField = document.getElementById('dfm-reason');
    if (reasonField) reasonField.value = '';
    if (overlay) overlay.style.display = 'flex';
  }

  function closeDeliveryFailModal() {
    const overlay = document.getElementById('delivery-fail-modal-overlay');
    if (overlay) overlay.style.display = 'none';
    deliveryFailState.id = null;
  }

  async function saveDeliveryFailModal() {
    const id = deliveryFailState.id;
    if (!id) return;

    const reason = document.getElementById('dfm-reason')?.value?.trim();
    if (!reason) {
      toast('Sebep zorunlu', true);
      return;
    }

    try {
      const res = await fetch(`${API}/onboarding/${id}/delivery`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          delivery_status: 'failed',
          delivery_failure_reason: reason
        })
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        toast(data.error || 'İşlem başarısız', true);
        return;
      }

      closeDeliveryFailModal();
      toast('Teslim edilemedi olarak işaretlendi');
      await Promise.all([loadOnboarding(), loadStats()]);
    } catch (err) {
      console.error('saveDeliveryFailModal error:', err);
      toast('Sunucuya bağlanılamadı', true);
    }
  }

 function markDeliveryComplete(id, btn = null) {
  return setDelivery(id, 'delivered', btn);
}


  function markDeliveryFailed(id, btn = null) {
    return setDelivery(id, 'failed', btn);
  }

  async function deleteOnboarding(id) {
    if (!isAdmin()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    const ok = await showConfirmModal({
      title: 'Onboarding kaydını sil',
      message: 'Seçilen onboarding kaydı kalıcı olarak silinecek. Bu işlem geri alınamaz.',
      confirmText: 'Kaydı Sil'
    });
    if (!ok) return;

    try {
      const res = await fetch(`${API}/onboarding/${id}`, {
        method: 'DELETE',
        credentials: 'include'
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        toast(data.error || 'Kayıt silinemedi', true);
        return;
      }

      toast('Kayıt silindi');
      await loadOnboarding();
    } catch (err) {
      console.error('deleteOnboarding error:', err);
      toast('Sunucuya bağlanılamadı', true);
    }
  }

  function filterGlobalLogs(items = []) {
    const query = normalizeSearch(logFilters.q);
    if (!query) return items;

    return items.filter(log => {
      const employeeName = normalizeSearch(log.employee_name || '');
      const operatorName = normalizeSearch(log.operator_name || '');
      const fieldName = normalizeSearch(log.field_name || '');
      const oldValue = normalizeSearch(log.old_value || '');
      const newValue = normalizeSearch(log.new_value || '');

      return employeeName.includes(query)
        || operatorName.includes(query)
        || fieldName.includes(query)
        || oldValue.includes(query)
        || newValue.includes(query);
    });
  }

  function renderGlobalLogs(items = []) {
    const el = document.getElementById('global-log-feed');
    if (!el) return;

    if (!items.length) {
      el.innerHTML = '<div style="color:var(--muted); font-size:13px; padding:16px 0;">Log bulunamadı</div>';
      return;
    }

    el.innerHTML = items.map((log, i) => `
      <div class="timeline-item">
        <div class="timeline-dot-wrap">
          <div class="timeline-dot"></div>
          ${i < items.length - 1 ? '<div class="timeline-line"></div>' : ''}
        </div>
        <div>
          <div class="timeline-action">
            <span>${escapeHtml(log.operator_name || '-')}</span> işlem yaptı
          </div>
          <div class="timeline-meta">
            ${escapeHtml(log.employee_name || '-')} • ${escapeHtml(log.field_name || '-')} • ${escapeHtml(relativeTime(log.created_at))}
          </div>
          <div class="timeline-change">
            <span class="change-old">${escapeHtml(log.old_value ?? '-')}</span>
            <span class="change-arrow">→</span>
            <span class="change-new">${escapeHtml(log.new_value ?? '-')}</span>
          </div>
        </div>
      </div>
    `).join('');
  }

  async function loadGlobalLogs() {
    const el = document.getElementById('global-log-feed');

    if (!globalLogsCache.length) {
      const res = await api('/logs?limit=250');

      if (res.error || !res.data) {
        if (el) {
          el.innerHTML = '<div style="color:var(--muted); font-size:13px; padding:16px 0;">Log bulunamadı</div>';
        }
        return;
      }

      globalLogsCache = Array.isArray(res.data) ? res.data : [];
    }

    renderGlobalLogs(filterGlobalLogs(globalLogsCache));
  }

  document.getElementById('search-input')?.addEventListener('input', () => {
    const value = document.getElementById('search-input').value.trim();

    if (currentPage === 'onboarding') {
      onboardingFilters.q = value;
      loadOnboarding();
      return;
    }

    if (currentPage === 'logs') {
      logFilters.q = value;
      renderGlobalLogs(filterGlobalLogs(globalLogsCache));
      return;
    }

    feedSearchTerm = value;
    reloadFeed();
  });


  let topbarDateFilterTimer;

  document.getElementById('date-filter-input')?.addEventListener('input', () => {
    clearTimeout(topbarDateFilterTimer);

    topbarDateFilterTimer = setTimeout(() => {
      clearInvalidTopbarDateParts();

      const inputValue = document.getElementById('date-filter-input')?.value || '';
      const normalized = normalizeSingleDateFilterInput(inputValue);
      const parts = getTopbarDateParts();

      if (!parts.valid && normalized) return;

      if (currentPage === 'onboarding') {
        onboardingFilters.date_year = parts.year;
        onboardingFilters.date_month = parts.month;
        onboardingFilters.date_day = parts.day;
        loadOnboarding();
        return;
      }

      employeeDateFilter = {
        year: parts.year,
        month: parts.month,
        day: parts.day
      };
      reloadFeed();
    }, 300);
  });

  setTopbarDateParts({});

  let obSearchTimer;

  document.getElementById('ob-search')?.addEventListener('input', (e) => {
    clearTimeout(obSearchTimer);
    obSearchTimer = setTimeout(() => {
      onboardingFilters.q = e.target.value.trim();
      const topbarSearch = document.getElementById('search-input');
      if (currentPage === 'onboarding' && topbarSearch) topbarSearch.value = onboardingFilters.q;
      loadOnboarding();
    }, 300);
  });

  document.getElementById('ob-location-filter')?.addEventListener('change', (e) => {
    onboardingFilters.location = e.target.value;
    loadOnboarding();
  });

  document.getElementById('ob-status-filter')?.addEventListener('change', (e) => {
    onboardingFilters.overall_status = isAdmin() ? '' : e.target.value;
    loadOnboarding();
  });

  document.getElementById('ob-tab-all')?.addEventListener('click', () => {
    if (isAdmin()) {
      setAdminOnboardingTab('all', 'in_progress');
      return;
    }
    setOnboardingTab('all');
  });

  document.getElementById('ob-tab-create')?.addEventListener('click', () => {
    if (isAdmin()) {
      setAdminOnboardingTab('create', 'completed');
      return;
    }
    setOnboardingTab('create');
  });

  document.getElementById('ob-tab-network')?.addEventListener('click', () => setOnboardingTab('network'));
  document.getElementById('ob-tab-helpdesk')?.addEventListener('click', () => setOnboardingTab('helpdesk'));

  document.getElementById('ob-tab-problem')?.addEventListener('click', () => {
    if (isAdmin()) {
      setAdminOnboardingTab('problem', 'cancelled');
      return;
    }
    setOnboardingTab('problem');
  });

  document.getElementById('login-form')?.addEventListener('submit', async e => {
    e.preventDefault();

    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;

    const errorEl = document.getElementById('login-error');
    errorEl.textContent = '';

    if (!username || !password) {
      errorEl.textContent = 'Kullanıcı adı ve şifre zorunlu';
      return;
    }

    try {
      const r = await fetch(`${API}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, password })
      });

      const data = await r.json();

      if (!r.ok) {
        errorEl.textContent = data.error || 'Giriş başarısız';
        return;
      }

      authUser = data.data?.user || data.data || null;
      const role = String(authUser?.role || 'default').toLowerCase();
      const transitionPromise = runAppTransition({ mode: 'enter', role, minDuration: 1550 });
      hideLogin();
      applyUserToUI();
      await bootstrapApp();
      await transitionPromise;
      hideAppLoader(80);
    } catch {
      errorEl.textContent = 'Sunucuya bağlanılamadı';
    }
  });

  document.addEventListener('click', async (e) => {
    if (e.target.closest('#training-modal-close')) {
      closeTrainingModal();
      return;
    }

    if (e.target.closest('#training-modal-cancel')) {
      closeTrainingModal();
      return;
    }

    if (e.target.closest('#training-modal-save')) {
      await saveTrainingModal();
      return;
    }
  });

  document.getElementById('training-modal-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'training-modal-overlay') {
      closeTrainingModal();
    }
  });

  document.getElementById('dfm-close')?.addEventListener('click', closeDeliveryFailModal);
  document.getElementById('dfm-cancel')?.addEventListener('click', closeDeliveryFailModal);
  document.getElementById('dfm-save')?.addEventListener('click', saveDeliveryFailModal);
  document.getElementById('delivery-fail-modal-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'delivery-fail-modal-overlay') closeDeliveryFailModal();
  });

  document.getElementById('confirm-modal-cancel')?.addEventListener('click', () => closeConfirmModal(false));
  document.getElementById('confirm-modal-confirm')?.addEventListener('click', () => closeConfirmModal(true));
  document.getElementById('confirm-modal-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'confirm-modal-overlay') closeConfirmModal(false);
  });

  document.addEventListener('keydown', (e) => {
    const overlay = document.getElementById('confirm-modal-overlay');
    if (!overlay || overlay.style.display !== 'flex') return;

    if (e.key === 'Escape') closeConfirmModal(false);
    if (e.key === 'Enter') closeConfirmModal(true);
  });

  document.getElementById('logout-btn')?.addEventListener('click', handleLogout);

  document.getElementById('ob-create-btn')?.addEventListener('click', async () => {
    if (!canCreateOnboarding()) {
      toast('Bu işlem için yetkiniz yok', true);
      return;
    }

    const payload = {
      full_name: document.getElementById('ob-fullname').value.trim(),
      department: document.getElementById('ob-department').value.trim(),
      position: document.getElementById('ob-position').value.trim(),
      location: document.getElementById('ob-location').value
    };

    if (!payload.full_name || !payload.department || !payload.position || !payload.location) {
      toast('Tüm alanlar zorunlu', true);
      return;
    }

    const res = await fetch(`${API}/onboarding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      toast('Kayıt oluşturuldu');
      document.getElementById('ob-fullname').value = '';
      document.getElementById('ob-department').value = '';
      document.getElementById('ob-position').value = '';
      document.getElementById('ob-location').value = '';
      loadOnboarding();
    } else {
      toast('Kayıt oluşturulamadı', true);
    }
  });

  async function loadCurrentUser() {
    return checkSession();
  }

  async function checkSession() {
    try {
      const r = await fetch(`${API}/me`, {
        credentials: 'include'
      });

      if (!r.ok) {
        showLogin();
        return false;
      }

      const data = await r.json();
      authUser = data.data?.user || data.data || null;

      if (!authUser) {
        showLogin();
        return false;
      }

      hideLogin();
      applyUserToUI();
      return true;
    } catch {
      showLogin();
      return false;
    }
  }

  async function bootstrapApp() {
    syncDepartmentSelects();
    applyTopbarState(currentPage);
    enhanceAllSelects();
    await Promise.all([
      loadStats(),
      loadDepartments(),
      loadEmployees(),
      loadAnnouncements()
    ]);

    if (currentPage === 'onboarding') {
      initOnboardingPage();
    }
  }

  window.openEmployeeModal = openEmployeeModal;
  window.updateItemStatus = updateItemStatus;
  window.editAnn = editAnn;
  window.deleteAnn = deleteAnn;
  window.toggleAnn = toggleAnn;
  window.notifyNetwork = notifyNetwork;
  window.deleteOnboarding = deleteOnboarding;
  window.setDelivery = setDelivery;
  window.markDeliveryComplete = markDeliveryComplete;
  window.markDeliveryFailed = markDeliveryFailed;
  window.deleteUser = deleteUser;
  window.openEditUserModal = openEditUserModal;
  window.closeEditUserModal = closeEditUserModal;
  window.saveUserEdit = saveUserEdit;

  document.getElementById('create-user-btn')?.addEventListener('click', createUser);
  document.getElementById('save-user-edit-btn')?.addEventListener('click', saveUserEdit);
  document.getElementById('edit-user-overlay')?.addEventListener('click', (e) => {
    if (e.target?.id === 'edit-user-overlay') closeEditUserModal();
  });
  (async () => {
    syncDepartmentSelects();
    enhanceAllSelects();
    const hasSession = await loadCurrentUser();
    if (hasSession) {
      const role = String(authUser?.role || 'default').toLowerCase();
      const transitionPromise = runAppTransition({ mode: 'session', role, minDuration: 1200 });
      await bootstrapApp();
      await transitionPromise;
      hideAppLoader(80);
    }
  })();

  function disabledAttr(disabled) {
    return disabled ? 'disabled class="is-disabled"' : '';
  }
window.markNetworkScheduled = markNetworkScheduled;
window.markTrainingDone = markTrainingDone;
window.markTrainingFailed = markTrainingFailed;
window.sendTrainingSms = sendTrainingSms;

window.setNetworkCategory = setNetworkCategory;
window.setHelpdeskCategory = setHelpdeskCategory;
window.setAdminOnboardingTab = setAdminOnboardingTab;
window.setAdminOnboardingCategory = setAdminOnboardingCategory;

// Eğer bunlar da inline kullanılıyorsa garanti olsun diye:
window.openEmployeeModal = openEmployeeModal;
window.closeEmployeeModal = closeEmployeeModal;
window.saveEmployee = saveEmployee;

});



  document.addEventListener('click',  (e) => {
    const deptRoot = document.getElementById('custom-dept-select');
    if (deptRoot && !deptRoot.contains(e.target)) closeCustomDeptMenu();

    const statusRoot = document.getElementById('custom-status-select');
    if (statusRoot && !statusRoot.contains(e.target)) closeCustomStatusMenu();
  });
