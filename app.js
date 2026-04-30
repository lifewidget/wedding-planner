'use strict';

// =============================================================================
// CONSTANTS
// =============================================================================
const CURRENCIES = {
  USD: { symbol: '$',   name: 'US Dollar' },
  EUR: { symbol: '€',   name: 'Euro' },
  GBP: { symbol: '£',   name: 'British Pound' },
  CAD: { symbol: 'CA$', name: 'Canadian Dollar' },
  AUD: { symbol: 'A$',  name: 'Australian Dollar' },
};

const RSVP_LABELS = {
  not_sent: 'Not Sent',
  pending:  'Pending',
  yes:      'Confirmed',
  no:       'Declined',
};

const VENDOR_STATUS_LABELS = {
  researching:  'Researching',
  booked:       'Booked',
  deposit_paid: 'Deposit Paid',
  paid_full:    'Paid in Full',
};

const TODO_PHASE_LABELS = {
  '12_plus':   '12+ Months Out',
  '9_11':      '9–11 Months',
  '6_8':       '6–8 Months',
  '4_5':       '4–5 Months',
  '2_3':       '2–3 Months',
  '1_month':   '1 Month Out',
  '1_week':    '1 Week Out',
  'day_before':'Day Before',
  'day_of':    'Day Of',
  'after':     'After the Wedding',
};

// =============================================================================
// UTILS
// =============================================================================
const Utils = {
  generateId(prefix = 'id') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  },

  el(id) { return document.getElementById(id); },
  qs(sel, ctx = document) { return ctx.querySelector(sel); },
  qsa(sel, ctx = document) { return [...ctx.querySelectorAll(sel)]; },

  formatCurrency(amount, currency = 'USD') {
    const { symbol } = CURRENCIES[currency] || CURRENCIES.USD;
    const n = Number(amount) || 0;
    return symbol + n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  },

  formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  },

  daysUntil(dateStr) {
    if (!dateStr) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(dateStr + 'T00:00:00');
    return Math.round((target - today) / 86400000);
  },

  countdownText(dateStr) {
    const days = Utils.daysUntil(dateStr);
    if (days === null) return null;
    if (days < 0)  return `${Math.abs(days)} days ago`;
    if (days === 0) return 'Today!';
    if (days === 1) return '1 day to go';
    if (days < 30)  return `${days} days to go`;
    const months = Math.floor(days / 30.44);
    if (months < 12) return `${months} month${months !== 1 ? 's' : ''} to go`;
    const years = (days / 365.25).toFixed(1);
    return `${years} years to go`;
  },

  debounce(fn, ms = 400) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  },

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  todayISO() {
    return new Date().toISOString().slice(0, 10);
  },

  nowISO() {
    return new Date().toISOString();
  },
};

// =============================================================================
// STORE
// =============================================================================
const Store = {
  KEY: 'weddingPlannerData',

  getDefault() {
    return {
      meta: {
        version: '1.0',
        createdAt: Utils.nowISO(),
        lastModified: Utils.nowISO(),
        firstUsedAt: Utils.nowISO(),
        lastExportedAt: null,
      },
      settings: {
        coupleName: '',
        weddingDate: '',
        currency: 'USD',
        totalBudget: 0,
        mealChoices: ['Chicken', 'Fish', 'Vegetarian', 'Vegan', 'Kids Meal'],
      },
      budget: { categories: [], expenses: [] },
      guests: [],
      tables: [],
      gifts: [],
      vendors: [],
      todos: [],
      schedule: [],
    };
  },

  load() {
    try {
      const raw = localStorage.getItem(this.KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      // migrate older saves that pre-date these arrays
      if (!Array.isArray(d.vendors))  d.vendors  = [];
      if (!Array.isArray(d.todos))    d.todos    = [];
      if (!Array.isArray(d.gifts))    d.gifts    = [];
      if (!Array.isArray(d.schedule)) d.schedule = [];
      return d;
    } catch { return null; }
  },

  save(data) {
    data.meta.lastModified = Utils.nowISO();
    try {
      localStorage.setItem(this.KEY, JSON.stringify(data));
    } catch (e) {
      if (e.name === 'QuotaExceededError') {
        Modal.alert('Storage Full', 'Your browser storage is full. Please export a backup and clear some space.');
      }
    }
  },

  get() {
    return this.load() || this.getDefault();
  },

  update(fn) {
    const data = this.get();
    fn(data);
    this.save(data);
    return data;
  },
};

// =============================================================================
// MODAL
// =============================================================================
const Modal = {
  _el: null,

  _getEl() {
    if (!this._el) this._el = Utils.el('modal-container');
    return this._el;
  },

  confirm({ title, message, confirmLabel = 'Confirm', confirmClass = 'btn-danger', onConfirm, requireType = null, icon = 'alert-triangle' }) {
    const el = this._getEl();
    const requireHtml = requireType ? `
      <div class="form-group" style="margin-top:12px">
        <label>Type <strong>${Utils.escapeHtml(requireType)}</strong> to confirm</label>
        <input type="text" id="modal-confirm-input" placeholder="${Utils.escapeHtml(requireType)}" autocomplete="off" style="margin-top:4px">
      </div>` : '';

    el.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div class="modal-icon modal-icon-danger">
            <i data-lucide="${icon}" style="width:22px;height:22px"></i>
          </div>
          <div class="modal-title" id="modal-title">${Utils.escapeHtml(title)}</div>
          <div class="modal-message">${Utils.escapeHtml(message)}</div>
          ${requireHtml}
          <div class="modal-actions">
            <button class="btn btn-secondary" id="modal-cancel">Cancel</button>
            <button class="btn ${confirmClass}" id="modal-confirm">${Utils.escapeHtml(confirmLabel)}</button>
          </div>
        </div>
      </div>`;

    lucide.createIcons({ el });

    const confirmBtn = Utils.el('modal-confirm');
    const cancelBtn  = Utils.el('modal-cancel');
    const input      = Utils.el('modal-confirm-input');

    if (requireType) {
      confirmBtn.disabled = true;
      confirmBtn.style.opacity = '0.5';
      input.addEventListener('input', () => {
        const matches = input.value === requireType;
        confirmBtn.disabled = !matches;
        confirmBtn.style.opacity = matches ? '1' : '0.5';
      });
      input.focus();
    }

    confirmBtn.addEventListener('click', () => {
      this.close();
      onConfirm?.();
    });

    cancelBtn.addEventListener('click', () => this.close());

    Utils.el('modal-backdrop').addEventListener('click', e => {
      if (e.target === e.currentTarget) this.close();
    });
  },

  alert(title, message, icon = 'info') {
    const el = this._getEl();
    el.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div class="modal-icon modal-icon-info">
            <i data-lucide="${icon}" style="width:22px;height:22px"></i>
          </div>
          <div class="modal-title" id="modal-title">${Utils.escapeHtml(title)}</div>
          <div class="modal-message">${Utils.escapeHtml(message)}</div>
          <div class="modal-actions">
            <button class="btn btn-primary" id="modal-ok">OK</button>
          </div>
        </div>
      </div>`;
    lucide.createIcons({ el });
    Utils.el('modal-ok').addEventListener('click', () => this.close());
  },

  close() {
    this._getEl().innerHTML = '';
  },
};

// =============================================================================
// ROUTER
// =============================================================================
const SECTIONS = ['dashboard', 'budget', 'guests', 'seating', 'gifts', 'vendors', 'todos', 'schedule', 'settings'];

const Router = {
  current: 'dashboard',

  navigate(section) {
    if (!SECTIONS.includes(section)) return;
    this.current = section;

    SECTIONS.forEach(s => {
      const el = Utils.el(`section-${s}`);
      if (el) el.classList.toggle('hidden', s !== section);
    });

    Utils.qsa('.nav-item').forEach(el => {
      el.classList.toggle('active', el.dataset.section === section);
    });

    const titleEl = Utils.el('mobile-page-title');
    if (titleEl) {
      const activeNav = Utils.qs(`.nav-item[data-section="${section}"]`);
      titleEl.textContent = activeNav?.dataset.label || '';
    }

    Sidebar.closeOnMobile();
    this._render(section);
  },

  _render(section) {
    switch (section) {
      case 'settings': Settings.render(); break;
      case 'dashboard': if (typeof Dashboard !== 'undefined') Dashboard.render(); break;
      case 'budget':    if (typeof Budget !== 'undefined') Budget.render(); break;
      case 'guests':    if (typeof Guests !== 'undefined') Guests.render(); break;
      case 'seating':   if (typeof Seating !== 'undefined') Seating.render(); break;
      case 'gifts':     if (typeof Gifts !== 'undefined') Gifts.render(); break;
      case 'vendors':   if (typeof Vendors !== 'undefined') Vendors.render(); break;
      case 'todos':     if (typeof Todos !== 'undefined') Todos.render(); break;
      case 'schedule':  if (typeof Schedule !== 'undefined') Schedule.render(); break;
    }
  },
};

// =============================================================================
// SIDEBAR
// =============================================================================
const Sidebar = {
  isOpen: false,

  toggle() {
    this.isOpen = !this.isOpen;
    Utils.el('sidebar').classList.toggle('open', this.isOpen);
    Utils.el('sidebar-overlay').classList.toggle('open', this.isOpen);
  },

  closeOnMobile() {
    if (window.innerWidth <= 768) {
      this.isOpen = false;
      Utils.el('sidebar').classList.remove('open');
      Utils.el('sidebar-overlay').classList.remove('open');
    }
  },

  updateBrand() {
    const data = Store.get();
    const nameEl = Utils.el('sidebar-couple-name');
    const countEl = Utils.el('sidebar-countdown');
    if (!nameEl) return;

    if (data.settings.coupleName) {
      nameEl.textContent = data.settings.coupleName;
      nameEl.classList.remove('sidebar-couple-default');
    } else {
      nameEl.textContent = 'Your Wedding';
      nameEl.classList.add('sidebar-couple-default');
    }

    if (countEl && data.settings.weddingDate) {
      countEl.textContent = Utils.countdownText(data.settings.weddingDate) || '';
      countEl.classList.remove('hidden');
    } else if (countEl) {
      countEl.classList.add('hidden');
    }
  },

  init() {
    Utils.el('hamburger-btn')?.addEventListener('click', () => this.toggle());
    Utils.el('sidebar-overlay')?.addEventListener('click', () => {
      this.isOpen = false;
      Utils.el('sidebar').classList.remove('open');
      Utils.el('sidebar-overlay').classList.remove('open');
    });

    Utils.qsa('.nav-item').forEach(item => {
      item.addEventListener('click', () => Router.navigate(item.dataset.section));
    });

    this.updateBrand();
  },
};

// =============================================================================
// BACKUP NAG
// =============================================================================
const BackupNag = {
  NAG_DAYS: 7,

  check() {
    const data = Store.get();
    const firstUsed = new Date(data.meta.firstUsedAt);
    const lastExported = data.meta.lastExportedAt ? new Date(data.meta.lastExportedAt) : null;
    const now = new Date();
    const daysSinceFirst = (now - firstUsed) / 86400000;

    if (daysSinceFirst < this.NAG_DAYS) return;

    const daysSinceExport = lastExported ? (now - lastExported) / 86400000 : Infinity;
    if (daysSinceExport < this.NAG_DAYS) return;

    Utils.el('backup-nag')?.classList.remove('hidden');
  },

  dismiss() {
    Utils.el('backup-nag')?.classList.add('hidden');
  },
};

// =============================================================================
// BACKUP — EXPORT / IMPORT
// =============================================================================
const Backup = {
  export() {
    const data = Store.get();
    const exportPayload = {
      _info: {
        app: 'Wedding Planner',
        version: '1.0',
        exportedAt: Utils.nowISO(),
        wedding: data.settings.coupleName || 'My Wedding',
        weddingDate: data.settings.weddingDate || '',
      },
      data,
    };

    const json = JSON.stringify(exportPayload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const couple = (data.settings.coupleName || 'wedding')
      .replace(/[^a-zA-Z0-9\s&]/g, '')
      .replace(/\s+/g, '-')
      .replace(/&/g, 'and')
      .toLowerCase();
    const date = Utils.todayISO();
    const filename = `${couple}-backup-${date}.json`;

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);

    Store.update(d => { d.meta.lastExportedAt = Utils.nowISO(); });
    BackupNag.dismiss();
    Settings.render();
  },

  import(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const parsed = JSON.parse(e.target.result);
        const importedData = parsed.data || parsed;

        if (!importedData.meta || !importedData.settings) {
          Modal.alert('Invalid Backup', 'This file doesn\'t look like a Wedding Planner backup. Please select a valid .json backup file.', 'alert-triangle');
          return;
        }

        const weddingName = parsed._info?.wedding || importedData.settings?.coupleName || 'your backup';
        const exportedAt = parsed._info?.exportedAt
          ? Utils.formatDate(parsed._info.exportedAt.slice(0, 10))
          : 'unknown date';

        Modal.confirm({
          title: 'Import Backup?',
          message: `This will replace all your current data with the backup for "${weddingName}" (saved ${exportedAt}). This cannot be undone.`,
          confirmLabel: 'Import',
          confirmClass: 'btn-primary',
          icon: 'upload',
          onConfirm: () => {
            importedData.meta.lastModified = Utils.nowISO();
            Store.save(importedData);
            App.relaunch();
          },
        });
      } catch {
        Modal.alert('Read Error', 'Could not read this file. Make sure it\'s a valid Wedding Planner backup (.json).', 'alert-triangle');
      }
    };
    reader.readAsText(file);
  },
};

// =============================================================================
// SETTINGS
// =============================================================================
const Settings = {
  render() {
    const data = Store.get();
    const s = data.settings;
    const currency = CURRENCIES[s.currency] || CURRENCIES.USD;
    const exported = data.meta.lastExportedAt;

    const exportedText = exported
      ? `Last exported ${Utils.formatDate(exported.slice(0, 10))}`
      : 'Never exported — consider doing a backup soon.';
    const exportedClass = exported ? 'recent' : '';

    const mealChipsHtml = (s.mealChoices || []).map((m, i) => `
      <div class="chip" data-index="${i}">
        <span>${Utils.escapeHtml(m)}</span>
        <button class="chip-remove btn-remove-meal" data-index="${i}" aria-label="Remove ${Utils.escapeHtml(m)}">
          <i data-lucide="x"></i>
        </button>
      </div>`).join('');

    Utils.el('section-settings').innerHTML = `
      <div class="page-header">
        <h1 class="page-title font-display">Settings</h1>
        <p class="page-subtitle">Personalize your wedding planner</p>
      </div>

      <div class="settings-section">
        <div class="settings-card">
          <div class="settings-card-title">Your Wedding</div>
          <div class="settings-card-hint">This name appears throughout the app and on your backup files.</div>
          <div class="settings-grid-2">
            <div class="form-group">
              <label for="s-couple-name">Couple's Names</label>
              <input type="text" id="s-couple-name" value="${Utils.escapeHtml(s.coupleName)}" placeholder="e.g. Sarah &amp; James" maxlength="60">
            </div>
            <div class="form-group">
              <label for="s-wedding-date">Wedding Date</label>
              <input type="date" id="s-wedding-date" value="${Utils.escapeHtml(s.weddingDate)}">
            </div>
          </div>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-card">
          <div class="settings-card-title">Budget &amp; Currency</div>
          <div class="settings-card-hint">Set your total wedding budget. Currency only changes the symbol — amounts are not converted.</div>
          <div class="settings-grid-2">
            <div class="form-group">
              <label for="s-total-budget">Total Budget</label>
              <div class="input-prefix-wrap">
                <span class="input-prefix" id="s-currency-prefix">${Utils.escapeHtml(currency.symbol)}</span>
                <input type="number" id="s-total-budget" value="${s.totalBudget || ''}" min="0" step="500" placeholder="25000">
              </div>
            </div>
            <div class="form-group">
              <label for="s-currency">Currency</label>
              <select id="s-currency">
                ${Object.entries(CURRENCIES).map(([code, { symbol, name }]) =>
                  `<option value="${code}" ${s.currency === code ? 'selected' : ''}>${code} — ${name} (${symbol})</option>`
                ).join('')}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-card">
          <div class="settings-card-title">Meal Choices</div>
          <div class="settings-card-hint">These options appear in your guest list when collecting meal preferences.</div>
          <div class="meal-chips" id="meal-chips-list">
            ${mealChipsHtml || '<span style="color:var(--text-muted);font-size:0.85rem">No meal choices yet</span>'}
          </div>
          <div class="meal-add-row">
            <input type="text" id="new-meal-input" placeholder="Add a meal option…" maxlength="40">
            <button class="btn btn-secondary btn-sm" id="btn-add-meal">Add</button>
          </div>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-card">
          <div class="settings-card-title">Backup &amp; Restore</div>
          <div class="settings-card-hint">Export your data regularly. Your data lives only in this browser — a backup is your safety net.</div>
          <div class="backup-actions">
            <button class="btn btn-primary" id="btn-export-backup">
              <i data-lucide="download"></i>
              Export Backup
            </button>
            <button class="btn btn-secondary" id="btn-import-backup">
              <i data-lucide="upload"></i>
              Import Backup
            </button>
          </div>
          <p class="backup-status ${exportedClass}">${Utils.escapeHtml(exportedText)}</p>
          <input type="file" id="import-file-input" accept=".json" class="hidden" aria-hidden="true">
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-card">
          <div class="settings-card-title">Sample Data</div>
          <div class="settings-card-hint">Load the app with realistic sample data to see how everything works — guests, budget, vendors, gifts, and a full schedule. This will overwrite your current data.</div>
          <button class="btn btn-secondary" id="btn-load-sample-settings">
            <i data-lucide="sparkles"></i>
            Load Sample Data
          </button>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-card settings-danger-card">
          <div class="settings-card-title">Danger Zone</div>
          <div class="settings-card-hint">Permanently deletes all your wedding data and resets the app. This cannot be undone.</div>
          <button class="btn btn-danger" id="btn-reset-data">
            <i data-lucide="trash-2"></i>
            Reset All Data
          </button>
        </div>
      </div>`;

    lucide.createIcons({ el: Utils.el('section-settings') });
    this._bindEvents();
  },

  _bindEvents() {
    const autoSaveField = (id, storePath) => {
      const el = Utils.el(id);
      if (!el) return;
      el.addEventListener('input', Utils.debounce(() => {
        Store.update(d => {
          const keys = storePath.split('.');
          let obj = d;
          for (let i = 0; i < keys.length - 1; i++) obj = obj[keys[i]];
          obj[keys[keys.length - 1]] = el.type === 'number' ? (parseFloat(el.value) || 0) : el.value;
        });
        if (id === 's-couple-name' || id === 's-wedding-date') Sidebar.updateBrand();
      }, 300));
    };

    autoSaveField('s-couple-name',    'settings.coupleName');
    autoSaveField('s-wedding-date',   'settings.weddingDate');
    autoSaveField('s-total-budget',   'settings.totalBudget');

    Utils.el('s-currency')?.addEventListener('change', e => {
      Store.update(d => { d.settings.currency = e.target.value; });
      const prefix = CURRENCIES[e.target.value]?.symbol || '$';
      Utils.el('s-currency-prefix').textContent = prefix;
    });

    Utils.el('btn-add-meal')?.addEventListener('click', () => this._addMeal());
    Utils.el('new-meal-input')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') this._addMeal();
    });

    Utils.el('meal-chips-list')?.addEventListener('click', e => {
      const btn = e.target.closest('.btn-remove-meal');
      if (!btn) return;
      const idx = parseInt(btn.dataset.index);
      Store.update(d => { d.settings.mealChoices.splice(idx, 1); });
      this.render();
    });

    Utils.el('btn-export-backup')?.addEventListener('click', () => Backup.export());

    Utils.el('btn-import-backup')?.addEventListener('click', () => {
      Utils.el('import-file-input')?.click();
    });

    Utils.el('import-file-input')?.addEventListener('change', e => {
      Backup.import(e.target.files[0]);
      e.target.value = '';
    });

    Utils.el('btn-load-sample-settings')?.addEventListener('click', () => {
      Modal.confirm({
        title: 'Load Sample Data?',
        message: 'This will replace all your current data with sample data. Export a backup first if you want to keep your current data.',
        confirmLabel: 'Load Sample Data',
        confirmClass: 'btn-primary',
        icon: 'sparkles',
        onConfirm: () => {
          Store.update(d => SampleData.apply(d));
          Sidebar.updateBrand();
          Router.navigate('dashboard');
          Settings.render();
        },
      });
    });

    Utils.el('btn-reset-data')?.addEventListener('click', () => {
      Modal.confirm({
        title: 'Reset All Data?',
        message: 'This will permanently delete all your guests, budget, vendors, tasks, and every other piece of data. Export a backup first if you want to keep anything.',
        confirmLabel: 'Reset Everything',
        confirmClass: 'btn-danger',
        requireType: 'RESET',
        onConfirm: () => {
          localStorage.removeItem(Store.KEY);
          location.reload();
        },
      });
    });
  },

  _addMeal() {
    const input = Utils.el('new-meal-input');
    const val = input?.value.trim();
    if (!val) return;
    Store.update(d => {
      if (!d.settings.mealChoices.includes(val)) {
        d.settings.mealChoices.push(val);
      }
    });
    input.value = '';
    this.render();
  },
};

// =============================================================================
// ONBOARDING
// =============================================================================
const Onboarding = {
  show() {
    const el = Utils.el('onboarding');
    el?.classList.remove('hidden');
    this._bindEvents();
  },

  hide() {
    Utils.el('onboarding')?.classList.add('hidden');
  },

  _bindEvents() {
    Utils.el('onboarding-form')?.addEventListener('submit', e => {
      e.preventDefault();
      this._submit(false);
    });

    Utils.el('btn-load-sample')?.addEventListener('click', () => {
      this._submit(true);
    });
  },

  _submit(loadSample) {
    const coupleName  = Utils.el('ob-couple-name')?.value.trim() || '';
    const weddingDate = Utils.el('ob-wedding-date')?.value || '';
    const budget      = parseFloat(Utils.el('ob-budget')?.value) || 0;
    const currency    = Utils.el('ob-currency')?.value || 'USD';

    const data = Store.getDefault();
    data.settings.coupleName  = coupleName;
    data.settings.weddingDate = weddingDate;
    data.settings.totalBudget = budget;
    data.settings.currency    = currency;

    if (loadSample) {
      SampleData.apply(data);
    }

    Store.save(data);
    this.hide();
    App.launch();
  },
};

// =============================================================================
// SAMPLE DATA
// =============================================================================
const SampleData = {
  _catId(name) { return `cat_sample_${name.replace(/\W+/g,'').toLowerCase()}`; },

  apply(data) {
    data.settings.coupleName  = data.settings.coupleName  || 'Emma & Oliver';
    data.settings.totalBudget = data.settings.totalBudget || 28000;
    data.settings.weddingDate = data.settings.weddingDate || (() => {
      const d = new Date();
      d.setMonth(d.getMonth() + 14);
      return d.toISOString().slice(0, 10);
    })();

    if (data.budget.categories.length === 0) this._applyBudget(data);
    if (data.guests.length === 0)            this._applyGuests(data);
    if (data.tables.length === 0)            this._applyTables(data);
    if (data.vendors.length === 0)           this._applyVendors(data);
    if (data.gifts.length === 0)             this._applyGifts(data);
    if (data.schedule.length === 0) {
      data.schedule = DEFAULT_SCHEDULE.map((e, i) => ({
        id: `sch_default_${i}`, ...e, createdAt: Utils.nowISO(),
      }));
    }
  },

  _applyGuests(data) {
    data.guests = [
      { id:'g_01', name:'Sarah Clarke',    email:'sarah@example.com', rsvp:'yes',      mealChoice:'Chicken',    dietaryNotes:'',               plusOne:true,  plusOneName:'Tom Clarke',  side:'bride', tableId:'tbl_2' },
      { id:'g_02', name:'James Chen',      email:'james@example.com', rsvp:'yes',      mealChoice:'Fish',       dietaryNotes:'',               plusOne:false, plusOneName:'',            side:'groom', tableId:'tbl_2' },
      { id:'g_03', name:'Olivia Thompson', email:'',                  rsvp:'pending',  mealChoice:'',           dietaryNotes:'',               plusOne:false, plusOneName:'',            side:'bride', tableId:null    },
      { id:'g_04', name:'Michael Davis',   email:'',                  rsvp:'not_sent', mealChoice:'',           dietaryNotes:'',               plusOne:false, plusOneName:'',            side:'groom', tableId:null    },
      { id:'g_05', name:'Emily Patel',     email:'emily@example.com', rsvp:'yes',      mealChoice:'Vegetarian', dietaryNotes:'Gluten-free',    plusOne:true,  plusOneName:'Raj Patel',   side:'both',  tableId:'tbl_1' },
    ];
  },

  _applyTables(data) {
    data.tables = [
      { id:'tbl_sweet', name:'Sweetheart Table', capacity:2 },
      { id:'tbl_1',     name:'Table 1',          capacity:8 },
      { id:'tbl_2',     name:'Table 2',          capacity:8 },
      { id:'tbl_3',     name:'Table 3',          capacity:8 },
      { id:'tbl_4',     name:'Table 4',          capacity:8 },
      { id:'tbl_5',     name:'Table 5',          capacity:8 },
      { id:'tbl_6',     name:'Table 6',          capacity:8 },
      { id:'tbl_7',     name:'Table 7',          capacity:8 },
    ];
  },

  _applyVendors(data) {
    const future = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0,10); };
    const past   = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0,10); };
    data.vendors = [
      { id:'v_01', name:'Riverside Manor',      category:'Venue',                status:'booked',   contact:'Helen Marsh',   email:'events@riversidemanor.com', phone:'+1 555-100-1001', website:'www.riversidemanor.com', totalCost:8000,  depositPaid:2000, balanceDueDate:future(90),  contractDate:past(60),  notes:'Grand ballroom, capacity 120. Set-up from 10am.',     createdAt:Utils.nowISO() },
      { id:'v_02', name:'Bloom & Birch Catering',category:'Catering',            status:'contract', contact:'Marco Rossi',   email:'marco@bloombirch.com',      phone:'+1 555-100-1002', website:'',                      totalCost:6500,  depositPaid:1500, balanceDueDate:future(60),  contractDate:past(45),  notes:'Plated 3-course dinner. Menu tasting booked.',         createdAt:Utils.nowISO() },
      { id:'v_03', name:'Golden Hour Studios',  category:'Photography',          status:'booked',   contact:'Anya Kim',      email:'anya@goldenhour.co',        phone:'+1 555-100-1003', website:'www.goldenhour.co',      totalCost:3000,  depositPaid:750,  balanceDueDate:future(75),  contractDate:past(48),  notes:'8-hour coverage, 2 photographers, online gallery.',   createdAt:Utils.nowISO() },
      { id:'v_04', name:'DJ Max & Co.',         category:'Music & Entertainment',status:'booked',   contact:'Max Turner',    email:'max@djmaxco.com',           phone:'+1 555-100-1004', website:'',                      totalCost:1200,  depositPaid:300,  balanceDueDate:future(80),  contractDate:past(21),  notes:'5-hour reception set. Equipment included.',           createdAt:Utils.nowISO() },
      { id:'v_05', name:'Petal & Vine Florals', category:'Flowers & Decor',      status:'inquiry',  contact:'Sophie Grant',  email:'sophie@petalvine.com',      phone:'+1 555-100-1005', website:'',                      totalCost:1400,  depositPaid:0,    balanceDueDate:null,        contractDate:null,      notes:'Awaiting quote for ceremony arch + 8 centrepieces.',  createdAt:Utils.nowISO() },
      { id:'v_06', name:'Sweet Layers Bakery',  category:'Wedding Cake',         status:'pending',  contact:'',              email:'info@sweetlayers.com',      phone:'',                website:'',                      totalCost:500,   depositPaid:0,    balanceDueDate:null,        contractDate:null,      notes:'Shortlisted — tasting session to be scheduled.',     createdAt:Utils.nowISO() },
    ];
  },

  _applyGifts(data) {
    const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0,10); };
    data.gifts = [
      { id:'gift_01', description:'KitchenAid Stand Mixer',    linkedGuestId:'g_01', giverName:'Sarah & Tom Clarke',  amount:350, receivedDate:ago(10), thankYouSent:true,  notes:'In rose gold — love it!',    createdAt:Utils.nowISO() },
      { id:'gift_02', description:'Cash gift',                 linkedGuestId:'g_02', giverName:'James Chen',          amount:200, receivedDate:ago(8),  thankYouSent:true,  notes:'',                           createdAt:Utils.nowISO() },
      { id:'gift_03', description:'Crystal champagne flutes (set of 6)', linkedGuestId:'g_05', giverName:'Emily & Raj Patel', amount:120, receivedDate:ago(5), thankYouSent:false, notes:'Beautiful engraving', createdAt:Utils.nowISO() },
      { id:'gift_04', description:'Dinner for two voucher',    linkedGuestId:null,   giverName:'Aunt Carol',          amount:100, receivedDate:ago(3),  thankYouSent:false, notes:'Restaurant TBD',             createdAt:Utils.nowISO() },
      { id:'gift_05', description:'Personalised photo album',  linkedGuestId:null,   giverName:'The Wilson Family',   amount:80,  receivedDate:ago(2),  thankYouSent:false, notes:'',                           createdAt:Utils.nowISO() },
    ];
  },

  _applyBudget(data) {
    const cats = [
      { name: 'Venue',                 planned: 8000 },
      { name: 'Catering',              planned: 6500 },
      { name: 'Photography',           planned: 3000 },
      { name: 'Attire',                planned: 2500 },
      { name: 'Flowers & Florals',     planned: 1400 },
      { name: 'Music & Entertainment', planned: 1200 },
      { name: 'Stationery',            planned: 400  },
      { name: 'Rings',                 planned: 1500 },
      { name: 'Transportation',        planned: 500  },
      { name: 'Decor',                 planned: 800  },
      { name: 'Hair & Beauty',         planned: 600  },
      { name: 'Cake & Desserts',       planned: 500  },
      { name: 'Officiant',             planned: 400  },
      { name: 'Favors & Gifts',        planned: 300  },
      { name: 'Miscellaneous',         planned: 300  },
    ];
    data.budget.categories = cats.map((c, i) => ({ id: this._catId(c.name), name: c.name, planned: c.planned, order: i }));

    const id = this._catId.bind(this);
    const today = new Date();
    const ago = n => { const d = new Date(today); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
    data.budget.expenses = [
      { id: 'exp_s1', categoryId: id('Venue'),                description: 'Venue booking deposit',     amount: 2000, date: ago(62), paid: true  },
      { id: 'exp_s2', categoryId: id('Photography'),          description: 'Photographer deposit',       amount: 750,  date: ago(48), paid: true  },
      { id: 'exp_s3', categoryId: id('Attire'),               description: 'Wedding dress',              amount: 1800, date: ago(30), paid: true  },
      { id: 'exp_s4', categoryId: id('MusicEntertainment'),   description: 'DJ deposit',                 amount: 300,  date: ago(21), paid: true  },
      { id: 'exp_s5', categoryId: id('Rings'),                description: "Engagement ring (bride's)",  amount: 800,  date: ago(90), paid: true  },
      { id: 'exp_s6', categoryId: id('CakeDesserts'),         description: 'Tasting & booking fee',     amount: 200,  date: ago(14), paid: true  },
    ];
  },
};

// =============================================================================
// CHART COLORS
// =============================================================================
const CHART_COLORS = [
  '#D88C9A','#E8A878','#A8C4A0','#8BB8D4','#D4A8C4',
  '#C8B878','#A8D4C8','#D4B8A8','#B8A8D4','#D4C8A8',
  '#A8C8D4','#D4A8A8','#B8D4A8','#C4B0D4','#D4D0A8',
];

// =============================================================================
// DASHBOARD
// =============================================================================
const Dashboard = {
  render() {
    const data = Store.get();
    const { settings, budget, guests, todos, vendors, gifts, schedule } = data;
    const cur = settings.currency;
    const days = Utils.daysUntil(settings.weddingDate);

    const totalBudget = settings.totalBudget || 0;
    const totalSpent  = budget.expenses.reduce((s, e) => s + e.amount, 0);
    const budgetPct   = totalBudget > 0 ? Math.min(Math.round(totalSpent / totalBudget * 100), 100) : 0;

    const confirmed     = guests.filter(g => g.rsvp === 'yes');
    const plusOnes      = confirmed.filter(g => g.plusOne).length;
    const totalExpected = confirmed.length + plusOnes;

    const totalTodos   = todos.length;
    const doneTodos    = todos.filter(t => t.done).length;

    // Phase → months before wedding for deriving a deadline when no dueDate is set
    const PHASE_OFFSETS = { '12m':365, '9m':274, '6m':183, '4m':122, '2m':61, '1m':30, '2w':14, '1w':7, 'week':7, 'day':0 };
    const phaseDue = (phase) => {
      if (!settings.weddingDate || PHASE_OFFSETS[phase] === undefined) return null;
      const d = new Date(settings.weddingDate);
      d.setDate(d.getDate() - PHASE_OFFSETS[phase]);
      return d.toISOString().slice(0, 10);
    };

    const overdueTodos = todos.filter(t => {
      if (t.done) return false;
      const due = t.dueDate || phaseDue(t.phase);
      return due && Utils.daysUntil(due) < 0;
    }).length;

    const upcomingTodos = todos
      .filter(t => !t.done && (t.dueDate || phaseDue(t.phase)))
      .map(t => ({ ...t, _due: t.dueDate || phaseDue(t.phase) }))
      .sort((a, b) => a._due.localeCompare(b._due))
      .slice(0, 3);

    const upcomingPayments = vendors
      .filter(v => {
        const bal = (v.totalCost || 0) - (v.depositPaid || 0);
        return bal > 0 && v.balanceDueDate && v.status !== 'paid';
      })
      .sort((a, b) => a.balanceDueDate.localeCompare(b.balanceDueDate)).slice(0, 3);

    const scheduleEntries = (schedule || []).slice().sort((a, b) => a.time.localeCompare(b.time)).slice(0, 6);

    const guestSub = totalExpected > 0
      ? `${confirmed.length} confirmed + ${plusOnes} plus-one${plusOnes !== 1 ? 's' : ''}`
      : guests.length > 0 ? `${guests.length} invited, RSVPs pending` : 'No guests added yet';

    const taskSub = overdueTodos > 0
      ? `${overdueTodos} overdue`
      : totalTodos > 0 ? `${totalTodos - doneTodos} remaining` : 'No tasks yet';

    const tySent    = gifts.filter(g => g.thankYouSent).length;
    const tyPending = gifts.length - tySent;
    const giftSub   = gifts.length > 0
      ? (tyPending > 0 ? `${tyPending} thank-you${tyPending !== 1 ? 's' : ''} pending` : 'All thank-yous sent!')
      : 'No gifts logged yet';

    const el = Utils.el('section-dashboard');
    el.innerHTML = `
      <div class="page-header">
        <h1 class="page-title font-display">${Utils.escapeHtml(settings.coupleName || 'Your Wedding')}</h1>
      </div>

      ${this._heroHtml(days, settings)}

      <div class="dash-stats-grid">
        ${this._statCard('Budget Spent', Utils.formatCurrency(totalSpent, cur),
          `of ${Utils.formatCurrency(totalBudget, cur)} planned`, 'wallet', 'rose',
          `<div class="dash-stat-bar"><div class="progress-track" style="height:6px"><div class="progress-fill ${budgetPct>=100?'over':budgetPct>=90?'warn':''}" style="width:${budgetPct}%"></div></div></div>`,
          'budget')}
        ${this._statCard('Expected Guests', totalExpected || (guests.length ? guests.length : '—'), guestSub, 'users', 'green', '', 'guests')}
        ${this._statCard('Tasks Done', totalTodos > 0 ? `${doneTodos} / ${totalTodos}` : '—', taskSub, 'check-square', 'blue', '', 'todos')}
        ${this._statCard('Gifts Received', gifts.length || '—', giftSub, 'gift', 'rose', '', 'gifts')}
      </div>

      <div class="dash-upcoming-grid">
        <div class="dash-upcoming-card">
          <div class="dash-upcoming-header">
            <button class="dash-stat-nav" data-nav="todos">Upcoming Tasks →</button>
            <i data-lucide="check-square"></i>
          </div>
          ${upcomingTodos.length === 0
            ? `<div class="dash-upcoming-empty">No tasks yet. Add tasks in the To-Dos section.</div>`
            : upcomingTodos.map(t => {
                const d = Utils.daysUntil(t._due);
                const meta = d < 0 ? 'Overdue' : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `${d} days`;
                const style = d < 0 ? 'color:#B93C2E;font-weight:600' : d <= 3 ? 'color:#976A10;font-weight:600' : '';
                return `<div class="dash-upcoming-item">
                  <button class="dash-todo-check" data-todo-id="${t.id}" aria-label="Mark done" title="Mark as done">
                    <i data-lucide="circle" style="width:13px;height:13px"></i>
                  </button>
                  <span class="dash-upcoming-title">${Utils.escapeHtml(t.text)}</span>
                  <span class="dash-upcoming-meta" style="${style}">${meta}</span>
                </div>`;
              }).join('')}
        </div>
        <div class="dash-upcoming-card">
          <div class="dash-upcoming-header">
            <button class="dash-stat-nav" data-nav="vendors">Vendor Payments Due →</button>
            <i data-lucide="credit-card"></i>
          </div>
          ${upcomingPayments.length === 0
            ? `<div class="dash-upcoming-empty">No upcoming vendor payments. Add balance due dates in the Vendors section.</div>`
            : upcomingPayments.map(v => {
                const bal = (v.totalCost || 0) - (v.depositPaid || 0);
                const d = Utils.daysUntil(v.balanceDueDate);
                const meta = d < 0 ? 'Overdue' : d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : `Due in ${d} days`;
                const style = d < 0 ? 'color:#B93C2E;font-weight:600' : d <= 30 ? 'color:#976A10;font-weight:600' : '';
                return `<div class="dash-upcoming-item">
                  <i data-lucide="briefcase" style="width:13px;height:13px;color:var(--accent);flex-shrink:0"></i>
                  <span class="dash-upcoming-title">${Utils.escapeHtml(v.name || v.category)}</span>
                  <span class="dash-upcoming-amount">${Utils.formatCurrency(bal, cur)}</span>
                  <span class="dash-upcoming-meta" style="${style}">${meta}</span>
                </div>`;
              }).join('')}
        </div>
      </div>

      <div class="dash-upcoming-card" style="margin-top:16px">
        <div class="dash-upcoming-header">
          <button class="dash-stat-nav" data-nav="schedule">Day-of Schedule →</button>
          <i data-lucide="calendar-clock"></i>
        </div>
        ${scheduleEntries.length === 0
          ? `<div class="dash-upcoming-empty">No schedule entries yet. Build your wedding day run sheet in the Schedule section.</div>`
          : scheduleEntries.map(e => `
              <div class="dash-upcoming-item">
                <span class="dash-upcoming-meta" style="font-variant-numeric:tabular-nums;min-width:38px;flex-shrink:0">${Utils.escapeHtml(e.time)}</span>
                <span class="dash-upcoming-title">${Utils.escapeHtml(e.title)}</span>
                <span class="dash-upcoming-meta" style="text-align:right">${Utils.escapeHtml(e.who || '')}</span>
              </div>`).join('')}
        ${scheduleEntries.length < (schedule || []).length
          ? `<div style="padding-top:8px;font-size:0.75rem;color:var(--text-muted)">${(schedule || []).length - scheduleEntries.length} more entries in the Schedule section</div>`
          : ''}
      </div>`;

    lucide.createIcons({ el });
    el.querySelector('#btn-set-date')?.addEventListener('click', () => Router.navigate('settings'));
    el.querySelectorAll('[data-nav]').forEach(btn => {
      btn.addEventListener('click', () => Router.navigate(btn.dataset.nav));
    });
    el.querySelectorAll('[data-todo-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        Store.update(d => {
          const t = d.todos.find(x => x.id === btn.dataset.todoId);
          if (t) t.done = true;
        });
        this.render();
      });
    });
  },

  _heroHtml(days, s) {
    if (!s.weddingDate) return `
      <div class="dash-hero" style="margin-bottom:24px">
        <div class="dash-couple-name">${Utils.escapeHtml(s.coupleName || 'Welcome!')}</div>
        <div class="dash-countdown-number" style="font-size:2.5rem;color:var(--text-muted)">— —</div>
        <div class="dash-countdown-label" style="margin-bottom:12px">Add your wedding date to start the countdown</div>
        <button id="btn-set-date" class="dash-no-date-btn">
          <i data-lucide="calendar" style="width:14px;height:14px"></i> Set Wedding Date
        </button>
      </div>`;
    if (days < 0) return `
      <div class="dash-hero" style="margin-bottom:24px">
        <div class="dash-couple-name">${Utils.escapeHtml(s.coupleName)}</div>
        <div class="dash-countdown-number">🎉</div>
        <div class="dash-countdown-label">Congratulations — you're married!</div>
        <div class="dash-wedding-date">${Utils.formatDate(s.weddingDate)}</div>
      </div>`;
    if (days === 0) return `
      <div class="dash-hero" style="margin-bottom:24px">
        <div class="dash-couple-name">${Utils.escapeHtml(s.coupleName)}</div>
        <div class="dash-countdown-number">💍</div>
        <div class="dash-countdown-label">Today is your wedding day — enjoy every moment!</div>
      </div>`;
    return `
      <div class="dash-hero" style="margin-bottom:24px">
        <div class="dash-couple-name">${Utils.escapeHtml(s.coupleName)}</div>
        <div class="dash-countdown-number">${days}</div>
        <div class="dash-countdown-label">${days === 1 ? 'day to go' : 'days to go'}</div>
        <div class="dash-wedding-date">${Utils.formatDate(s.weddingDate)}</div>
      </div>`;
  },

  _statCard(label, value, sub, icon, color, extra = '', section = '') {
    const link = section
      ? `<button class="dash-stat-nav" data-nav="${section}">${Utils.escapeHtml(label)} →</button>`
      : `<span>${Utils.escapeHtml(label)}</span>`;
    return `
      <div class="dash-stat-card">
        <div class="dash-stat-header">
          <div class="dash-stat-label">${link}</div>
          <div class="dash-stat-icon dash-stat-icon-${color}"><i data-lucide="${icon}"></i></div>
        </div>
        <div class="dash-stat-value">${Utils.escapeHtml(String(value))}</div>
        <div class="dash-stat-sub">${Utils.escapeHtml(String(sub))}</div>
        ${extra}
      </div>`;
  },
};

// =============================================================================
// BUDGET
// =============================================================================
const Budget = {
  _expanded:      new Set(),
  _chartInst:     null,
  _addingCat:     false,
  _addingExpFor:  null,
  _editingExp:    null,
  _listenersBound: false,

  render() {
    const data = Store.get();
    const { categories, expenses } = data.budget;
    const cur         = data.settings.currency;
    const totalBudget = data.settings.totalBudget || 0;
    const totalSpent  = expenses.reduce((s, e) => s + e.amount, 0);
    const remaining   = totalBudget - totalSpent;
    const pct         = totalBudget > 0 ? Math.min(Math.round(totalSpent / totalBudget * 100), 999) : 0;
    const pctCapped   = Math.min(pct, 100);
    const fillClass   = pct >= 100 ? 'over' : pct >= 90 ? 'warn' : '';
    const overMsg     = totalSpent > totalBudget
      ? `<div class="budget-over-msg">You're ${Utils.formatCurrency(totalSpent - totalBudget, cur)} over your planned budget — consider adjusting a category or two.</div>` : '';

    const el = Utils.el('section-budget');
    el.innerHTML = `
      <div class="page-header">
        <h1 class="page-title font-display">Budget</h1>
        <p class="page-subtitle">Track every dollar — planned vs. actual across all categories</p>
      </div>
      <div class="card budget-summary-bar">
        <div class="budget-summary-stats">
          <div class="budget-summary-stat">
            <div class="budget-summary-value">${Utils.formatCurrency(totalBudget, cur)}</div>
            <div class="budget-summary-label">Total Budget</div>
          </div>
          <div class="budget-summary-divider"></div>
          <div class="budget-summary-stat">
            <div class="budget-summary-value">${Utils.formatCurrency(totalSpent, cur)}</div>
            <div class="budget-summary-label">Spent So Far</div>
          </div>
          <div class="budget-summary-divider"></div>
          <div class="budget-summary-stat">
            <div class="budget-summary-value ${remaining < 0 ? 'over' : ''}">${Utils.formatCurrency(Math.abs(remaining), cur)}</div>
            <div class="budget-summary-label">${remaining < 0 ? 'Over Budget' : 'Remaining'}</div>
          </div>
        </div>
        <div class="budget-progress-wrap">
          <div class="progress-track" style="flex:1;height:10px">
            <div class="progress-fill ${fillClass}" style="width:${pctCapped}%"></div>
          </div>
          <span class="budget-pct-label">${pct}% spent</span>
        </div>
        ${overMsg}
      </div>
      <div class="budget-layout">
        <div class="budget-categories">
          ${categories.length === 0 ? this._emptyState() : categories.map((c,i) => this._catHtml(c, expenses, cur, i)).join('')}
          ${this._addCatHtml()}
        </div>
        <div class="budget-chart-col">${this._chartCardHtml(expenses)}</div>
      </div>`;

    if (this._chartInst) { this._chartInst.destroy(); this._chartInst = null; }
    this._initChart(categories, expenses, cur, totalSpent);
    lucide.createIcons({ el });
    this._bindEvents();
  },

  _emptyState() {
    return `<div class="card" style="text-align:center;padding:40px;border-style:dashed;box-shadow:none">
      <p style="color:var(--text-muted);font-size:0.875rem">No budget categories yet. Add your first one below.</p>
    </div>`;
  },

  _catHtml(cat, expenses, cur, colorIdx) {
    const catExp  = expenses.filter(e => e.categoryId === cat.id);
    const spent   = catExp.reduce((s, e) => s + e.amount, 0);
    const rem     = cat.planned - spent;
    const pct     = cat.planned > 0 ? Math.min(Math.round(spent / cat.planned * 100), 999) : 0;
    const fill    = pct >= 100 ? 'over' : pct >= 90 ? 'warn' : '';
    const exp     = this._expanded.has(cat.id);

    return `<div class="category-card" data-cat-id="${cat.id}">
      <div class="category-header" data-toggle="${cat.id}">
        <button class="category-chevron ${exp ? 'expanded' : ''}" data-toggle="${cat.id}" aria-expanded="${exp}">
          <i data-lucide="chevron-right"></i>
        </button>
        <span class="category-name">${Utils.escapeHtml(cat.name)}</span>
        <div class="category-amounts">
          <span class="category-spent">${Utils.formatCurrency(spent, cur)}</span>
          <span class="category-planned-amt" data-edit-planned="${cat.id}" title="Click to edit planned amount">
            &nbsp;of <span class="category-planned-val">${Utils.formatCurrency(cat.planned, cur)}</span>
          </span>
        </div>
        <div class="category-actions">
          <button class="btn btn-icon btn-ghost btn-edit-cat" data-cat-id="${cat.id}" aria-label="Rename" style="width:28px;height:28px">
            <i data-lucide="edit-2" style="width:13px;height:13px"></i>
          </button>
          <button class="btn btn-icon btn-ghost btn-delete-cat" data-cat-id="${cat.id}" aria-label="Delete" style="width:28px;height:28px">
            <i data-lucide="trash-2" style="width:13px;height:13px"></i>
          </button>
        </div>
      </div>
      <div class="category-progress-row">
        <div class="progress-track" style="flex:1">
          <div class="progress-fill ${fill}" style="width:${Math.min(pct,100)}%"></div>
        </div>
        <span class="category-pct ${fill}">${pct}%</span>
        <span class="category-remaining ${rem < 0 ? 'over' : ''}">${rem < 0 ? Utils.formatCurrency(Math.abs(rem), cur) + ' over' : Utils.formatCurrency(rem, cur) + ' left'}</span>
      </div>
      ${exp ? this._expensesHtml(cat.id, catExp, cur) : ''}
    </div>`;
  },

  _expensesHtml(catId, expenses, cur) {
    const showAddForm  = this._addingExpFor === catId;
    const rows = expenses.map(e => {
      if (this._editingExp === e.id) return this._editExpFormHtml(e, catId, cur);
      return `<div class="expense-row" data-exp-id="${e.id}">
        <button class="paid-toggle ${e.paid ? 'paid' : ''}" data-toggle-paid="${e.id}" aria-label="${e.paid ? 'Mark unpaid' : 'Mark paid'}">
          <i data-lucide="${e.paid ? 'check-circle-2' : 'circle'}" style="width:16px;height:16px"></i>
        </button>
        <span class="expense-desc">${Utils.escapeHtml(e.description || 'Untitled')}${e.paid ? ' <span class="expense-paid-label">[paid]</span>' : ''}</span>
        <span class="expense-date">${Utils.formatDate(e.date)}</span>
        <span class="expense-amount">${Utils.formatCurrency(e.amount, cur)}</span>
        <div class="expense-actions">
          <button class="btn btn-icon btn-ghost btn-edit-exp" data-exp-id="${e.id}" style="width:28px;height:28px" aria-label="Edit">
            <i data-lucide="edit-2" style="width:13px;height:13px"></i>
          </button>
          <button class="btn btn-icon btn-ghost btn-delete-exp" data-exp-id="${e.id}" style="width:28px;height:28px" aria-label="Delete">
            <i data-lucide="trash-2" style="width:13px;height:13px"></i>
          </button>
        </div>
      </div>`;
    }).join('');

    const emptyMsg = expenses.length === 0 && !showAddForm
      ? `<div class="expense-empty">No expenses logged yet — add your first one below.</div>` : '';

    const formOrBtn = showAddForm ? this._addExpFormHtml(catId) : `
      <button class="btn btn-ghost btn-sm btn-add-expense" data-cat-id="${catId}" style="margin-top:6px;font-size:0.8rem">
        <i data-lucide="plus" style="width:14px;height:14px"></i> Add expense
      </button>`;

    return `<div class="expense-list">${emptyMsg}${rows}${formOrBtn}</div>`;
  },

  _addExpFormHtml(catId) {
    return `<div class="expense-inline-form" data-exp-form="${catId}">
      <div class="expense-form-row">
        <div><label style="font-size:0.74rem;margin-bottom:3px;display:block">Description</label>
          <input type="text" id="exp-desc" placeholder="e.g. Venue deposit" maxlength="80"></div>
        <div><label style="font-size:0.74rem;margin-bottom:3px;display:block">Amount</label>
          <input type="number" id="exp-amount" placeholder="0" min="0" step="1"></div>
        <div><label style="font-size:0.74rem;margin-bottom:3px;display:block">Date</label>
          <input type="date" id="exp-date" value="${Utils.todayISO()}"></div>
      </div>
      <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px">
        <button class="btn btn-ghost btn-sm btn-cancel-exp" data-cat-id="${catId}">Cancel</button>
        <button class="btn btn-primary btn-sm btn-save-exp" data-cat-id="${catId}">Save</button>
      </div>
    </div>`;
  },

  _editExpFormHtml(e, catId, cur) {
    return `<div class="expense-inline-form" data-exp-edit="${e.id}">
      <div class="expense-form-row">
        <div><label style="font-size:0.74rem;margin-bottom:3px;display:block">Description</label>
          <input type="text" id="edit-exp-desc" value="${Utils.escapeHtml(e.description)}" maxlength="80"></div>
        <div><label style="font-size:0.74rem;margin-bottom:3px;display:block">Amount</label>
          <input type="number" id="edit-exp-amount" value="${e.amount}" min="0" step="1"></div>
        <div><label style="font-size:0.74rem;margin-bottom:3px;display:block">Date</label>
          <input type="date" id="edit-exp-date" value="${e.date || ''}"></div>
      </div>
      <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px">
        <button class="btn btn-ghost btn-sm btn-cancel-edit-exp" data-exp-id="${e.id}">Cancel</button>
        <button class="btn btn-primary btn-sm btn-update-exp" data-exp-id="${e.id}" data-cat-id="${catId}">Save</button>
      </div>
    </div>`;
  },

  _addCatHtml() {
    if (!this._addingCat) return `
      <div style="margin-top:4px">
        <button class="btn btn-secondary btn-sm" id="btn-show-add-cat">
          <i data-lucide="plus"></i> Add Category
        </button>
      </div>`;
    return `<div class="add-category-card">
      <div class="add-category-form">
        <div><label style="font-size:0.74rem;margin-bottom:3px;display:block">Category Name</label>
          <input type="text" id="new-cat-name" placeholder="e.g. Honeymoon" maxlength="50"></div>
        <div><label style="font-size:0.74rem;margin-bottom:3px;display:block">Planned Amount</label>
          <input type="number" id="new-cat-planned" placeholder="0" min="0" step="100"></div>
        <div style="display:flex;gap:8px;align-items:flex-end">
          <button class="btn btn-ghost btn-sm" id="btn-cancel-add-cat">Cancel</button>
          <button class="btn btn-primary btn-sm" id="btn-save-add-cat">Add</button>
        </div>
      </div>
    </div>`;
  },

  _chartCardHtml(expenses) {
    const hasData = expenses.length > 0;
    return `<div class="budget-chart-card">
      <div class="budget-chart-title">Spending by Category</div>
      ${hasData
        ? `<div class="chart-canvas-wrap">
             <canvas id="budget-chart" width="220" height="220"></canvas>
             <div class="chart-center-label">
               <div class="chart-center-value" id="chart-center-val"></div>
               <div class="chart-center-sub">spent</div>
             </div>
           </div>
           <div class="chart-legend" id="chart-legend"></div>`
        : `<div class="chart-empty">
             <i data-lucide="pie-chart"></i>
             <p>Add expenses to see your spending breakdown</p>
           </div>`}
    </div>`;
  },

  _initChart(categories, expenses, cur, totalSpent) {
    const canvas = Utils.el('budget-chart');
    if (!canvas || typeof Chart === 'undefined') return;
    const catData = categories.map((c, i) => ({
      name: c.name,
      spent: expenses.filter(e => e.categoryId === c.id).reduce((s, e) => s + e.amount, 0),
      color: CHART_COLORS[i % CHART_COLORS.length],
    })).filter(c => c.spent > 0);
    if (!catData.length) return;

    this._chartInst = new Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: catData.map(c => c.name),
        datasets: [{ data: catData.map(c => c.spent), backgroundColor: catData.map(c => c.color), borderWidth: 2, borderColor: '#FAF8F5', hoverBorderWidth: 3 }],
      },
      options: {
        cutout: '68%',
        animation: { duration: 500, easing: 'easeOutQuart' },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: ctx => ` ${Utils.formatCurrency(ctx.raw, cur)} — ${Math.round(ctx.raw / totalSpent * 100)}%` } },
        },
        onHover: (_, elements) => {
          const cv = Utils.el('chart-center-val');
          if (!cv) return;
          cv.textContent = elements.length ? Utils.formatCurrency(catData[elements[0].index].spent, cur) : Utils.formatCurrency(totalSpent, cur);
        },
      },
    });

    const cv = Utils.el('chart-center-val');
    if (cv) cv.textContent = Utils.formatCurrency(totalSpent, cur);
    const leg = Utils.el('chart-legend');
    if (leg) leg.innerHTML = catData.map(c => `
      <div class="chart-legend-item">
        <div class="chart-legend-dot" style="background:${c.color}"></div>
        <span class="chart-legend-name">${Utils.escapeHtml(c.name)}</span>
        <span class="chart-legend-amount">${Utils.formatCurrency(c.spent, cur)}</span>
      </div>`).join('');
  },

  _bindEvents() {
    const section = Utils.el('section-budget');
    if (!section || this._listenersBound) return;
    this._listenersBound = true;

    section.addEventListener('click', e => {
      // Toggle expand/collapse
      const toggle = e.target.closest('[data-toggle]');
      if (toggle && !e.target.closest('button:not(.category-chevron)') && !e.target.closest('[data-edit-planned]')) {
        const id = toggle.dataset.toggle;
        this._expanded.has(id) ? this._expanded.delete(id) : this._expanded.add(id);
        if (!this._expanded.has(id)) this._addingExpFor = null;
        this.render(); return;
      }

      // Inline-edit planned amount
      const ep = e.target.closest('[data-edit-planned]');
      if (ep) {
        e.stopPropagation();
        const catId = ep.dataset.editPlanned;
        const cat = Store.get().budget.categories.find(c => c.id === catId);
        if (!cat) return;
        ep.innerHTML = `<input type="number" class="category-planned-input" value="${cat.planned}" min="0" step="100">`;
        const inp = ep.querySelector('input');
        inp.focus(); inp.select();
        const save = () => { Store.update(d => { const c = d.budget.categories.find(c=>c.id===catId); if(c) c.planned = parseFloat(inp.value)||0; }); this.render(); };
        inp.addEventListener('blur', save);
        inp.addEventListener('keydown', ev => { if(ev.key==='Enter') save(); if(ev.key==='Escape') this.render(); });
        return;
      }

      // Rename category
      const editCat = e.target.closest('.btn-edit-cat');
      if (editCat) {
        e.stopPropagation();
        const catId = editCat.dataset.catId;
        const cat = Store.get().budget.categories.find(c => c.id === catId);
        if (!cat) return;
        const nameEl = editCat.closest('.category-header').querySelector('.category-name');
        if (!nameEl) return;
        const orig = cat.name;
        nameEl.outerHTML = `<input type="text" class="category-name-input" value="${Utils.escapeHtml(orig)}" maxlength="50">`;
        const inp = Utils.qs('.category-name-input', section);
        inp.focus(); inp.select();
        const save = () => { Store.update(d => { const c=d.budget.categories.find(c=>c.id===catId); if(c) c.name=inp.value.trim()||orig; }); this.render(); };
        inp.addEventListener('blur', save);
        inp.addEventListener('keydown', ev => { if(ev.key==='Enter') save(); if(ev.key==='Escape') this.render(); });
        return;
      }

      // Delete category
      const delCat = e.target.closest('.btn-delete-cat');
      if (delCat) {
        e.stopPropagation();
        const catId = delCat.dataset.catId;
        const data = Store.get();
        const cat = data.budget.categories.find(c => c.id === catId);
        const n = data.budget.expenses.filter(e => e.categoryId === catId).length;
        Modal.confirm({
          title: `Delete "${cat?.name}"?`,
          message: n > 0 ? `This will also delete ${n} expense${n!==1?'s':''} in this category.` : 'This category will be removed from your budget.',
          confirmLabel: 'Delete Category',
          onConfirm: () => {
            Store.update(d => { d.budget.categories = d.budget.categories.filter(c=>c.id!==catId); d.budget.expenses = d.budget.expenses.filter(e=>e.categoryId!==catId); });
            this._expanded.delete(catId); this.render();
          },
        }); return;
      }

      // Toggle paid
      const tp = e.target.closest('[data-toggle-paid]');
      if (tp) { Store.update(d => { const ex=d.budget.expenses.find(e=>e.id===tp.dataset.togglePaid); if(ex) ex.paid=!ex.paid; }); this.render(); return; }

      // Show add expense form
      const addExp = e.target.closest('.btn-add-expense');
      if (addExp) { this._addingExpFor = addExp.dataset.catId; this.render(); Utils.el('exp-desc')?.focus(); return; }

      // Cancel add expense
      const cancelExp = e.target.closest('.btn-cancel-exp');
      if (cancelExp) { this._addingExpFor = null; this.render(); return; }

      // Save new expense
      const saveExp = e.target.closest('.btn-save-exp');
      if (saveExp) {
        const desc = Utils.el('exp-desc')?.value.trim() || '';
        const amt  = parseFloat(Utils.el('exp-amount')?.value) || 0;
        if (!desc && !amt) { Utils.el('exp-desc')?.focus(); return; }
        Store.update(d => d.budget.expenses.push({ id: Utils.generateId('exp'), categoryId: saveExp.dataset.catId, description: desc, amount: amt, date: Utils.el('exp-date')?.value || Utils.todayISO(), paid: false }));
        this._addingExpFor = null; this.render(); return;
      }

      // Edit expense
      const editExp = e.target.closest('.btn-edit-exp');
      if (editExp) { e.stopPropagation(); this._editingExp = editExp.dataset.expId; this._addingExpFor = null; this.render(); setTimeout(() => Utils.el('edit-exp-desc')?.focus(), 50); return; }

      // Cancel edit expense
      const cancelEditExp = e.target.closest('.btn-cancel-edit-exp');
      if (cancelEditExp) { this._editingExp = null; this.render(); return; }

      // Update expense
      const updateExp = e.target.closest('.btn-update-exp');
      if (updateExp) {
        const expId = updateExp.dataset.expId;
        Store.update(d => { const ex = d.budget.expenses.find(e=>e.id===expId); if(ex) { ex.description=Utils.el('edit-exp-desc')?.value.trim()||ex.description; ex.amount=parseFloat(Utils.el('edit-exp-amount')?.value)||0; ex.date=Utils.el('edit-exp-date')?.value||ex.date; } });
        this._editingExp = null; this.render(); return;
      }

      // Delete expense
      const delExp = e.target.closest('.btn-delete-exp');
      if (delExp) {
        e.stopPropagation();
        const data = Store.get();
        const ex = data.budget.expenses.find(e=>e.id===delExp.dataset.expId);
        Modal.confirm({
          title: 'Delete this expense?',
          message: `"${ex?.description||'This expense'}" (${Utils.formatCurrency(ex?.amount||0, data.settings.currency)}) will be removed.`,
          confirmLabel: 'Delete',
          onConfirm: () => { Store.update(d => { d.budget.expenses = d.budget.expenses.filter(e=>e.id!==delExp.dataset.expId); }); this.render(); },
        }); return;
      }

      // Show add category form
      if (e.target.closest('#btn-show-add-cat')) { this._addingCat = true; this.render(); setTimeout(() => Utils.el('new-cat-name')?.focus(), 50); return; }

      // Cancel add category
      if (e.target.closest('#btn-cancel-add-cat')) { this._addingCat = false; this.render(); return; }

      // Save new category
      if (e.target.closest('#btn-save-add-cat')) {
        const name = Utils.el('new-cat-name')?.value.trim();
        if (!name) { Utils.el('new-cat-name')?.focus(); return; }
        Store.update(d => d.budget.categories.push({ id: Utils.generateId('cat'), name, planned: parseFloat(Utils.el('new-cat-planned')?.value)||0, order: d.budget.categories.length }));
        this._addingCat = false; this.render(); return;
      }
    });

    section.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        if (e.target.id === 'new-cat-name' || e.target.id === 'new-cat-planned') { Utils.el('btn-save-add-cat')?.click(); return; }
        if (e.target.id === 'exp-desc' || e.target.id === 'exp-amount') { Utils.el(`[data-cat-id="${this._addingExpFor}"].btn-save-exp`)?.click(); return; }
      }
      if (e.key === 'Escape') {
        if (this._addingCat)   { this._addingCat   = false; this.render(); }
        if (this._addingExpFor){ this._addingExpFor = null;  this.render(); }
        if (this._editingExp)  { this._editingExp   = null;  this.render(); }
      }
    });
  },
};

// =============================================================================
// GUEST FORM (modal for add/edit)
// =============================================================================
const GuestForm = {
  show(guestId = null) {
    const data = Store.get();
    const g = guestId ? data.guests.find(g => g.id === guestId) : null;
    const mealChoices = data.settings.mealChoices || [];
    const tables      = data.tables || [];
    const isEdit      = !!g;

    const el = Utils.el('modal-container');
    el.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop">
        <div class="modal-box" style="max-width:560px;width:100%" role="dialog" aria-labelledby="gf-title">
          <div class="modal-title" id="gf-title">${isEdit ? 'Edit Guest' : 'Add Guest'}</div>
          <div class="guest-form-grid">
            <div class="form-group">
              <label for="gf-name">Full Name <span style="color:var(--accent)">*</span></label>
              <input type="text" id="gf-name" value="${Utils.escapeHtml(g?.name||'')}" placeholder="Emily Carter" maxlength="60" autocomplete="off">
            </div>
            <div class="form-group">
              <label for="gf-email">Email <span style="color:var(--text-muted);font-weight:400">(optional)</span></label>
              <input type="email" id="gf-email" value="${Utils.escapeHtml(g?.email||'')}" placeholder="emily@example.com" maxlength="80">
            </div>
            <div class="form-group">
              <label for="gf-rsvp">RSVP Status</label>
              <select id="gf-rsvp">
                <option value="not_sent" ${(!g||g.rsvp==='not_sent')?'selected':''}>Not Sent</option>
                <option value="pending"  ${g?.rsvp==='pending'?'selected':''}>Pending</option>
                <option value="yes"      ${g?.rsvp==='yes'?'selected':''}>Confirmed</option>
                <option value="no"       ${g?.rsvp==='no'?'selected':''}>Declined</option>
              </select>
            </div>
            <div class="form-group">
              <label for="gf-meal">Meal Choice</label>
              <select id="gf-meal">
                <option value="" ${!g?.mealChoice?'selected':''}>— Not selected —</option>
                ${mealChoices.map(m => `<option value="${Utils.escapeHtml(m)}" ${g?.mealChoice===m?'selected':''}>${Utils.escapeHtml(m)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label for="gf-side">Side</label>
              <select id="gf-side">
                <option value="bride" ${g?.side==='bride'?'selected':''}>Bride's side</option>
                <option value="groom" ${g?.side==='groom'?'selected':''}>Groom's side</option>
                <option value="both"  ${(!g||g.side==='both')?'selected':''}>Both / Mutual</option>
              </select>
            </div>
            <div class="form-group">
              <label for="gf-table">Table Assignment</label>
              <select id="gf-table">
                <option value="" ${!g?.tableId?'selected':''}>— Unassigned —</option>
                ${tables.map(t => `<option value="${t.id}" ${g?.tableId===t.id?'selected':''}>${Utils.escapeHtml(t.name)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group" style="grid-column:1/-1">
              <label for="gf-dietary">Dietary Notes <span style="color:var(--text-muted);font-weight:400">(optional)</span></label>
              <input type="text" id="gf-dietary" value="${Utils.escapeHtml(g?.dietaryNotes||'')}" placeholder="e.g. Nut allergy, Gluten-free, Kosher" maxlength="100">
            </div>
            <div class="form-group" style="grid-column:1/-1">
              <label class="exp-paid-label" style="gap:8px;margin-bottom:10px">
                <input type="checkbox" id="gf-plusone" ${g?.plusOne?'checked':''} style="width:16px;height:16px;accent-color:var(--accent)">
                <span style="font-size:0.875rem;font-weight:600;color:var(--text-heading)">Bringing a plus-one</span>
              </label>
              <div id="gf-plusone-wrap" ${!g?.plusOne?'style="display:none"':''}>
                <input type="text" id="gf-plusone-name" value="${Utils.escapeHtml(g?.plusOneName||'')}" placeholder="Plus-one's name (optional)" maxlength="60">
              </div>
            </div>
          </div>
          <div class="modal-actions" style="margin-top:24px">
            <button class="btn btn-secondary" id="gf-cancel">Cancel</button>
            <button class="btn btn-primary" id="gf-save">${isEdit ? 'Save Changes' : 'Add Guest'}</button>
          </div>
        </div>
      </div>`;

    lucide.createIcons({ el });
    setTimeout(() => Utils.el('gf-name')?.focus(), 50);

    Utils.el('gf-plusone')?.addEventListener('change', e => {
      const wrap = Utils.el('gf-plusone-wrap');
      if (wrap) wrap.style.display = e.target.checked ? '' : 'none';
      if (e.target.checked) setTimeout(() => Utils.el('gf-plusone-name')?.focus(), 50);
    });

    Utils.el('gf-cancel')?.addEventListener('click', () => Modal.close());
    Utils.el('modal-backdrop')?.addEventListener('click', e => { if (e.target === e.currentTarget) Modal.close(); });
    Utils.el('gf-save')?.addEventListener('click', () => this._save(guestId));
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') Modal.close();
      if (e.key === 'Enter' && e.target.tagName !== 'SELECT' && !e.target.closest('.modal-actions')) this._save(guestId);
    });
  },

  _save(guestId) {
    const name = Utils.el('gf-name')?.value.trim();
    if (!name) {
      Utils.el('gf-name')?.focus();
      Utils.el('gf-name')?.style.setProperty('border-color', 'var(--accent-dark)');
      return;
    }
    const tableVal = Utils.el('gf-table')?.value || null;
    const guest = {
      id:           guestId || Utils.generateId('guest'),
      name,
      email:        Utils.el('gf-email')?.value.trim()        || '',
      rsvp:         Utils.el('gf-rsvp')?.value                || 'not_sent',
      mealChoice:   Utils.el('gf-meal')?.value                || '',
      dietaryNotes: Utils.el('gf-dietary')?.value.trim()      || '',
      plusOne:      Utils.el('gf-plusone')?.checked            || false,
      plusOneName:  Utils.el('gf-plusone-name')?.value.trim() || '',
      side:         Utils.el('gf-side')?.value                || 'both',
      tableId:      tableVal,
    };
    Store.update(d => {
      if (guestId) { const i = d.guests.findIndex(g => g.id === guestId); if (i >= 0) d.guests[i] = guest; }
      else d.guests.push(guest);
    });
    Modal.close();
    Guests.render();
  },
};

// =============================================================================
// GUESTS
// =============================================================================
const Guests = {
  _search:         '',
  _filterRsvp:     'all',
  _filterSide:     'all',
  _listenersBound: false,
  _searchTimer:    null,

  render() {
    const data    = Store.get();
    const { guests, settings, tables } = data;
    const filtered  = this._filtered(guests);
    const confirmed = guests.filter(g => g.rsvp === 'yes');
    const plusOnes  = confirmed.filter(g => g.plusOne).length;
    const pending   = guests.filter(g => g.rsvp === 'pending');

    const el = Utils.el('section-guests');
    el.innerHTML = `
      <div class="page-header" style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:20px">
        <div>
          <h1 class="page-title font-display">Guest List</h1>
          <p class="page-subtitle">Manage RSVPs, meals, and table assignments</p>
        </div>
        <button class="btn btn-primary" id="btn-add-guest"><i data-lucide="user-plus"></i> Add Guest</button>
      </div>

      <div class="guests-summary-bar">
        ${[
          { label:'Invited',   val:guests.length,                                                      cls:''      },
          { label:'Confirmed', val:confirmed.length,                                                   cls:'green' },
          { label:'Declined',  val:guests.filter(g=>g.rsvp==='no').length,                            cls:'red'   },
          { label:'Pending',   val:guests.filter(g=>g.rsvp==='pending'||g.rsvp==='not_sent').length,  cls:'amber' },
          { label:'Plus-ones', val:plusOnes,                                                           cls:''      },
          { label:'Expected',  val:confirmed.length+plusOnes,                                          cls:'rose'  },
        ].map(s=>`<div class="guests-stat">
          <div class="guests-stat-val ${s.cls?'stat-'+s.cls:''}">${s.val}</div>
          <div class="guests-stat-label">${s.label}</div>
        </div>`).join('')}
      </div>

      <div class="guests-filters">
        <div class="search-wrap">
          <i data-lucide="search"></i>
          <input type="text" id="guest-search" value="${Utils.escapeHtml(this._search)}" placeholder="Search by name or email…">
        </div>
        <select id="filter-rsvp" style="width:auto">
          <option value="all"      ${this._filterRsvp==='all'?'selected':''}>All RSVPs</option>
          <option value="not_sent" ${this._filterRsvp==='not_sent'?'selected':''}>Not Sent</option>
          <option value="pending"  ${this._filterRsvp==='pending'?'selected':''}>Pending</option>
          <option value="yes"      ${this._filterRsvp==='yes'?'selected':''}>Confirmed</option>
          <option value="no"       ${this._filterRsvp==='no'?'selected':''}>Declined</option>
        </select>
        <select id="filter-side" style="width:auto">
          <option value="all"   ${this._filterSide==='all'?'selected':''}>All Sides</option>
          <option value="bride" ${this._filterSide==='bride'?'selected':''}>Bride's Side</option>
          <option value="groom" ${this._filterSide==='groom'?'selected':''}>Groom's Side</option>
          <option value="both"  ${this._filterSide==='both'?'selected':''}>Both / Mutual</option>
        </select>
        ${pending.length > 0 ? `
          <button class="btn btn-secondary btn-sm" id="btn-mark-no" style="margin-left:auto">
            <i data-lucide="x-circle"></i> Mark ${pending.length} pending as Declined
          </button>` : ''}
      </div>

      ${guests.length === 0
        ? `<div class="card" style="text-align:center;padding:48px;box-shadow:none;border-style:dashed">
             <i data-lucide="users" style="width:40px;height:40px;color:var(--accent-muted);display:block;margin:0 auto 12px"></i>
             <p style="color:var(--text-muted);font-size:0.875rem;margin-bottom:16px">No guests yet — add your first one to get started.</p>
             <button class="btn btn-primary" id="btn-add-guest-empty"><i data-lucide="user-plus"></i> Add First Guest</button>
           </div>`
        : `<div class="guests-list">
             <div class="guest-header-row">
               <div class="gc-name">Name</div>
               <div class="gc-rsvp">RSVP</div>
               <div class="gc-meal">Meal</div>
               <div class="gc-side">Side</div>
               <div class="gc-table-col">Table</div>
               <div class="gc-actions-header"></div>
             </div>
             ${filtered.length === 0
               ? `<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:0.875rem;background:var(--bg-card)">No guests match your filters.</div>`
               : filtered.map(g => this._rowHtml(g, tables)).join('')}
           </div>`}`;

    lucide.createIcons({ el });
    this._bindEvents();
  },

  _rowHtml(g, tables) {
    const table      = tables.find(t => t.id === g.tableId);
    const rsvpClass  = { not_sent:'not-sent', pending:'pending', yes:'yes', no:'no' }[g.rsvp] || 'not-sent';
    const sideLabel  = { bride:"Bride's", groom:"Groom's", both:'Both' }[g.side] || g.side;
    return `<div class="guest-row" data-guest-id="${g.id}">
      <div class="gc-name">
        <div class="gc-name-text">${Utils.escapeHtml(g.name)}</div>
        ${g.plusOne ? `<div class="gc-plus-one-text">+ ${Utils.escapeHtml(g.plusOneName||'plus-one')}</div>` : ''}
      </div>
      <div class="gc-rsvp"><span class="badge rsvp-${rsvpClass}">${Utils.escapeHtml(RSVP_LABELS[g.rsvp]||g.rsvp)}</span></div>
      <div class="gc-meal">${Utils.escapeHtml(g.mealChoice||'—')}</div>
      <div class="gc-side">${Utils.escapeHtml(sideLabel)}</div>
      <div class="gc-table-col">${Utils.escapeHtml(table?.name||'—')}</div>
      <div class="gc-actions">
        <button class="btn btn-icon btn-ghost btn-edit-guest" data-id="${g.id}" aria-label="Edit" style="width:30px;height:30px">
          <i data-lucide="edit-2" style="width:14px;height:14px"></i>
        </button>
        <button class="btn btn-icon btn-ghost btn-delete-guest" data-id="${g.id}" aria-label="Delete" style="width:30px;height:30px">
          <i data-lucide="trash-2" style="width:14px;height:14px"></i>
        </button>
      </div>
    </div>`;
  },

  _filtered(guests) {
    const s = this._search.toLowerCase().trim();
    return guests.filter(g => {
      if (s && !g.name.toLowerCase().includes(s) && !(g.email||'').toLowerCase().includes(s)) return false;
      if (this._filterRsvp !== 'all' && g.rsvp !== this._filterRsvp) return false;
      if (this._filterSide !== 'all' && g.side !== this._filterSide) return false;
      return true;
    });
  },

  _bindEvents() {
    const el = Utils.el('section-guests');
    if (!el || this._listenersBound) return;
    this._listenersBound = true;

    el.addEventListener('click', e => {
      if (e.target.closest('#btn-add-guest') || e.target.closest('#btn-add-guest-empty')) { GuestForm.show(); return; }

      const editBtn = e.target.closest('.btn-edit-guest');
      if (editBtn) { GuestForm.show(editBtn.dataset.id); return; }

      const delBtn = e.target.closest('.btn-delete-guest');
      if (delBtn) {
        const g = Store.get().guests.find(g => g.id === delBtn.dataset.id);
        Modal.confirm({
          title: `Remove ${g?.name||'this guest'}?`,
          message: 'They will be removed from the guest list and any table assignment. Gift entries will be preserved.',
          confirmLabel: 'Remove Guest',
          onConfirm: () => { Store.update(d => { d.guests = d.guests.filter(g => g.id !== delBtn.dataset.id); }); this.render(); },
        }); return;
      }

      if (e.target.closest('#btn-mark-no')) {
        const n = Store.get().guests.filter(g => g.rsvp === 'pending').length;
        Modal.confirm({
          title: `Mark ${n} pending guest${n!==1?'s':''} as Declined?`,
          message: "Useful for cleanup near your RSVP deadline. You can still update guests individually afterward.",
          confirmLabel: 'Mark as Declined',
          confirmClass: 'btn-primary',
          icon: 'alert-circle',
          onConfirm: () => { Store.update(d => { d.guests.forEach(g => { if(g.rsvp==='pending') g.rsvp='no'; }); }); this.render(); },
        }); return;
      }
    });

    el.addEventListener('input', e => {
      if (e.target.id === 'guest-search') {
        this._search = e.target.value;
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => this.render(), 220);
      }
    });

    el.addEventListener('change', e => {
      if (e.target.id === 'filter-rsvp') { this._filterRsvp = e.target.value; this.render(); }
      if (e.target.id === 'filter-side') { this._filterSide = e.target.value; this.render(); }
    });
  },
};

// =============================================================================
// SEATING
// =============================================================================
const Seating = {
  _view:           'table',
  _listenersBound: false,

  render() {
    const data  = Store.get();
    const { tables, guests } = data;
    const unassigned = guests.filter(g => !g.tableId);
    const totalSeated = guests.length - unassigned.length;

    const el = Utils.el('section-seating');
    el.innerHTML = `
      <div class="page-header">
        <h1 class="page-title font-display">Seating</h1>
        <p class="page-subtitle">Arrange tables and assign guests</p>
      </div>

      <div class="unassigned-panel">
        <div class="unassigned-panel-title">
          <i data-lucide="user-x"></i> Unassigned Guests (${unassigned.length})
        </div>
        ${unassigned.length === 0
          ? `<p style="font-size:0.8rem;color:var(--text-muted);font-style:italic">All guests have been assigned to a table.</p>`
          : `<div class="unassigned-chips">${unassigned.map(g=>`<div class="unassigned-chip">${Utils.escapeHtml(g.name)}${g.plusOne?' +1':''}</div>`).join('')}</div>`}
      </div>

      <div class="seating-controls">
        <div class="view-toggle">
          <button class="view-toggle-btn ${this._view==='table'?'active':''}" data-view="table">
            <i data-lucide="layout-grid"></i> Tables
          </button>
          <button class="view-toggle-btn ${this._view==='list'?'active':''}" data-view="list">
            <i data-lucide="list"></i> List
          </button>
        </div>
        <button class="btn btn-primary btn-sm" id="btn-add-table"><i data-lucide="plus"></i> Add Table</button>
        <span style="font-size:0.8rem;color:var(--text-muted);margin-left:auto">${totalSeated} of ${guests.length} guests seated</span>
      </div>

      ${tables.length === 0
        ? `<div class="card" style="text-align:center;padding:40px;border-style:dashed;box-shadow:none">
             <i data-lucide="layout-grid" style="width:40px;height:40px;color:var(--accent-muted);display:block;margin:0 auto 12px"></i>
             <p style="color:var(--text-muted);font-size:0.875rem">No tables yet — click "Add Table" to create your first one.</p>
           </div>`
        : (this._view === 'table' ? this._tableViewHtml(tables, guests) : this._listViewHtml(tables, guests))}

      <div id="add-table-form" class="hidden" style="margin-top:16px">
        <div class="card" style="padding:18px;box-shadow:none">
          <div style="display:grid;grid-template-columns:1fr 120px auto;gap:10px;align-items:end">
            <div class="form-group" style="margin:0">
              <label style="font-size:0.74rem;margin-bottom:3px;display:block">Table Name</label>
              <input type="text" id="new-table-name" placeholder="e.g. Table 8" maxlength="40">
            </div>
            <div class="form-group" style="margin:0">
              <label style="font-size:0.74rem;margin-bottom:3px;display:block">Capacity (seats)</label>
              <input type="number" id="new-table-cap" value="8" min="1" max="100">
            </div>
            <div style="display:flex;gap:8px">
              <button class="btn btn-ghost btn-sm" id="btn-cancel-table">Cancel</button>
              <button class="btn btn-primary btn-sm" id="btn-save-table">Add</button>
            </div>
          </div>
        </div>
      </div>`;

    lucide.createIcons({ el });
    this._bindEvents();
  },

  _tableViewHtml(tables, guests) {
    return `<div class="tables-grid">${tables.map(t => {
      const seated    = guests.filter(g => g.tableId === t.id);
      const headcount = seated.reduce((s, g) => s + 1 + (g.plusOne ? 1 : 0), 0);
      const pct       = t.capacity > 0 ? Math.min(Math.round(headcount / t.capacity * 100), 100) : 0;
      const over      = headcount > t.capacity;
      const unassigned = guests.filter(g => !g.tableId);
      return `<div class="table-card" data-table-id="${t.id}">
        <div class="table-card-header">
          <span class="table-card-name">${Utils.escapeHtml(t.name)}</span>
          <div class="table-card-actions">
            <button class="btn btn-icon btn-ghost btn-edit-table" data-table-id="${t.id}" style="width:26px;height:26px" aria-label="Edit table name">
              <i data-lucide="edit-2" style="width:13px;height:13px"></i>
            </button>
            <button class="btn btn-icon btn-ghost btn-delete-table" data-table-id="${t.id}" style="width:26px;height:26px" aria-label="Delete table">
              <i data-lucide="trash-2" style="width:13px;height:13px"></i>
            </button>
          </div>
        </div>
        <div class="table-capacity-row">
          <span class="table-capacity-text ${over?'text-over':''}">${headcount}/${t.capacity} seats</span>
          <div class="progress-track" style="flex:1;height:5px">
            <div class="progress-fill ${over?'over':pct>=90?'warn':''}" style="width:${pct}%"></div>
          </div>
        </div>
        ${over ? `<div class="table-over-warning"><i data-lucide="alert-triangle"></i> Over capacity</div>` : ''}
        <div class="table-guests">
          ${seated.length === 0
            ? `<div class="table-empty-state">No guests assigned yet</div>`
            : seated.map(g => `<div class="table-guest-item">
                <i data-lucide="user" style="width:12px;height:12px;color:var(--accent-muted);flex-shrink:0"></i>
                <span>${Utils.escapeHtml(g.name)}</span>
                ${g.plusOne ? `<span class="plus-one-tag">+1</span>` : ''}
                <button class="btn-remove-from-table" data-guest-id="${g.id}" title="Remove from table" style="margin-left:auto;border:none;background:none;cursor:pointer;color:var(--text-muted);padding:2px;line-height:0;opacity:0;transition:opacity .15s" aria-label="Remove from table">
                  <i data-lucide="x" style="width:11px;height:11px"></i>
                </button>
              </div>`).join('')}
        </div>
        ${unassigned.length > 0 ? `<div class="table-assign-row">
          <select class="assign-guest-sel" data-table-id="${t.id}" style="width:100%">
            <option value="">+ Assign a guest…</option>
            ${unassigned.map(g=>`<option value="${g.id}">${Utils.escapeHtml(g.name)}${g.plusOne?' +1':''}</option>`).join('')}
          </select>
        </div>` : ''}
      </div>`;
    }).join('')}</div>`;
  },

  _listViewHtml(tables, guests) {
    if (guests.length === 0) return `<div class="card" style="text-align:center;padding:40px;color:var(--text-muted)">No guests yet. Add guests in the Guest List section first.</div>`;
    const sorted = [...guests].sort((a, b) => a.name.localeCompare(b.name));
    return `<div style="border:1px solid var(--border);border-radius:var(--radius-card);overflow:hidden;box-shadow:var(--shadow-sm)">
      <div class="seating-list-header">
        <div class="sl-name">Guest</div>
        <div class="sl-rsvp">RSVP</div>
        <div class="sl-table">Table Assignment</div>
      </div>
      ${sorted.map(g => {
        const rsvpClass = { not_sent:'not-sent', pending:'pending', yes:'yes', no:'no' }[g.rsvp] || 'not-sent';
        return `<div class="seating-list-row">
          <div class="sl-name">
            <div style="font-weight:500;color:var(--text-heading);font-size:0.875rem">${Utils.escapeHtml(g.name)}</div>
            ${g.plusOne ? `<div style="font-size:0.74rem;color:var(--text-muted)">+ ${Utils.escapeHtml(g.plusOneName||'plus-one')}</div>` : ''}
          </div>
          <div class="sl-rsvp"><span class="badge rsvp-${rsvpClass}" style="font-size:0.66rem">${Utils.escapeHtml(RSVP_LABELS[g.rsvp]||g.rsvp)}</span></div>
          <div class="sl-table">
            <select class="assign-list-sel" data-guest-id="${g.id}" style="width:100%">
              <option value="" ${!g.tableId?'selected':''}>— Unassigned —</option>
              ${tables.map(t=>`<option value="${t.id}" ${g.tableId===t.id?'selected':''}>${Utils.escapeHtml(t.name)}</option>`).join('')}
            </select>
          </div>
        </div>`;
      }).join('')}
    </div>`;
  },

  _bindEvents() {
    const el = Utils.el('section-seating');
    if (!el || this._listenersBound) return;
    this._listenersBound = true;

    el.addEventListener('click', e => {
      const viewBtn = e.target.closest('[data-view]');
      if (viewBtn) { this._view = viewBtn.dataset.view; this.render(); return; }

      if (e.target.closest('#btn-add-table')) {
        Utils.el('add-table-form')?.classList.remove('hidden');
        Utils.el('btn-add-table').style.display = 'none';
        setTimeout(() => Utils.el('new-table-name')?.focus(), 50); return;
      }

      if (e.target.closest('#btn-cancel-table')) {
        Utils.el('add-table-form')?.classList.add('hidden');
        Utils.el('btn-add-table').style.display = ''; return;
      }

      if (e.target.closest('#btn-save-table')) {
        const name = Utils.el('new-table-name')?.value.trim();
        if (!name) { Utils.el('new-table-name')?.focus(); return; }
        const cap = parseInt(Utils.el('new-table-cap')?.value) || 8;
        Store.update(d => d.tables.push({ id: Utils.generateId('tbl'), name, capacity: cap }));
        this.render(); return;
      }

      const editTable = e.target.closest('.btn-edit-table');
      if (editTable) {
        const tableId = editTable.dataset.tableId;
        const t = Store.get().tables.find(t => t.id === tableId);
        if (!t) return;
        const nameEl = editTable.closest('.table-card-header').querySelector('.table-card-name');
        if (!nameEl) return;
        nameEl.outerHTML = `<input type="text" class="table-name-edit-input" data-tid="${tableId}" value="${Utils.escapeHtml(t.name)}" maxlength="40">`;
        const inp = el.querySelector(`.table-name-edit-input[data-tid="${tableId}"]`);
        inp?.focus(); inp?.select();
        const save = () => { Store.update(d => { const tbl=d.tables.find(t=>t.id===tableId); if(tbl) tbl.name=inp.value.trim()||tbl.name; }); this.render(); };
        inp?.addEventListener('blur', save);
        inp?.addEventListener('keydown', ev => { if(ev.key==='Enter') save(); if(ev.key==='Escape') this.render(); });
        return;
      }

      const delTable = e.target.closest('.btn-delete-table');
      if (delTable) {
        const tableId = delTable.dataset.tableId;
        const data = Store.get();
        const t = data.tables.find(t => t.id === tableId);
        const n = data.guests.filter(g => g.tableId === tableId).length;
        Modal.confirm({
          title: `Delete "${t?.name}"?`,
          message: n > 0 ? `${n} guest${n!==1?'s':''} will become unassigned.` : 'This table will be removed.',
          confirmLabel: 'Delete Table',
          onConfirm: () => {
            Store.update(d => { d.tables = d.tables.filter(t=>t.id!==tableId); d.guests.forEach(g=>{if(g.tableId===tableId)g.tableId=null;}); });
            this.render();
          },
        }); return;
      }

      const removeBtn = e.target.closest('.btn-remove-from-table');
      if (removeBtn) {
        Store.update(d => { const g=d.guests.find(g=>g.id===removeBtn.dataset.guestId); if(g) g.tableId=null; });
        this.render(); return;
      }
    });

    el.addEventListener('change', e => {
      const assignSel = e.target.closest('.assign-guest-sel');
      if (assignSel?.value) {
        Store.update(d => { const g=d.guests.find(g=>g.id===assignSel.value); if(g) g.tableId=assignSel.dataset.tableId; });
        this.render(); return;
      }
      const listSel = e.target.closest('.assign-list-sel');
      if (listSel) {
        Store.update(d => { const g=d.guests.find(g=>g.id===listSel.dataset.guestId); if(g) g.tableId=listSel.value||null; });
        this.render(); return;
      }
    });

    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && (e.target.id === 'new-table-name' || e.target.id === 'new-table-cap')) Utils.el('btn-save-table')?.click();
      if (e.key === 'Escape' && !Utils.el('add-table-form')?.classList.contains('hidden')) Utils.el('btn-cancel-table')?.click();
    });

    // Show/hide remove button on hover (CSS handles most, but touch fallback)
    el.addEventListener('mouseover', e => {
      const item = e.target.closest('.table-guest-item');
      if (item) { const b = item.querySelector('.btn-remove-from-table'); if(b) b.style.opacity='1'; }
    });
    el.addEventListener('mouseout', e => {
      const item = e.target.closest('.table-guest-item');
      if (item) { const b = item.querySelector('.btn-remove-from-table'); if(b) b.style.opacity='0'; }
    });
  },
};

// =============================================================================
// VENDOR FORM
// =============================================================================
const VendorForm = {
  show(vendorId = null) {
    const data = Store.get();
    const v = vendorId ? data.vendors.find(x => x.id === vendorId) : null;
    const title = v ? 'Edit Vendor' : 'Add Vendor';

    const CATEGORIES = [
      'Venue','Catering','Photography','Videography','Music & Entertainment',
      'Flowers & Decor','Wedding Cake','Hair & Makeup','Officiant',
      'Transportation','Stationery','Other',
    ];

    const STATUS_OPTS = [
      ['pending','Pending / Researching'],
      ['inquiry','Inquiry Sent'],
      ['contract','Contract Signed'],
      ['booked','Booked & Confirmed'],
      ['paid','Paid in Full'],
      ['declined','Declined / Cancelled'],
    ];

    const catOpts = CATEGORIES.map(c =>
      `<option value="${c}"${v?.category===c?' selected':''}>${Utils.escapeHtml(c)}</option>`
    ).join('');

    const statusOpts = STATUS_OPTS.map(([val, label]) =>
      `<option value="${val}"${(v?.status||'pending')===val?' selected':''}>${label}</option>`
    ).join('');

    Utils.el('modal-container').innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-box" style="max-width:580px;width:100%" role="dialog" aria-modal="true" aria-labelledby="vf-title">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px">
          <div class="modal-title" id="vf-title">${title}</div>
          <button class="btn-ghost btn-icon" id="vf-close" aria-label="Close"><i data-lucide="x"></i></button>
        </div>
        <div class="vendor-form-grid">
          <div class="form-group full">
            <label for="vf-name">Vendor Name <span style="color:var(--accent)">*</span></label>
            <input type="text" id="vf-name" value="${Utils.escapeHtml(v?.name||'')}" placeholder="e.g. Rosewood Photography" maxlength="100">
          </div>
          <div class="form-group">
            <label for="vf-category">Category <span style="color:var(--accent)">*</span></label>
            <select id="vf-category">${catOpts}</select>
          </div>
          <div class="form-group">
            <label for="vf-status">Status</label>
            <select id="vf-status">${statusOpts}</select>
          </div>
          <div class="form-group">
            <label for="vf-contact">Contact Name</label>
            <input type="text" id="vf-contact" value="${Utils.escapeHtml(v?.contact||'')}" placeholder="e.g. Jane Smith" maxlength="80">
          </div>
          <div class="form-group">
            <label for="vf-email">Email</label>
            <input type="email" id="vf-email" value="${Utils.escapeHtml(v?.email||'')}" placeholder="vendor@example.com">
          </div>
          <div class="form-group">
            <label for="vf-phone">Phone</label>
            <input type="text" id="vf-phone" value="${Utils.escapeHtml(v?.phone||'')}" placeholder="+1 555-000-0000" maxlength="30">
          </div>
          <div class="form-group">
            <label for="vf-website">Website</label>
            <input type="text" id="vf-website" value="${Utils.escapeHtml(v?.website||'')}" placeholder="www.example.com" maxlength="120">
          </div>
          <div class="form-group">
            <label for="vf-total-cost">Total Agreed Cost</label>
            <input type="number" id="vf-total-cost" value="${v?.totalCost??''}" min="0" step="50" placeholder="0">
          </div>
          <div class="form-group">
            <label for="vf-deposit">Deposit Paid</label>
            <input type="number" id="vf-deposit" value="${v?.depositPaid??''}" min="0" step="50" placeholder="0">
          </div>
          <div class="form-group">
            <label for="vf-balance-due">Balance Due Date</label>
            <input type="date" id="vf-balance-due" value="${v?.balanceDueDate||''}">
          </div>
          <div class="form-group">
            <label for="vf-contract-date">Contract Date</label>
            <input type="date" id="vf-contract-date" value="${v?.contractDate||''}">
          </div>
          <div class="form-group full">
            <label for="vf-notes">Notes</label>
            <textarea id="vf-notes" rows="3" placeholder="Style preferences, package details, any special notes…" maxlength="1000">${Utils.escapeHtml(v?.notes||'')}</textarea>
          </div>
        </div>
        <div class="modal-actions" style="margin-top:24px">
          <button class="btn btn-secondary" id="vf-cancel">Cancel</button>
          <button class="btn btn-primary" id="btn-save-vendor">
            <i data-lucide="${v ? 'save' : 'plus'}"></i>
            ${v ? 'Save Changes' : 'Add Vendor'}
          </button>
        </div>
      </div>
    </div>`;
    lucide.createIcons({ el: Utils.el('modal-container') });

    Utils.el('vf-close').addEventListener('click', () => Modal.close());
    Utils.el('vf-cancel').addEventListener('click', () => Modal.close());
    Utils.el('modal-backdrop').addEventListener('click', e => { if (e.target === e.currentTarget) Modal.close(); });
    Utils.el('btn-save-vendor').addEventListener('click', () => this._save(vendorId));
    Utils.el('modal-container').addEventListener('keydown', e => { if (e.key === 'Escape') Modal.close(); });
    setTimeout(() => Utils.el('vf-name')?.focus(), 50);
  },

  _save(vendorId) {
    const name = Utils.el('vf-name').value.trim();
    if (!name) { Utils.el('vf-name').focus(); return; }

    const rec = {
      id: vendorId || Utils.generateId('v'),
      name,
      category:       Utils.el('vf-category').value,
      status:         Utils.el('vf-status').value,
      contact:        Utils.el('vf-contact').value.trim(),
      email:          Utils.el('vf-email').value.trim(),
      phone:          Utils.el('vf-phone').value.trim(),
      website:        Utils.el('vf-website').value.trim(),
      totalCost:      parseFloat(Utils.el('vf-total-cost').value) || 0,
      depositPaid:    parseFloat(Utils.el('vf-deposit').value) || 0,
      balanceDueDate: Utils.el('vf-balance-due').value || null,
      contractDate:   Utils.el('vf-contract-date').value || null,
      notes:          Utils.el('vf-notes').value.trim(),
      createdAt:      Utils.nowISO(),
    };

    Store.update(d => {
      if (vendorId) {
        const idx = d.vendors.findIndex(x => x.id === vendorId);
        if (idx >= 0) { rec.createdAt = d.vendors[idx].createdAt; d.vendors[idx] = rec; }
      } else {
        d.vendors.push(rec);
      }
    });

    Modal.close();
    Vendors.render();
  },
};

// =============================================================================
// VENDORS
// =============================================================================
const Vendors = {
  _sortBy: 'category',  // 'category' | 'status' | 'due' | 'name'
  _filterCat: 'all',
  _listenersBound: false,
  _openCards: new Set(),

  render() {
    const { vendors, settings } = Store.get();
    const cur = settings.currency || 'USD';
    const section = Utils.el('section-vendors');
    if (!section) return;

    const sorted = this._sort([...vendors]);
    const filtered = this._filterCat === 'all' ? sorted : sorted.filter(v => v.category === this._filterCat);

    const totalBooked = vendors.reduce((s, v) => s + (v.totalCost || 0), 0);
    const totalPaid   = vendors.reduce((s, v) => s + (v.depositPaid || 0), 0);
    const balance     = totalBooked - totalPaid;
    const booked      = vendors.filter(v => ['booked','contract','paid'].includes(v.status)).length;

    const today = Utils.todayISO();
    const soon  = vendors.filter(v => v.balanceDueDate && v.balanceDueDate > today && Utils.daysUntil(v.balanceDueDate) <= 30 && v.status !== 'paid').length;
    const overdue = vendors.filter(v => v.balanceDueDate && v.balanceDueDate < today && v.status !== 'paid').length;

    const cats = [...new Set(vendors.map(v => v.category))].sort();
    const catOpts = ['<option value="all">All Categories</option>',
      ...cats.map(c => `<option value="${Utils.escapeHtml(c)}"${this._filterCat===c?' selected':''}>${Utils.escapeHtml(c)}</option>`)
    ].join('');

    const sortOpts = [['category','By Category'],['status','By Status'],['due','By Due Date'],['name','By Name']]
      .map(([v,l]) => `<option value="${v}"${this._sortBy===v?' selected':''}>${l}</option>`).join('');

    const emptyHtml = filtered.length === 0 ? `
      <div class="empty-state">
        <i data-lucide="briefcase" style="width:40px;height:40px;color:var(--accent);opacity:.5"></i>
        <p style="color:var(--text-muted);margin-top:12px">${vendors.length === 0 ? 'No vendors yet — add your first one above.' : 'No vendors match this filter.'}</p>
      </div>` : '';

    section.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Vendor Tracker</h1>
          <p class="page-subtitle">${vendors.length} vendor${vendors.length!==1?'s':''} · ${booked} confirmed</p>
        </div>
        <button class="btn btn-primary" id="btn-add-vendor">
          <i data-lucide="plus"></i> Add Vendor
        </button>
      </div>

      <div class="vendors-summary-bar">
        <div class="vendor-stat">
          <span class="vendor-stat-label">Total Booked</span>
          <span class="vendor-stat-value">${Utils.formatCurrency(totalBooked, cur)}</span>
          <span class="vendor-stat-sub">${booked} vendor${booked!==1?'s':''} confirmed</span>
        </div>
        <div class="vendor-stat">
          <span class="vendor-stat-label">Total Paid</span>
          <span class="vendor-stat-value">${Utils.formatCurrency(totalPaid, cur)}</span>
          <span class="vendor-stat-sub">deposits &amp; payments</span>
        </div>
        <div class="vendor-stat">
          <span class="vendor-stat-label">Balance Remaining</span>
          <span class="vendor-stat-value${balance>0?' vendor-balance-due':''}">${Utils.formatCurrency(balance, cur)}</span>
          <span class="vendor-stat-sub">still to pay</span>
        </div>
        <div class="vendor-stat">
          <span class="vendor-stat-label">Due Soon</span>
          <span class="vendor-stat-value">${soon + overdue}</span>
          <span class="vendor-stat-sub">${overdue > 0 ? `<span style="color:#C0392B">${overdue} overdue</span>` : 'within 30 days'}</span>
        </div>
      </div>

      <div class="vendors-toolbar">
        <select id="vendor-filter-cat" style="flex:1;min-width:140px;max-width:220px">${catOpts}</select>
        <select id="vendor-sort" style="width:auto;min-width:130px">${sortOpts}</select>
        <div style="flex:1"></div>
      </div>

      <div id="vendors-list">
        ${filtered.length === 0 ? emptyHtml : filtered.map(v => this._cardHtml(v, cur, today)).join('')}
      </div>`;

    lucide.createIcons({ el: section });
    this._bindEvents();
  },

  _cardHtml(v, cur, today) {
    const balance = (v.totalCost || 0) - (v.depositPaid || 0);
    const daysUntilDue = v.balanceDueDate ? Utils.daysUntil(v.balanceDueDate) : null;
    const isOverdue = v.balanceDueDate && v.balanceDueDate < today && v.status !== 'paid';
    const isSoon    = v.balanceDueDate && !isOverdue && daysUntilDue <= 30 && v.status !== 'paid';
    const isOpen    = this._openCards.has(v.id);

    const statusClass = {
      pending:'vs-pending', inquiry:'vs-inquiry', contract:'vs-contract',
      booked:'vs-booked', paid:'vs-paid', declined:'vs-declined'
    }[v.status] || 'vs-pending';
    const statusLabel = {
      pending:'Researching', inquiry:'Inquiry Sent', contract:'Contract Signed',
      booked:'Booked', paid:'Paid in Full', declined:'Declined'
    }[v.status] || v.status;

    const urgencyClass = isOverdue ? 'due-overdue' : isSoon ? 'due-soon' : '';

    return `
    <div class="vendor-card${isOpen?' open':''} ${urgencyClass}" data-vendor-id="${v.id}">
      <div class="vendor-card-header" data-toggle-vendor="${v.id}">
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span style="font-weight:600;color:var(--text-heading);font-size:.95rem">${Utils.escapeHtml(v.name)}</span>
            <span class="vendor-category-badge">${Utils.escapeHtml(v.category)}</span>
            <span class="vendor-status-badge ${statusClass}">${statusLabel}</span>
            ${isOverdue ? `<span style="font-size:.7rem;color:#C0392B;font-weight:700">● OVERDUE</span>` : ''}
            ${isSoon    ? `<span style="font-size:.7rem;color:#E67E22;font-weight:700">● Due in ${daysUntilDue}d</span>` : ''}
          </div>
          <div style="font-size:.78rem;color:var(--text-muted);margin-top:3px">
            ${v.contact ? Utils.escapeHtml(v.contact) + ' · ' : ''}
            ${v.totalCost ? Utils.formatCurrency(v.totalCost, cur) + ' total' : 'No cost entered'}
            ${balance > 0 && v.status !== 'paid' ? ` · <span class="vendor-balance-due">${Utils.formatCurrency(balance, cur)} balance</span>` : ''}
          </div>
        </div>
        <i data-lucide="chevron-down" class="vendor-chevron" style="width:18px;height:18px;flex-shrink:0"></i>
      </div>
      <div class="vendor-body">
        <div class="vendor-detail-grid">
          ${v.email    ? `<div class="vendor-detail-item"><label>Email</label><span>${Utils.escapeHtml(v.email)}</span></div>` : ''}
          ${v.phone    ? `<div class="vendor-detail-item"><label>Phone</label><span>${Utils.escapeHtml(v.phone)}</span></div>` : ''}
          ${v.website  ? `<div class="vendor-detail-item"><label>Website</label><span>${Utils.escapeHtml(v.website)}</span></div>` : ''}
          ${v.totalCost  ? `<div class="vendor-detail-item"><label>Total Cost</label><span>${Utils.formatCurrency(v.totalCost,cur)}</span></div>` : ''}
          ${v.depositPaid ? `<div class="vendor-detail-item"><label>Deposit Paid</label><span>${Utils.formatCurrency(v.depositPaid,cur)}</span></div>` : ''}
          ${balance > 0 && v.status !== 'paid' ? `<div class="vendor-detail-item"><label>Balance Due</label><span class="vendor-balance-due">${Utils.formatCurrency(balance,cur)}</span></div>` : ''}
          ${v.balanceDueDate ? `<div class="vendor-detail-item"><label>Balance Due Date</label><span${isOverdue?' style="color:#C0392B;font-weight:600"':''}>${Utils.formatDate(v.balanceDueDate)}</span></div>` : ''}
          ${v.contractDate   ? `<div class="vendor-detail-item"><label>Contract Date</label><span>${Utils.formatDate(v.contractDate)}</span></div>` : ''}
        </div>
        ${v.notes ? `<div class="vendor-notes">${Utils.escapeHtml(v.notes)}</div>` : ''}
        <div class="vendor-actions">
          <button class="btn btn-secondary btn-sm" data-edit-vendor="${v.id}">
            <i data-lucide="edit-2" style="width:14px;height:14px"></i> Edit
          </button>
          <button class="btn btn-sm" style="background:#FDE8E8;color:#C0392B;border:none" data-delete-vendor="${v.id}">
            <i data-lucide="trash-2" style="width:14px;height:14px"></i> Delete
          </button>
        </div>
      </div>
    </div>`;
  },

  _sort(list) {
    return list.sort((a, b) => {
      if (this._sortBy === 'name')     return a.name.localeCompare(b.name);
      if (this._sortBy === 'status')   return a.status.localeCompare(b.status);
      if (this._sortBy === 'due') {
        const da = a.balanceDueDate || '9999', db = b.balanceDueDate || '9999';
        return da.localeCompare(db);
      }
      // default: category then name
      const catCmp = a.category.localeCompare(b.category);
      return catCmp !== 0 ? catCmp : a.name.localeCompare(b.name);
    });
  },

  _bindEvents() {
    const section = Utils.el('section-vendors');
    if (!section || this._listenersBound) return;
    this._listenersBound = true;

    section.addEventListener('click', e => {
      // toggle card open/closed
      const toggle = e.target.closest('[data-toggle-vendor]');
      if (toggle) {
        const id = toggle.dataset.toggleVendor;
        if (this._openCards.has(id)) this._openCards.delete(id); else this._openCards.add(id);
        this.render();
        return;
      }
      if (e.target.closest('#btn-add-vendor')) { VendorForm.show(); return; }

      const editBtn = e.target.closest('[data-edit-vendor]');
      if (editBtn) { VendorForm.show(editBtn.dataset.editVendor); return; }

      const delBtn = e.target.closest('[data-delete-vendor]');
      if (delBtn) {
        const id = delBtn.dataset.deleteVendor;
        const { vendors } = Store.get();
        const v = vendors.find(x => x.id === id);
        Modal.confirm({
          title: 'Delete Vendor',
          message: `Remove <strong>${Utils.escapeHtml(v?.name||'this vendor')}</strong>? This cannot be undone.`,
          confirmLabel: 'Delete',
          confirmClass: 'btn-danger',
          onConfirm: () => {
            Store.update(d => { d.vendors = d.vendors.filter(x => x.id !== id); });
            this.render();
          },
        });
        return;
      }

      const filterCat = e.target.closest('#vendor-filter-cat');
      if (!filterCat) {
        const filterEl = section.querySelector('#vendor-filter-cat');
        if (filterEl && e.target === filterEl) { this._filterCat = filterEl.value; this.render(); }
      }
      const sortEl = section.querySelector('#vendor-sort');
      if (sortEl && e.target === sortEl) { this._sortBy = sortEl.value; this.render(); }
    });

    section.addEventListener('change', e => {
      if (e.target.id === 'vendor-filter-cat') { this._filterCat = e.target.value; this.render(); }
      if (e.target.id === 'vendor-sort')        { this._sortBy = e.target.value; this.render(); }
    });
  },
};

// =============================================================================
// TO-DO LIST
// =============================================================================
const TODO_PHASES = [
  { id: '12m',   label: '12+ Months Before' },
  { id: '9m',    label: '9–12 Months Before' },
  { id: '6m',    label: '6–9 Months Before' },
  { id: '4m',    label: '4–6 Months Before' },
  { id: '2m',    label: '2–4 Months Before' },
  { id: '1m',    label: '1–2 Months Before' },
  { id: '2w',    label: '2–4 Weeks Before' },
  { id: '1w',    label: '1–2 Weeks Before' },
  { id: 'week',  label: 'The Week Of' },
  { id: 'day',   label: 'Wedding Day' },
  { id: 'custom', label: 'Custom Tasks' },
];

const DEFAULT_TODOS = [
  // 12+ months
  { t:'Set your wedding date', p:'12m' }, { t:'Establish your overall budget', p:'12m' },
  { t:'Create your guest list (first draft)', p:'12m' }, { t:'Choose your wedding style & theme', p:'12m' },
  { t:'Research and book the ceremony venue', p:'12m' }, { t:'Research and book the reception venue', p:'12m' },
  { t:'Start searching for a photographer', p:'12m' }, { t:'Start searching for a videographer', p:'12m' },
  { t:'Send save-the-dates', p:'12m' },
  // 9–12 months
  { t:'Book your officiant', p:'9m' }, { t:'Book catering (if not included with venue)', p:'9m' },
  { t:'Start wedding dress shopping', p:'9m' }, { t:'Book a florist', p:'9m' },
  { t:'Book a band or DJ', p:'9m' }, { t:'Start planning the honeymoon', p:'9m' },
  { t:'Create your wedding website', p:'9m' }, { t:'Register for gifts', p:'9m' },
  // 6–9 months
  { t:'Book hair and makeup artists', p:'6m' }, { t:'Book transportation (limo, shuttle)', p:'6m' },
  { t:'Order wedding cake / dessert table', p:'6m' }, { t:'Plan ceremony order of service', p:'6m' },
  { t:'Shop for bridesmaid dresses', p:'6m' }, { t:'Shop for groomsmen attire', p:'6m' },
  { t:'Book accommodation block for guests', p:'6m' },
  // 4–6 months
  { t:'Send formal invitations', p:'4m' }, { t:'Finalise guest list & dietary requirements', p:'4m' },
  { t:'Order wedding favors', p:'4m' }, { t:'Book rehearsal dinner venue', p:'4m' },
  { t:'Have first dress fitting', p:'4m' }, { t:'Finalise honeymoon bookings', p:'4m' },
  { t:'Plan seating chart (first draft)', p:'4m' },
  // 2–4 months
  { t:'Confirm all vendors in writing', p:'2m' }, { t:'Chase outstanding RSVPs', p:'2m' },
  { t:'Finalise ceremony readings and vows', p:'2m' }, { t:'Purchase wedding rings', p:'2m' },
  { t:'Plan bachelor / bachelorette party', p:'2m' }, { t:'Arrange marriage license', p:'2m' },
  { t:'Second dress fitting', p:'2m' },
  // 1–2 months
  { t:'Provide final guest count to caterer', p:'1m' }, { t:'Finalise seating chart', p:'1m' },
  { t:'Prepare day-of timeline and share with vendors', p:'1m' }, { t:'Final dress fitting', p:'1m' },
  { t:'Prepare vendor payments and tip envelopes', p:'1m' }, { t:'Write toasts / speeches', p:'1m' },
  { t:'Arrange rehearsal', p:'1m' },
  // 2–4 weeks
  { t:'Confirm arrival times with all vendors', p:'2w' }, { t:'Give final seating chart to venue', p:'2w' },
  { t:'Delegate day-of responsibilities to wedding party', p:'2w' }, { t:'Break in your wedding shoes', p:'2w' },
  { t:'Prepare emergency kit (safety pins, pain relief, stain remover)', p:'2w' },
  { t:'Prepare cash tips for vendors', p:'2w' },
  // 1–2 weeks
  { t:'Reconfirm all vendors one final time', p:'1w' }, { t:'Pick up wedding dress', p:'1w' },
  { t:'Deliver items to venue (décor, favors, signage)', p:'1w' },
  { t:'Attend rehearsal and rehearsal dinner', p:'1w' }, { t:'Get nails done', p:'1w' },
  { t:'Pack for honeymoon', p:'1w' },
  // Week of
  { t:'Confirm transportation pickups', p:'week' }, { t:'Charge all devices', p:'week' },
  { t:'Prepare vendor payment envelopes', p:'week' }, { t:'Final walkthrough of venue', p:'week' },
  { t:"Get a good night's sleep!", p:'week' },
  // Wedding Day
  { t:'Eat a proper breakfast', p:'day' }, { t:'Hair & makeup appointment', p:'day' },
  { t:'Get dressed', p:'day' }, { t:'Take getting-ready photos', p:'day' },
  { t:'Ceremony — enjoy every moment!', p:'day' }, { t:'Receive guests & cocktail hour', p:'day' },
  { t:'First dance', p:'day' }, { t:'Cut the cake', p:'day' }, { t:'Bouquet toss', p:'day' },
  { t:'Depart to honeymoon or hotel', p:'day' },
];

const Todos = {
  _filter: 'all',   // 'all' | 'pending' | 'done' | 'overdue'
  _listenersBound: false,

  render() {
    const data  = Store.get();
    const today = Utils.todayISO();

    // Seed default todos if none yet
    if (data.todos.length === 0) {
      Store.update(d => {
        d.todos = DEFAULT_TODOS.map((t, i) => ({
          id:        `todo_default_${i}`,
          text:      t.t,
          phase:     t.p,
          done:      false,
          dueDate:   null,
          createdAt: Utils.nowISO(),
        }));
      });
    }

    const todos  = Store.get().todos;
    const total  = todos.length;
    const done   = todos.filter(t => t.done).length;
    const pct    = total > 0 ? Math.round(done / total * 100) : 0;

    const filtered = this._filtered(todos, today);

    const section = Utils.el('section-todos');
    if (!section) return;

    const filterChips = [
      ['all','All'],['pending','Pending'],['done','Done'],['overdue','Overdue']
    ].map(([v,l]) => `<button class="filter-chip${this._filter===v?' active':''}" data-filter="${v}">${l}</button>`).join('');

    // Group by phase
    const groups = TODO_PHASES.map(ph => {
      const items = filtered.filter(t => t.phase === ph.id);
      if (items.length === 0) return '';
      const phDone = items.filter(t => t.done).length;
      return `
      <div class="phase-group" data-phase="${ph.id}">
        <div class="phase-header">
          <span class="phase-label">${ph.label}</span>
          <span class="phase-count"><span class="phase-count-done">${phDone}</span>/${items.length} done</span>
        </div>
        ${items.map(t => this._itemHtml(t, today)).join('')}
      </div>`;
    }).join('');

    section.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">To-Do List</h1>
          <p class="page-subtitle">${done} of ${total} tasks complete</p>
        </div>
        <button class="btn btn-primary" id="btn-add-todo">
          <i data-lucide="plus"></i> Add Task
        </button>
      </div>

      <div class="todos-header-bar">
        <div class="todos-progress">
          <div class="todos-progress-label"><span>Overall progress</span><span>${pct}%</span></div>
          <div class="todos-progress-bar"><div class="todos-progress-fill" style="width:${pct}%"></div></div>
        </div>
      </div>

      <div class="todos-filters">${filterChips}</div>

      <div id="todos-list">
        ${groups || `<div class="empty-state"><i data-lucide="check-circle-2" style="width:40px;height:40px;color:var(--accent);opacity:.5"></i><p style="color:var(--text-muted);margin-top:12px">No tasks match this filter.</p></div>`}
      </div>

      <div id="todo-add-area" class="hidden">
        <div class="todo-add-form" style="margin-top:16px">
          <select id="todo-phase-sel" style="width:auto;min-width:170px">
            ${TODO_PHASES.filter(p=>p.id!=='custom').concat([{id:'custom',label:'Custom Tasks'}]).map(p =>
              `<option value="${p.id}">${p.label}</option>`).join('')}
          </select>
          <input type="text" id="todo-new-text" placeholder="Task description…" maxlength="160" style="flex:1;min-width:180px">
          <input type="date" id="todo-new-due" style="width:145px">
          <button class="btn btn-primary btn-sm" id="btn-confirm-add-todo">Add</button>
          <button class="btn btn-secondary btn-sm" id="btn-cancel-add-todo">Cancel</button>
        </div>
      </div>`;

    lucide.createIcons({ el: section });
    this._bindEvents();
  },

  _itemHtml(t, today) {
    const isOverdue = !t.done && t.dueDate && t.dueDate < today;
    return `
    <div class="todo-item${t.done?' done':''}" data-todo-id="${t.id}">
      <input type="checkbox" ${t.done?'checked':''} data-check-todo="${t.id}" aria-label="${Utils.escapeHtml(t.text)}">
      <div class="todo-text-wrap">
        <div class="todo-text">${Utils.escapeHtml(t.text)}</div>
        ${t.dueDate ? `<div class="todo-due${isOverdue?' overdue':''}">Due: ${Utils.formatDate(t.dueDate)}${isOverdue?' — overdue':''}</div>` : ''}
      </div>
      <div class="todo-actions">
        <button class="btn-ghost btn-icon btn-sm" data-edit-todo="${t.id}" aria-label="Edit task" title="Edit">
          <i data-lucide="edit-2" style="width:13px;height:13px"></i>
        </button>
        <button class="btn-ghost btn-icon btn-sm" style="color:#C0392B" data-delete-todo="${t.id}" aria-label="Delete task" title="Delete">
          <i data-lucide="trash-2" style="width:13px;height:13px"></i>
        </button>
      </div>
    </div>`;
  },

  _filtered(todos, today) {
    if (this._filter === 'pending')  return todos.filter(t => !t.done);
    if (this._filter === 'done')     return todos.filter(t => t.done);
    if (this._filter === 'overdue')  return todos.filter(t => !t.done && t.dueDate && t.dueDate < today);
    return todos;
  },

  _bindEvents() {
    const section = Utils.el('section-todos');
    if (!section || this._listenersBound) return;
    this._listenersBound = true;

    section.addEventListener('change', e => {
      const cb = e.target.closest('[data-check-todo]');
      if (cb) {
        const id = cb.dataset.checkTodo;
        Store.update(d => { const t = d.todos.find(x=>x.id===id); if(t) t.done = cb.checked; });
        this.render();
      }
    });

    section.addEventListener('click', e => {
      // filter chips
      const chip = e.target.closest('[data-filter]');
      if (chip) { this._filter = chip.dataset.filter; this.render(); return; }

      // add task button
      if (e.target.closest('#btn-add-todo')) {
        const area = Utils.el('todo-add-area');
        area?.classList.remove('hidden');
        setTimeout(() => Utils.el('todo-new-text')?.focus(), 50);
        return;
      }

      if (e.target.closest('#btn-cancel-add-todo')) {
        Utils.el('todo-add-area')?.classList.add('hidden');
        return;
      }

      if (e.target.closest('#btn-confirm-add-todo')) {
        const text = Utils.el('todo-new-text')?.value.trim();
        if (!text) { Utils.el('todo-new-text')?.focus(); return; }
        const phase   = Utils.el('todo-phase-sel')?.value || 'custom';
        const dueDate = Utils.el('todo-new-due')?.value || null;
        Store.update(d => {
          d.todos.push({ id: Utils.generateId('todo'), text, phase, done: false, dueDate, createdAt: Utils.nowISO() });
        });
        this.render();
        return;
      }

      // edit
      const editBtn = e.target.closest('[data-edit-todo]');
      if (editBtn) {
        const id = editBtn.dataset.editTodo;
        const todo = Store.get().todos.find(t => t.id === id);
        if (!todo) return;
        this._showEditModal(todo);
        return;
      }

      // delete
      const delBtn = e.target.closest('[data-delete-todo]');
      if (delBtn) {
        const id = delBtn.dataset.deleteTodo;
        Modal.confirm({
          title: 'Delete Task',
          message: 'Remove this task? This cannot be undone.',
          confirmLabel: 'Delete',
          confirmClass: 'btn-danger',
          onConfirm: () => {
            Store.update(d => { d.todos = d.todos.filter(t => t.id !== id); });
            this.render();
          },
        });
        return;
      }
    });

    // Enter key in add form
    section.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.id === 'todo-new-text') {
        Utils.el('btn-confirm-add-todo')?.click();
      }
    });
  },

  _showEditModal(todo) {
    Utils.el('modal-container').innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-box" style="max-width:480px;width:100%" role="dialog" aria-modal="true" aria-labelledby="et-title">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px">
          <div class="modal-title" id="et-title">Edit Task</div>
          <button class="btn-ghost btn-icon" id="et-close"><i data-lucide="x"></i></button>
        </div>
        <div class="form-group">
          <label for="et-text">Task</label>
          <input type="text" id="et-text" value="${Utils.escapeHtml(todo.text)}" maxlength="160">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
          <div class="form-group">
            <label for="et-phase">Phase</label>
            <select id="et-phase">
              ${TODO_PHASES.map(p=>`<option value="${p.id}"${todo.phase===p.id?' selected':''}>${p.label}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="et-due">Due Date</label>
            <input type="date" id="et-due" value="${todo.dueDate||''}">
          </div>
        </div>
        <div class="modal-actions" style="margin-top:24px">
          <button class="btn btn-secondary" id="et-cancel">Cancel</button>
          <button class="btn btn-primary" id="btn-save-todo"><i data-lucide="save"></i> Save</button>
        </div>
      </div>
    </div>`;
    lucide.createIcons({ el: Utils.el('modal-container') });

    Utils.el('et-close').addEventListener('click', () => Modal.close());
    Utils.el('et-cancel').addEventListener('click', () => Modal.close());
    Utils.el('modal-backdrop').addEventListener('click', e => { if (e.target === e.currentTarget) Modal.close(); });
    Utils.el('btn-save-todo').addEventListener('click', () => {
      const text = Utils.el('et-text').value.trim();
      if (!text) { Utils.el('et-text').focus(); return; }
      Store.update(d => {
        const t = d.todos.find(x => x.id === todo.id);
        if (t) { t.text = text; t.phase = Utils.el('et-phase').value; t.dueDate = Utils.el('et-due').value || null; }
      });
      Modal.close();
      this.render();
    });
    setTimeout(() => Utils.el('et-text')?.focus(), 50);
  },
};

// =============================================================================
// GIFT FORM
// =============================================================================
const GiftForm = {
  show(giftId = null) {
    const data  = Store.get();
    const gift  = giftId ? data.gifts.find(x => x.id === giftId) : null;
    const title = gift ? 'Edit Gift' : 'Add Gift';

    // Guests who have confirmed yes — their names populate the giver dropdown
    const confirmedGuests = data.guests
      .filter(g => g.rsvp === 'yes')
      .sort((a, b) => a.name.localeCompare(b.name));

    const guestOpts = confirmedGuests.map(g => {
      const sel = gift?.linkedGuestId === g.id ? ' selected' : '';
      return `<option value="${g.id}"${sel}>${Utils.escapeHtml(g.name)}${g.plusOne&&g.plusOneName?' & '+Utils.escapeHtml(g.plusOneName):''}</option>`;
    }).join('');

    Utils.el('modal-container').innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-box" style="max-width:520px;width:100%" role="dialog" aria-modal="true" aria-labelledby="gf2-title">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px">
          <div class="modal-title" id="gf2-title">${title}</div>
          <button class="btn-ghost btn-icon" id="gf2-close" aria-label="Close"><i data-lucide="x"></i></button>
        </div>
        <div class="gift-form-grid">
          <div class="form-group full">
            <label for="gf2-desc">Gift Description <span style="color:var(--accent)">*</span></label>
            <input type="text" id="gf2-desc" value="${Utils.escapeHtml(gift?.description||'')}" placeholder="e.g. KitchenAid Mixer, Cash gift, Crystal vase…" maxlength="120">
          </div>
          <div class="form-group">
            <label for="gf2-giver">From (Guest)</label>
            <select id="gf2-giver">
              <option value="">— Enter name manually —</option>
              ${guestOpts}
            </select>
          </div>
          <div class="form-group">
            <label for="gf2-giver-manual">Giver Name <span style="color:var(--text-muted);font-weight:400">(if not on guest list)</span></label>
            <input type="text" id="gf2-giver-manual" value="${Utils.escapeHtml(gift?.giverName||'')}" placeholder="e.g. Aunt Carol" maxlength="80">
          </div>
          <div class="form-group">
            <label for="gf2-amount">Estimated Value</label>
            <input type="number" id="gf2-amount" value="${gift?.amount??''}" min="0" step="10" placeholder="0">
          </div>
          <div class="form-group">
            <label for="gf2-received">Date Received</label>
            <input type="date" id="gf2-received" value="${gift?.receivedDate||Utils.todayISO()}">
          </div>
          <div class="form-group full">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-bottom:0">
              <input type="checkbox" id="gf2-thankyou" ${gift?.thankYouSent?'checked':''} style="width:16px;height:16px;accent-color:var(--accent)">
              <span style="font-size:.875rem;font-weight:600;color:var(--text-heading)">Thank-you note sent</span>
            </label>
          </div>
          <div class="form-group full">
            <label for="gf2-notes">Notes</label>
            <textarea id="gf2-notes" rows="2" placeholder="Any additional details…" maxlength="400">${Utils.escapeHtml(gift?.notes||'')}</textarea>
          </div>
        </div>
        <div class="modal-actions" style="margin-top:24px">
          <button class="btn btn-secondary" id="gf2-cancel">Cancel</button>
          <button class="btn btn-primary" id="gf2-save">
            <i data-lucide="${gift ? 'save' : 'plus'}"></i>
            ${gift ? 'Save Changes' : 'Add Gift'}
          </button>
        </div>
      </div>
    </div>`;
    lucide.createIcons({ el: Utils.el('modal-container') });

    // When a linked guest is chosen, pre-fill the manual name field
    Utils.el('gf2-giver').addEventListener('change', e => {
      if (e.target.value) {
        const d = Store.get();
        const g = d.guests.find(x => x.id === e.target.value);
        if (g) {
          const full = g.name + (g.plusOne && g.plusOneName ? ' & ' + g.plusOneName : '');
          Utils.el('gf2-giver-manual').value = full;
        }
      }
    });
    // Pre-fill on load if editing
    if (gift?.linkedGuestId) Utils.el('gf2-giver').value = gift.linkedGuestId;

    Utils.el('gf2-close').addEventListener('click', () => Modal.close());
    Utils.el('gf2-cancel').addEventListener('click', () => Modal.close());
    Utils.el('modal-backdrop').addEventListener('click', e => { if (e.target === e.currentTarget) Modal.close(); });
    Utils.el('modal-container').addEventListener('keydown', e => { if (e.key === 'Escape') Modal.close(); });
    Utils.el('gf2-save').addEventListener('click', () => this._save(giftId));
    setTimeout(() => Utils.el('gf2-desc')?.focus(), 50);
  },

  _save(giftId) {
    const desc = Utils.el('gf2-desc').value.trim();
    if (!desc) { Utils.el('gf2-desc').focus(); return; }

    const linkedGuestId = Utils.el('gf2-giver').value || null;
    const giverName     = Utils.el('gf2-giver-manual').value.trim();

    const rec = {
      id:            giftId || Utils.generateId('gift'),
      description:   desc,
      linkedGuestId,
      giverName,
      amount:        parseFloat(Utils.el('gf2-amount').value) || 0,
      receivedDate:  Utils.el('gf2-received').value || Utils.todayISO(),
      thankYouSent:  Utils.el('gf2-thankyou').checked,
      notes:         Utils.el('gf2-notes').value.trim(),
      createdAt:     Utils.nowISO(),
    };

    Store.update(d => {
      if (giftId) {
        const idx = d.gifts.findIndex(x => x.id === giftId);
        if (idx >= 0) { rec.createdAt = d.gifts[idx].createdAt; d.gifts[idx] = rec; }
      } else {
        d.gifts.push(rec);
      }
    });

    Modal.close();
    Gifts.render();
  },
};

// =============================================================================
// GIFTS
// =============================================================================
const Gifts = {
  _search: '',
  _filterTY: 'all',   // 'all' | 'sent' | 'pending'
  _listenersBound: false,
  _searchTimer: null,

  render() {
    const data   = Store.get();
    const { gifts, guests, settings } = data;
    const cur    = settings.currency || 'USD';
    const section = Utils.el('section-gifts');
    if (!section) return;

    const guestMap = Object.fromEntries(guests.map(g => [g.id, g]));

    // Enrich gifts with guest info
    const enriched = gifts.map(g => ({
      ...g,
      _guest:    g.linkedGuestId ? guestMap[g.linkedGuestId] : null,
      _declined: g.linkedGuestId && guestMap[g.linkedGuestId]?.rsvp === 'no',
    }));

    const totalValue  = gifts.reduce((s, g) => s + (g.amount || 0), 0);
    const tySent      = gifts.filter(g => g.thankYouSent).length;
    const tyPending   = gifts.length - tySent;
    const tyPct       = gifts.length ? Math.round(tySent / gifts.length * 100) : 0;

    const filtered = this._filtered(enriched);

    const searchVal   = this._search;
    const filterTYVal = this._filterTY;

    section.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Gift Tracker</h1>
          <p class="page-subtitle">${gifts.length} gift${gifts.length!==1?'s':''} logged · ${tyPending} thank-you${tyPending!==1?'s':''} pending</p>
        </div>
        <button class="btn btn-primary" id="btn-add-gift">
          <i data-lucide="plus"></i> Add Gift
        </button>
      </div>

      <div class="gifts-summary-bar">
        <div class="gift-stat">
          <span class="gift-stat-label">Gifts Received</span>
          <span class="gift-stat-value">${gifts.length}</span>
          <span class="gift-stat-sub">total logged</span>
        </div>
        <div class="gift-stat">
          <span class="gift-stat-label">Total Value</span>
          <span class="gift-stat-value">${Utils.formatCurrency(totalValue, cur)}</span>
          <span class="gift-stat-sub">estimated</span>
        </div>
        <div class="gift-stat">
          <span class="gift-stat-label">Thank-Yous Sent</span>
          <span class="gift-stat-value">${tySent} / ${gifts.length}</span>
          <span class="gift-stat-sub">${tyPct}% complete</span>
        </div>
        <div class="gift-stat">
          <span class="gift-stat-label">Still Pending</span>
          <span class="gift-stat-value"${tyPending>0?' style="color:var(--accent)"':''}>${tyPending}</span>
          <span class="gift-stat-sub">thank-you note${tyPending!==1?'s':''} to write</span>
        </div>
      </div>

      <div class="gifts-toolbar">
        <input type="text" id="gift-search" placeholder="Search gifts or givers…" value="${Utils.escapeHtml(searchVal)}" style="flex:1;min-width:180px">
        <select id="gift-filter-ty" style="width:auto;min-width:150px">
          <option value="all"${filterTYVal==='all'?' selected':''}>All Gifts</option>
          <option value="pending"${filterTYVal==='pending'?' selected':''}>Thank-You Pending</option>
          <option value="sent"${filterTYVal==='sent'?' selected':''}>Thank-You Sent</option>
        </select>
        ${tyPending > 0 ? `<button class="btn btn-secondary btn-sm" id="btn-mark-all-ty">Mark All Sent</button>` : ''}
      </div>

      ${filtered.length > 0 ? `
      <div class="gift-header-row">
        <span>Gift</span>
        <span>From</span>
        <span>Value</span>
        <span>Thank-You</span>
        <span></span>
      </div>` : ''}

      <div id="gifts-list">
        ${filtered.length === 0
          ? `<div class="empty-state">
               <i data-lucide="gift" style="width:40px;height:40px;color:var(--accent);opacity:.5"></i>
               <p style="color:var(--text-muted);margin-top:12px">${gifts.length === 0 ? 'No gifts logged yet — click "Add Gift" to start.' : 'No gifts match this filter.'}</p>
             </div>`
          : filtered.map(g => this._rowHtml(g, cur)).join('')
        }
      </div>`;

    lucide.createIcons({ el: section });
    this._bindEvents();
  },

  _rowHtml(g, cur) {
    const giverDisplay = g.giverName || (g._guest ? g._guest.name : '—');
    const tyClass = g.thankYouSent ? 'gift-ty-sent' : 'gift-ty-pending';
    const tyLabel = g.thankYouSent ? '✓ Sent' : 'Pending';

    return `
    <div class="gift-row" data-gift-id="${g.id}">
      <div class="gc-gift-desc">
        <div style="font-weight:600;font-size:.88rem;color:var(--text-heading)">${Utils.escapeHtml(g.description)}</div>
        ${g.notes ? `<div style="font-size:.72rem;color:var(--text-muted)">${Utils.escapeHtml(g.notes)}</div>` : ''}
        ${g.receivedDate ? `<div style="font-size:.7rem;color:var(--text-muted)">${Utils.formatDate(g.receivedDate)}</div>` : ''}
      </div>
      <div class="gc-gift-giver">
        <div style="font-size:.85rem;color:var(--text-body)">${Utils.escapeHtml(giverDisplay)}</div>
        ${g._declined ? `<div class="gift-declined-warn"><i data-lucide="alert-triangle" style="width:10px;height:10px"></i> Guest declined</div>` : ''}
      </div>
      <div class="gc-gift-amount" style="font-size:.88rem;font-weight:600;color:var(--text-heading)">
        ${g.amount ? Utils.formatCurrency(g.amount, cur) : '<span style="color:var(--text-muted)">—</span>'}
      </div>
      <div class="gc-gift-ty">
        <span class="gift-thankyou-badge ${tyClass}" data-toggle-ty="${g.id}" style="cursor:pointer" title="Click to toggle">
          ${tyLabel}
        </span>
      </div>
      <div class="gc-gift-actions gift-actions">
        <button class="btn-ghost btn-icon btn-sm" data-edit-gift="${g.id}" title="Edit"><i data-lucide="edit-2" style="width:13px;height:13px"></i></button>
        <button class="btn-ghost btn-icon btn-sm" style="color:#C0392B" data-delete-gift="${g.id}" title="Delete"><i data-lucide="trash-2" style="width:13px;height:13px"></i></button>
      </div>
    </div>`;
  },

  _filtered(enriched) {
    let list = enriched;
    if (this._search) {
      const q = this._search.toLowerCase();
      list = list.filter(g =>
        g.description.toLowerCase().includes(q) ||
        (g.giverName||'').toLowerCase().includes(q) ||
        (g._guest?.name||'').toLowerCase().includes(q)
      );
    }
    if (this._filterTY === 'sent')    list = list.filter(g => g.thankYouSent);
    if (this._filterTY === 'pending') list = list.filter(g => !g.thankYouSent);
    return list.sort((a, b) => (b.receivedDate||'').localeCompare(a.receivedDate||''));
  },

  _bindEvents() {
    const section = Utils.el('section-gifts');
    if (!section || this._listenersBound) return;
    this._listenersBound = true;

    section.addEventListener('click', e => {
      if (e.target.closest('#btn-add-gift'))  { GiftForm.show(); return; }

      const toggleTY = e.target.closest('[data-toggle-ty]');
      if (toggleTY) {
        const id = toggleTY.dataset.toggleTy;
        Store.update(d => { const g = d.gifts.find(x=>x.id===id); if(g) g.thankYouSent = !g.thankYouSent; });
        this.render(); return;
      }

      const editBtn = e.target.closest('[data-edit-gift]');
      if (editBtn) { GiftForm.show(editBtn.dataset.editGift); return; }

      const delBtn = e.target.closest('[data-delete-gift]');
      if (delBtn) {
        const id = delBtn.dataset.deleteGift;
        const g = Store.get().gifts.find(x => x.id === id);
        Modal.confirm({
          title: 'Delete Gift',
          message: `Remove <strong>${Utils.escapeHtml(g?.description||'this gift')}</strong>? This cannot be undone.`,
          confirmLabel: 'Delete', confirmClass: 'btn-danger',
          onConfirm: () => { Store.update(d => { d.gifts = d.gifts.filter(x=>x.id!==id); }); this.render(); },
        }); return;
      }

      if (e.target.closest('#btn-mark-all-ty')) {
        Modal.confirm({
          title: 'Mark All Thank-Yous Sent',
          message: 'Mark all pending thank-you notes as sent?',
          confirmLabel: 'Mark All Sent',
          onConfirm: () => { Store.update(d => { d.gifts.forEach(g => { g.thankYouSent = true; }); }); this.render(); },
        }); return;
      }
    });

    section.addEventListener('change', e => {
      if (e.target.id === 'gift-filter-ty') { this._filterTY = e.target.value; this.render(); }
    });

    section.addEventListener('keydown', e => {
      if (e.target.id === 'gift-search' && e.key === 'Enter') {
        this._search = e.target.value;
        this.render();
      }
    });
  },
};

// =============================================================================
// SCHEDULE FORM
// =============================================================================
const ScheduleForm = {
  show(entryId = null) {
    const data  = Store.get();
    const entry = entryId ? data.schedule.find(x => x.id === entryId) : null;
    const title = entry ? 'Edit Entry' : 'Add Entry';

    Utils.el('modal-container').innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal-box" style="max-width:500px;width:100%" role="dialog" aria-modal="true" aria-labelledby="sf-title">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px">
          <div class="modal-title" id="sf-title">${title}</div>
          <button class="btn-ghost btn-icon" id="sf-close" aria-label="Close"><i data-lucide="x"></i></button>
        </div>
        <div class="sch-form-grid">
          <div class="form-group">
            <label for="sf-time">Start Time <span style="color:var(--accent)">*</span></label>
            <input type="time" id="sf-time" value="${entry?.time||''}">
          </div>
          <div class="form-group">
            <label for="sf-duration">Duration (minutes)</label>
            <input type="number" id="sf-duration" value="${entry?.duration??''}" min="1" step="5" placeholder="e.g. 30">
          </div>
          <div class="form-group full">
            <label for="sf-title-input">Event / Activity <span style="color:var(--accent)">*</span></label>
            <input type="text" id="sf-title-input" value="${Utils.escapeHtml(entry?.title||'')}" placeholder="e.g. Ceremony begins" maxlength="100">
          </div>
          <div class="form-group full">
            <label for="sf-who">Who's Responsible</label>
            <input type="text" id="sf-who" value="${Utils.escapeHtml(entry?.who||'')}" placeholder="e.g. Officiant, Photographer, Best Man" maxlength="100">
          </div>
          <div class="form-group full">
            <label for="sf-location">Location</label>
            <input type="text" id="sf-location" value="${Utils.escapeHtml(entry?.location||'')}" placeholder="e.g. Garden Terrace, Ballroom" maxlength="100">
          </div>
          <div class="form-group full">
            <label for="sf-notes">Notes</label>
            <textarea id="sf-notes" rows="2" placeholder="Any additional details…" maxlength="400">${Utils.escapeHtml(entry?.notes||'')}</textarea>
          </div>
        </div>
        <div class="modal-actions" style="margin-top:24px">
          <button class="btn btn-secondary" id="sf-cancel">Cancel</button>
          <button class="btn btn-primary" id="sf-save">
            <i data-lucide="${entry ? 'save' : 'plus'}"></i>
            ${entry ? 'Save Changes' : 'Add Entry'}
          </button>
        </div>
      </div>
    </div>`;
    lucide.createIcons({ el: Utils.el('modal-container') });

    Utils.el('sf-close').addEventListener('click', () => Modal.close());
    Utils.el('sf-cancel').addEventListener('click', () => Modal.close());
    Utils.el('modal-backdrop').addEventListener('click', e => { if (e.target === e.currentTarget) Modal.close(); });
    Utils.el('modal-container').addEventListener('keydown', e => { if (e.key === 'Escape') Modal.close(); });
    Utils.el('sf-save').addEventListener('click', () => this._save(entryId));
    setTimeout(() => Utils.el('sf-time')?.focus(), 50);
  },

  _save(entryId) {
    const time  = Utils.el('sf-time').value;
    const title = Utils.el('sf-title-input').value.trim();
    if (!time || !title) {
      if (!time) Utils.el('sf-time').focus();
      else Utils.el('sf-title-input').focus();
      return;
    }

    const rec = {
      id:        entryId || Utils.generateId('sch'),
      time,
      duration:  parseInt(Utils.el('sf-duration').value) || null,
      title,
      who:       Utils.el('sf-who').value.trim(),
      location:  Utils.el('sf-location').value.trim(),
      notes:     Utils.el('sf-notes').value.trim(),
      createdAt: Utils.nowISO(),
    };

    Store.update(d => {
      if (entryId) {
        const idx = d.schedule.findIndex(x => x.id === entryId);
        if (idx >= 0) { rec.createdAt = d.schedule[idx].createdAt; d.schedule[idx] = rec; }
      } else {
        d.schedule.push(rec);
      }
      d.schedule.sort((a, b) => a.time.localeCompare(b.time));
    });

    Modal.close();
    Schedule.render();
  },
};

// =============================================================================
// SCHEDULE
// =============================================================================
const DEFAULT_SCHEDULE = [
  { time:'07:00', duration:60,  title:'Bride & bridal party hair & makeup begins',  who:'Hair & Makeup artist',  location:'Bridal suite',        notes:'' },
  { time:'09:00', duration:30,  title:'Groom & groomsmen get ready',                who:'Groomsmen',             location:'Groom\'s suite',      notes:'' },
  { time:'10:00', duration:30,  title:'Getting-ready photos',                       who:'Photographer',          location:'Bridal suite',        notes:'' },
  { time:'10:30', duration:30,  title:'Florist arrives — ceremony setup',           who:'Florist',               location:'Ceremony space',      notes:'' },
  { time:'11:00', duration:30,  title:'Caterer arrives — reception setup',          who:'Catering team',         location:'Reception hall',      notes:'' },
  { time:'11:30', duration:20,  title:'Guests begin to arrive',                     who:'Ushers',                location:'Ceremony entrance',   notes:'' },
  { time:'12:00', duration:30,  title:'Ceremony begins',                            who:'Officiant',             location:'Ceremony space',      notes:'' },
  { time:'12:30', duration:20,  title:'Processional & vows',                        who:'Officiant, couple',     location:'Ceremony space',      notes:'' },
  { time:'12:50', duration:10,  title:'Ring exchange & pronouncement',              who:'Officiant',             location:'Ceremony space',      notes:'' },
  { time:'13:00', duration:60,  title:'Cocktail hour',                              who:'Catering, DJ/band',     location:'Cocktail terrace',    notes:'Couple joins after photos' },
  { time:'13:00', duration:60,  title:'Couple & wedding party photos',              who:'Photographer',          location:'Garden',              notes:'' },
  { time:'14:00', duration:15,  title:'Guests seated for reception',                who:'Ushers, DJ',            location:'Reception hall',      notes:'' },
  { time:'14:15', duration:10,  title:'Grand entrance',                             who:'DJ, wedding party',     location:'Reception hall',      notes:'' },
  { time:'14:25', duration:10,  title:'First dance',                                who:'Couple, DJ',            location:'Dance floor',         notes:'' },
  { time:'14:35', duration:5,   title:'Welcome speech',                             who:'Best Man / MC',         location:'Reception hall',      notes:'' },
  { time:'14:40', duration:90,  title:'Dinner service',                             who:'Catering team',         location:'Reception hall',      notes:'' },
  { time:'15:00', duration:15,  title:'Toasts & speeches',                          who:'Best Man, Maid of Honor',location:'Reception hall',     notes:'During dinner' },
  { time:'16:10', duration:5,   title:'Cake cutting',                               who:'Couple, photographer',  location:'Reception hall',      notes:'' },
  { time:'16:20', duration:100, title:'Dancing & celebration',                      who:'DJ/band',               location:'Dance floor',         notes:'' },
  { time:'18:00', duration:10,  title:'Bouquet & garter toss',                      who:'MC, couple',            location:'Dance floor',         notes:'' },
  { time:'18:30', duration:30,  title:'Last dances & send-off prep',                who:'Wedding coordinator',   location:'Reception hall',      notes:'' },
  { time:'19:00', duration:10,  title:'Grand exit / send-off',                      who:'All guests',            location:'Main entrance',       notes:'Sparklers or confetti' },
];

const Schedule = {
  _listenersBound: false,

  render() {
    const data = Store.get();
    const section = Utils.el('section-schedule');
    if (!section) return;

    // Seed default schedule if empty
    if (data.schedule.length === 0) {
      Store.update(d => {
        d.schedule = DEFAULT_SCHEDULE.map((e, i) => ({
          id: `sch_default_${i}`,
          ...e,
          createdAt: Utils.nowISO(),
        }));
      });
    }

    const entries = Store.get().schedule.slice().sort((a, b) => a.time.localeCompare(b.time));
    const conflicts = this._findConflicts(entries);

    const weddingDate = data.settings.weddingDate
      ? `<span style="color:var(--text-muted);font-size:.85rem;margin-left:8px">${Utils.formatDate(data.settings.weddingDate)}</span>`
      : '';

    section.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Day-of Schedule ${weddingDate}</h1>
          <p class="page-subtitle">${entries.length} entries${conflicts.size > 0 ? ` · <span style="color:#C0392B">${conflicts.size} time overlap${conflicts.size!==1?'s':''}</span>` : ''}</p>
        </div>
        <button class="btn btn-primary" id="btn-add-sch">
          <i data-lucide="plus"></i> Add Entry
        </button>
      </div>

      ${conflicts.size > 0 ? `
      <div style="background:#FDEBE9;border:1px solid #F5C6CB;border-radius:10px;padding:10px 14px;margin-bottom:16px;font-size:.82rem;color:#7B2C22;display:flex;align-items:center;gap:8px">
        <i data-lucide="alert-triangle" style="width:16px;height:16px;flex-shrink:0"></i>
        <span>${conflicts.size} time overlap${conflicts.size!==1?'s':''} detected — entries marked in red may need adjusting.</span>
      </div>` : ''}

      <div class="schedule-timeline" id="schedule-entries">
        ${entries.length === 0
          ? `<div class="empty-state" style="padding-left:0">
               <i data-lucide="calendar-clock" style="width:40px;height:40px;color:var(--accent);opacity:.5"></i>
               <p style="color:var(--text-muted);margin-top:12px">No schedule entries yet.</p>
             </div>`
          : entries.map(e => this._entryHtml(e, conflicts)).join('')
        }
      </div>`;

    lucide.createIcons({ el: section });
    this._bindEvents();
  },

  _entryHtml(e, conflicts) {
    const isConflict = conflicts.has(e.id);
    const endTime = e.duration ? this._addMinutes(e.time, e.duration) : null;
    const durationLabel = e.duration
      ? (e.duration >= 60
          ? `${Math.floor(e.duration/60)}h${e.duration%60 ? ' '+e.duration%60+'m' : ''}`
          : `${e.duration}m`)
      : '';

    return `
    <div class="schedule-entry${isConflict?' conflict':''}" data-sch-id="${e.id}">
      <div>
        <div class="sch-time">${this._fmt12(e.time)}${endTime ? ` – ${this._fmt12(endTime)}` : ''}</div>
        ${durationLabel ? `<div class="sch-duration">${durationLabel}</div>` : ''}
      </div>
      <div>
        <div class="sch-title">${Utils.escapeHtml(e.title)}</div>
        ${e.who      ? `<div class="sch-who">${Utils.escapeHtml(e.who)}</div>` : ''}
        ${e.location ? `<div class="sch-location"><i data-lucide="map-pin" style="width:10px;height:10px"></i>${Utils.escapeHtml(e.location)}</div>` : ''}
        ${e.notes    ? `<div style="font-size:.72rem;color:var(--text-muted);margin-top:2px">${Utils.escapeHtml(e.notes)}</div>` : ''}
        ${isConflict ? `<div class="sch-conflict-label">⚠ Overlaps with another entry</div>` : ''}
      </div>
      <div class="sch-actions">
        <button class="btn-ghost btn-icon btn-sm" data-edit-sch="${e.id}" title="Edit"><i data-lucide="edit-2" style="width:13px;height:13px"></i></button>
        <button class="btn-ghost btn-icon btn-sm" style="color:#C0392B" data-delete-sch="${e.id}" title="Delete"><i data-lucide="trash-2" style="width:13px;height:13px"></i></button>
      </div>
    </div>`;
  },

  // Returns Set of entry IDs that overlap with any other entry
  _findConflicts(entries) {
    const conflicts = new Set();
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      if (!a.duration) continue;
      const aStart = this._toMins(a.time);
      const aEnd   = aStart + a.duration;
      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        if (!b.duration) continue;
        const bStart = this._toMins(b.time);
        const bEnd   = bStart + b.duration;
        if (aStart < bEnd && bStart < aEnd) {
          conflicts.add(a.id);
          conflicts.add(b.id);
        }
      }
    }
    return conflicts;
  },

  _toMins(t) {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  },

  _addMinutes(t, mins) {
    const total = this._toMins(t) + mins;
    const h = Math.floor(total / 60) % 24;
    const m = total % 60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
  },

  _fmt12(t) {
    const [h, m] = t.split(':').map(Number);
    const ampm = h >= 12 ? 'pm' : 'am';
    const h12  = h % 12 || 12;
    return `${h12}:${String(m).padStart(2,'0')}${ampm}`;
  },

  _bindEvents() {
    const section = Utils.el('section-schedule');
    if (!section || this._listenersBound) return;
    this._listenersBound = true;

    section.addEventListener('click', e => {
      if (e.target.closest('#btn-add-sch')) { ScheduleForm.show(); return; }

      const editBtn = e.target.closest('[data-edit-sch]');
      if (editBtn) { ScheduleForm.show(editBtn.dataset.editSch); return; }

      const delBtn = e.target.closest('[data-delete-sch]');
      if (delBtn) {
        const id = delBtn.dataset.deleteSch;
        const entry = Store.get().schedule.find(x => x.id === id);
        Modal.confirm({
          title: 'Delete Entry',
          message: `Remove <strong>${Utils.escapeHtml(entry?.title||'this entry')}</strong>?`,
          confirmLabel: 'Delete', confirmClass: 'btn-danger',
          onConfirm: () => { Store.update(d => { d.schedule = d.schedule.filter(x=>x.id!==id); }); this.render(); },
        }); return;
      }
    });
  },
};

// =============================================================================
// PWA
// =============================================================================
const PWA = {
  register() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol === 'file:') return;
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  },
};

// =============================================================================
// APP
// =============================================================================
const App = {
  init() {
    PWA.register();
    const data = Store.load();
    if (!data) {
      Onboarding.show();
    } else {
      this.launch();
    }
  },

  launch() {
    const shell = Utils.el('app-shell');
    shell?.classList.remove('hidden');

    // Seed defaults so dashboard panels always have data
    const _d = Store.get();
    if (_d.todos.length === 0) {
      Store.update(d => {
        d.todos = DEFAULT_TODOS.map((t, i) => ({
          id: `todo_default_${i}`, text: t.t, phase: t.p,
          done: false, dueDate: null, createdAt: Utils.nowISO(),
        }));
      });
    }
    if (_d.schedule.length === 0) {
      Store.update(d => {
        d.schedule = DEFAULT_SCHEDULE.map((e, i) => ({
          id: `sch_default_${i}`, ...e, createdAt: Utils.nowISO(),
        }));
      });
    }

    Sidebar.init();
    Router.navigate('dashboard');
    BackupNag.check();

    Utils.el('btn-dismiss-nag')?.addEventListener('click', () => BackupNag.dismiss());
    Utils.el('btn-nag-export')?.addEventListener('click', () => {
      Router.navigate('settings');
      BackupNag.dismiss();
    });
  },

  relaunch() {
    Utils.el('app-shell')?.classList.remove('hidden');
    Sidebar.updateBrand();
    Router.navigate('dashboard');
    Settings.render();
  },
};

document.addEventListener('DOMContentLoaded', () => App.init());
