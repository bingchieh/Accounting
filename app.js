const memoryStore = {};
let storageAvailable = false;
let html5QrCode = null;

if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
}

const DEFAULT_FX_ORDER = ['USD', 'JPY', 'CNY', 'KRW', 'EUR', 'GBP'];
const FX_SYMBOLS = { USD: '$', JPY: '¥', CNY: '¥', KRW: '₩', EUR: '€', GBP: '£' };
const FX_NAMES = { USD: '美金', JPY: '日幣', CNY: '人民幣', KRW: '韓元', EUR: '歐元', GBP: '英鎊' };

function safeGetItem(key) {
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(key);
      storageAvailable = true;
      return val;
    }
  } catch (e) {
    storageAvailable = false;
  }
  return memoryStore[key] || null;
}

function safeSetItem(key, value) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      storageAvailable = true;
      return;
    }
  } catch (e) {
    storageAvailable = false;
  }
  memoryStore[key] = value;
}

function updateStorageStatus() {
  const el = document.getElementById('storageStatus');
  if (!el) return;
  if (storageAvailable) {
    el.textContent = 'LocalStorage 自動儲存中';
    el.style.color = 'var(--text-muted)';
  } else {
    el.textContent = '記憶體模式（若於沙盒預覽重新整理會重置）';
    el.style.color = 'var(--text-muted)';
  }
}

const GRAY_PALETTE = ['#8C8C8C', '#595959', '#383838'];

const DEFAULT_ACCOUNTS = ['中信', '國泰', '聯邦', '元大', '富邦莊敬', '富邦仁愛', '現金', '他人支付'];
const DEFAULT_FREELANCE_CATS = ['演唱會攝影', '平面攝影', '動態錄影', '視訊執行', '剪輯後製', '社群', '其他'];
const DEFAULT_CALC_PRESETS = [
  { id: 'c1', name: '什一奉獻', pct: 10 },
  { id: 'c2', name: '孝親費', pct: 10 },
  { id: 'c3', name: '預留稅金', pct: 10 },
  { id: 'c4', name: '台股手續費 (0.1425%)', pct: 0.1425 },
  { id: 'c5', name: '台股證交稅 (0.3%)', pct: 0.3 }
];

const DEFAULT_DATA = {
  accounts: Object.fromEntries(DEFAULT_ACCOUNTS.map(a => [a, 0])),
  accountList: [...DEFAULT_ACCOUNTS],
  fxOrder: [...DEFAULT_FX_ORDER],
  freelanceCategories: [...DEFAULT_FREELANCE_CATS],
  calcPresets: JSON.parse(JSON.stringify(DEFAULT_CALC_PRESETS)),
  fxCash: { USD: 0, JPY: 0, CNY: 0, KRW: 0, EUR: 0, GBP: 0 },
  fxRates: { USD: 32.85, JPY: 0.2075, CNY: 4.91, KRW: 0.0238, EUR: 35.42, GBP: 42.15 },
  fxExchanges: [],
  monthlyBudget: 50000,
  dividendGoal: 10000,
  showDividendGoal: true,
  showTithe: true,
  titheLastResetDate: '',
  assetSnapshots: [],
  cashflowIncludeInvest: false,
  chartsIncludeInvest: false,
  chartTimeRange: 'month',
  txSubtotalIncludeInvest: false,
  txFilterRange: 'month',
  txViewMode: 'card',
  stocksViewMode: 'table',
  fundsViewMode: 'table',
  stxViewMode: 'table',
  fxViewMode: 'card',
  freelanceViewMode: 'card',
  projectViewMode: 'card',
  txDateSortAsc: false,
  stxDateSortAsc: false,
  stocksSortOrder: 'custom',
  fundsSortOrder: 'custom',
  fixedSortOrder: 'date_desc',
  projectsSortOrder: 'date_desc',
  freelanceSortOrder: 'date_desc',
  freelanceFilter: 'all',
  showClosedStocks: false,
  showClosedFunds: false,
  showArchivedProjects: false,
  stockPrices: {},
  stockYields: {},
  holdingOverrides: {},
  fundPrices: {},
  fundRates: {},
  fundCurrencies: {},
  sectionsOpen: { fixed: true, envelopes: true, project: true, freelance: true },
  envelopes: [],
  transactions: [],
  stockTransactions: [],
  fixedItems: [],
  projects: [],
  freelances: []
};

let data = JSON.parse(JSON.stringify(DEFAULT_DATA));
let categoryChart = null;
let necessaryChart = null;
let accountChart = null;
let assetTrendChart = null;
let currentFixedSign = 'exp';
let activeReceiptUrl = null;

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function formatMoney(n) {
  if (n == null || isNaN(n)) return '$0';
  const s = n < 0 ? '-' : '';
  return s + '$' + Math.abs(Math.round(n)).toLocaleString('zh-TW');
}

function formatPLHtml(pl) {
  const rounded = Math.round(pl || 0);
  if (rounded > 0) {
    return `<span class="bold tabular text-sm" style="color:var(--text)"><span class="text-base font-black mr-0.5">+</span>${formatMoney(rounded)}</span>`;
  } else if (rounded < 0) {
    return `<span class="bold tabular text-sm" style="color:var(--text)"><span class="text-base font-black mr-0.5">-</span>${formatMoney(Math.abs(rounded))}</span>`;
  } else {
    return `<span class="tabular text-sm opacity-60" style="color:var(--text)">$0</span>`;
  }
}

function formatShortDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '--';
  const p = dateStr.split('-');
  if (p.length === 3) return `${p[0].slice(-2)}/${p[1]}/${p[2]}`;
  return dateStr;
}

function parseAmount(str) {
  if (!str || typeof str !== 'string') return 0;
  str = str.trim().replace(/,/g, '');
  try {
    if (!/^[\d\s+\-*/().]+$/.test(str)) return parseFloat(str) || 0;
    const r = Function('"use strict";return(' + str + ')')();
    return typeof r === 'number' && isFinite(r) ? r : 0;
  } catch {
    return parseFloat(str) || 0;
  }
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

function syncDateFromText(val) {
  const trimmed = (val || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    document.getElementById('txDateNative').value = trimmed;
  }
}

function syncDateFromNative(val) {
  document.getElementById('txDateText').value = val;
}

function compressImage(file, maxWidth = 1200, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (e) => {
      const img = new Image();
      img.src = e.target.result;
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
    };
    reader.onerror = reject;
  });
}

async function handleReceiptFileSelect(input, spanId) {
  const span = document.getElementById(spanId);
  if (!span) return;
  if (input.files && input.files[0]) {
    span.textContent = input.files[0].name + ' (已壓縮準備)';
    span.style.color = 'var(--text)';
  } else {
    span.textContent = '未選擇任何檔案';
    span.style.color = 'var(--text-muted)';
  }
}

function saveData() {
  safeSetItem('pf_app_v3', JSON.stringify(data));
  updateStorageStatus();
}

function loadData() {
  const raw = safeGetItem('pf_app_v3');
  if (raw) {
    try {
      const p = JSON.parse(raw);
      data = Object.assign({}, DEFAULT_DATA, p);
      if (!data.accountList || !data.accountList.length) data.accountList = [...DEFAULT_ACCOUNTS];
      if (!data.fxOrder || !data.fxOrder.length) data.fxOrder = [...DEFAULT_FX_ORDER];
      DEFAULT_FX_ORDER.forEach(c => { if (!data.fxOrder.includes(c)) data.fxOrder.push(c); });
      if (!data.freelanceCategories || !data.freelanceCategories.length) data.freelanceCategories = [...DEFAULT_FREELANCE_CATS];
      if (!data.calcPresets || !data.calcPresets.length) data.calcPresets = JSON.parse(JSON.stringify(DEFAULT_CALC_PRESETS));
      if (!data.assetSnapshots) data.assetSnapshots = [];
      data.accountList.forEach(a => { if (data.accounts[a] === undefined) data.accounts[a] = 0; });
      if (!data.fxExchanges) data.fxExchanges = [];
      if (!data.holdingOverrides) data.holdingOverrides = {};
      if (!data.sectionsOpen) data.sectionsOpen = { fixed: true, envelopes: true, project: true, freelance: true };
      if (!data.txFilterRange) data.txFilterRange = 'month';
    } catch {
      data = JSON.parse(JSON.stringify(DEFAULT_DATA));
    }
  }
  updateStorageStatus();
}

function toggleTheme() {
  document.documentElement.classList.toggle('dark');
  const isDark = document.documentElement.classList.contains('dark');
  safeSetItem('pf_theme', isDark ? 'dark' : 'light');
  if (document.getElementById('tab-charts').classList.contains('active')) {
    renderCharts();
    renderAssetTrendChart();
  }
}

function initTheme() {
  const saved = safeGetItem('pf_theme');
  if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
  }
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

function openModal(id) {
  document.getElementById(id)?.classList.remove('hidden');
}

function syncTxRangeUI() {
  const range = data.txFilterRange || 'month';
  document.getElementById('txRange_month')?.classList.toggle('active', range === 'month');
  document.getElementById('txRange_all')?.classList.toggle('active', range === 'all');
}

function switchTab(tab) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  const t = document.getElementById('tab-' + tab);
  if (t) t.classList.add('active');

  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  populateAllAccountSelects();
  populateProjectSelect();
  populateFreelanceCategorySelect();

  if (tab === 'dashboard') {
    populateCalcPresetSelect();
    renderDashboard();
  }
  if (tab === 'transactions') {
    populateEnvelopeSelect();
    onCategoryChange();
    const tday = todayStr();
    if (!document.getElementById('txDateText').value) {
      document.getElementById('txDateText').value = tday;
      document.getElementById('txDateNative').value = tday;
    }
    const isCard = (data.txViewMode || 'card') === 'card';
    document.getElementById('txView_card')?.classList.toggle('active', isCard);
    document.getElementById('txView_table')?.classList.toggle('active', !isCard);
    document.getElementById('txCardView')?.classList.toggle('hidden', !isCard);
    document.getElementById('txTableView')?.classList.toggle('hidden', isCard);

    const incInv = !!data.txSubtotalIncludeInvest;
    document.getElementById('txSub_daily')?.classList.toggle('active', !incInv);
    document.getElementById('txSub_invest')?.classList.toggle('active', incInv);

    syncTxRangeUI();
    if ((data.txFilterRange || 'month') === 'month') {
      const fromEl = document.getElementById('filterDateFrom');
      const toEl = document.getElementById('filterDateTo');
      if (!fromEl.value || !toEl.value) resetTxMonthFilter();
      else renderTransactions();
    } else {
      renderTransactions();
    }
  }
  if (tab === 'investments') {
    const stockChk = document.getElementById('showClosedStocksCheck');
    if (stockChk) stockChk.checked = !!data.showClosedStocks;
    const fundChk = document.getElementById('showClosedFundsCheck');
    if (fundChk) fundChk.checked = !!data.showClosedFunds;
    renderInvestments();
  }
  if (tab === 'stockTx') {
    if (!document.getElementById('stxDate').value) document.getElementById('stxDate').value = todayStr();
    const isCard = (data.stxViewMode || 'table') === 'card';
    document.getElementById('stxView_card')?.classList.toggle('active', isCard);
    document.getElementById('stxView_table')?.classList.toggle('active', !isCard);
    document.getElementById('stxCardView')?.classList.toggle('hidden', !isCard);
    document.getElementById('stxTableView')?.classList.toggle('hidden', isCard);

    if (!document.getElementById('filterStxDateFrom').value) resetStxMonthFilter();
    else renderStockTransactions();
  }
  if (tab === 'fx') {
    const isCard = (data.fxViewMode || 'card') === 'card';
    document.getElementById('fxView_card')?.classList.toggle('active', isCard);
    document.getElementById('fxView_table')?.classList.toggle('active', !isCard);
    document.getElementById('fxHistoryCardView')?.classList.toggle('hidden', !isCard);
    document.getElementById('fxHistoryTableView')?.classList.toggle('hidden', isCard);
    renderFxPage();
  }
  if (tab === 'fixed') {
    renderEnvelopes();
    renderFixedSection();
    renderTitheCard();
  }
  if (tab === 'charts') {
    renderAssetTrendChart();
    renderCharts();
  }
}

function populateAllAccountSelects() {
  const selects = ['txAccount', 'txToAccount', 'filterAccount', 'stxAccount', 'fixedAccount', 'freelanceAccount', 'fxFromAccount', 'fxToAccount', 'modalFxFromAccount', 'modalFxToAccount', 'editTxAccount', 'editStxAccount', 'projTxAccount', 'titheModalAccount'];
  selects.forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const cur = sel.value;
    if (id === 'filterAccount') sel.innerHTML = '<option value="">全部帳戶</option>';
    else if (id === 'txToAccount') sel.innerHTML = '<option value="">不指定（單邊）</option>';
    else sel.innerHTML = '';

    (data.accountList || DEFAULT_ACCOUNTS).forEach(acc => {
      sel.innerHTML += `<option value="${acc}">${acc}</option>`;
    });
    if (['fxFromAccount', 'fxToAccount', 'modalFxFromAccount', 'modalFxToAccount', 'stxAccount', 'editStxAccount'].includes(id)) {
      (data.fxOrder || DEFAULT_FX_ORDER).forEach(c => {
        sel.innerHTML += `<option value="${FX_NAMES[c]}現金">${FX_NAMES[c]}現金 (${c})</option>`;
      });
    }
    if (cur) sel.value = cur;
  });
}

function populateProjectSelect() {
  ['txProject', 'editTxProject'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = '<option value="">日常消費（無專案）</option>';
    (data.projects || []).forEach(p => {
      if (id === 'txProject' && p.status === 'archived') return;
      const suffix = p.status === 'archived' ? '（已結束）' : '';
      sel.innerHTML += `<option value="${p.id}">${p.name}${suffix}</option>`;
    });
    sel.value = cur;
  });
}

function populateEnvelopeSelect() {
  ['txEnvelope', 'editTxEnvelope'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const cur = sel.value;
    sel.innerHTML = '<option value="">不指定</option>';
    (data.envelopes || []).forEach(e => {
      sel.innerHTML += `<option value="${e.id}">${e.name}</option>`;
    });
    sel.value = cur;
  });
}

function populateFreelanceCategorySelect() {
  const sel = document.getElementById('freelanceCategorySelect');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = (data.freelanceCategories || DEFAULT_FREELANCE_CATS).map(c => `<option value="${c}">${c}</option>`).join('');
  if (cur) sel.value = cur;
}

function onCategoryChange() {
  const cat = document.getElementById('txCategory').value;
  const isTransfer = cat === '轉帳/換匯';
  const toWrap = document.getElementById('txToAccountWrap');
  const accLabel = document.getElementById('txAccountLabel');

  if (toWrap) toWrap.classList.toggle('hidden', !isTransfer);
  if (accLabel) accLabel.textContent = isTransfer ? '轉出帳戶' : '帳戶';

  if (!isTransfer) {
    const env = (data.envelopes || []).find(e => e.category === cat);
    if (env) document.getElementById('txEnvelope').value = env.id;
  }
}

/* ==================== 萬用比例計算機 ==================== */
function toggleDashCalc() {
  const body = document.getElementById('dashCalcBody');
  const arrow = document.getElementById('dashCalcArrow');
  if (!body) return;
  const willShow = body.classList.contains('hidden');
  body.classList.toggle('hidden', !willShow);
  if (arrow) arrow.textContent = willShow ? '▼' : '▶';
}

function populateCalcPresetSelect() {
  const sel = document.getElementById('calcPresetSelect');
  if (!sel) return;
  const cur = sel.value;
  sel.innerHTML = (data.calcPresets || DEFAULT_CALC_PRESETS).map(p => `<option value="${p.pct}" data-name="${p.name}">${p.name} (${p.pct}%)</option>`).join('');
  if (cur) sel.value = cur;
  updateRatioCalc();
}

function updateRatioCalc() {
  const amt = parseFloat(document.getElementById('calcAmountInput')?.value) || 0;
  const pct = parseFloat(document.getElementById('calcPresetSelect')?.value) || 0;
  const result = amt * (pct / 100);
  const el = document.getElementById('calcResultDisplay');
  if (el) el.textContent = formatMoney(result);
}

function applyCalcToTx() {
  const amt = parseFloat(document.getElementById('calcAmountInput')?.value) || 0;
  const sel = document.getElementById('calcPresetSelect');
  const pct = parseFloat(sel?.value) || 0;
  const optName = sel?.options[sel.selectedIndex]?.dataset?.name || '';
  const result = Math.round(amt * (pct / 100));
  if (result <= 0) return alert('請先輸入大於 0 的金額');
  switchTab('transactions');
  document.getElementById('txName').value = optName;
  document.getElementById('txAmount').value = '-' + result;
}

function openCalcPresetModal() {
  renderCalcPresetList();
  openModal('calcPresetModal');
}

function renderCalcPresetList() {
  const container = document.getElementById('calcPresetList');
  if (!container) return;
  container.innerHTML = (data.calcPresets || []).map(p => `
    <div class="flex items-center justify-between p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs">
      <span class="bold">${p.name} <span class="tabular opacity-70">(${p.pct}%)</span></span>
      <button onclick="deleteCalcPreset('${p.id}')" class="font-bold" style="color:var(--text-muted)">刪除</button>
    </div>
  `).join('') || '<p class="text-xs text-center py-2" style="color:var(--text-muted)">尚無自訂項目</p>';
}

function addCalcPreset() {
  const name = document.getElementById('newCalcName').value.trim();
  const pct = parseFloat(document.getElementById('newCalcPct').value);
  if (!name || isNaN(pct)) return alert('請輸入項目名稱與有效百分比');
  if (!data.calcPresets) data.calcPresets = [];
  data.calcPresets.push({ id: uid(), name, pct });
  document.getElementById('newCalcName').value = '';
  document.getElementById('newCalcPct').value = '';
  saveData();
  renderCalcPresetList();
  populateCalcPresetSelect();
}

function deleteCalcPreset(id) {
  data.calcPresets = (data.calcPresets || []).filter(p => p.id !== id);
  saveData();
  renderCalcPresetList();
  populateCalcPresetSelect();
}

/* ==================== 什一奉獻（方案一：時間區間歸零法） ==================== */
function calcTithePending() {
  const lastDate = data.titheLastResetDate || '1970-01-01';
  const income = (data.transactions || [])
    .filter(t => t.date && t.date > lastDate && (t.category === '收' || t.category === '息') && t.amount > 0)
    .reduce((s, t) => s + t.amount, 0);
  return Math.round(income * 0.1);
}

function renderTitheCard() {
  const toggle = document.getElementById('titheToggle');
  const body = document.getElementById('titheBody');
  if (!toggle || !body) return;
  toggle.classList.toggle('on', data.showTithe !== false);
  if (data.showTithe === false) {
    body.classList.add('hidden');
  } else {
    body.classList.remove('hidden');
    const pending = calcTithePending();
    document.getElementById('tithePending').textContent = formatMoney(pending);
    document.getElementById('titheLastResetText').textContent = data.titheLastResetDate
      ? `自 ${data.titheLastResetDate} 之後累積`
      : '尚未設定起始日（計算全部收入 10%）';
  }
}

function toggleTitheDisplay() {
  data.showTithe = !data.showTithe;
  saveData();
  renderTitheCard();
}

function openTitheModal() {
  populateAllAccountSelects();
  document.getElementById('titheModalDate').value = todayStr();
  document.getElementById('titheModalAmount').value = calcTithePending() || '';
  document.getElementById('titheModalNote').value = '';
  document.getElementById('titheReceiptFileName').textContent = '未選擇任何檔案';
  document.getElementById('titheReceiptFileName').style.color = 'var(--text-muted)';
  const fileInp = document.getElementById('titheReceiptInput');
  if (fileInp) fileInp.value = '';
  openModal('titheModal');
}

async function saveTitheDonation() {
  const date = document.getElementById('titheModalDate').value || todayStr();
  const amount = Math.abs(parseFloat(document.getElementById('titheModalAmount').value) || 0);
  const account = document.getElementById('titheModalAccount').value;
  const note = document.getElementById('titheModalNote').value.trim();
  const fileInput = document.getElementById('titheReceiptInput');

  if (amount <= 0) return alert('請輸入有效的奉獻金額');

  let receiptData = '';
  if (fileInput && fileInput.files && fileInput.files[0]) {
    receiptData = await compressImage(fileInput.files[0]);
  }

  data.accounts[account] = (data.accounts[account] || 0) - amount;
  data.transactions.push({
    id: uid(), date, name: '什一奉獻',
    amount: -amount, category: '什一', account,
    necessary: 'necessary', note, envelopeId: '', projectId: '', receipt: receiptData
  });
  data.titheLastResetDate = date;

  saveData();
  closeModal('titheModal');
  renderTitheCard();
  renderDashboard();
  renderTransactions();
  alert(`已記錄奉獻 ${formatMoney(amount)}，待奉獻金額已歸零並自 ${date} 起重新計算！`);
}

function resetTitheStartDate() {
  const input = prompt('請輸入新的計算起始日期（格式 YYYY-MM-DD）：', todayStr());
  if (!input) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.trim())) return alert('日期格式錯誤，請使用 YYYY-MM-DD');
  data.titheLastResetDate = input.trim();
  saveData();
  renderTitheCard();
}

/* ==================== 資產快照折線圖 ==================== */
function getCurrentAssetTotals() {
  const twdCash = (data.accountList || DEFAULT_ACCOUNTS).reduce((s, a) => s + (parseFloat(data.accounts[a]) || 0), 0);
  let fxTotalTwd = 0;
  (data.fxOrder || DEFAULT_FX_ORDER).forEach(c => {
    const amt = (data.fxCash && data.fxCash[c]) || 0;
    fxTotalTwd += amt * getCurrencyRate(c);
  });
  const totalCash = twdCash + fxTotalTwd;

  const computed = computePortfolioFromTransactions();
  let totalInvest = 0;
  Object.values(computed.stocks).forEach(s => {
    const ov = data.holdingOverrides[s.symbol];
    const shares = (ov && ov.isLocked) ? ov.shares : s.shares;
    const price = data.stockPrices[s.symbol] !== undefined ? data.stockPrices[s.symbol] : (s.latestPrice || 0);
    totalInvest += shares * price;
  });
  Object.values(computed.funds).forEach(f => {
    const ov = data.holdingOverrides[f.name];
    const units = (ov && ov.isLocked) ? ov.shares : f.units;
    const price = data.fundPrices[f.name] !== undefined ? data.fundPrices[f.name] : (f.latestPrice || 0);
    const rate = getCurrencyRate(f.currency, data.fundRates[f.name]);
    totalInvest += units * price * rate;
  });

  return { twdCash, totalCash, totalInvest, netWorth: totalCash + totalInvest };
}

function maybeAutoRecordSnapshot() {
  const cm = currentMonthStr();
  if (!data.assetSnapshots) data.assetSnapshots = [];
  const exists = data.assetSnapshots.some(s => (s.date || '').startsWith(cm));
  if (!exists) {
    recordAssetSnapshot(false);
  }
}

function recordAssetSnapshot(showAlert = true) {
  const date = todayStr();
  const totals = getCurrentAssetTotals();
  if (!data.assetSnapshots) data.assetSnapshots = [];
  const idx = data.assetSnapshots.findIndex(s => s.date === date);
  const snap = {
    date,
    netWorth: Math.round(totals.netWorth),
    totalCash: Math.round(totals.totalCash),
    totalInvest: Math.round(totals.totalInvest)
  };
  if (idx !== -1) data.assetSnapshots[idx] = snap;
  else data.assetSnapshots.push(snap);
  data.assetSnapshots.sort((a, b) => a.date.localeCompare(b.date));
  saveData();
  renderAssetTrendChart();
  if (showAlert) alert(`已記錄今日資產快照（淨資產：${formatMoney(snap.netWorth)}）`);
}

function renderAssetTrendChart() {
  const canvas = document.getElementById('assetTrendChart');
  if (!canvas) return;
  const metric = document.getElementById('snapshotMetricSelect')?.value || 'netWorth';
  const snaps = [...(data.assetSnapshots || [])].sort((a, b) => a.date.localeCompare(b.date));

  const statusEl = document.getElementById('snapshotStatusText');
  if (statusEl) {
    statusEl.textContent = snaps.length
      ? `已累計 ${snaps.length} 筆快照（最新：${snaps[snaps.length - 1].date}）`
      : '尚無歷史快照，點擊右上角「記錄今日快照」開始追蹤';
  }

  if (assetTrendChart) assetTrendChart.destroy();
  const isDark = document.documentElement.classList.contains('dark');
  const lineColor = isDark ? '#ffffff' : '#18181b';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';

  const labels = snaps.length ? snaps.map(s => formatShortDate(s.date)) : [formatShortDate(todayStr())];
  const values = snaps.length ? snaps.map(s => s[metric] || 0) : [Math.round(getCurrentAssetTotals()[metric] || 0)];

  assetTrendChart = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: values,
        borderColor: lineColor,
        backgroundColor: lineColor,
        borderWidth: 2,
        pointRadius: 3.5,
        tension: 0.25,
        fill: false
      }]
    },
    options: {
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          callbacks: { label: (ctx) => formatMoney(ctx.raw) }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: isDark ? '#a1a1aa' : '#71717a', font: { size: 10 } } },
        y: { grid: { color: gridColor }, ticks: { color: isDark ? '#a1a1aa' : '#71717a', font: { size: 10 } } }
      }
    }
  });
}

/* ==================== 發票 QR 掃描 ==================== */
function parseTaiwanInvoiceQR(text) {
  if (!text || text.length < 29) return null;
  const invoiceNum = text.slice(0, 10);
  const rocDate = text.slice(10, 17);
  const hexTotal = text.slice(29, 37);

  if (/^[A-Z]{2}\d{8}$/.test(invoiceNum) && /^\d{7}$/.test(rocDate)) {
    const rocYear = parseInt(rocDate.slice(0, 3), 10);
    const month = rocDate.slice(3, 5);
    const day = rocDate.slice(5, 7);
    const ceYear = rocYear + 1911;
    const dateFormatted = `${ceYear}-${month}-${day}`;
    const amount = parseInt(hexTotal, 16);
    return { name: `發票 ${invoiceNum}`, date: dateFormatted, amount: isNaN(amount) ? 0 : amount, invoiceNum };
  }
  return null;
}

function openScanModal() {
  openModal('scanModal');
  html5QrCode = new Html5Qrcode("reader");
  html5QrCode.start(
    { facingMode: "environment" },
    { fps: 10, qrbox: { width: 250, height: 250 } },
    (decodedText) => {
      const inv = parseTaiwanInvoiceQR(decodedText);
      if (inv) {
        document.getElementById('txName').value = inv.name;
        document.getElementById('txAmount').value = '-' + inv.amount;
        document.getElementById('txDateText').value = inv.date;
        document.getElementById('txDateNative').value = inv.date;
        document.getElementById('txNote').value = '發票QR碼解析開立日：' + inv.date;
        stopScanner();
        alert(`🎉 發票解析成功！\n號碼：${inv.invoiceNum}\n金額：$${inv.amount}\n日期：${inv.date}`);
      } else {
        document.getElementById('txNote').value = decodedText;
        document.getElementById('txName').value = '掃碼：' + decodedText.slice(0, 10);
        stopScanner();
        alert('掃碼完成，已將原始編號填入備註');
      }
    },
    () => {}
  ).catch(() => {
    alert('無法開啟相機，請檢查相機權限');
    stopScanner();
  });
}

function stopScanner() {
  if (html5QrCode) {
    html5QrCode.stop().then(() => { html5QrCode.clear(); closeModal('scanModal'); }).catch(() => closeModal('scanModal'));
  } else {
    closeModal('scanModal');
  }
}

/* ==================== 外幣與換匯（編輯改為置中彈窗） ==================== */
function getFxAvgCostRate(cur) {
  if (!cur || cur === 'TWD') return 1;
  const twdSpent = (data.fxExchanges || []).filter(x => x.toCur === cur && x.fromCur === 'TWD').reduce((s, x) => s + x.fromAmt, 0);
  const curGot = (data.fxExchanges || []).filter(x => x.toCur === cur && x.fromCur === 'TWD').reduce((s, x) => s + x.toAmt, 0);
  if (curGot > 0) return twdSpent / curGot;
  return getCurrencyRate(cur);
}

function detectAccountCurrency(accName) {
  if (!accName) return 'TWD';
  for (let c of (data.fxOrder || DEFAULT_FX_ORDER)) {
    if (accName === `${FX_NAMES[c]}現金` || accName.includes(`(${c})`)) return c;
  }
  return 'TWD';
}

function calcFxRatePreview() {
  const fromAmt = parseFloat(document.getElementById('fxFromAmount').value) || 0;
  const toAmt = parseFloat(document.getElementById('fxToAmount').value) || 0;
  const fromCur = document.getElementById('fxFromCurrency').value;
  const toCur = document.getElementById('fxToCurrency').value;
  const preview = document.getElementById('fxCalculatedRate');
  if (fromAmt > 0 && toAmt > 0) {
    const decimals = (toCur === 'JPY' || toCur === 'KRW') ? 4 : 2;
    preview.textContent = (fromAmt / toAmt).toFixed(decimals) + ` ${fromCur}/${toCur}`;
  } else {
    preview.textContent = '--';
  }
}

function applyFxBalanceChange(fx, isReverse = false) {
  const m = isReverse ? -1 : 1;
  if (!data.fxCash) data.fxCash = { USD: 0, JPY: 0, CNY: 0, KRW: 0, EUR: 0, GBP: 0 };

  if (fx.fromCur === 'TWD') data.accounts[fx.fromAcc] = (data.accounts[fx.fromAcc] || 0) - m * fx.fromAmt;
  else if (data.fxCash[fx.fromCur] !== undefined) data.fxCash[fx.fromCur] = Math.max(0, (data.fxCash[fx.fromCur] || 0) - m * fx.fromAmt);

  if (fx.toCur === 'TWD') data.accounts[fx.toAcc] = (data.accounts[fx.toAcc] || 0) + m * fx.toAmt;
  else if (data.fxCash[fx.toCur] !== undefined) data.fxCash[fx.toCur] = Math.max(0, (data.fxCash[fx.toCur] || 0) + m * fx.toAmt);
}

function openFxEdit(id) {
  const fx = data.fxExchanges.find(x => x.id === id);
  if (!fx) return;
  populateAllAccountSelects();
  document.getElementById('modalFxEditId').value = fx.id;
  document.getElementById('modalFxDate').value = fx.date || todayStr();
  document.getElementById('modalFxFromCurrency').value = fx.fromCur || 'TWD';
  document.getElementById('modalFxFromAccount').value = fx.fromAcc;
  document.getElementById('modalFxFromAmount').value = fx.fromAmt;
  document.getElementById('modalFxToCurrency').value = fx.toCur || 'JPY';
  document.getElementById('modalFxToAccount').value = fx.toAcc;
  document.getElementById('modalFxToAmount').value = fx.toAmt;
  document.getElementById('modalFxNote').value = fx.note || '';
  openModal('fxEditModal');
}

function saveFxModalEdit() {
  const editId = document.getElementById('modalFxEditId').value;
  const oldFx = data.fxExchanges.find(x => x.id === editId);
  if (!oldFx) return;

  const date = document.getElementById('modalFxDate').value || todayStr();
  const fromCur = document.getElementById('modalFxFromCurrency').value;
  const fromAcc = document.getElementById('modalFxFromAccount').value;
  const fromAmt = parseFloat(document.getElementById('modalFxFromAmount').value) || 0;
  const toCur = document.getElementById('modalFxToCurrency').value;
  const toAcc = document.getElementById('modalFxToAccount').value;
  const toAmt = parseFloat(document.getElementById('modalFxToAmount').value) || 0;
  const note = document.getElementById('modalFxNote').value.trim();

  if (fromAmt <= 0 || toAmt <= 0) return alert('請輸入有效的換匯金額');

  applyFxBalanceChange(oldFx, true);
  oldFx.date = date; oldFx.fromCur = fromCur; oldFx.fromAcc = fromAcc; oldFx.fromAmt = fromAmt;
  oldFx.toCur = toCur; oldFx.toAcc = toAcc; oldFx.toAmt = toAmt; oldFx.rate = fromAmt / toAmt; oldFx.note = note;
  applyFxBalanceChange(oldFx, false);

  const linkedTx = data.transactions.find(t => oldFx.linkedTxId && t.id === oldFx.linkedTxId);
  if (linkedTx) {
    linkedTx.date = date;
    linkedTx.name = `換匯：${fromAcc} (${fromCur}) ➔ ${toAcc} (${toAmt.toLocaleString()} ${toCur})`;
    linkedTx.amount = fromCur === 'TWD' ? -fromAmt : (toCur === 'TWD' ? toAmt : 0);
    linkedTx.account = fromAcc;
    linkedTx.note = note;
  }

  saveData();
  closeModal('fxEditModal');
  renderFxPage();
  renderDashboard();
  renderTransactions();
}

function saveFxExchange() {
  const date = document.getElementById('fxDate').value || todayStr();
  const fromCur = document.getElementById('fxFromCurrency').value;
  const fromAcc = document.getElementById('fxFromAccount').value;
  const fromAmt = parseFloat(document.getElementById('fxFromAmount').value) || 0;
  const toCur = document.getElementById('fxToCurrency').value;
  const toAcc = document.getElementById('fxToAccount').value;
  const toAmt = parseFloat(document.getElementById('fxToAmount').value) || 0;
  const note = document.getElementById('fxNote').value.trim();

  if (fromAmt <= 0 || toAmt <= 0) return alert('請輸入有效的換匯金額');
  if (fromCur === toCur && fromAcc === toAcc) return alert('同幣別且同帳戶無須換匯');

  const rate = fromAmt / toAmt;
  const linkedTxId = uid();
  const newFx = { id: uid(), date, fromCur, fromAcc, fromAmt, toCur, toAcc, toAmt, rate, note, linkedTxId, createdAt: Date.now() };
  applyFxBalanceChange(newFx, false);
  data.fxExchanges.push(newFx);

  data.transactions.push({
    id: linkedTxId, date,
    name: `換匯：${fromAcc} (${fromCur}) ➔ ${toAcc} (${toAmt.toLocaleString()} ${toCur})`,
    amount: fromCur === 'TWD' ? -fromAmt : (toCur === 'TWD' ? toAmt : 0),
    category: '轉帳/換匯', account: fromAcc,
    necessary: 'necessary', note, envelopeId: '', projectId: '', receipt: ''
  });

  document.getElementById('fxFromAmount').value = '';
  document.getElementById('fxToAmount').value = '';
  document.getElementById('fxNote').value = '';
  calcFxRatePreview();
  saveData();
  renderFxPage();
  renderDashboard();
  renderTransactions();
}

function deleteFxExchange(id) {
  const fx = data.fxExchanges.find(x => x.id === id);
  if (!fx) return;
  if (!confirm('確定刪除此換匯紀錄？帳戶與外幣餘額將自動回滾')) return;
  applyFxBalanceChange(fx, true);
  if (fx.linkedTxId) data.transactions = data.transactions.filter(t => t.id !== fx.linkedTxId);
  data.fxExchanges = data.fxExchanges.filter(x => x.id !== id);
  saveData();
  renderFxPage();
  renderDashboard();
  renderTransactions();
}

function setFxViewMode(mode) {
  data.fxViewMode = mode;
  document.getElementById('fxView_card')?.classList.toggle('active', mode === 'card');
  document.getElementById('fxView_table')?.classList.toggle('active', mode === 'table');
  saveData();
  renderFxPage();
}

function renderFxPage() {
  if (data.fxRates) {
    document.getElementById('fx_usd_display').textContent = `USD ${(data.fxRates.USD || 32.85).toFixed(2)}`;
    document.getElementById('fx_eur_display').textContent = `EUR ${(data.fxRates.EUR || 35.42).toFixed(2)}`;
    document.getElementById('fx_gbp_display').textContent = `GBP ${(data.fxRates.GBP || 42.15).toFixed(2)}`;
    document.getElementById('fx_cny_display').textContent = `CNY ${(data.fxRates.CNY || 4.91).toFixed(2)}`;
    document.getElementById('fx_jpy_display').textContent = `JPY ${(data.fxRates.JPY || 0.2075).toFixed(4)}`;
    document.getElementById('fx_krw_display').textContent = `KRW ${(data.fxRates.KRW || 0.0238).toFixed(4)}`;
  }

  (data.fxOrder || DEFAULT_FX_ORDER).forEach(cur => {
    const el = document.getElementById('avgCost_' + cur);
    if (!el) return;
    const twdSpent = data.fxExchanges.filter(x => x.toCur === cur && x.fromCur === 'TWD').reduce((s, x) => s + x.fromAmt, 0);
    const curGot = data.fxExchanges.filter(x => x.toCur === cur && x.fromCur === 'TWD').reduce((s, x) => s + x.toAmt, 0);
    const decimals = (cur === 'JPY' || cur === 'KRW') ? 4 : 2;
    el.textContent = curGot > 0 ? (twdSpent / curGot).toFixed(decimals) : '--';
  });

  if (!document.getElementById('fxDate').value) document.getElementById('fxDate').value = todayStr();

  const sortedFx = [...data.fxExchanges].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const isCard = data.fxViewMode === 'card';
  document.getElementById('fxHistoryCardView').classList.toggle('hidden', !isCard);
  document.getElementById('fxHistoryTableView').classList.toggle('hidden', isCard);

  if (isCard) {
    document.getElementById('fxHistoryCardView').innerHTML = sortedFx.map(x => {
      const decimals = (x.toCur === 'JPY' || x.toCur === 'KRW') ? 4 : 2;
      return `
        <div class="pill p-3 text-xs space-y-1">
          <div class="flex justify-between items-center">
            <span class="bold tabular">${formatShortDate(x.date)} ｜ 匯率 ${(x.rate || 0).toFixed(decimals)}</span>
            <div class="flex items-center gap-1.5 shrink-0 text-xs font-semibold" style="color:var(--text-muted)">
              <button onclick="openFxEdit('${x.id}')">編</button>
              <span>｜</span>
              <button onclick="deleteFxExchange('${x.id}')">刪</button>
            </div>
          </div>
          <div class="bold text-sm tabular">${x.fromAmt.toLocaleString()} ${x.fromCur} ➔ ${x.toAmt.toLocaleString()} ${x.toCur}</div>
          <div class="font-normal text-[11px]" style="color:var(--text-muted)">${x.fromAcc} ➔ ${x.toAcc}</div>
          ${x.note ? `<div class="text-[11px] font-semibold pt-0.5" style="color:var(--text-muted)">備註：${x.note}</div>` : ''}
        </div>`;
    }).join('') || '<p class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無換匯紀錄</p>';
  } else {
    document.getElementById('fxHistoryTableBody').innerHTML = sortedFx.map(x => {
      const decimals = (x.toCur === 'JPY' || x.toCur === 'KRW') ? 4 : 2;
      const twdCost = x.fromCur === 'TWD' ? x.fromAmt : (x.toCur === 'TWD' ? x.toAmt : Math.round(x.fromAmt * (data.fxRates[x.fromCur] || 1)));
      return `
        <tr class="whitespace-nowrap">
          <td class="tabular font-bold">${formatShortDate(x.date)}</td>
          <td class="tabular text-right">${x.fromAmt.toLocaleString()} ${x.fromCur}</td>
          <td class="tabular text-right">${x.toAmt.toLocaleString()} ${x.toCur}</td>
          <td class="tabular font-bold text-left">${(x.rate || 0).toFixed(decimals)}</td>
          <td class="tabular heavy text-right">${formatMoney(twdCost)}</td>
          <td class="font-normal text-left" style="color:var(--text-muted)">${x.fromAcc} ➔ ${x.toAcc}</td>
          <td class="text-left" style="color:var(--text-muted)">${x.note || '-'}</td>
          <td class="text-center">
            <span class="text-xs font-semibold" style="color:var(--text-muted)">
              <button onclick="openFxEdit('${x.id}')">編</button> ｜ <button onclick="deleteFxExchange('${x.id}')">刪</button>
            </span>
          </td>
        </tr>`;
    }).join('') || '<tr><td colspan="8" class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無換匯紀錄</td></tr>';
  }
}

async function refreshAllAssets() {
  const icon = document.getElementById('refreshAssetIcon');
  if (icon) icon.classList.add('spinning');
  await updateFxRates();
  await updateStockPrices();
  setTimeout(() => {
    if (icon) icon.classList.remove('spinning');
    alert('🎉 已完成最新股票報價與外幣匯率同步！');
  }, 750);
}

/* ==================== 投資交易流水帳（含動態累積股數） ==================== */
function setStxFilterRange(range) {
  const btnMonth = document.getElementById('stxRange_month');
  const btnAll = document.getElementById('stxRange_all');
  if (range === 'month') {
    btnMonth?.classList.add('active');
    btnAll?.classList.remove('active');
    resetStxMonthFilter();
  } else {
    btnAll?.classList.add('active');
    btnMonth?.classList.remove('active');
    document.getElementById('filterStxDateFrom').value = '';
    document.getElementById('filterStxDateTo').value = '';
    renderStockTransactions();
  }
}

function resetStxMonthFilter() {
  const cm = currentMonthStr();
  const d = new Date();
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  document.getElementById('filterStxDateFrom').value = `${cm}-01`;
  document.getElementById('filterStxDateTo').value = `${cm}-${String(lastDay).padStart(2, '0')}`;
  renderStockTransactions();
}

function resetStxFilters() {
  document.getElementById('filterStxDateFrom').value = '';
  document.getElementById('filterStxDateTo').value = '';
  document.getElementById('filterStxType').value = '';
  document.getElementById('filterStxKeyword').value = '';
  document.getElementById('stxRange_all')?.classList.add('active');
  document.getElementById('stxRange_month')?.classList.remove('active');
  renderStockTransactions();
}

function setStxViewMode(mode) {
  data.stxViewMode = mode;
  document.getElementById('stxView_card')?.classList.toggle('active', mode === 'card');
  document.getElementById('stxView_table')?.classList.toggle('active', mode === 'table');
  saveData();
  renderStockTransactions();
}

function toggleStxDateSort() {
  data.stxDateSortAsc = !data.stxDateSortAsc;
  saveData();
  renderStockTransactions();
}

function renderStockTransactions() {
  // 先依日期由舊到新計算每一筆交易當下的「累積股數」
  const runningSharesMap = {};
  const cumSharesById = {};
  [...data.stockTransactions]
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
    .forEach(t => {
      const sym = (t.symbol || '').trim();
      const prev = runningSharesMap[sym] || 0;
      const sh = Math.abs(t.shares || 0);
      let next = prev;
      if (t.type === '買入') next = prev + sh;
      else if (t.type === '賣出') next = Math.max(0, prev - sh);
      runningSharesMap[sym] = next;
      cumSharesById[t.id] = next;
    });

  const from = document.getElementById('filterStxDateFrom').value;
  const to = document.getElementById('filterStxDateTo').value;
  const type = document.getElementById('filterStxType').value;
  const kw = document.getElementById('filterStxKeyword').value.trim().toLowerCase();

  let list = [...data.stockTransactions];
  if (from) list = list.filter(t => t.date >= from);
  if (to) list = list.filter(t => t.date <= to);
  if (type) list = list.filter(t => t.type === type);
  if (kw) list = list.filter(t => (t.symbol || '').toLowerCase().includes(kw) || (t.account || '').toLowerCase().includes(kw) || (t.note || '').toLowerCase().includes(kw));

  list.sort((a, b) => data.stxDateSortAsc ? (a.date || '').localeCompare(b.date || '') : (b.date || '').localeCompare(a.date || ''));

  const arrowEl = document.getElementById('stxSortArrow');
  if (arrowEl) arrowEl.textContent = data.stxDateSortAsc ? '▲' : '▼';

  const buyTotal = list.filter(t => t.type === '買入').reduce((s, t) => s + (t.totalCost !== undefined ? t.totalCost : t.total), 0);
  const sellTotal = list.filter(t => t.type === '賣出').reduce((s, t) => s + (t.totalCost !== undefined ? t.totalCost : t.total), 0);
  const divTotal = list.filter(t => t.type === '配息').reduce((s, t) => s + (t.totalCost !== undefined ? t.totalCost : t.total), 0);
  const plTotal = (sellTotal + divTotal) - buyTotal;

  document.getElementById('stxPeriodSummaryText').innerHTML = `
    <div class="pill p-2"><span style="color:var(--text-muted)">總買入</span> <strong class="block bold text-sm mt-0.5" style="color:var(--text)">${formatMoney(buyTotal)}</strong></div>
    <div class="pill p-2"><span style="color:var(--text-muted)">總賣出</span> <strong class="block bold text-sm mt-0.5" style="color:var(--text)">${formatMoney(sellTotal)}</strong></div>
    <div class="pill p-2"><span style="color:var(--text-muted)">總配息</span> <strong class="block bold text-sm mt-0.5" style="color:var(--text)">${formatMoney(divTotal)}</strong></div>
    <div class="pill p-2"><span style="color:var(--text-muted)">結算損益</span> <strong class="block bold text-sm mt-0.5">${formatPLHtml(plTotal)}</strong></div>
  `;

  const isCard = data.stxViewMode === 'card';
  document.getElementById('stxTableView').classList.toggle('hidden', isCard);
  document.getElementById('stxCardView').classList.toggle('hidden', !isCard);

  if (isCard) {
    document.getElementById('stxCardView').innerHTML = list.map(t => `
      <div class="pill p-3 space-y-1.5 text-xs">
        <div class="flex justify-between items-center">
          <div>
            <span class="tabular font-bold">${formatShortDate(t.date)}</span>
            <span class="badge ${t.type === '買入' ? 'badge-nec' : 'badge-non'} ml-1">${t.type}</span>
            <strong class="text-sm bold ml-1.5">${t.symbol}</strong>
          </div>
          <div class="flex items-center gap-1.5 font-semibold text-xs" style="color:var(--text-muted)">
            <button onclick="openStockTxEditModal('${t.id}')">編</button>
            <span>｜</span>
            <button onclick="deleteStockTransaction('${t.id}')">刪</button>
          </div>
        </div>
        <div class="flex justify-between items-center tabular font-semibold" style="color:var(--text-muted)">
          <span>${t.shares} 股/單位（累積 ${Number(cumSharesById[t.id] || 0).toLocaleString()}）× $${t.price}</span>
          <strong class="bold text-sm" style="color:var(--text)">${formatMoney(t.totalCost !== undefined ? t.totalCost : t.total)}</strong>
        </div>
        ${t.note ? `<div class="text-[11px] font-semibold" style="color:var(--text-muted)">備註：${t.note}</div>` : ''}
      </div>
    `).join('') || '<p class="text-center py-6 text-xs font-semibold" style="color:var(--text-muted)">尚無交易紀錄</p>';
  } else {
    document.getElementById('stockTxTableBody').innerHTML = list.map(t => `
      <tr class="whitespace-nowrap">
        <td class="px-3 tabular bold sticky-col" style="color:var(--text-muted)">${formatShortDate(t.date)}</td>
        <td class="px-3 font-semibold">${t.account}</td>
        <td class="px-2"><span class="badge ${t.type === '買入' ? 'badge-nec' : 'badge-non'}">${t.type}</span></td>
        <td class="px-3 bold">${t.symbol}</td>
        <td class="px-3 tabular text-right">${t.shares || 0}</td>
        <td class="px-3 tabular text-right" style="color:var(--text-muted)">${Number(cumSharesById[t.id] || 0).toLocaleString()}</td>
        <td class="px-3 tabular text-right">${t.price || 0}</td>
        <td class="px-3 tabular text-right">${formatMoney(t.total)}</td>
        <td class="px-3 tabular text-right">${formatMoney(t.fee)}</td>
        <td class="px-3 tabular text-right">${formatMoney(t.tax)}</td>
        <td class="px-3 tabular bold text-right" style="color:var(--text)">${formatMoney(t.totalCost !== undefined ? t.totalCost : t.total)}</td>
        <td class="px-3 text-center">
          <span class="text-xs font-semibold" style="color:var(--text-muted)">
            <button onclick="openStockTxEditModal('${t.id}')">編</button> ｜ <button onclick="deleteStockTransaction('${t.id}')">刪</button>
          </span>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="12" class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無交易紀錄</td></tr>';
  }
}

/* ==================== 國泰 PDF 對帳單匯入（自動試大小寫） ==================== */
async function importBrokerPDF(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (typeof pdfjsLib === 'undefined') {
    alert('PDF 解析套件尚未載入，請檢查網路連線後重試');
    event.target.value = '';
    return;
  }

  const buffer = await file.arrayBuffer();
  let pdfDoc = null;

  try {
    pdfDoc = await pdfjsLib.getDocument({ data: buffer }).promise;
  } catch (err) {
    if (err.name === 'PasswordException') {
      const rawPwd = prompt('此 PDF 已加密，請輸入解鎖密碼（通常為身分證字號）：');
      if (!rawPwd) { event.target.value = ''; return; }
      const cleanPwd = rawPwd.trim();
      const candidates = [cleanPwd, cleanPwd.toUpperCase(), cleanPwd.toLowerCase()];
      let unlocked = false;

      for (const pwd of candidates) {
        try {
          pdfDoc = await pdfjsLib.getDocument({ data: buffer, password: pwd }).promise;
          unlocked = true;
          break;
        } catch (e2) {}
      }
      if (!unlocked) {
        alert('密碼錯誤，無法開啟 PDF。\n建議用手機打開後「列印 ➔ 另存為無密碼 PDF」，或改用旁邊的「匯入截圖 (AI)」！');
        event.target.value = '';
        return;
      }
    } else {
      alert('無法讀取 PDF：' + err.message);
      event.target.value = '';
      return;
    }
  }

  let fullText = '';
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const tc = await page.getTextContent();
    fullText += tc.items.map(i => i.str).join(' ') + '\n';
  }

  const nameToCode = {};
  const codeRegex = /\b([0-9]{4,6}[A-Z]?)\s+([\u4e00-\u9fa5A-Za-z0-9]+)/g;
  let m;
  while ((m = codeRegex.exec(fullText)) !== null) nameToCode[m[2]] = m[1];

  const txRegex = /([\u4e00-\u9fa5A-Za-z0-9]+)\s+(集買|集賣|現買|現賣|買進|賣出)\s+([\d,]+)\s+([\d.]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)/g;
  const parsed = [];
  while ((m = txRegex.exec(fullText)) !== null) {
    const rawName = m[1];
    const typeStr = m[2].includes('賣') ? '賣出' : '買入';
    const shares = parseFloat(m[3].replace(/,/g, '')) || 0;
    const price = parseFloat(m[4].replace(/,/g, '')) || 0;
    const total = parseFloat(m[5].replace(/,/g, '')) || 0;
    const fee = parseFloat(m[6].replace(/,/g, '')) || 0;
    const tax = parseFloat(m[7].replace(/,/g, '')) || 0;
    const symbol = nameToCode[rawName] || rawName;
    if (shares > 0 && total > 0) parsed.push({ symbol, rawName, type: typeStr, shares, price, total, fee, tax });
  }

  if (!parsed.length) {
    alert('未偵測到標準的國泰證券買賣明細格式。');
    event.target.value = '';
    return;
  }

  const defaultAcc = document.getElementById('stxAccount')?.value || ((data.accountList || []).includes('國泰') ? '國泰' : data.accountList[0]);
  const preview = parsed.map((p, i) => `${i + 1}. [${p.type}] ${p.symbol} ${p.shares}股 @${p.price} (手續費$${p.fee})`).join('\n');
  if (!confirm(`偵測到 ${parsed.length} 筆交易（將入帳至「${defaultAcc}」）：\n\n${preview}\n\n是否確定匯入？`)) {
    event.target.value = '';
    return;
  }

  const date = document.getElementById('stxDate')?.value || todayStr();
  parsed.forEach(p => {
    const totalCost = p.type === '買入' ? (p.total + p.fee) : (p.total - p.fee - p.tax);
    const linkedTxId = uid();
    data.stockTransactions.push({
      id: uid(), date, account: defaultAcc, assetType: '股票', type: p.type,
      symbol: p.symbol, shares: p.shares, price: p.price, fee: p.fee, tax: p.tax,
      total: p.total, totalCost, origNet: totalCost, accCur: 'TWD',
      note: `PDF對帳單匯入 (${p.rawName})`, linkedTxId
    });
    const txAmt = p.type === '買入' ? -totalCost : totalCost;
    data.accounts[defaultAcc] = (data.accounts[defaultAcc] || 0) + txAmt;
    data.transactions.push({
      id: linkedTxId, date, name: `${p.symbol}（${p.type}）`,
      amount: txAmt, category: p.type === '買入' ? '投' : '折',
      account: defaultAcc, necessary: 'necessary',
      note: `${p.shares}股 @ ${p.price} TWD PDF匯入`, envelopeId: '', projectId: '', receipt: ''
    });
  });

  saveData();
  renderStockTransactions();
  renderInvestments();
  renderDashboard();
  renderTransactions();
  alert(`🎉 成功匯入 ${parsed.length} 筆證券交易！`);
  event.target.value = '';
}

/* ==================== 對帳單截圖 AI 匯入（Gemini API） ==================== */
async function importBrokerImageAI(event) {
  const file = event.target.files[0];
  if (!file) return;

  let apiKey = safeGetItem('pf_gemini_api_key');
  if (!apiKey) {
    apiKey = prompt('請輸入你的 Gemini API Key（只會存在你的瀏覽器本機，不會上傳到其他地方）：');
    if (!apiKey || !apiKey.trim()) { event.target.value = ''; return; }
    apiKey = apiKey.trim();
    safeSetItem('pf_gemini_api_key', apiKey);
  }

  try {
    const base64Data = await compressImage(file, 1600, 0.9);
    const pureBase64 = base64Data.split(',')[1];

    const promptText = `這是一張台灣券商（如國泰證券）的對帳單截圖。請擷取所有「買賣交易明細」，並嚴格只回傳一個 JSON 陣列，不要有任何 Markdown 標記或其他文字。每個物件包含以下欄位：
- symbol: 股票代號或名稱（字串，若有代號優先填代號）
- rawName: 截圖上的原始中文股名
- type: "買入" 或 "賣出"
- shares: 股數（數字）
- price: 成交單價（數字）
- total: 成交價金（數字）
- fee: 手續費（數字，沒有填 0）
- tax: 交易稅（數字，沒有填 0）`;

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }, { inline_data: { mime_type: 'image/jpeg', data: pureBase64 } }] }]
      })
    });

    const json = await res.json();
    const rawReply = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleanedJson = rawReply.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleanedJson);

    if (!Array.isArray(parsed) || !parsed.length) {
      alert('AI 沒有在圖片中偵測到有效的交易明細，請確認截圖是否清晰。');
      event.target.value = '';
      return;
    }

    const defaultAcc = document.getElementById('stxAccount')?.value || ((data.accountList || []).includes('國泰') ? '國泰' : data.accountList[0]);
    const preview = parsed.map((p, i) => `${i + 1}. [${p.type}] ${p.symbol} ${p.shares}股 @${p.price} (手續費$${p.fee})`).join('\n');
    if (!confirm(`AI 辨識出 ${parsed.length} 筆交易（將入帳至「${defaultAcc}」）：\n\n${preview}\n\n是否確定匯入？`)) {
      event.target.value = '';
      return;
    }

    const date = document.getElementById('stxDate')?.value || todayStr();
    parsed.forEach(p => {
      const totalCost = p.type === '買入' ? (p.total + p.fee) : (p.total - p.fee - p.tax);
      const linkedTxId = uid();
      data.stockTransactions.push({
        id: uid(), date, account: defaultAcc, assetType: '股票', type: p.type,
        symbol: p.symbol, shares: p.shares, price: p.price, fee: p.fee, tax: p.tax,
        total: p.total, totalCost, origNet: totalCost, accCur: 'TWD',
        note: `截圖AI匯入 (${p.rawName || p.symbol})`, linkedTxId
      });
      const txAmt = p.type === '買入' ? -totalCost : totalCost;
      data.accounts[defaultAcc] = (data.accounts[defaultAcc] || 0) + txAmt;
      data.transactions.push({
        id: linkedTxId, date, name: `${p.symbol}（${p.type}）`,
        amount: txAmt, category: p.type === '買入' ? '投' : '折',
        account: defaultAcc, necessary: 'necessary',
        note: `${p.shares}股 @ ${p.price} TWD 截圖AI匯入`, envelopeId: '', projectId: '', receipt: ''
      });
    });

    saveData();
    renderStockTransactions();
    renderInvestments();
    renderDashboard();
    renderTransactions();
    alert(`🎉 成功匯入 ${parsed.length} 筆交易！`);
  } catch (err) {
    alert('辨識失敗：' + err.message + '\n（請確認 API Key 是否正確，或截圖是否包含完整交易欄位）');
  }
  event.target.value = '';
}

/* ==================== 固定收支 / 專案 / 接案 ==================== */
function setFixedSign(sign) {
  currentFixedSign = sign;
  document.getElementById('fixedSign_exp')?.classList.toggle('active', sign === 'exp');
  document.getElementById('fixedSign_inc')?.classList.toggle('active', sign === 'inc');
}

function openFixedModal(id = null) {
  document.getElementById('fixedEditId').value = id || '';
  document.getElementById('fixedModalTitle').textContent = id ? '編輯固定收支項目' : '新增固定收支項目';
  if (id) {
    const f = data.fixedItems.find(x => x.id === id);
    if (f) {
      document.getElementById('fixedName').value = f.name;
      setFixedSign(f.amount < 0 ? 'exp' : 'inc');
      document.getElementById('fixedAmount').value = Math.abs(f.amount);
      document.getElementById('fixedAccount').value = f.account;
      document.getElementById('fixedCategory').value = f.category;
      document.getElementById('fixedNote').value = f.note || '';
    }
  } else {
    document.getElementById('fixedName').value = '';
    setFixedSign('exp');
    document.getElementById('fixedAmount').value = '';
    document.getElementById('fixedNote').value = '';
  }
  openModal('fixedModal');
}

function saveFixed() {
  const id = document.getElementById('fixedEditId').value;
  const name = document.getElementById('fixedName').value.trim();
  const rawAmt = Math.abs(parseFloat(document.getElementById('fixedAmount').value) || 0);
  const amount = currentFixedSign === 'exp' ? -rawAmt : rawAmt;
  const account = document.getElementById('fixedAccount').value;
  const category = document.getElementById('fixedCategory').value;
  const note = document.getElementById('fixedNote').value.trim();
  if (!name) return alert('請輸入名稱');
  if (id) {
    const f = data.fixedItems.find(x => x.id === id);
    if (f) { f.name = name; f.amount = amount; f.account = account; f.category = category; f.note = note; }
  } else {
    data.fixedItems.push({ id: uid(), name, amount, account, category, note, createdAt: Date.now() });
  }
  saveData();
  closeModal('fixedModal');
  renderFixedSection();
}

function deleteFixed(id) {
  data.fixedItems = data.fixedItems.filter(f => f.id !== id);
  saveData();
  renderFixedSection();
}

function applyFixed(id) {
  const f = data.fixedItems.find(x => x.id === id);
  if (!f) return;
  data.accounts[f.account] = (data.accounts[f.account] || 0) + f.amount;
  data.transactions.push({
    id: uid(), date: todayStr(), name: f.name + '（固定）',
    amount: f.amount, category: f.category, account: f.account, necessary: 'necessary', note: f.note || '', envelopeId: '', projectId: '', receipt: ''
  });
  saveData();
  renderDashboard();
  renderTransactions();
  alert('已計入本月帳務');
}

function openProjectTxModal(projId) {
  const proj = data.projects.find(p => p.id === projId);
  if (!proj) return;
  document.getElementById('projTxProjectId').value = proj.id;
  document.getElementById('projTxProjectName').value = proj.name;
  document.getElementById('projTxDate').value = todayStr();
  document.getElementById('projTxName').value = '';
  document.getElementById('projTxAmount').value = '';
  populateAllAccountSelects();
  openModal('projectTxModal');
}

function saveProjectTx() {
  const projId = document.getElementById('projTxProjectId').value;
  const proj = data.projects.find(p => p.id === projId);
  if (!proj) return;
  const date = document.getElementById('projTxDate').value || todayStr();
  const name = document.getElementById('projTxName').value.trim();
  const rawAmt = Math.abs(parseFloat(document.getElementById('projTxAmount').value) || 0);
  const account = document.getElementById('projTxAccount').value;
  const category = document.getElementById('projTxCategory').value;
  if (!name || rawAmt <= 0) return alert('請輸入有效的項目名稱與金額');

  const syncToMain = confirm('是否同步記到記帳明細並扣除帳戶餘額？\n• 點「確定」：同步記帳並扣款\n• 點「取消」：僅算在此專案支出');
  data.transactions.push({
    id: uid(), date, name: `[${proj.name}] ${name}`, amount: -rawAmt,
    category, account, necessary: 'necessary', note: syncToMain ? '專案同步扣款' : '專案獨立統計',
    envelopeId: '', projectId: proj.id, receipt: ''
  });
  if (syncToMain) data.accounts[account] = (data.accounts[account] || 0) - rawAmt;
  saveData();
  closeModal('projectTxModal');
  renderFixedSection();
  renderDashboard();
  renderTransactions();
}

function onFreelanceSortChange(val) { data.freelanceSortOrder = val; saveData(); renderFixedSection(); }
function onFixedSortChange(val) { data.fixedSortOrder = val; saveData(); renderFixedSection(); }
function onProjectSortChange(val) { data.projectsSortOrder = val; saveData(); renderFixedSection(); }

function setFreelanceViewMode(mode) {
  data.freelanceViewMode = mode;
  document.getElementById('flView_card')?.classList.toggle('active', mode === 'card');
  document.getElementById('flView_table')?.classList.toggle('active', mode === 'table');
  saveData();
  renderFixedSection();
}

function setProjectViewMode(mode) {
  data.projectViewMode = mode;
  document.getElementById('projView_card')?.classList.toggle('active', mode === 'card');
  document.getElementById('projView_table')?.classList.toggle('active', mode === 'table');
  saveData();
  renderFixedSection();
}

function toggleShowArchivedProjects(checked) { data.showArchivedProjects = checked; saveData(); renderFixedSection(); }
function setFreelanceFilter(filter) { data.freelanceFilter = filter; saveData(); renderFixedSection(); }

function viewReceipt(imgData) {
  if (!imgData) return;
  activeReceiptUrl = imgData;
  document.getElementById('receiptImagePreview').src = imgData;
  openModal('receiptModal');
}

function downloadReceiptImage() {
  if (!activeReceiptUrl) return;
  const a = document.createElement('a');
  a.href = activeReceiptUrl;
  a.download = '收據照片_' + todayStr() + '.jpg';
  a.click();
}

function openFreelanceCatModal() { renderFreelanceCatList(); openModal('freelanceCatModal'); }

function renderFreelanceCatList() {
  const container = document.getElementById('freelanceCatList');
  container.innerHTML = (data.freelanceCategories || DEFAULT_FREELANCE_CATS).map((cat, idx) => `
    <div class="flex items-center justify-between p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 drag-item" draggable="true" data-index="${idx}">
      <div class="flex items-center gap-2">
        <span class="drag-handle select-none" style="color:var(--text-muted)">⠿</span>
        <span class="font-bold text-xs">${cat}</span>
      </div>
      <button onclick="deleteFreelanceCat('${cat}')" class="text-xs font-bold" style="color:var(--text-muted)">刪除</button>
    </div>
  `).join('');
  setupDragList(container);
}

function setupDragList(container) {
  let draggedEl = null;
  container.querySelectorAll('.drag-item').forEach(el => {
    el.addEventListener('dragstart', (e) => { draggedEl = el; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
    el.addEventListener('dragend', () => { if (draggedEl) draggedEl.classList.remove('dragging'); draggedEl = null; });
    el.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const target = e.target.closest('.drag-item');
      if (target && target !== draggedEl) {
        const rect = target.getBoundingClientRect();
        const next = (e.clientY - rect.top) / (rect.bottom - rect.top) > 0.5;
        container.insertBefore(draggedEl, next ? target.nextSibling : target);
      }
    });
  });
}

function addFreelanceCatItem() {
  const inp = document.getElementById('newFreelanceCatInput');
  const val = inp.value.trim();
  if (!val) return;
  if (!data.freelanceCategories) data.freelanceCategories = [...DEFAULT_FREELANCE_CATS];
  if (data.freelanceCategories.includes(val)) return alert('此工作類別已存在');
  data.freelanceCategories.push(val);
  inp.value = '';
  saveData();
  renderFreelanceCatList();
  populateFreelanceCategorySelect();
}

function deleteFreelanceCat(cat) {
  if (!confirm(`確定刪除類別「${cat}」？`)) return;
  data.freelanceCategories = data.freelanceCategories.filter(c => c !== cat);
  saveData();
  renderFreelanceCatList();
  populateFreelanceCategorySelect();
}

function saveFreelanceCats() {
  const container = document.getElementById('freelanceCatList');
  const newList = [];
  container.querySelectorAll('.drag-item .font-bold').forEach(el => newList.push(el.textContent.trim()));
  if (newList.length) data.freelanceCategories = newList;
  saveData();
  populateFreelanceCategorySelect();
  closeModal('freelanceCatModal');
}

function openFreelanceModal(id = null) {
  document.getElementById('freelanceEditId').value = id || '';
  document.getElementById('freelanceModalTitle').textContent = id ? '編輯接案' : '新增接案';
  document.getElementById('flReceiptFileName').textContent = '未選擇任何檔案';
  document.getElementById('flReceiptFileName').style.color = 'var(--text-muted)';
  populateFreelanceCategorySelect();

  if (id) {
    const f = data.freelances.find(x => x.id === id);
    if (f) {
      document.getElementById('freelanceName').value = f.name;
      document.getElementById('freelanceCategorySelect').value = f.category || '';
      document.getElementById('freelanceExecDate').value = f.execDate || '';
      document.getElementById('freelancePayDate').value = f.payDate || '';
      document.getElementById('freelanceAmount').value = f.amount;
      document.getElementById('freelanceStatus').value = f.status;
      document.getElementById('freelanceAccount').value = f.account;
      document.getElementById('freelanceNote').value = f.note || '';
      if (f.receipt) document.getElementById('flReceiptFileName').textContent = '已保存憑證照片 (可重選替換)';
    }
  } else {
    document.getElementById('freelanceName').value = '';
    document.getElementById('freelanceCategorySelect').value = '平面攝影';
    document.getElementById('freelanceExecDate').value = todayStr();
    document.getElementById('freelancePayDate').value = '';
    document.getElementById('freelanceAmount').value = '';
    document.getElementById('freelanceStatus').value = '待收款';
    document.getElementById('freelanceNote').value = '';
  }
  openModal('freelanceModal');
}

async function saveFreelance() {
  const id = document.getElementById('freelanceEditId').value;
  const name = document.getElementById('freelanceName').value.trim();
  const category = document.getElementById('freelanceCategorySelect').value || '其他';
  const execDate = document.getElementById('freelanceExecDate').value;
  const payDate = document.getElementById('freelancePayDate').value;
  const effectiveDate = payDate || execDate || todayStr();
  const amount = parseFloat(document.getElementById('freelanceAmount').value) || 0;
  const status = document.getElementById('freelanceStatus').value;
  const account = document.getElementById('freelanceAccount').value;
  const note = document.getElementById('freelanceNote').value.trim();
  const fileInput = document.getElementById('flReceiptInput');
  if (!name) return alert('請輸入案件名稱');

  let receiptData = null;
  if (fileInput && fileInput.files && fileInput.files[0]) receiptData = await compressImage(fileInput.files[0]);

  if (id) {
    const f = data.freelances.find(x => x.id === id);
    if (f) {
      const linkedTx = (data.transactions || []).find(t => f.linkedTxId && t.id === f.linkedTxId);
      if (status === '已收款') {
        if (f.status !== '已收款' || !linkedTx) {
          const newTxId = uid(); f.linkedTxId = newTxId;
          data.accounts[account] = (data.accounts[account] || 0) + amount;
          data.transactions.push({ id: newTxId, date: effectiveDate, name: `${name}（接案收款）`, amount, category: '收', account, necessary: 'necessary', note, envelopeId: '', projectId: '', receipt: receiptData || f.receipt || '' });
        } else {
          data.accounts[linkedTx.account] = (data.accounts[linkedTx.account] || 0) - linkedTx.amount;
          data.accounts[account] = (data.accounts[account] || 0) + amount;
          linkedTx.date = effectiveDate; linkedTx.name = `${name}（接案收款）`; linkedTx.amount = amount; linkedTx.account = account; linkedTx.note = note;
          if (receiptData) linkedTx.receipt = receiptData;
        }
      } else if (f.status === '已收款' && linkedTx) {
        data.accounts[linkedTx.account] = (data.accounts[linkedTx.account] || 0) - linkedTx.amount;
        data.transactions = data.transactions.filter(t => t.id !== linkedTx.id);
        f.linkedTxId = '';
      }
      f.name = name; f.category = category; f.execDate = execDate; f.payDate = payDate; f.amount = amount; f.status = status; f.account = account; f.note = note;
      if (receiptData) f.receipt = receiptData;
    }
  } else {
    const newTxId = status === '已收款' ? uid() : '';
    data.freelances.push({ id: uid(), name, category, execDate, payDate, amount, status, account, note, receipt: receiptData || '', linkedTxId: newTxId, createdAt: Date.now() });
    if (status === '已收款') {
      data.accounts[account] = (data.accounts[account] || 0) + amount;
      data.transactions.push({ id: newTxId, date: effectiveDate, name: `${name}（接案收款）`, amount, category: '收', account, necessary: 'necessary', note, envelopeId: '', projectId: '', receipt: receiptData || '' });
    }
  }
  saveData();
  closeModal('freelanceModal');
  renderFixedSection();
  renderDashboard();
  renderTransactions();
  renderTitheCard();
}

function deleteFreelance(id) {
  const f = data.freelances.find(x => x.id === id);
  if (!f) return;
  if (!confirm(`確定刪除接案「${f.name}」？`)) return;
  data.freelances = data.freelances.filter(x => x.id !== id);
  saveData();
  renderFixedSection();
}

function renderFixedSection() {
  if (!data.sectionsOpen) data.sectionsOpen = { fixed: true, envelopes: true, project: true, freelance: true };

  // 1. 接案追蹤
  const freeOpen = data.sectionsOpen.freelance !== false;
  document.getElementById('freelanceArrow').textContent = freeOpen ? '▼' : '▶';
  document.getElementById('freelanceBody').style.display = freeOpen ? 'block' : 'none';
  if (freeOpen) {
    const freeKw = (document.getElementById('filterFreelanceKeyword')?.value || '').trim().toLowerCase();
    const filter = data.freelanceFilter || 'all';
    ['all', 'unpaid', 'paid'].forEach(k => document.getElementById('flFilter_' + k)?.classList.toggle('active', k === filter));

    const isCard = (data.freelanceViewMode || 'card') === 'card';
    document.getElementById('flView_card')?.classList.toggle('active', isCard);
    document.getElementById('flView_table')?.classList.toggle('active', !isCard);
    document.getElementById('freelanceCardView').classList.toggle('hidden', !isCard);
    document.getElementById('freelanceTableView').classList.toggle('hidden', isCard);

    let freeList = [...(data.freelances || [])].sort((a, b) => {
      const timeA = new Date(a.payDate || a.execDate || 0).getTime() || a.createdAt || 0;
      const timeB = new Date(b.payDate || b.execDate || 0).getTime() || b.createdAt || 0;
      return (data.freelanceSortOrder === 'date_asc') ? timeA - timeB : timeB - timeA;
    });

    const unpaidItems = freeList.filter(f => f.status !== '已收款');
    const summaryBox = document.getElementById('freelanceUnpaidSummary');
    if (filter === 'unpaid') {
      summaryBox.classList.remove('hidden');
      document.getElementById('flUnpaidCount').textContent = unpaidItems.length;
      document.getElementById('flUnpaidTotal').textContent = formatMoney(unpaidItems.reduce((s, f) => s + f.amount, 0));
    } else summaryBox.classList.add('hidden');

    if (filter === 'unpaid') freeList = freeList.filter(f => f.status !== '已收款');
    else if (filter === 'paid') freeList = freeList.filter(f => f.status === '已收款');
    if (freeKw) freeList = freeList.filter(f => (f.name || '').toLowerCase().includes(freeKw) || (f.category || '').toLowerCase().includes(freeKw) || (f.account || '').toLowerCase().includes(freeKw));

    if (isCard) {
      document.getElementById('freelanceCardView').innerHTML = freeList.map(f => {
        const isUnpaid = f.status !== '已收款';
        return `
          <div class="pill p-3 space-y-1 text-xs">
            <div class="flex justify-between items-center">
              <div class="flex items-center gap-1.5">
                <span class="badge ${isUnpaid ? 'badge-nec' : 'badge-non'}">${f.status}</span>
                <span class="heavy text-sm tabular">${formatMoney(f.amount)}</span>
              </div>
              <div class="flex items-center gap-2 font-semibold text-xs" style="color:var(--text-muted)">
                ${f.receipt ? `<button onclick="viewReceipt('${f.receipt}')" class="text-xs">📸</button>` : ''}
                <button onclick="openFreelanceModal('${f.id}')">編</button>
                <span>｜</span>
                <button onclick="deleteFreelance('${f.id}')">刪</button>
              </div>
            </div>
            <div class="bold text-sm"><span class="badge-closed mr-1.5">${f.category || '接案'}</span>${f.name}</div>
            <div class="text-[11px] tabular font-normal" style="color:var(--text-muted)">執行：${formatShortDate(f.execDate)} · 收款：${formatShortDate(f.payDate || f.execDate)} · ${f.account}</div>
          </div>`;
      }).join('') || '<p class="text-xs font-semibold text-center py-2" style="color:var(--text-muted)">尚無接案紀錄</p>';
    } else {
      document.getElementById('freelanceTableBody').innerHTML = freeList.map(f => `
        <tr class="whitespace-nowrap">
          <td><span class="badge ${f.status !== '已收款' ? 'badge-nec' : 'badge-non'}">${f.status}</span></td>
          <td class="bold">${f.name}</td>
          <td><span class="badge-closed">${f.category || '其他'}</span></td>
          <td class="tabular heavy text-right">${formatMoney(f.amount)}</td>
          <td class="tabular">${formatShortDate(f.execDate)}</td>
          <td class="tabular">${formatShortDate(f.payDate || f.execDate)}</td>
          <td>${f.account}</td>
          <td class="text-center">${f.receipt ? `<button onclick="viewReceipt('${f.receipt}')" class="text-xs font-bold">📸</button>` : '-'}</td>
          <td class="text-center"><span class="text-xs font-semibold" style="color:var(--text-muted)"><button onclick="openFreelanceModal('${f.id}')">編</button> ｜ <button onclick="deleteFreelance('${f.id}')">刪</button></span></td>
        </tr>`).join('') || '<tr><td colspan="9" class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無接案紀錄</td></tr>';
    }
  }

  // 2. 固定收支（按鈕統一為 ＋）
  const fixOpen = data.sectionsOpen.fixed !== false;
  document.getElementById('fixedArrow').textContent = fixOpen ? '▼' : '▶';
  document.getElementById('fixedBody').style.display = fixOpen ? 'block' : 'none';
  if (fixOpen) {
    const fixKw = (document.getElementById('filterFixedKeyword')?.value || '').trim().toLowerCase();
    let fixList = [...(data.fixedItems || [])].sort((a, b) => {
      if (data.fixedSortOrder === 'name_asc') return (a.name || '').localeCompare(b.name || '');
      if (data.fixedSortOrder === 'name_desc') return (b.name || '').localeCompare(a.name || '');
      if (data.fixedSortOrder === 'date_asc') return (a.createdAt || 0) - (b.createdAt || 0);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    if (fixKw) fixList = fixList.filter(f => (f.name || '').toLowerCase().includes(fixKw) || (f.account || '').toLowerCase().includes(fixKw));

    document.getElementById('fixedList').innerHTML = fixList.map(f => `
      <div class="pill p-3 flex justify-between items-center text-xs">
        <div class="truncate pr-2">
          <span class="bold">${f.name}</span>
          <span class="tabular heavy ml-2">${formatMoney(f.amount)}</span>
          <span class="ml-2 font-normal" style="color:var(--text-muted)">${f.account} · ${f.category}</span>
        </div>
        <div class="flex items-center gap-2 font-semibold shrink-0" style="color:var(--text-muted)">
          <button onclick="applyFixed('${f.id}')" class="bold text-sm px-1.5" style="color:var(--text)" title="計入本月">＋</button>
          <span>｜</span>
          <button onclick="openFixedModal('${f.id}')">編</button>
          <span>｜</span>
          <button onclick="deleteFixed('${f.id}')">刪</button>
        </div>
      </div>`).join('') || '<p class="text-xs font-semibold text-center py-2" style="color:var(--text-muted)">尚無固定收支項目</p>';
  }

  // 3. 特殊專案（按鈕統一為 ＋）
  const projOpen = data.sectionsOpen.project !== false;
  document.getElementById('projectArrow').textContent = projOpen ? '▼' : '▶';
  document.getElementById('projectBody').style.display = projOpen ? 'block' : 'none';
  if (projOpen) {
    const isTable = (data.projectViewMode || 'card') === 'table';
    document.getElementById('projView_card')?.classList.toggle('active', !isTable);
    document.getElementById('projView_table')?.classList.toggle('active', isTable);
    document.getElementById('projectsTableView').classList.toggle('hidden', !isTable);
    document.getElementById('projectsCardView').classList.toggle('hidden', isTable);

    const projKw = (document.getElementById('filterProjectsKeyword')?.value || '').trim().toLowerCase();
    let projList = [...(data.projects || [])].sort((a, b) => {
      if (data.projectsSortOrder === 'name_asc') return (a.name || '').localeCompare(b.name || '');
      if (data.projectsSortOrder === 'name_desc') return (b.name || '').localeCompare(a.name || '');
      if (data.projectsSortOrder === 'date_asc') return (a.createdAt || 0) - (b.createdAt || 0);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    if (!data.showArchivedProjects) projList = projList.filter(p => p.status !== 'archived');
    if (projKw) projList = projList.filter(p => (p.name || '').toLowerCase().includes(projKw));

    if (isTable) {
      document.getElementById('projectsTableBody').innerHTML = projList.map(p => {
        const spent = data.transactions.filter(t => t.projectId === p.id && t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
        return `
          <tr class="whitespace-nowrap ${p.status === 'archived' ? 'opacity-40' : ''}">
            <td class="bold">${p.name}</td>
            <td><span class="badge ${p.status === 'archived' ? 'badge-non' : 'badge-nec'}">${p.status === 'archived' ? '已結束' : '進行中'}</span></td>
            <td class="tabular text-right">${formatMoney(p.budget)}</td>
            <td class="tabular text-right">${formatMoney(spent)}</td>
            <td class="tabular heavy text-right">${formatMoney(p.budget - spent)}</td>
            <td class="text-center"><span class="text-xs font-semibold" style="color:var(--text-muted)"><button onclick="openProjectTxModal('${p.id}')" class="bold text-sm px-1" style="color:var(--text)" title="記一筆">＋</button> ｜ <button onclick="openProjectModal('${p.id}')">編</button> ｜ <button onclick="deleteProject('${p.id}')">刪</button></span></td>
          </tr>`;
      }).join('') || '<tr><td colspan="6" class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無專案項目</td></tr>';
    } else {
      document.getElementById('projectsCardView').innerHTML = projList.map(p => {
        const spent = data.transactions.filter(t => t.projectId === p.id && t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
        return `
          <div class="pill p-4 space-y-2 text-xs ${p.status === 'archived' ? 'opacity-40' : ''}">
            <div class="flex justify-between items-center">
              <div><span class="bold text-sm">${p.name}</span><span class="badge ${p.status === 'archived' ? 'badge-non' : 'badge-nec'} ml-2">${p.status === 'archived' ? '已結束' : '進行中'}</span></div>
              <div class="flex items-center gap-2 font-semibold" style="color:var(--text-muted)">
                <button onclick="openProjectTxModal('${p.id}')" class="bold text-sm px-1.5" style="color:var(--text)" title="記一筆">＋</button>
                <span>｜</span>
                <button onclick="openProjectModal('${p.id}')">編</button>
                <span>｜</span>
                <button onclick="deleteProject('${p.id}')">刪</button>
              </div>
            </div>
            <div class="flex justify-between tabular font-semibold" style="color:var(--text-muted)">
              <span>預算 ${formatMoney(p.budget)} · 已花 ${formatMoney(spent)}</span>
              <span class="heavy">剩餘 ${formatMoney(p.budget - spent)}</span>
            </div>
          </div>`;
      }).join('') || '<p class="text-xs font-semibold text-center py-2" style="color:var(--text-muted)">尚無專案項目</p>';
    }
  }

  // 4. 數位信封預算
  const envOpen = data.sectionsOpen.envelopes !== false;
  document.getElementById('envelopesArrow').textContent = envOpen ? '▼' : '▶';
  document.getElementById('envelopesBody').style.display = envOpen ? 'block' : 'none';
}

function toggleSection(sec) {
  if (!data.sectionsOpen) data.sectionsOpen = { fixed: true, envelopes: true, project: true, freelance: true };
  data.sectionsOpen[sec] = !data.sectionsOpen[sec];
  saveData();
  renderFixedSection();
}

function renderEnvelopes() {
  const cm = currentMonthStr();
  const list = document.getElementById('envelopesList');
  if (!list) return;
  if (!data.envelopes.length) {
    list.innerHTML = '<p class="text-xs font-semibold text-center py-4" style="color:var(--text-muted)">尚未建立任何信封袋</p>';
    return;
  }
  list.innerHTML = data.envelopes.map(e => {
    const spent = data.transactions.filter(t => t.envelopeId === e.id && t.date && t.date.startsWith(cm) && t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
    const pct = e.budget > 0 ? Math.min(100, (spent / e.budget) * 100) : 0;
    return `
      <div class="pill p-3 space-y-1.5">
        <div class="flex justify-between items-center">
          <div><span class="bold text-sm">${e.name}</span><span class="text-xs ml-1 font-semibold" style="color:var(--text-muted)">(${e.category || '未指定'})</span></div>
          <div class="flex gap-2 text-xs font-semibold" style="color:var(--text-muted)"><button onclick="openEnvelopeModal('${e.id}')">編</button><span>｜</span><button onclick="deleteEnvelope('${e.id}')">刪</button></div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="flex justify-between text-xs tabular font-bold">
          <span style="color:var(--text-muted)">已用 ${formatMoney(spent)} / 預算 ${formatMoney(e.budget)}</span>
          <span class="heavy">剩餘 ${formatMoney(e.budget - spent)}</span>
        </div>
      </div>`;
  }).join('');
}

function openEnvelopeModal(id = null) {
  document.getElementById('envelopeEditId').value = id || '';
  document.getElementById('envelopeModalTitle').textContent = id ? '編輯信封' : '新增信封';
  if (id) {
    const e = data.envelopes.find(x => x.id === id);
    if (e) { document.getElementById('envelopeName').value = e.name; document.getElementById('envelopeBudget').value = e.budget; document.getElementById('envelopeCategory').value = e.category || ''; }
  } else {
    document.getElementById('envelopeName').value = ''; document.getElementById('envelopeBudget').value = ''; document.getElementById('envelopeCategory').value = '';
  }
  openModal('envelopeModal');
}

function saveEnvelope() {
  const id = document.getElementById('envelopeEditId').value;
  const name = document.getElementById('envelopeName').value.trim();
  const budget = parseFloat(document.getElementById('envelopeBudget').value) || 0;
  const category = document.getElementById('envelopeCategory').value;
  if (!name) return alert('請輸入信封名稱');
  if (id) { const e = data.envelopes.find(x => x.id === id); if (e) { e.name = name; e.budget = budget; e.category = category; } }
  else data.envelopes.push({ id: uid(), name, budget, category });
  saveData(); closeModal('envelopeModal'); renderEnvelopes(); populateEnvelopeSelect();
}

function deleteEnvelope(id) {
  if (!confirm('確定刪除此信封？')) return;
  data.envelopes = data.envelopes.filter(e => e.id !== id);
  data.transactions.forEach(t => { if (t.envelopeId === id) t.envelopeId = ''; });
  saveData(); renderEnvelopes(); populateEnvelopeSelect();
}

function openProjectModal(id = null) {
  document.getElementById('projectEditId').value = id || '';
  document.getElementById('projectModalTitle').textContent = id ? '編輯專案' : '新增專案';
  if (id) {
    const p = data.projects.find(x => x.id === id);
    if (p) { document.getElementById('projectName').value = p.name; document.getElementById('projectBudget').value = p.budget; document.getElementById('projectStatus').value = p.status || 'active'; document.getElementById('projectNote').value = p.note || ''; }
  } else {
    document.getElementById('projectName').value = ''; document.getElementById('projectBudget').value = ''; document.getElementById('projectStatus').value = 'active'; document.getElementById('projectNote').value = '';
  }
  openModal('projectModal');
}

function saveProject() {
  const id = document.getElementById('projectEditId').value;
  const name = document.getElementById('projectName').value.trim();
  const budget = parseFloat(document.getElementById('projectBudget').value) || 0;
  const status = document.getElementById('projectStatus').value;
  const note = document.getElementById('projectNote').value.trim();
  if (!name) return alert('請輸入專案名稱');
  if (id) { const p = data.projects.find(x => x.id === id); if (p) { p.name = name; p.budget = budget; p.status = status; p.note = note; } }
  else data.projects.push({ id: uid(), name, budget, status, note, createdAt: Date.now() });
  saveData(); closeModal('projectModal'); renderFixedSection(); populateProjectSelect();
}

function deleteProject(id) {
  if (!confirm('確定刪除此專案？專案明細仍會保留於記帳歷史中')) return;
  data.projects = data.projects.filter(p => p.id !== id);
  data.transactions.forEach(t => { if (t.projectId === id) t.projectId = ''; });
  saveData(); renderFixedSection(); populateProjectSelect();
}

/* ==================== 報表圓餅圖 ==================== */
function renderCharts() {
  const cm = currentMonthStr();
  const cy = new Date().getFullYear().toString();
  const range = data.chartTimeRange || 'month';

  let txList = data.transactions.filter(t => t.amount < 0 && !isExcludedFromDailyExpense(t) && t.category !== '投');
  if (range === 'month') txList = txList.filter(t => t.date && t.date.startsWith(cm));
  else if (range === 'year') txList = txList.filter(t => t.date && t.date.startsWith(cy));

  const catMap = {}; const accMap = {}; let nec = 0, non = 0;
  txList.forEach(t => {
    catMap[t.category] = (catMap[t.category] || 0) + Math.abs(t.amount);
    accMap[t.account] = (accMap[t.account] || 0) + Math.abs(t.amount);
    if (t.necessary === 'necessary') nec += Math.abs(t.amount); else non += Math.abs(t.amount);
  });

  if (data.chartsIncludeInvest) {
    let stxList = data.stockTransactions.filter(t => t.type === '買入');
    if (range === 'month') stxList = stxList.filter(t => t.date && t.date.startsWith(cm));
    else if (range === 'year') stxList = stxList.filter(t => t.date && t.date.startsWith(cy));
    stxList.forEach(t => {
      const cost = Math.abs(t.totalCost !== undefined ? t.totalCost : t.total);
      catMap['投'] = (catMap['投'] || 0) + cost;
      accMap[t.account] = (accMap[t.account] || 0) + cost;
      nec += cost;
    });
  }

  if (categoryChart) categoryChart.destroy();
  if (necessaryChart) necessaryChart.destroy();
  if (accountChart) accountChart.destroy();

  const isDark = document.documentElement.classList.contains('dark');
  const borderColor = isDark ? '#1c1c1e' : '#ffffff';

  const sortedCatEntries = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
  const catLabels = sortedCatEntries.map(e => e[0]); const catValues = sortedCatEntries.map(e => e[1]);
  const catTotal = catValues.reduce((s, v) => s + v, 0) || 1;

  const sortedAccEntries = Object.entries(accMap).sort((a, b) => b[1] - a[1]);
  const accLabels = sortedAccEntries.map(e => e[0]); const accValues = sortedAccEntries.map(e => e[1]);
  const accTotal = accValues.reduce((s, v) => s + v, 0) || 1;

  const cleanTooltip = (total) => ({
    displayColors: false, title: () => '',
    label: (ctx) => `${ctx.label || ''}：${((ctx.raw / total) * 100).toFixed(1)}% ($${Math.round(ctx.raw || 0).toLocaleString('zh-TW')})`
  });

  categoryChart = new Chart(document.getElementById('categoryPieChart').getContext('2d'), {
    type: 'doughnut',
    data: { labels: catLabels.length ? catLabels : ['無支出'], datasets: [{ data: catValues.length ? catValues : [1], backgroundColor: catLabels.length ? catValues.map((_, i) => GRAY_PALETTE[i % GRAY_PALETTE.length]) : ['#8e8e93'], borderColor, borderWidth: 2 }] },
    options: { plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: cleanTooltip(catTotal) } }, cutout: '65%' }
  });
  renderTextLegend('categoryTextLegend', catLabels, categoryChart);

  accountChart = new Chart(document.getElementById('accountPieChart').getContext('2d'), {
    type: 'doughnut',
    data: { labels: accLabels.length ? accLabels : ['無支出'], datasets: [{ data: accValues.length ? accValues : [1], backgroundColor: accLabels.length ? accValues.map((_, i) => GRAY_PALETTE[i % GRAY_PALETTE.length]) : ['#8e8e93'], borderColor, borderWidth: 2 }] },
    options: { plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: cleanTooltip(accTotal) } }, cutout: '60%' }
  });
  renderTextLegend('accountTextLegend', accLabels, accountChart);

  necessaryChart = new Chart(document.getElementById('necessaryPieChart').getContext('2d'), {
    type: 'pie',
    data: { labels: ['必要', '非必要'], datasets: [{ data: [nec || 0.1, non || 0.1], backgroundColor: [GRAY_PALETTE[0], GRAY_PALETTE[2]], borderColor, borderWidth: 2 }] },
    options: { plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: cleanTooltip((nec + non) || 1) } } }
  });
  renderTextLegend('necessaryTextLegend', ['必要', '非必要'], necessaryChart);
}

function renderTextLegend(containerId, labels, chartInstance) {
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!labels || !labels.length || (labels.length === 1 && labels[0] === '無支出')) { container.innerHTML = ''; return; }
  container.innerHTML = labels.map((label, idx) => `<span class="chart-text-legend-item" onclick="focusChartSegment('${containerId}', ${idx})">${label}</span>${idx < labels.length - 1 ? '<span class="chart-text-legend-sep">｜</span>' : ''}`).join('');
  container._chart = chartInstance;
}

function focusChartSegment(containerId, index) {
  const container = document.getElementById(containerId);
  if (!container || !container._chart) return;
  const chart = container._chart;
  chart.setActiveElements([{ datasetIndex: 0, index }]);
  chart.tooltip.setActiveElements([{ datasetIndex: 0, index }], { x: 0, y: 0 });
  chart.update();
  container.querySelectorAll('.chart-text-legend-item').forEach((el, i) => el.classList.toggle('active', i === index));
}

/* ==================== 記帳明細（支援雙邊連動轉帳） ==================== */
async function addTransaction() {
  const date = document.getElementById('txDateText').value.trim() || todayStr();
  const nameInput = document.getElementById('txName').value.trim();
  const amountStr = document.getElementById('txAmount').value;
  const amount = parseAmount(amountStr);
  const category = document.getElementById('txCategory').value;
  const account = document.getElementById('txAccount').value;
  const toAccount = document.getElementById('txToAccount')?.value || '';
  const projectId = document.getElementById('txProject').value;
  const envelopeId = document.getElementById('txEnvelope').value;
  const necessary = document.querySelector('input[name="txNecessary"]:checked').value;
  const note = document.getElementById('txNote').value.trim();
  const fileInput = document.getElementById('txReceiptInput');

  const isDualTransfer = (category === '轉帳/換匯' && toAccount && toAccount !== account);
  const name = nameInput || (isDualTransfer ? `轉帳：${account} ➔ ${toAccount}` : '');
  if (!name) return alert('請輸入項目名稱');
  if (amount === 0 && amountStr.trim() !== '0') return alert('金額輸入有誤');

  let receiptData = '';
  if (fileInput && fileInput.files && fileInput.files[0]) receiptData = await compressImage(fileInput.files[0]);

  if (isDualTransfer) {
    const absAmt = Math.abs(amount);
    data.accounts[account] = (data.accounts[account] || 0) - absAmt;
    data.accounts[toAccount] = (data.accounts[toAccount] || 0) + absAmt;
    data.transactions.push({ id: uid(), date, name, amount: -absAmt, category: '轉帳/換匯', account, toAccount, necessary: 'necessary', note, envelopeId: '', projectId: '', receipt: receiptData });
  } else {
    data.accounts[account] = (data.accounts[account] || 0) + amount;
    data.transactions.push({ id: uid(), date, name, amount, category, account, necessary, note, envelopeId, projectId, receipt: receiptData });
  }

  saveData();
  document.getElementById('txName').value = '';
  document.getElementById('txAmount').value = '';
  document.getElementById('txNote').value = '';
  if (document.getElementById('txToAccount')) document.getElementById('txToAccount').value = '';
  if (fileInput) fileInput.value = '';
  document.getElementById('txReceiptFileName').textContent = '未選擇任何檔案';
  renderTransactions();
  renderDashboard();
  renderFixedSection();
  renderTitheCard();
}

function openTxEditModal(id) {
  const tx = data.transactions.find(t => t.id === id);
  if (!tx) return;
  populateAllAccountSelects(); populateProjectSelect(); populateEnvelopeSelect();
  document.getElementById('editTxId').value = tx.id;
  document.getElementById('editTxDate').value = tx.date;
  document.getElementById('editTxName').value = tx.name;
  document.getElementById('editTxAmount').value = tx.amount;
  document.getElementById('editTxCategory').value = tx.category;
  document.getElementById('editTxAccount').value = tx.account;
  document.getElementById('editTxProject').value = tx.projectId || '';
  document.getElementById('editTxEnvelope').value = tx.envelopeId || '';
  document.getElementById('editTxNecessary').value = tx.necessary || 'necessary';
  document.getElementById('editTxNote').value = tx.note || '';
  document.getElementById('editTxReceiptFileName').textContent = tx.receipt ? '已保存原照片 (可選擇替換)' : '未選擇任何檔案';
  openModal('txEditModal');
}

async function saveTxEdit() {
  const id = document.getElementById('editTxId').value;
  const tx = data.transactions.find(t => t.id === id);
  if (!tx) return;

  const newDate = document.getElementById('editTxDate').value || todayStr();
  const newName = document.getElementById('editTxName').value.trim();
  const newAmt = parseAmount(document.getElementById('editTxAmount').value);
  const newCat = document.getElementById('editTxCategory').value;
  const newAcc = document.getElementById('editTxAccount').value;
  const newProj = document.getElementById('editTxProject').value;
  const newEnv = document.getElementById('editTxEnvelope').value;
  const newNec = document.getElementById('editTxNecessary').value;
  const newNote = document.getElementById('editTxNote').value.trim();
  const fileInput = document.getElementById('editTxReceiptInput');
  if (!newName) return alert('請輸入項目名稱');

  if (fileInput && fileInput.files && fileInput.files[0]) tx.receipt = await compressImage(fileInput.files[0]);

  if (tx.toAccount) {
    const oldAbs = Math.abs(tx.amount);
    data.accounts[tx.account] = (data.accounts[tx.account] || 0) + oldAbs;
    data.accounts[tx.toAccount] = (data.accounts[tx.toAccount] || 0) - oldAbs;
    const newAbs = Math.abs(newAmt);
    data.accounts[newAcc] = (data.accounts[newAcc] || 0) - newAbs;
    data.accounts[tx.toAccount] = (data.accounts[tx.toAccount] || 0) + newAbs;
    tx.amount = -newAbs;
  } else {
    data.accounts[tx.account] = (data.accounts[tx.account] || 0) - tx.amount;
    data.accounts[newAcc] = (data.accounts[newAcc] || 0) + newAmt;
    tx.amount = newAmt;
  }

  tx.date = newDate; tx.name = newName; tx.category = newCat; tx.account = newAcc;
  tx.projectId = newProj; tx.envelopeId = newEnv; tx.necessary = newNec; tx.note = newNote;

  saveData(); closeModal('txEditModal'); renderTransactions(); renderDashboard(); renderFixedSection(); renderEnvelopes(); renderTitheCard();
}

function setTxSubtotalMode(includeInvest) {
  data.txSubtotalIncludeInvest = includeInvest;
  document.getElementById('txSub_daily')?.classList.toggle('active', !includeInvest);
  document.getElementById('txSub_invest')?.classList.toggle('active', includeInvest);
  saveData(); renderTransactions();
}

function setTxFilterRange(range) {
  data.txFilterRange = range; syncTxRangeUI();
  if (range === 'month') resetTxMonthFilter();
  else { document.getElementById('filterDateFrom').value = ''; document.getElementById('filterDateTo').value = ''; saveData(); renderTransactions(); }
}

function onManualTxDateChange() {
  const from = document.getElementById('filterDateFrom').value;
  const to = document.getElementById('filterDateTo').value;
  if (!from && !to) data.txFilterRange = 'all';
  else {
    const cm = currentMonthStr();
    const lastDay = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
    data.txFilterRange = (from === `${cm}-01` && to === `${cm}-${String(lastDay).padStart(2, '0')}`) ? 'month' : 'custom';
  }
  syncTxRangeUI(); saveData(); renderTransactions();
}

function resetTxMonthFilter() {
  const cm = currentMonthStr();
  const lastDay = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  document.getElementById('filterDateFrom').value = `${cm}-01`;
  document.getElementById('filterDateTo').value = `${cm}-${String(lastDay).padStart(2, '0')}`;
  data.txFilterRange = 'month'; syncTxRangeUI(); saveData(); renderTransactions();
}

function resetTxFilters() {
  document.getElementById('filterDateFrom').value = '';
  document.getElementById('filterDateTo').value = '';
  document.getElementById('filterCategory').value = '';
  document.getElementById('filterAccount').value = '';
  document.getElementById('filterNecessary').value = '';
  document.getElementById('filterKeyword').value = '';
  data.txFilterRange = 'all'; syncTxRangeUI(); saveData(); renderTransactions();
}

function setTxViewMode(mode) {
  data.txViewMode = mode;
  document.getElementById('txView_card')?.classList.toggle('active', mode === 'card');
  document.getElementById('txView_table')?.classList.toggle('active', mode === 'table');
  saveData(); renderTransactions();
}

function toggleTxDateSort() { data.txDateSortAsc = !data.txDateSortAsc; saveData(); renderTransactions(); }

function renderTransactions() {
  const from = document.getElementById('filterDateFrom').value;
  const to = document.getElementById('filterDateTo').value;
  const cat = document.getElementById('filterCategory').value;
  const acc = document.getElementById('filterAccount').value;
  const nec = document.getElementById('filterNecessary').value;
  const kw = document.getElementById('filterKeyword').value.trim().toLowerCase();

  let list = [...data.transactions];
  if (from) list = list.filter(t => t.date >= from);
  if (to) list = list.filter(t => t.date <= to);
  if (cat) list = list.filter(t => t.category === cat);
  if (acc) list = list.filter(t => t.account === acc || t.toAccount === acc);
  if (nec) list = list.filter(t => t.necessary === nec);
  if (kw) list = list.filter(t => (t.name || '').toLowerCase().includes(kw) || (t.note || '').toLowerCase().includes(kw));

  list.sort((a, b) => data.txDateSortAsc ? (a.date || '').localeCompare(b.date || '') : (b.date || '').localeCompare(a.date || ''));
  const arrowEl = document.getElementById('txSortArrow');
  if (arrowEl) arrowEl.textContent = data.txDateSortAsc ? '▲' : '▼';

  const subtotalList = data.txSubtotalIncludeInvest ? list : list.filter(t => t.category !== '投');
  document.getElementById('txSubtotal').textContent = formatMoney(subtotalList.reduce((s, t) => s + t.amount, 0));

  const isCard = data.txViewMode === 'card';
  document.getElementById('txTableView').classList.toggle('hidden', isCard);
  document.getElementById('txCardView').classList.toggle('hidden', !isCard);

  if (isCard) {
    document.getElementById('txCardView').innerHTML = list.map(t => {
      const env = data.envelopes.find(e => e.id === t.envelopeId);
      const proj = data.projects.find(p => p.id === t.projectId);
      const tag = proj ? `[專] ${proj.name}` : (env ? env.name : '');
      const accDisplay = t.toAccount ? `${t.account} ➔ ${t.toAccount}` : t.account;
      return `
        <div class="pill p-3 space-y-2 text-xs">
          <div class="flex justify-between items-center">
            <div><span class="tabular font-bold" style="color:var(--text-muted)">${formatShortDate(t.date)}</span><span class="badge ${t.necessary === 'necessary' ? 'badge-nec' : 'badge-non'} ml-1.5">${t.category}</span><strong class="text-sm bold ml-2">${t.name}</strong></div>
            <div><strong class="heavy text-sm tabular">${formatMoney(t.amount)}</strong></div>
          </div>
          <div class="flex justify-between items-center text-[11px] font-semibold" style="color:var(--text-muted)">
            <span>${accDisplay} · ${t.necessary === 'necessary' ? '必要' : '非必要'} ${tag ? `· ${tag}` : ''}</span>
            <div class="flex items-center gap-1.5 text-xs font-semibold">
              ${t.receipt ? `<button onclick="viewReceipt('${t.receipt}')" class="text-xs px-2 py-0.5 rounded-full border border-zinc-300 dark:border-zinc-700 font-bold">📸 查看</button>` : ''}
              <button onclick="openTxEditModal('${t.id}')">編</button><span>｜</span><button onclick="deleteTransaction('${t.id}')">刪</button>
            </div>
          </div>
          ${t.note ? `<div class="text-[11px] font-semibold pt-0.5" style="color:var(--text-muted)">備註：${t.note}</div>` : ''}
        </div>`;
    }).join('') || '<p class="text-center py-6 text-xs font-semibold" style="color:var(--text-muted)">尚無明細紀錄</p>';
  } else {
    document.getElementById('txTableBody').innerHTML = list.map(t => {
      const env = data.envelopes.find(e => e.id === t.envelopeId);
      const proj = data.projects.find(p => p.id === t.projectId);
      const tag = proj ? `[專] ${proj.name}` : (env ? env.name : '');
      const accDisplay = t.toAccount ? `${t.account} ➔ ${t.toAccount}` : t.account;
      return `
        <tr class="whitespace-nowrap">
          <td class="tabular font-bold" style="color:var(--text-muted)">${formatShortDate(t.date)}</td>
          <td class="bold">${t.name}</td>
          <td class="tabular heavy text-right">${formatMoney(t.amount)}</td>
          <td>${t.category}</td>
          <td>${accDisplay}</td>
          <td><span class="badge ${t.necessary === 'necessary' ? 'badge-nec' : 'badge-non'}">${t.necessary === 'necessary' ? '必要' : '非必要'}</span></td>
          <td style="color:var(--text-muted)">${tag}</td>
          <td class="text-center">${t.receipt ? `<button onclick="viewReceipt('${t.receipt}')" class="text-xs font-bold">📸</button>` : '-'}</td>
          <td style="color:var(--text-muted)">${t.note || ''}</td>
          <td class="text-center"><span class="text-xs font-semibold" style="color:var(--text-muted)"><button onclick="openTxEditModal('${t.id}')">編</button> ｜ <button onclick="deleteTransaction('${t.id}')">刪</button></span></td>
        </tr>`;
    }).join('') || '<tr><td colspan="10" class="text-center py-6 text-xs font-semibold" style="color:var(--text-muted)">尚無明細紀錄</td></tr>';
  }
}

function deleteTransaction(id) {
  if (!confirm('確定刪除此筆記錄？帳戶餘額將自動回滾')) return;
  const tx = data.transactions.find(t => t.id === id);
  if (!tx) return;
  if (tx.toAccount) {
    const absAmt = Math.abs(tx.amount);
    data.accounts[tx.account] = (data.accounts[tx.account] || 0) + absAmt;
    data.accounts[tx.toAccount] = (data.accounts[tx.toAccount] || 0) - absAmt;
  } else {
    data.accounts[tx.account] = (data.accounts[tx.account] || 0) - tx.amount;
  }
  data.transactions = data.transactions.filter(t => t.id !== id);
  saveData(); renderTransactions(); renderDashboard(); renderFixedSection(); renderTitheCard();
}

function isExcludedFromDailyExpense(t) {
  const cat = t.category || '';
  if (cat === '轉帳/換匯' || cat.includes('轉帳') || cat.includes('換匯')) return true;
  if (cat === '折' || cat === '收' || cat === '息' || cat === '什一') return true;
  if (t.account === '他人支付') return true;
  return false;
}

// 當月預算控制：固定只算純日常花費
function calcMonthSpent() {
  const cm = currentMonthStr();
  return data.transactions
    .filter(t => t.date && t.date.startsWith(cm) && t.amount < 0 && !isExcludedFromDailyExpense(t) && t.category !== '投' && (!t.projectId || t.note?.includes('專案同步扣款')))
    .reduce((sum, t) => sum + Math.abs(t.amount), 0);
}

function getCurrencyRate(cur, customRate) {
  if (cur === 'TWD') return 1;
  if (customRate !== undefined && customRate !== null && !isNaN(customRate)) return customRate;
  return (data.fxRates && data.fxRates[cur]) || DEFAULT_DATA.fxRates[cur] || 1;
}

function computePortfolioFromTransactions() {
  const stocks = {}; const funds = {};
  const oneYearAgo = new Date(); oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const oneYearAgoStr = oneYearAgo.toISOString().slice(0, 10);

  [...data.stockTransactions].sort((a, b) => (a.date || '').localeCompare(b.date || '')).forEach(t => {
    const sym = (t.symbol || '').trim();
    if (!sym) return;
    const shares = Math.abs(t.shares || 0);
    const cost = Math.abs(t.totalCost !== undefined ? t.totalCost : (t.total + (t.fee || 0) + (t.tax || 0)));
    if ((t.assetType || '股票') === '基金') {
      const cur = data.fundCurrencies[sym] || 'USD';
      if (!funds[sym]) funds[sym] = { name: sym, currency: cur, units: 0, costTotal: 0, totalBoughtCost: 0, totalSoldIncome: 0, totalDividend: 0, latestPrice: t.price || 0, lastTxDate: t.date || '' };
      funds[sym].lastTxDate = t.date || '';
      if (t.type === '買入') { if (funds[sym].units === 0) funds[sym].costTotal = 0; funds[sym].units += shares; funds[sym].costTotal += cost; funds[sym].totalBoughtCost += cost; if (t.price) funds[sym].latestPrice = t.price; }
      else if (t.type === '賣出') { const avg = funds[sym].units > 0 ? funds[sym].costTotal / funds[sym].units : 0; funds[sym].units = Math.max(0, funds[sym].units - shares); funds[sym].costTotal = funds[sym].units > 0 ? Math.max(0, funds[sym].units * avg) : 0; funds[sym].totalSoldIncome += cost; }
      else if (t.type === '配息') funds[sym].totalDividend += cost;
    } else {
      if (!stocks[sym]) stocks[sym] = { symbol: sym, shares: 0, costTotal: 0, latestPrice: t.price || 0, totalBoughtCost: 0, totalSoldIncome: 0, totalDividend: 0, recentOneYearDividend: 0, lastTxDate: t.date || '' };
      stocks[sym].lastTxDate = t.date || '';
      if (t.type === '買入') { if (stocks[sym].shares === 0) stocks[sym].costTotal = 0; stocks[sym].shares += shares; stocks[sym].costTotal += cost; stocks[sym].totalBoughtCost += cost; if (t.price) stocks[sym].latestPrice = t.price; }
      else if (t.type === '賣出') { const avg = stocks[sym].shares > 0 ? stocks[sym].costTotal / stocks[sym].shares : 0; stocks[sym].shares = Math.max(0, stocks[sym].shares - shares); stocks[sym].costTotal = stocks[sym].shares > 0 ? Math.max(0, stocks[sym].shares * avg) : 0; stocks[sym].totalSoldIncome += cost; }
      else if (t.type === '配息') { stocks[sym].totalDividend += cost; if (t.date && t.date >= oneYearAgoStr) stocks[sym].recentOneYearDividend += cost; }
    }
  });
  return { stocks, funds };
}

function toggleCashflowMode() {
  data.cashflowIncludeInvest = !data.cashflowIncludeInvest;
  document.getElementById('cashflowToggle')?.classList.toggle('on', data.cashflowIncludeInvest);
  saveData(); renderDashboard();
}

function renderDashboard() {
  const totals = getCurrentAssetTotals();
  document.getElementById('netWorth').textContent = formatMoney(totals.netWorth);
  document.getElementById('totalTwdCash').textContent = formatMoney(totals.twdCash);
  document.getElementById('totalCash').textContent = formatMoney(totals.totalCash);
  document.getElementById('totalInvest').textContent = formatMoney(totals.totalInvest);

  const cm = currentMonthStr();
  const incInvest = !!data.cashflowIncludeInvest;
  document.getElementById('cashflowToggle')?.classList.toggle('on', incInvest);

  const monthTxs = data.transactions.filter(t => t.date && t.date.startsWith(cm) && t.category !== '轉帳/換匯');
  const inc = monthTxs.filter(t => t.amount > 0 && (incInvest || (t.category !== '息' && t.category !== '投' && !(t.name || '').includes('賣出')))).reduce((s, t) => s + t.amount, 0);
  const exp = monthTxs.filter(t => t.amount < 0 && (incInvest || t.category !== '投')).reduce((s, t) => s + Math.abs(t.amount), 0);

  if (document.activeElement !== document.getElementById('monthlyBudgetInput')) {
    document.getElementById('monthlyBudgetInput').value = data.monthlyBudget || '';
  }
  const spent = calcMonthSpent();
  document.getElementById('monthSpent').textContent = formatMoney(spent);
  document.getElementById('monthRemain').textContent = formatMoney((data.monthlyBudget || 0) - spent);
  document.getElementById('dashMonthIncome').textContent = formatMoney(inc);
  document.getElementById('dashMonthExpense').textContent = formatMoney(exp);

  const accDiv = document.getElementById('accountsOverview');
  const twdCards = (data.accountList || DEFAULT_ACCOUNTS).map(name => `
    <div class="pill p-3 flex flex-col justify-between h-20 text-center">
      <p class="text-xs font-bold truncate" style="color:var(--text-muted)">${name}</p>
      <p class="heavy text-sm tabular">${formatMoney(data.accounts[name] || 0)}</p>
    </div>`).join('');

  const fxCards = (data.fxOrder || DEFAULT_FX_ORDER).filter(c => c === 'USD' || c === 'JPY' || ((data.fxCash && data.fxCash[c]) || 0) > 0).map(c => {
    const bal = (data.fxCash && data.fxCash[c]) || 0;
    const twdEq = Math.round(bal * getCurrencyRate(c));
    const twdDisplay = twdEq >= 10000 ? `≈ ${(twdEq / 10000).toFixed(1)}萬` : `≈ $${twdEq.toLocaleString()}`;
    return `
      <div class="pill p-3 flex flex-col justify-between h-20 text-center">
        <div class="flex items-center justify-center gap-1 text-xs font-bold" style="color:var(--text-muted)">
          <span class="truncate">${FX_NAMES[c]}</span><span class="tabular opacity-80 shrink-0">· ${twdDisplay}</span>
        </div>
        <p class="heavy text-sm tabular">${FX_SYMBOLS[c]}${bal.toLocaleString()}</p>
      </div>`;
  }).join('');

  accDiv.innerHTML = twdCards + fxCards;
}

/* ==================== 投資部位（移除鎖頭，手動顯示小標籤） ==================== */
function setStocksViewMode(mode) { data.stocksViewMode = mode; saveData(); renderInvestments(); }
function setFundsViewMode(mode) { data.fundsViewMode = mode; saveData(); renderInvestments(); }

function renderInvestments() {
  const computed = computePortfolioFromTransactions();
  let estTotalYearlyDividend = 0; let totalStockMv = 0; let totalFundMv = 0;

  const sIsCard = (data.stocksViewMode || 'table') === 'card';
  document.getElementById('stocksView_card')?.classList.toggle('active', sIsCard);
  document.getElementById('stocksView_table')?.classList.toggle('active', !sIsCard);
  document.getElementById('stocksCardView')?.classList.toggle('hidden', !sIsCard);
  document.getElementById('stocksTableView')?.classList.toggle('hidden', sIsCard);

  let sortedStocks = [...Object.values(computed.stocks)];
  if (!data.showClosedStocks) sortedStocks = sortedStocks.filter(s => ((data.holdingOverrides[s.symbol]?.isLocked) ? data.holdingOverrides[s.symbol].shares : s.shares) > 0);
  const sOrder = data.stocksSortOrder || 'custom';
  if (sOrder === 'name_asc') sortedStocks.sort((a, b) => a.symbol.localeCompare(b.symbol));
  else if (sOrder === 'name_desc') sortedStocks.sort((a, b) => b.symbol.localeCompare(a.symbol));
  else if (sOrder === 'recent_tx') sortedStocks.sort((a, b) => (b.lastTxDate || '').localeCompare(a.lastTxDate || ''));

  const processedStocks = sortedStocks.map(s => {
    const ov = data.holdingOverrides[s.symbol];
    const isManual = !!(ov && ov.isLocked);
    const shares = isManual ? ov.shares : s.shares;
    const costTotal = isManual ? ov.cost : s.costTotal;
    const price = data.stockPrices[s.symbol] !== undefined ? data.stockPrices[s.symbol] : (s.latestPrice || 0);
    const mv = shares * price; totalStockMv += mv;
    const pl = shares === 0 ? (s.totalSoldIncome + s.totalDividend - s.totalBoughtCost) : (mv - costTotal);
    let yld = data.stockYields[s.symbol] || 0;
    if (yld === 0 && mv > 0 && s.recentOneYearDividend > 0) yld = (s.recentOneYearDividend / mv) * 100;
    if (shares > 0) estTotalYearlyDividend += (yld > 0 ? mv * (yld / 100) : s.recentOneYearDividend);
    return { symbol: s.symbol, isManual, shares, avgCost: shares > 0 ? costTotal / shares : 0, price, mv, pl, yld };
  });

  if (sIsCard) {
    document.getElementById('stocksCardView').innerHTML = processedStocks.map(s => `
      <div class="pill p-3.5 space-y-1.5 text-xs ${s.shares === 0 ? 'opacity-40' : ''}">
        <div class="flex justify-between items-center">
          <div class="bold text-sm">${s.symbol} ${s.isManual ? '<span class="badge-closed ml-1">手動</span>' : ''}</div>
          <button onclick="openHoldingEditModal('${s.symbol}', '股票')" class="text-xs font-semibold" style="color:var(--text-muted)">設定</button>
        </div>
        <div class="flex justify-between items-center tabular"><span class="heavy text-base">${formatMoney(s.mv)}</span><div>${formatPLHtml(s.pl)}</div></div>
        <div class="text-[11px] tabular font-semibold" style="color:var(--text-muted)">股數 ${s.shares.toLocaleString()} · 均價 $${s.avgCost.toFixed(2)} · 現價 $${s.price.toFixed(2)} · 殖利率 ${s.yld > 0 ? s.yld.toFixed(2) + '%' : '--'}</div>
      </div>`).join('') || '<p class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無股票部位</p>';
  } else {
    document.getElementById('stocksTableBody').innerHTML = processedStocks.map(s => `
      <tr class="whitespace-nowrap ${s.shares === 0 ? 'opacity-40' : ''}">
        <td class="bold">${s.symbol} ${s.isManual ? '<span class="badge-closed ml-1">手動</span>' : ''}</td>
        <td class="tabular text-right">${s.shares.toLocaleString()}</td>
        <td class="tabular text-right">${s.avgCost.toFixed(2)}</td>
        <td class="tabular text-right">${s.price.toFixed(2)}</td>
        <td class="tabular heavy text-right">${formatMoney(s.mv)}</td>
        <td class="tabular text-right">${formatPLHtml(s.pl)}</td>
        <td class="tabular text-right">${s.yld > 0 ? s.yld.toFixed(2) + '%' : '--'}</td>
        <td class="text-center"><button onclick="openHoldingEditModal('${s.symbol}', '股票')" class="text-xs font-semibold" style="color:var(--text-muted)">設定</button></td>
      </tr>`).join('') || '<tr><td colspan="8" class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無股票部位</td></tr>';
  }
  document.getElementById('stocksTotalValue').textContent = formatMoney(totalStockMv);

  const fIsCard = (data.fundsViewMode || 'table') === 'card';
  document.getElementById('fundsView_card')?.classList.toggle('active', fIsCard);
  document.getElementById('fundsView_table')?.classList.toggle('active', !fIsCard);
  document.getElementById('fundsCardView')?.classList.toggle('hidden', !fIsCard);
  document.getElementById('fundsTableView')?.classList.toggle('hidden', fIsCard);

  let sortedFunds = [...Object.values(computed.funds)];
  if (!data.showClosedFunds) sortedFunds = sortedFunds.filter(f => ((data.holdingOverrides[f.name]?.isLocked) ? data.holdingOverrides[f.name].shares : f.units) > 0);
  const processedFunds = sortedFunds.map(f => {
    const ov = data.holdingOverrides[f.name];
    const isManual = !!(ov && ov.isLocked);
    const units = isManual ? ov.shares : f.units;
    const costTotal = isManual ? ov.cost : f.costTotal;
    const price = data.fundPrices[f.name] !== undefined ? data.fundPrices[f.name] : (f.latestPrice || 0);
    const rate = getCurrencyRate(f.currency, data.fundRates[f.name]);
    const mv = units * price * rate; totalFundMv += mv;
    const pl = units === 0 ? (f.totalSoldIncome + f.totalDividend - f.totalBoughtCost) : (mv - costTotal);
    return { name: f.name, currency: f.currency, isManual, units, avgCost: units > 0 ? costTotal / units : 0, price, rate, mv, pl };
  });

  if (fIsCard) {
    document.getElementById('fundsCardView').innerHTML = processedFunds.map(f => `
      <div class="pill p-3.5 space-y-1.5 text-xs ${f.units === 0 ? 'opacity-40' : ''}">
        <div class="flex justify-between items-center">
          <div class="bold text-sm">${f.name} <span class="badge-closed ml-1">${f.currency}</span> ${f.isManual ? '<span class="badge-closed ml-1">手動</span>' : ''}</div>
          <button onclick="openHoldingEditModal('${f.name}', '基金')" class="text-xs font-semibold" style="color:var(--text-muted)">設定</button>
        </div>
        <div class="flex justify-between items-center tabular"><span class="heavy text-base">${formatMoney(f.mv)}</span><div>${formatPLHtml(f.pl)}</div></div>
        <div class="text-[11px] tabular font-semibold" style="color:var(--text-muted)">單位 ${f.units.toFixed(2)} · 均價 $${f.avgCost.toFixed(2)} · 現價 ${f.price.toFixed(2)} · 匯率 ${f.rate.toFixed(4)}</div>
      </div>`).join('') || '<p class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無基金部位</p>';
  } else {
    document.getElementById('fundsTableBody').innerHTML = processedFunds.map(f => `
      <tr class="whitespace-nowrap ${f.units === 0 ? 'opacity-40' : ''}">
        <td class="bold">${f.name} ${f.isManual ? '<span class="badge-closed ml-1">手動</span>' : ''}</td>
        <td>${f.currency}</td>
        <td class="tabular text-right">${f.units.toFixed(2)}</td>
        <td class="tabular text-right">${f.avgCost.toFixed(2)}</td>
        <td class="tabular text-right">${f.price.toFixed(2)}</td>
        <td class="tabular text-right">${f.rate.toFixed(2)}</td>
        <td class="tabular heavy text-right">${formatMoney(f.mv)}</td>
        <td class="tabular text-right">${formatPLHtml(f.pl)}</td>
        <td class="text-center"><button onclick="openHoldingEditModal('${f.name}', '基金')" class="text-xs font-semibold" style="color:var(--text-muted)">設定</button></td>
      </tr>`).join('') || '<tr><td colspan="9" class="text-center py-4 text-xs font-semibold" style="color:var(--text-muted)">尚無基金部位</td></tr>';
  }
  document.getElementById('fundsTotalValue').textContent = formatMoney(totalFundMv);

  const estMonthly = Math.round(estTotalYearlyDividend / 12);
  const goal = data.dividendGoal || 10000;
  const pct = goal > 0 ? Math.min(100, Math.round((estMonthly / goal) * 100)) : 0;
  document.getElementById('estMonthlyDividend').textContent = formatMoney(estMonthly);
  document.getElementById('dividendTargetDisplay').textContent = formatMoney(goal);
  document.getElementById('dividendProgressPct').textContent = pct + '%';
  document.getElementById('dividendProgressBar').style.width = pct + '%';
  document.getElementById('dividendToggle').classList.toggle('on', data.showDividendGoal !== false);
  document.getElementById('dividendBody').style.display = (data.showDividendGoal !== false) ? 'block' : 'none';
}

function onStockSortChange(val) { data.stocksSortOrder = val; saveData(); renderInvestments(); }
function onFundSortChange(val) { data.fundsSortOrder = val; saveData(); renderInvestments(); }
function toggleShowClosedStocks(checked) { data.showClosedStocks = checked; saveData(); renderInvestments(); }
function toggleShowClosedFunds(checked) { data.showClosedFunds = checked; saveData(); renderInvestments(); }

function setHoldingOverrideMode(isManual) {
  document.getElementById('overrideBtn_auto')?.classList.toggle('active', !isManual);
  document.getElementById('overrideBtn_manual')?.classList.toggle('active', isManual);
  const sharesInput = document.getElementById('editHoldingShares');
  const costInput = document.getElementById('editHoldingCost');
  const refText = document.getElementById('holdingLedgerRefText');
  sharesInput.disabled = !isManual;
  costInput.disabled = !isManual;

  if (isManual) {
    refText.textContent = '手動輸入模式（覆蓋系統自動計算的數值）';
    refText.style.color = 'var(--text)';
  } else {
    refText.textContent = '跟隨交易流水帳自動加總（欄位唯讀）';
    refText.style.color = 'var(--text-muted)';
    const sym = document.getElementById('editHoldingSymbol').value;
    const type = document.getElementById('editHoldingType').value;
    const computed = computePortfolioFromTransactions();
    if (type === '股票') { const s = computed.stocks[sym] || { shares: 0, costTotal: 0 }; sharesInput.value = s.shares; costInput.value = s.costTotal; }
    else { const f = computed.funds[sym] || { units: 0, costTotal: 0 }; sharesInput.value = f.units; costInput.value = f.costTotal; }
  }
}

function openHoldingEditModal(symbol, type) {
  document.getElementById('editHoldingSymbol').value = symbol;
  document.getElementById('editHoldingType').value = type;
  document.getElementById('editHoldingNameDisplay').value = symbol;
  const isStock = type === '股票';
  document.getElementById('holdingYieldField').classList.toggle('hidden', !isStock);
  document.getElementById('holdingRateField').classList.toggle('hidden', isStock);
  document.getElementById('holdingCurrencyField').classList.toggle('hidden', isStock);
  document.getElementById('editHoldingSharesLabel').textContent = isStock ? '持有股數' : '持有單位數';
  document.getElementById('editHoldingPriceLabel').textContent = isStock ? '現價' : '現價 (原幣淨值)';

  const computed = computePortfolioFromTransactions();
  const ov = data.holdingOverrides[symbol] || { isLocked: false, shares: 0, cost: 0 };
  if (isStock) {
    const s = computed.stocks[symbol] || { shares: 0, costTotal: 0, latestPrice: 0 };
    document.getElementById('editHoldingShares').value = ov.isLocked ? ov.shares : s.shares;
    document.getElementById('editHoldingCost').value = ov.isLocked ? ov.cost : s.costTotal;
    document.getElementById('editHoldingPrice').value = data.stockPrices[symbol] || s.latestPrice || 0;
    document.getElementById('editHoldingYield').value = data.stockYields[symbol] || '';
  } else {
    const f = computed.funds[symbol] || { units: 0, costTotal: 0, latestPrice: 0, currency: 'USD' };
    document.getElementById('editHoldingShares').value = ov.isLocked ? ov.shares : f.units;
    document.getElementById('editHoldingCost').value = ov.isLocked ? ov.cost : f.costTotal;
    document.getElementById('editHoldingPrice').value = data.fundPrices[symbol] || f.latestPrice || 0;
    document.getElementById('editHoldingRate').value = data.fundRates[symbol] || getCurrencyRate(f.currency);
    document.getElementById('editHoldingCurrency').value = data.fundCurrencies[symbol] || f.currency || 'USD';
  }
  setHoldingOverrideMode(ov.isLocked);
  openModal('holdingEditModal');
}

function onEditModalCurrencyChange(cur) { document.getElementById('editHoldingRate').value = getCurrencyRate(cur); }

function saveHoldingEdit() {
  const sym = document.getElementById('editHoldingSymbol').value;
  const type = document.getElementById('editHoldingType').value;
  const isManual = document.getElementById('overrideBtn_manual').classList.contains('active');
  if (isManual) data.holdingOverrides[sym] = { isLocked: true, shares: parseFloat(document.getElementById('editHoldingShares').value) || 0, cost: parseFloat(document.getElementById('editHoldingCost').value) || 0 };
  else if (data.holdingOverrides[sym]) data.holdingOverrides[sym].isLocked = false;

  if (type === '股票') {
    const price = parseFloat(document.getElementById('editHoldingPrice').value);
    const yld = parseFloat(document.getElementById('editHoldingYield').value);
    if (!isNaN(price)) data.stockPrices[sym] = price;
    if (!isNaN(yld)) data.stockYields[sym] = yld;
  } else {
    const price = parseFloat(document.getElementById('editHoldingPrice').value);
    const rate = parseFloat(document.getElementById('editHoldingRate').value);
    const cur = document.getElementById('editHoldingCurrency').value;
    if (!isNaN(price)) data.fundPrices[sym] = price;
    if (!isNaN(rate)) data.fundRates[sym] = rate;
    if (cur) data.fundCurrencies[sym] = cur;
  }
  saveData(); closeModal('holdingEditModal'); renderInvestments(); renderDashboard();
}

function onAssetTypeChange() { document.getElementById('stxTax').value = '0'; calcStockInputs(); }
function onStxTypeChange() {
  if (document.getElementById('stxType').value === '賣出' && document.getElementById('stxAssetType').value === '股票') {
    document.getElementById('stxTax').value = Math.round((parseFloat(document.getElementById('stxShares').value) || 0) * (parseFloat(document.getElementById('stxPrice').value) || 0) * 0.003);
  } else document.getElementById('stxTax').value = '0';
  calcStockInputs();
}

function calcStockInputs() {
  const shares = parseFloat(document.getElementById('stxShares').value) || 0;
  const price = parseFloat(document.getElementById('stxPrice').value) || 0;
  const fee = parseFloat(document.getElementById('stxFee').value) || 0;
  const tax = parseFloat(document.getElementById('stxTax').value) || 0;
  const type = document.getElementById('stxType').value;
  const accCur = detectAccountCurrency(document.getElementById('stxAccount').value);
  const total = Math.round(shares * price);
  document.getElementById('stxTotal').value = total;
  let origNet = type === '買入' ? total + fee : (type === '賣出' ? total - fee - tax : total - fee);
  document.getElementById('stxTotalCost').value = Math.max(0, accCur !== 'TWD' ? Math.round(origNet * getFxAvgCostRate(accCur)) : origNet);
}

function addStockTransaction() {
  const date = document.getElementById('stxDate').value || todayStr();
  const account = document.getElementById('stxAccount').value;
  const assetType = document.getElementById('stxAssetType').value;
  const type = document.getElementById('stxType').value;
  const symbol = document.getElementById('stxSymbol').value.trim();
  const shares = parseFloat(document.getElementById('stxShares').value) || 0;
  const price = parseFloat(document.getElementById('stxPrice').value) || 0;
  const fee = parseFloat(document.getElementById('stxFee').value) || 0;
  const tax = parseFloat(document.getElementById('stxTax').value) || 0;
  const total = parseFloat(document.getElementById('stxTotal').value) || 0;
  const totalCost = parseFloat(document.getElementById('stxTotalCost').value) || 0;
  const note = document.getElementById('stxNote').value.trim();
  if (!symbol) return alert('請輸入標的代號或名稱');
  if (shares <= 0 && type !== '配息') return alert('請輸入有效股數');

  const accCur = detectAccountCurrency(account);
  const origNet = type === '買入' ? total + fee : (type === '賣出' ? total - fee - tax : total - fee);
  const linkedTxId = uid();
  data.stockTransactions.push({ id: uid(), date, account, assetType, type, symbol, shares, price, fee, tax, total, totalCost, origNet, accCur, note, linkedTxId });

  if (accCur !== 'TWD' && data.fxCash && data.fxCash[accCur] !== undefined) {
    if (type === '買入') data.fxCash[accCur] = Math.max(0, (data.fxCash[accCur] || 0) - origNet);
    else data.fxCash[accCur] = (data.fxCash[accCur] || 0) + origNet;
    if (assetType === '基金' && !data.fundCurrencies[symbol]) data.fundCurrencies[symbol] = accCur;
  } else {
    data.accounts[account] = (data.accounts[account] || 0) + (type === '買入' ? -totalCost : totalCost);
  }

  data.transactions.push({
    id: linkedTxId, date, name: `${symbol}（${type}）`,
    amount: accCur !== 'TWD' ? 0 : (type === '買入' ? -totalCost : totalCost),
    category: accCur !== 'TWD' ? '轉帳/換匯' : (type === '買入' ? '投' : (type === '賣出' ? '折' : '息')),
    account, necessary: 'necessary', note: `${shares}股 @ ${price} ${accCur} ${note}`, envelopeId: '', projectId: '', receipt: ''
  });

  saveData();
  ['stxSymbol', 'stxShares', 'stxPrice', 'stxTotal', 'stxTotalCost', 'stxNote'].forEach(id => document.getElementById(id).value = '');
  renderStockTransactions(); renderInvestments(); renderDashboard(); renderTransactions(); renderTitheCard();
}

function openStockTxEditModal(id) {
  const t = data.stockTransactions.find(x => x.id === id);
  if (!t) return;
  document.getElementById('editStxId').value = t.id;
  document.getElementById('editStxDate').value = t.date;
  document.getElementById('editStxAccount').value = t.account;
  document.getElementById('editStxAssetType').value = t.assetType || '股票';
  document.getElementById('editStxType').value = t.type;
  document.getElementById('editStxSymbol').value = t.symbol;
  document.getElementById('editStxShares').value = t.shares;
  document.getElementById('editStxPrice').value = t.price;
  document.getElementById('editStxFee').value = t.fee;
  document.getElementById('editStxTax').value = t.tax;
  document.getElementById('editStxTotal').value = t.total;
  document.getElementById('editStxTotalCost').value = t.totalCost !== undefined ? t.totalCost : t.total;
  document.getElementById('editStxNote').value = t.note || '';
  openModal('stxEditModal');
}

function calcEditStockInputs() {
  const shares = parseFloat(document.getElementById('editStxShares').value) || 0;
  const price = parseFloat(document.getElementById('editStxPrice').value) || 0;
  const fee = parseFloat(document.getElementById('editStxFee').value) || 0;
  const tax = parseFloat(document.getElementById('editStxTax').value) || 0;
  const type = document.getElementById('editStxType').value;
  const accCur = detectAccountCurrency(document.getElementById('editStxAccount').value);
  const total = Math.round(shares * price);
  document.getElementById('editStxTotal').value = total;
  const origNet = type === '買入' ? total + fee : (type === '賣出' ? total - fee - tax : total - fee);
  document.getElementById('editStxTotalCost').value = Math.max(0, accCur !== 'TWD' ? Math.round(origNet * getFxAvgCostRate(accCur)) : origNet);
}

function saveStockTxEdit() {
  const t = data.stockTransactions.find(x => x.id === document.getElementById('editStxId').value);
  if (!t) return;
  const oldCur = t.accCur || detectAccountCurrency(t.account);
  const oldOrigNet = t.origNet !== undefined ? t.origNet : t.total;
  if (oldCur !== 'TWD' && data.fxCash && data.fxCash[oldCur] !== undefined) {
    if (t.type === '買入') data.fxCash[oldCur] = (data.fxCash[oldCur] || 0) + oldOrigNet;
    else data.fxCash[oldCur] = Math.max(0, (data.fxCash[oldCur] || 0) - oldOrigNet);
  } else data.accounts[t.account] = (data.accounts[t.account] || 0) - (t.type === '買入' ? -(t.totalCost ?? t.total) : (t.totalCost ?? t.total));

  const newDate = document.getElementById('editStxDate').value || todayStr();
  const newAccount = document.getElementById('editStxAccount').value;
  const newAssetType = document.getElementById('editStxAssetType').value;
  const newType = document.getElementById('editStxType').value;
  const newSymbol = document.getElementById('editStxSymbol').value.trim();
  const newShares = parseFloat(document.getElementById('editStxShares').value) || 0;
  const newPrice = parseFloat(document.getElementById('editStxPrice').value) || 0;
  const newFee = parseFloat(document.getElementById('editStxFee').value) || 0;
  const newTax = parseFloat(document.getElementById('editStxTax').value) || 0;
  const newTotal = parseFloat(document.getElementById('editStxTotal').value) || 0;
  const newTotalCost = parseFloat(document.getElementById('editStxTotalCost').value) || 0;
  const newNote = document.getElementById('editStxNote').value.trim();

  const newCur = detectAccountCurrency(newAccount);
  const newOrigNet = newType === '買入' ? newTotal + newFee : (newType === '賣出' ? newTotal - newFee - newTax : newTotal - newFee);
  if (newCur !== 'TWD' && data.fxCash && data.fxCash[newCur] !== undefined) {
    if (newType === '買入') data.fxCash[newCur] = Math.max(0, (data.fxCash[newCur] || 0) - newOrigNet);
    else data.fxCash[newCur] = (data.fxCash[newCur] || 0) + newOrigNet;
  } else data.accounts[newAccount] = (data.accounts[newAccount] || 0) + (newType === '買入' ? -newTotalCost : newTotalCost);

  const linkedTx = data.transactions.find(x => t.linkedTxId && x.id === t.linkedTxId);
  if (linkedTx) {
    linkedTx.date = newDate; linkedTx.account = newAccount; linkedTx.name = `${newSymbol}（${newType}）`;
    linkedTx.amount = newCur !== 'TWD' ? 0 : (newType === '買入' ? -newTotalCost : newTotalCost);
    linkedTx.category = newCur !== 'TWD' ? '轉帳/換匯' : (newType === '買入' ? '投' : (newType === '賣出' ? '折' : '息'));
    linkedTx.note = `${newShares}股 @ ${newPrice} ${newCur} ${newNote}`;
  }
  Object.assign(t, { date: newDate, account: newAccount, assetType: newAssetType, type: newType, symbol: newSymbol, shares: newShares, price: newPrice, fee: newFee, tax: newTax, total: newTotal, totalCost: newTotalCost, origNet: newOrigNet, accCur: newCur, note: newNote });
  saveData(); closeModal('stxEditModal'); renderStockTransactions(); renderInvestments(); renderDashboard(); renderTransactions(); renderTitheCard();
}

function deleteStockTransaction(id) {
  if (!confirm('確定刪除此交易？關聯的記帳明細將同步刪除且帳戶回滾')) return;
  const t = data.stockTransactions.find(x => x.id === id);
  if (!t) return;
  const oldCur = t.accCur || detectAccountCurrency(t.account);
  const oldOrigNet = t.origNet !== undefined ? t.origNet : t.total;
  if (oldCur !== 'TWD' && data.fxCash && data.fxCash[oldCur] !== undefined) {
    if (t.type === '買入') data.fxCash[oldCur] = (data.fxCash[oldCur] || 0) + oldOrigNet;
    else data.fxCash[oldCur] = Math.max(0, (data.fxCash[oldCur] || 0) - oldOrigNet);
  } else data.accounts[t.account] = (data.accounts[t.account] || 0) - (t.type === '買入' ? -(t.totalCost ?? t.total) : (t.totalCost ?? t.total));

  if (t.linkedTxId) data.transactions = data.transactions.filter(x => x.id !== t.linkedTxId);
  data.stockTransactions = data.stockTransactions.filter(x => x.id !== id);
  saveData(); renderStockTransactions(); renderInvestments(); renderDashboard(); renderTransactions(); renderTitheCard();
}

/* ==================== 帳戶管理（銀行＋外幣皆可拖曳排序） ==================== */
function openAccountEditModal() {
  const container = document.getElementById('accountEditFields');
  container.innerHTML = (data.accountList || DEFAULT_ACCOUNTS).map((name, idx) => `
    <div class="flex items-center gap-2 drag-item" draggable="true" data-index="${idx}">
      <span class="drag-handle text-base select-none px-1" style="color:var(--text-muted)">⠿</span>
      <input type="text" class="input flex-1 py-1 px-3 text-xs" value="${name}" data-old-name="${name}" onchange="renameAccount('${name}', this.value)" />
      <input type="number" class="input w-28 py-1 px-3 text-xs tabular" value="${data.accounts[name] || 0}" onchange="updateAccountBalance('${name}', this.value)" />
      <button onclick="deleteAccount('${name}')" class="font-bold text-xs px-2" style="color:var(--text-muted)">刪除</button>
    </div>`).join('');
  setupDragList(container);

  const fxContainer = document.getElementById('fxEditFields');
  if (fxContainer) {
    fxContainer.innerHTML = (data.fxOrder || DEFAULT_FX_ORDER).map(c => `
      <div class="flex items-center gap-2 drag-item" draggable="true" data-fx="${c}">
        <span class="drag-handle text-base select-none px-1" style="color:var(--text-muted)">⠿</span>
        <span class="text-xs font-bold flex-1">${FX_NAMES[c]} (${c})</span>
        <input type="number" id="fxCashInput_${c}" class="input w-32 py-1 px-3 text-xs tabular" step="any" value="${(data.fxCash && data.fxCash[c]) || 0}" />
      </div>`).join('');
    setupDragList(fxContainer);
  }
  openModal('accountModal');
}

function renameAccount(oldName, newName) {
  newName = newName.trim();
  if (!newName || newName === oldName) return;
  if (data.accounts[newName] !== undefined) return alert('帳戶名稱已存在');
  const idx = data.accountList.indexOf(oldName);
  if (idx !== -1) data.accountList[idx] = newName;
  data.accounts[newName] = data.accounts[oldName]; delete data.accounts[oldName];
  data.transactions.forEach(t => { if (t.account === oldName) t.account = newName; if (t.toAccount === oldName) t.toAccount = newName; });
  data.stockTransactions.forEach(t => { if (t.account === oldName) t.account = newName; });
  data.fixedItems.forEach(f => { if (f.account === oldName) f.account = newName; });
  data.freelances.forEach(f => { if (f.account === oldName) f.account = newName; });
  data.fxExchanges.forEach(x => { if (x.fromAcc === oldName) x.fromAcc = newName; if (x.toAcc === oldName) x.toAcc = newName; });
}

function updateAccountBalance(name, val) { data.accounts[name] = parseFloat(val) || 0; }

function addNewAccount() {
  const name = document.getElementById('newAccountName').value.trim();
  if (!name) return;
  if (data.accounts[name] !== undefined) return alert('帳戶已存在');
  data.accountList.push(name); data.accounts[name] = 0;
  document.getElementById('newAccountName').value = '';
  openAccountEditModal();
}

function deleteAccount(name) {
  if (!confirm(`確定刪除「${name}」？`)) return;
  data.accountList = data.accountList.filter(a => a !== name);
  delete data.accounts[name];
  openAccountEditModal();
}

function saveAccounts() {
  const newList = [];
  document.querySelectorAll('#accountEditFields .drag-item input[data-old-name]').forEach(inp => newList.push(inp.value.trim()));
  if (newList.length) data.accountList = newList;

  const newFxOrder = [];
  document.querySelectorAll('#fxEditFields .drag-item').forEach(el => { if (el.dataset.fx) newFxOrder.push(el.dataset.fx); });
  if (newFxOrder.length) data.fxOrder = newFxOrder;

  if (!data.fxCash) data.fxCash = {};
  (data.fxOrder || DEFAULT_FX_ORDER).forEach(c => {
    const val = parseFloat(document.getElementById('fxCashInput_' + c)?.value);
    data.fxCash[c] = isNaN(val) ? 0 : val;
  });

  saveData(); closeModal('accountModal'); populateAllAccountSelects(); renderDashboard();
}

/* ==================== 財政部電子發票 CSV 匯入（對齊長表格格式） ==================== */
function importInvoiceCSV(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    const buffer = e.target.result;
    let text = new TextDecoder('utf-8').decode(buffer);
    if (text.includes('\uFFFD')) text = new TextDecoder('big5').decode(buffer);

    const splitCSV = (line) => {
      const cols = []; let cur = '', inQuotes = false;
      for (let ch of line) {
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === ',' && !inQuotes) { cols.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
      cols.push(cur.trim());
      return cols.map(c => c.replace(/^["']|["']$/g, '').trim());
    };

    const normalizeDate = (raw) => {
      if (!raw) return null;
      const s = raw.replace(/["'\s]/g, '');
      let m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
      if (m) return `${m[1]}-${m[2]}-${m[3]}`;
      m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
      if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      return null;
    };

    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return alert('檔案內容為空');

    const header = splitCSV(lines[0]).map(h => h.replace(/\s+/g, ''));
    const colDate = header.findIndex(h => h.includes('發票日期'));
    const colStatus = header.findIndex(h => h.includes('發票狀態'));
    const colStore = header.findIndex(h => h.includes('賣方名稱'));
    const colQty = header.findIndex(h => h.includes('消費明細_數量') || h.includes('數量'));
    const colSub = header.findIndex(h => h.includes('消費明細_金額') || h.includes('明細_金額'));
    const colItem = header.findIndex(h => h.includes('消費明細_品名') || h.includes('品名'));

    const defaultAccount = (data.accountList || []).includes('他人支付') ? '他人支付' : ((data.accountList && data.accountList[0]) || '現金');
    let count = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols = splitCSV(lines[i]);
      if (cols.length < 8) continue;
      if (colStatus !== -1 && (cols[colStatus] || '').includes('作廢')) continue;

      const date = normalizeDate(colDate !== -1 ? cols[colDate] : cols[1]);
      const store = colStore !== -1 ? (cols[colStore] || '').replace(/股份有限公司|有限公司/g, '').trim() : '';
      const qty = colQty !== -1 ? (parseFloat((cols[colQty] || '1').replace(/,/g, '')) || 0) : 1;
      const amt = colSub !== -1 ? (parseFloat((cols[colSub] || '0').replace(/,/g, '')) || 0) : 0;
      const itemName = colItem !== -1 ? (cols[colItem] || '').trim() : '';

      if (!date || !itemName || amt === 0) continue;

      const txAmount = -amt;
      const isDiscount = txAmount > 0 || itemName.includes('折扣') || itemName.includes('折讓');
      const title = (qty > 1 && !isDiscount && !/[×xX*]\s*\d+$/.test(itemName)) ? `${itemName} × ${qty}` : itemName;

      data.transactions.push({
        id: uid(), date, name: title, amount: txAmount,
        category: isDiscount ? '折' : '雜', account: defaultAccount,
        necessary: 'necessary', note: store, envelopeId: '', projectId: '', receipt: ''
      });
      data.accounts[defaultAccount] = (data.accounts[defaultAccount] || 0) + txAmount;
      count++;
    }

    saveData(); renderTransactions(); renderDashboard();
    alert(`🎉 成功匯入 ${count} 筆發票消費明細（預設帳戶：${defaultAccount}）！`);
  };
  reader.readAsArrayBuffer(file);
  event.target.value = '';
}

/* ==================== 匯率、股價與匯入匯出 ==================== */
async function updateFxRates() {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    const json = await res.json();
    if (json?.rates?.TWD) {
      const usdToTwd = json.rates.TWD;
      if (!data.fxRates) data.fxRates = {};
      data.fxRates.USD = usdToTwd;
      ['JPY', 'CNY', 'KRW', 'EUR', 'GBP'].forEach(c => { if (json.rates[c]) data.fxRates[c] = usdToTwd / json.rates[c]; });
      saveData(); renderFxPage(); renderDashboard();
      return true;
    }
  } catch (e) {}
  return false;
}

async function updateStockPrices() {
  const symbols = Object.keys(computePortfolioFromTransactions().stocks);
  for (let sym of symbols) {
    try {
      const res = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(`https://query1.finance.yahoo.com/v8/finance/chart/${sym}.TW`)}`);
      const json = await res.json();
      const curPrice = json?.chart?.result?.[0]?.meta?.regularMarketPrice;
      if (curPrice) data.stockPrices[sym] = curPrice;
    } catch (err) {}
  }
  saveData(); renderInvestments(); renderDashboard();
  return true;
}

function promptDividendGoal() {
  const input = prompt('請輸入每月預估股息目標金額：', data.dividendGoal || 10000);
  if (input !== null && !isNaN(parseFloat(input)) && parseFloat(input) > 0) { data.dividendGoal = parseFloat(input); saveData(); renderInvestments(); }
}

function toggleDividendDisplay() { data.showDividendGoal = !data.showDividendGoal; saveData(); renderInvestments(); }

function saveMonthlyBudget() {
  const val = parseFloat(document.getElementById('monthlyBudgetInput').value);
  data.monthlyBudget = isNaN(val) ? 0 : val;
  saveData(); renderDashboard();
}

function setChartTimeRange(range) {
  data.chartTimeRange = range;
  ['chartRangeMonth', 'chartRangeYear', 'chartRangeAll'].forEach(id => document.getElementById(id)?.classList.remove('active'));
  document.getElementById('chartRange' + range.charAt(0).toUpperCase() + range.slice(1))?.classList.add('active');
  saveData(); renderCharts();
}

function toggleChartsInvestMode() {
  data.chartsIncludeInvest = !data.chartsIncludeInvest;
  document.getElementById('chartsIncludeInvestToggle')?.classList.toggle('on', data.chartsIncludeInvest);
  saveData(); renderCharts();
}

function exportData() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = '資產財務備份_' + todayStr() + '.json';
  a.click();
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      data = Object.assign({}, DEFAULT_DATA, JSON.parse(e.target.result));
      saveData(); loadData(); populateAllAccountSelects(); populateProjectSelect(); populateFreelanceCategorySelect(); populateCalcPresetSelect();
      switchTab('dashboard');
      alert('已依照匯入檔案完全覆蓋更新！');
    } catch (err) { alert('解析失敗：' + err.message); }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function resetAllData() {
  if (!confirm('確定要清除全部資料？此動作無法復原！')) return;
  data = JSON.parse(JSON.stringify(DEFAULT_DATA));
  saveData(); populateAllAccountSelects(); populateProjectSelect(); populateFreelanceCategorySelect(); populateCalcPresetSelect();
  switchTab('dashboard');
  alert('已重置為初始狀態');
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  loadData();
  populateAllAccountSelects();
  populateProjectSelect();
  populateFreelanceCategorySelect();
  populateCalcPresetSelect();
  maybeAutoRecordSnapshot();
  switchTab('dashboard');
});