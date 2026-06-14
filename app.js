'use strict';

// ─── Built-in Categories ──────────────────────────────────────────────────────
const CATEGORIES = {
  food:          { label: 'Food & Dining',  color: '#f59e0b', icon: '🍔' },
  groceries:     { label: 'Groceries',      color: '#84cc16', icon: '🛒' },
  transport:     { label: 'Transport',      color: '#6366f1', icon: '🚗' },
  entertainment: { label: 'Entertainment', color: '#ec4899', icon: '🎬' },
  subscriptions: { label: 'Subscriptions', color: '#8b5cf6', icon: '📦' },
  shopping:      { label: 'Shopping',      color: '#06b6d4', icon: '🛍️' },
  health:        { label: 'Health',        color: '#10b981', icon: '💊' },
  utilities:     { label: 'Utilities',     color: '#f97316', icon: '⚡' },
  travel:        { label: 'Travel',        color: '#0ea5e9', icon: '✈️' },
  income:        { label: 'Income',        color: '#34d399', icon: '💰' },
  transfer:      { label: 'Transfer',      color: '#94a3b8', icon: '🔄' },
  other:         { label: 'Other',         color: '#64748b', icon: '📌' },
};

const CATEGORY_RULES = [
  [/payroll|direct dep|salary|paycheck/i, 'income'],
  [/refund|cashback|cash back|reward/i, 'income'],
  [/restaurant|mcdonald|burger|pizza|taco|sushi|chipotle|wendy|subway|doordash|grubhub|ubereats|dine|cafe|coffee|starbucks|dunkin|panera|chick-fil|kfc|popeyes|applebee|denny|domino|papa john/i, 'food'],
  [/grocery|grocer|safeway|kroger|publix|trader joe|whole food|aldi|costco|sam.?s club|walmart|target|food lion|giant|stop.?shop|sprouts|h-e-b|wegman|market basket/i, 'groceries'],
  [/uber|lyft|taxi|gas station|shell|chevron|\bbp\b|exxon|mobil|sunoco|speedway|wawa|pilot|marathon|circle k|parking|transit|metro|bart|mta|toll|fastrak|ezpass|zipcar/i, 'transport'],
  [/netflix|spotify|hulu|disney\+|hbo|youtube premium|amazon prime|apple tv|paramount|peacock|crunchyroll|twitch|adobe|dropbox|icloud|microsoft 365|google one/i, 'subscriptions'],
  [/steam|xbox|playstation|nintendo|gamestop|\bgame\b/i, 'entertainment'],
  [/movie|cinema|amc |regal|concert|ticketmaster|eventbrite|\bbar\b|nightclub|bowling|arcade/i, 'entertainment'],
  [/pharmacy|cvs|walgreen|rite aid|hospital|clinic|doctor|dental|vision|optometrist|\bgym\b|planet fitness|anytime fitness|crossfit|yoga/i, 'health'],
  [/electric|water bill|gas bill|internet|comcast|xfinity|verizon|at&t|t-mobile|sprint|phone bill|utility|utilities|sewage|trash|waste/i, 'utilities'],
  [/amazon(?! prime)|ebay|etsy|best buy|home depot|lowe.?s|ikea|wayfair|nordstrom|macy|old navy|h&m|zara|forever 21|tj maxx|marshall/i, 'shopping'],
  [/airline|flight|hotel|motel|airbnb|vrbo|expedia|booking\.com|marriott|hilton|hyatt|delta|united|southwest|american air|carnival|cruise|rental car|hertz|avis/i, 'travel'],
  [/transfer|zelle|venmo|cashapp|cash app|wire transfer|\bach\b|direct deposit|withdrawal/i, 'transfer'],
];

// ─── Column Mapping Field Definitions ────────────────────────────────────────
const FIELD_DEFS = [
  { key: 'txId',       label: 'Transaction ID', required: false, nameRe: /transaction.?id|tx.?id|^id$|ref(erence)?.?num|check.?num|seq/i,       typeHint: 'id' },
  { key: 'date',       label: 'Date',           required: true,  nameRe: /\bdate\b|posting|effective/i,                                          typeHint: 'date' },
  { key: 'amount',     label: 'Amount',         required: true,  nameRe: /\bamount\b|debit|credit|\bsum\b|charge/i,                              typeHint: 'number' },
  { key: 'description',label: 'Description',   required: true,  nameRe: /desc(ription)?|merchant|payee|narrative|extended/i,                    typeHint: 'text-long' },
  { key: 'category',  label: 'Category',        required: false, nameRe: /categor|class|group/i,                                                 typeHint: 'text-short' },
  { key: 'type',       label: 'Type',           required: false, nameRe: /\btype\b|transaction.?type/i,                                          typeHint: 'text-short' },
  { key: 'balance',    label: 'Balance',        required: false, nameRe: /\bbalance\b|running/i,                                                 typeHint: 'number' },
  { key: 'memo',       label: 'Memo',           required: false, nameRe: /\bmemo\b|note|remark|comment/i,                                        typeHint: 'text-long' },
];

// ─── State ────────────────────────────────────────────────────────────────────
let allTransactions   = [];
let filteredTransactions = [];
let customCategories  = {};   // { key: { label, color, icon } }
let columnMapping     = null; // null = not configured yet
let filterStart       = null;
let filterEnd         = null;
let currentView       = 'dashboard';
let txPage            = 1;
const TX_PER_PAGE     = 50;
let monthlyChartType  = 'bar';
let weekOffset        = 0;
let editingTxId       = null;
let selectedBreakdownCat = null;
let pendingImportFiles = []; // files waiting while col-map modal is open

// Chart instances
let monthlyChart = null, categoryChart = null, stackedChart = null;
let weeklyBarChart = null, weeklyPieChart = null, catTrendChart = null;

// ─── Category Helpers ─────────────────────────────────────────────────────────
function getCats() { return { ...CATEGORIES, ...customCategories }; }

function catMeta(key) {
  return getCats()[key] || { label: key, color: '#64748b', icon: '📌' };
}

// ─── Persistence ──────────────────────────────────────────────────────────────
function saveAll() {
  try {
    localStorage.setItem('et_txs',     JSON.stringify(allTransactions));
    localStorage.setItem('et_cats',    JSON.stringify(customCategories));
    localStorage.setItem('et_col_map', JSON.stringify(columnMapping));
  } catch {
    showToast('Storage nearly full — export a backup soon.', 'error');
  }
}

function loadAll() {
  try {
    const t = localStorage.getItem('et_txs');     if (t) allTransactions  = JSON.parse(t);
    const c = localStorage.getItem('et_cats');     if (c) customCategories = JSON.parse(c);
    const m = localStorage.getItem('et_col_map'); if (m) columnMapping     = JSON.parse(m);
  } catch {}
}

// ─── Column Detection ─────────────────────────────────────────────────────────
function detectColumnMapping(headers, sampleRows) {
  const mapping = {};
  const taken = new Set();

  for (const def of FIELD_DEFS) {
    let best = null, bestScore = -1;
    for (const h of headers) {
      if (taken.has(h)) continue;
      let score = def.nameRe.test(h) ? 10 : 0;
      const samples = sampleRows.map(r => (r[h] || '').trim()).filter(Boolean).slice(0, 5);

      if (def.typeHint === 'date') {
        score += samples.filter(s => !isNaN(new Date(s).getTime())).length * 3;
      } else if (def.typeHint === 'number') {
        score += samples.filter(s => /^-?[\d.,$ ()+]+$/.test(s)).length * 2;
      } else if (def.typeHint === 'text-long') {
        const avg = samples.reduce((s, v) => s + v.length, 0) / (samples.length || 1);
        if (avg > 8) score += 2;
      }

      if (score > bestScore) { bestScore = score; best = h; }
    }

    if (best && bestScore > 0) {
      mapping[def.key] = best;
      taken.add(best);
    } else {
      mapping[def.key] = null;
    }
  }
  return mapping;
}

// ─── Column Mapper Modal ──────────────────────────────────────────────────────
function showColMapper(headers, sampleRows) {
  const detected = detectColumnMapping(headers, sampleRows);
  const grid = qs('#col-map-grid');
  grid.innerHTML = '';

  for (const def of FIELD_DEFS) {
    const row = document.createElement('div');
    row.className = 'col-map-row';

    const lbl = document.createElement('span');
    lbl.className = 'col-map-label';
    lbl.innerHTML = escHtml(def.label) + (def.required ? '<span class="required"> *</span>' : '');

    const sel = document.createElement('select');
    sel.className = 'select-input';
    sel.id = `cm-${def.key}`;
    sel.style.width = '100%';

    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = '— none —';
    sel.appendChild(noneOpt);

    for (const h of headers) {
      const opt = document.createElement('option');
      opt.value = h;
      opt.textContent = h;
      if (detected[def.key] === h) opt.selected = true;
      sel.appendChild(opt);
    }

    row.appendChild(lbl);
    row.appendChild(sel);
    grid.appendChild(row);
  }

  qs('#col-map-overlay').classList.remove('hidden');
}

function applyColMapping() {
  const mapping = {};
  for (const def of FIELD_DEFS) {
    mapping[def.key] = qs(`#cm-${def.key}`)?.value || null;
  }

  if (!mapping.date || !mapping.amount || !mapping.description) {
    showToast('Date, Amount, and Description are required fields.', 'error');
    return;
  }

  columnMapping = mapping;
  saveAll();
  qs('#col-map-overlay').classList.add('hidden');

  let totalAdded = 0, totalDupes = 0;
  for (const text of pendingImportFiles) {
    const { added, dupes } = doImport(text);
    totalAdded += added; totalDupes += dupes;
  }
  pendingImportFiles = [];

  applyDateFilter();
  populateCatFilter();
  refreshAll();
  showToast(`Imported ${totalAdded} transactions${totalDupes ? `, skipped ${totalDupes} dupes` : ''}.`, 'success');
}

// ─── CSV Parsing ──────────────────────────────────────────────────────────────
function parseCSVRaw(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = parseCSVLine(lines[0]).map(h => h.trim());
  const rows = lines.slice(1).map(line => {
    const vals = parseCSVLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = (vals[i] || '').trim(); });
    return obj;
  }).filter(r => headers.some(h => r[h]));
  return { headers, rows };
}

function parseCSVLine(line) {
  const result = [];
  let inQuotes = false, cur = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur); cur = '';
    } else cur += ch;
  }
  result.push(cur);
  return result;
}

function guessCategory(desc, rawCat, extDesc) {
  const haystack = `${desc} ${rawCat} ${extDesc}`;
  for (const [re, cat] of CATEGORY_RULES) {
    if (re.test(haystack)) return cat;
  }
  const bc = rawCat.toLowerCase();
  if (bc.includes('food') || bc.includes('dining') || bc.includes('restaurant')) return 'food';
  if (bc.includes('grocer')) return 'groceries';
  if (bc.includes('transport') || bc.includes('auto') || bc.includes('gas')) return 'transport';
  if (bc.includes('entertain')) return 'entertainment';
  if (bc.includes('subscri') || bc.includes('streaming')) return 'subscriptions';
  if (bc.includes('shop') || bc.includes('merchandise')) return 'shopping';
  if (bc.includes('health') || bc.includes('medical')) return 'health';
  if (bc.includes('util') || bc.includes('electric') || bc.includes('phone')) return 'utilities';
  if (bc.includes('travel') || bc.includes('hotel') || bc.includes('airline')) return 'travel';
  if (bc.includes('income') || bc.includes('payroll') || bc.includes('deposit')) return 'income';
  if (bc.includes('transfer')) return 'transfer';
  return 'other';
}

// ─── Import ───────────────────────────────────────────────────────────────────
async function handleCSVFiles(files) {
  const texts = await Promise.all(files.map(f => f.text()));

  if (!columnMapping) {
    // Detect from first file and show mapper
    const { headers, rows } = parseCSVRaw(texts[0]);
    if (!headers.length) { showToast('Could not parse CSV.', 'error'); return; }
    pendingImportFiles = texts;
    showColMapper(headers, rows.slice(0, 8));
    return;
  }

  let totalAdded = 0, totalDupes = 0;
  for (const text of texts) {
    const { added, dupes } = doImport(text);
    totalAdded += added; totalDupes += dupes;
  }
  applyDateFilter();
  populateCatFilter();
  refreshAll();
  showToast(`Imported ${totalAdded} transactions${totalDupes ? `, skipped ${totalDupes} dupes` : ''}.`, 'success');
}

function doImport(text) {
  const { rows } = parseCSVRaw(text);
  if (!rows.length) return { added: 0, dupes: 0 };

  const cm = columnMapping;
  const existingIds = new Set(allTransactions.map(t => t._id));
  let added = 0, dupes = 0;

  for (const row of rows) {
    const txIdVal  = cm.txId        ? (row[cm.txId] || '') : '';
    const dateVal  = cm.date        ? (row[cm.date] || '') : '';
    const amtStr   = cm.amount      ? (row[cm.amount] || '0') : '0';
    const descVal  = cm.description ? (row[cm.description] || '') : '';
    const catVal   = cm.category    ? (row[cm.category] || '') : '';
    const typeVal  = cm.type        ? (row[cm.type] || '') : '';
    const balVal   = cm.balance     ? (row[cm.balance] || '') : '';
    const memoVal  = cm.memo        ? (row[cm.memo] || '') : '';

    const id = txIdVal || `${dateVal}_${amtStr}_${descVal.slice(0, 30)}`;
    if (!id || existingIds.has(id)) { dupes++; continue; }
    existingIds.add(id);

    const amount  = parseFloat(amtStr.replace(/[$,()]/g, '').trim());
    const parsed  = new Date(dateVal);
    const dateStr = isNaN(parsed.getTime()) ? dateVal : parsed.toISOString().split('T')[0];

    allTransactions.push({
      _id:      id,
      date:     dateStr,
      description: descVal || memoVal || '(no description)',
      amount:   isNaN(amount) ? 0 : amount,
      category: guessCategory(descVal, catVal, memoVal),
      type:     typeVal,
      rawCategory: catVal,
      balance:  balVal,
      memo:     memoVal,
      txId:     txIdVal,
      _note:    '',
    });
    added++;
  }

  allTransactions.sort((a, b) => b.date.localeCompare(a.date));
  saveAll();
  return { added, dupes };
}

// ─── JSON Backup ──────────────────────────────────────────────────────────────
function exportJSON() {
  const payload = {
    version: 2,
    exported: new Date().toISOString(),
    columnMapping,
    customCategories,
    transactions: allTransactions,
  };
  downloadFile(
    JSON.stringify(payload, null, 2),
    `spendview_backup_${today()}.json`,
    'application/json'
  );
  showToast('Backup saved!', 'success');
}

function importJSONBackup(text) {
  let payload;
  try { payload = JSON.parse(text); } catch { showToast('Invalid JSON file.', 'error'); return; }
  if (!Array.isArray(payload.transactions)) { showToast('Not a SpendView backup.', 'error'); return; }

  const existingIds = new Set(allTransactions.map(t => t._id));
  let added = 0, dupes = 0;

  for (const tx of payload.transactions) {
    if (existingIds.has(tx._id)) { dupes++; continue; }
    existingIds.add(tx._id);
    if (!tx._note) tx._note = '';
    allTransactions.push(tx);
    added++;
  }

  if (payload.customCategories) {
    Object.assign(customCategories, payload.customCategories);
  }
  if (payload.columnMapping && !columnMapping) {
    columnMapping = payload.columnMapping;
  }

  allTransactions.sort((a, b) => b.date.localeCompare(a.date));
  saveAll();
  applyDateFilter();
  populateCatFilter();
  refreshAll();
  showToast(`Loaded ${added} transactions${dupes ? `, skipped ${dupes} dupes` : ''}.`, 'success');
}

// ─── CSV/TSV Export ───────────────────────────────────────────────────────────
function exportDelimited(sep, ext) {
  const txs = filteredTransactions.length ? filteredTransactions : allTransactions;
  const cats = getCats();
  const headers = ['Date', 'Description', 'Category', 'Amount', 'Type', 'Balance', 'Note'];
  const rows = txs.map(t => [
    t.date,
    t.description,
    cats[t.category]?.label || t.category,
    t.amount,
    t.type,
    t.balance,
    t._note || '',
  ].map(v => sep === ',' ? `"${String(v).replace(/"/g, '""')}"` : String(v)));

  const content = [headers.join(sep), ...rows.map(r => r.join(sep))].join('\n');
  downloadFile(content, `spendview_${today()}.${ext}`, 'text/plain');
  showToast(`Exported ${txs.length} transactions.`, 'success');
}

function downloadFile(content, filename, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function today() { return new Date().toISOString().split('T')[0]; }

// ─── Filtering & Aggregation ──────────────────────────────────────────────────
function applyDateFilter() {
  filteredTransactions = !filterStart && !filterEnd
    ? [...allTransactions]
    : allTransactions.filter(t =>
        (!filterStart || t.date >= filterStart) &&
        (!filterEnd   || t.date <= filterEnd));
}

function getSpendingOnly(txs) {
  return txs.filter(t => t.amount < 0 && t.category !== 'income' && t.category !== 'transfer');
}

function groupByMonth(txs) {
  return getSpendingOnly(txs).reduce((m, t) => {
    const k = t.date.slice(0, 7); m[k] = (m[k] || 0) + Math.abs(t.amount); return m;
  }, {});
}

function groupByCategory(txs) {
  return getSpendingOnly(txs).reduce((m, t) => {
    m[t.category] = (m[t.category] || 0) + Math.abs(t.amount); return m;
  }, {});
}

function groupByCategoryByMonth(txs) {
  return getSpendingOnly(txs).reduce((m, t) => {
    const month = t.date.slice(0, 7);
    if (!m[month]) m[month] = {};
    m[month][t.category] = (m[month][t.category] || 0) + Math.abs(t.amount);
    return m;
  }, {});
}

// ─── Stats Cards ──────────────────────────────────────────────────────────────
function updateStats() {
  const spending = getSpendingOnly(filteredTransactions);
  const total    = spending.reduce((s, t) => s + Math.abs(t.amount), 0);
  const months   = new Set(spending.map(t => t.date.slice(0, 7))).size || 1;
  const byCat    = groupByCategory(filteredTransactions);

  let topCat = '', topAmt = 0;
  for (const [cat, amt] of Object.entries(byCat)) {
    if (amt > topAmt) { topAmt = amt; topCat = cat; }
  }

  const meta = topCat ? catMeta(topCat) : null;
  qs('#stat-total').textContent       = fmt(total);
  qs('#stat-avg-month').textContent   = fmt(total / months);
  qs('#stat-top-cat').textContent     = meta ? `${meta.icon} ${meta.label}` : '—';
  qs('#stat-top-cat-amt').textContent = topCat ? fmt(topAmt) : '—';
  qs('#stat-count').textContent       = spending.length;
  qs('#stat-period').textContent      = filterStart || filterEnd
    ? `${filterStart || '—'} to ${filterEnd || '—'}` : 'All time';
}

// ─── Dashboard Charts ─────────────────────────────────────────────────────────
function updateMonthlyChart() {
  const byMonth = groupByMonth(filteredTransactions);
  const labels  = Object.keys(byMonth).sort();
  const data    = labels.map(k => +byMonth[k].toFixed(2));
  const ctx     = qs('#monthly-chart').getContext('2d');
  if (monthlyChart) monthlyChart.destroy();

  const grad = ctx.createLinearGradient(0, 0, 0, 280);
  grad.addColorStop(0, 'rgba(99,102,241,0.5)');
  grad.addColorStop(1, 'rgba(99,102,241,0.02)');

  monthlyChart = new Chart(ctx, {
    type: monthlyChartType,
    data: {
      labels: labels.map(fmtMonth),
      datasets: [{
        label: 'Spending', data,
        backgroundColor: monthlyChartType === 'bar' ? 'rgba(99,102,241,0.75)' : grad,
        borderColor: '#6366f1',
        borderWidth: monthlyChartType === 'bar' ? 0 : 2.5,
        borderRadius: monthlyChartType === 'bar' ? 6 : 0,
        fill: monthlyChartType === 'line', tension: 0.4,
        pointBackgroundColor: '#818cf8', pointRadius: 4, pointHoverRadius: 7,
      }],
    },
    options: barOptions(),
  });
}

function updateCategoryChart() {
  const byCat   = groupByCategory(filteredTransactions);
  const entries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const total   = entries.reduce((s, [, v]) => s + v, 0);
  const ctx     = qs('#category-chart').getContext('2d');
  if (categoryChart) categoryChart.destroy();

  categoryChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: entries.map(([k]) => catMeta(k).label),
      datasets: [{ data: entries.map(([, v]) => +v.toFixed(2)), backgroundColor: entries.map(([k]) => catMeta(k).color), borderWidth: 2, borderColor: '#1a1d27', hoverOffset: 8 }],
    },
    options: {
      responsive: true, maintainAspectRatio: true,
      plugins: {
        legend: { position: 'bottom', labels: { color: '#8892b0', font: { size: 11 }, padding: 12, boxWidth: 12 } },
        tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${fmt(ctx.raw)} (${total ? ((ctx.raw / total) * 100).toFixed(1) : 0}%)` } },
      },
    },
  });
}

function updateStackedChart() {
  const byCatMonth = groupByCategoryByMonth(filteredTransactions);
  const months     = Object.keys(byCatMonth).sort();
  const cats       = [...new Set(Object.values(byCatMonth).flatMap(m => Object.keys(m)))];
  const ctx        = qs('#stacked-chart').getContext('2d');
  if (stackedChart) stackedChart.destroy();

  stackedChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: months.map(fmtMonth),
      datasets: cats.map(cat => ({
        label: catMeta(cat).label,
        data: months.map(m => +(byCatMonth[m][cat] || 0).toFixed(2)),
        backgroundColor: catMeta(cat).color,
        borderRadius: 4, borderSkipped: false,
      })),
    },
    options: { ...barOptions(), scales: { x: { stacked: true, grid: { display: false }, ticks: { color: '#8892b0' } }, y: { stacked: true, grid: { color: 'rgba(46,51,82,0.5)' }, ticks: { color: '#8892b0', callback: v => '$' + v.toLocaleString() } } } },
  });
}

// ─── Category Breakdown View ──────────────────────────────────────────────────
function updateCategoryBreakdown() {
  const spending = getSpendingOnly(filteredTransactions);
  const total    = spending.reduce((s, t) => s + Math.abs(t.amount), 0);
  const byCat    = groupByCategory(filteredTransactions);
  const entries  = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const grid     = qs('#cat-breakdown-grid');
  grid.innerHTML = '';

  for (const [key, amt] of entries) {
    const meta  = catMeta(key);
    const count = spending.filter(t => t.category === key).length;
    const pct   = total > 0 ? (amt / total * 100) : 0;
    const isSel = selectedBreakdownCat === key;

    const card = document.createElement('div');
    card.className = 'cat-card' + (isSel ? ' selected' : '');
    card.style.setProperty('--cat-color', meta.color);
    card.dataset.cat = key;
    card.innerHTML = `
      <div class="cat-card-icon">${meta.icon}</div>
      <div class="cat-card-name">${escHtml(meta.label)}</div>
      <div class="cat-card-amount">${fmt(amt)}</div>
      <div class="cat-card-meta">${count} transaction${count !== 1 ? 's' : ''} · ${pct.toFixed(1)}% of spending</div>
      <div class="cat-card-bar"><div class="cat-card-bar-fill" style="width:${pct.toFixed(1)}%;background:${meta.color}"></div></div>
    `;
    card.addEventListener('click', () => {
      selectedBreakdownCat = isSel ? null : key;
      updateCategoryBreakdown();
    });
    grid.appendChild(card);
  }

  if (!entries.length) {
    grid.innerHTML = '<p class="cat-breakdown-hint">No spending data in this period.</p>';
  }

  renderBreakdownDetail();
}

function renderBreakdownDetail() {
  const trendWrap  = qs('#cat-trend-wrap');
  const txsWrap    = qs('#cat-breakdown-txs');

  if (!selectedBreakdownCat) {
    trendWrap.style.display = 'none';
    txsWrap.innerHTML = '<p class="cat-breakdown-hint">Click a category card to see its transactions and monthly trend.</p>';
    if (catTrendChart) { catTrendChart.destroy(); catTrendChart = null; }
    return;
  }

  const meta    = catMeta(selectedBreakdownCat);
  const txs     = getSpendingOnly(filteredTransactions).filter(t => t.category === selectedBreakdownCat);
  const total   = txs.reduce((s, t) => s + Math.abs(t.amount), 0);
  const avgTx   = txs.length ? total / txs.length : 0;

  // Trend chart
  trendWrap.style.display = 'block';
  qs('#cat-trend-title').textContent = `${meta.icon} ${meta.label} — Monthly Trend`;

  const byMonth = txs.reduce((m, t) => {
    const k = t.date.slice(0, 7); m[k] = (m[k] || 0) + Math.abs(t.amount); return m;
  }, {});
  const months = Object.keys(byMonth).sort();

  const ctx = qs('#cat-trend-chart').getContext('2d');
  if (catTrendChart) catTrendChart.destroy();

  const grad = ctx.createLinearGradient(0, 0, 0, 260);
  grad.addColorStop(0, meta.color + 'aa');
  grad.addColorStop(1, meta.color + '05');

  catTrendChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: months.map(fmtMonth),
      datasets: [{ label: meta.label, data: months.map(k => +byMonth[k].toFixed(2)), borderColor: meta.color, backgroundColor: grad, fill: true, tension: 0.4, pointBackgroundColor: meta.color, pointRadius: 4, pointHoverRadius: 7, borderWidth: 2.5 }],
    },
    options: barOptions(),
  });

  // Transactions list
  let html = `<div class="breakdown-tx-header">
    <span style="color:${meta.color}">${meta.icon} ${escHtml(meta.label)}</span>
    <span style="color:var(--text-muted);font-size:13px">${txs.length} tx · ${fmt(total)} total · ${fmt(avgTx)} avg</span>
  </div>
  <table class="breakdown-tx-table">`;

  const sorted = [...txs].sort((a, b) => b.date.localeCompare(a.date));
  for (const t of sorted.slice(0, 150)) {
    const noteHtml = t._note
      ? `<span class="note-pill" title="${escHtml(t._note)}">📝 ${escHtml(truncate(t._note, 30))}</span>` : '';
    html += `<tr>
      <td style="color:var(--text-muted);white-space:nowrap">${t.date}</td>
      <td>${escHtml(truncate(t.description, 45))} ${noteHtml}</td>
      <td class="text-right amount-neg">${fmt(t.amount)}</td>
    </tr>`;
  }
  if (sorted.length > 150) {
    html += `<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:10px">… and ${sorted.length - 150} more</td></tr>`;
  }
  html += '</table>';

  txsWrap.innerHTML = html;
}

// ─── Weekly View ──────────────────────────────────────────────────────────────
function getWeekRange(offset) {
  const now    = new Date();
  const sunday = new Date(now);
  sunday.setDate(now.getDate() - now.getDay() + offset * 7);
  sunday.setHours(0, 0, 0, 0);
  const saturday = new Date(sunday);
  saturday.setDate(sunday.getDate() + 6);
  return { start: sunday, end: saturday };
}

function toDateStr(d) { return d.toISOString().split('T')[0]; }

function updateWeeklyView() {
  const { start, end } = getWeekRange(weekOffset);
  const startStr = toDateStr(start);
  const endStr   = toDateStr(end);

  qs('#week-label').textContent =
    weekOffset === 0  ? 'This Week' :
    weekOffset === -1 ? 'Last Week' :
    `${fmtDate(start)} – ${fmtDate(end)}`;

  const weekTxs = allTransactions.filter(t => t.date >= startStr && t.date <= endStr);
  const spending = getSpendingOnly(weekTxs);
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todayStr = toDateStr(new Date());
  const grid = qs('#weekly-stats-grid');
  grid.innerHTML = '';

  const dayAmounts = [], dayColors = [];

  for (let i = 0; i < 7; i++) {
    const d  = new Date(start);
    d.setDate(start.getDate() + i);
    const ds = toDateStr(d);
    const dayTxs = spending.filter(t => t.date === ds);
    const amt    = dayTxs.reduce((s, t) => s + Math.abs(t.amount), 0);
    dayAmounts.push(+amt.toFixed(2));
    dayColors.push(ds === todayStr ? '#ec4899' : 'rgba(99,102,241,0.75)');

    const card = document.createElement('div');
    card.className = 'day-card' + (ds === todayStr ? ' today' : '');
    card.innerHTML = `
      <div class="day-name">${DAYS[i]}</div>
      <div class="day-date">${d.getDate()}</div>
      <div class="day-amount ${amt === 0 ? 'zero' : ''}">${amt === 0 ? '—' : fmt(amt)}</div>
      <div class="day-count">${dayTxs.length} tx</div>
    `;
    grid.appendChild(card);
  }

  const barCtx = qs('#weekly-bar-chart').getContext('2d');
  if (weeklyBarChart) weeklyBarChart.destroy();
  weeklyBarChart = new Chart(barCtx, {
    type: 'bar',
    data: { labels: DAYS, datasets: [{ label: 'Spending', data: dayAmounts, backgroundColor: dayColors, borderRadius: 8, borderSkipped: false }] },
    options: barOptions(),
  });

  const byCat     = groupByCategory(weekTxs);
  const catEntries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const pieCtx    = qs('#weekly-pie-chart').getContext('2d');
  if (weeklyPieChart) weeklyPieChart.destroy();
  if (!catEntries.length) return;

  weeklyPieChart = new Chart(pieCtx, {
    type: 'doughnut',
    data: { labels: catEntries.map(([k]) => catMeta(k).label), datasets: [{ data: catEntries.map(([, v]) => +v.toFixed(2)), backgroundColor: catEntries.map(([k]) => catMeta(k).color), borderWidth: 2, borderColor: '#1a1d27', hoverOffset: 8 }] },
    options: { responsive: true, maintainAspectRatio: true, plugins: { legend: { position: 'bottom', labels: { color: '#8892b0', font: { size: 11 }, padding: 10, boxWidth: 12 } }, tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${fmt(ctx.raw)}` } } } },
  });
}

// ─── Transactions Table ───────────────────────────────────────────────────────
let txSearchVal = '', txCatFilter = '', txSortVal = 'date-desc';

function getDisplayTransactions() {
  let txs = [...filteredTransactions];
  if (txSearchVal) {
    const q = txSearchVal.toLowerCase();
    txs = txs.filter(t => t.description.toLowerCase().includes(q) || (t._note || '').toLowerCase().includes(q));
  }
  if (txCatFilter) txs = txs.filter(t => t.category === txCatFilter);

  const [sortKey, sortDir] = txSortVal.split('-');
  txs.sort((a, b) => {
    const va = sortKey === 'date' ? a.date : Math.abs(a.amount);
    const vb = sortKey === 'date' ? b.date : Math.abs(b.amount);
    return sortDir === 'desc' ? (vb > va ? 1 : -1) : (va > vb ? 1 : -1);
  });
  return txs;
}

function renderTransactions() {
  const txs    = getDisplayTransactions();
  const maxPage = Math.ceil(txs.length / TX_PER_PAGE) || 1;
  txPage = Math.min(txPage, maxPage);
  const page   = txs.slice((txPage - 1) * TX_PER_PAGE, txPage * TX_PER_PAGE);
  const tbody  = qs('#tx-body');
  tbody.innerHTML = '';

  if (page.length === 0) {
    qs('#tx-empty').style.display = 'block';
    qs('#transactions-table').style.display = 'none';
  } else {
    qs('#tx-empty').style.display = 'none';
    qs('#transactions-table').style.display = 'table';

    for (const t of page) {
      const meta  = catMeta(t.category);
      const isPos = t.amount >= 0;
      const noteHtml = t._note
        ? `<span class="note-pill" title="${escHtml(t._note)}">📝 ${escHtml(truncate(t._note, 24))}</span>` : '';
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="white-space:nowrap">${t.date}</td>
        <td title="${escHtml(t.memo || t.description)}">${escHtml(truncate(t.description, 42))}</td>
        <td><span class="cat-badge" style="background:${meta.color}20;color:${meta.color}">${meta.icon} ${escHtml(meta.label)}</span></td>
        <td>${noteHtml}</td>
        <td class="text-right ${isPos ? 'amount-pos' : 'amount-neg'}">${isPos ? '+' : ''}${fmt(t.amount)}</td>
        <td><button class="edit-btn" data-id="${escHtml(t._id)}">Edit</button></td>
      `;
      tbody.appendChild(tr);
    }
  }

  qs('#tx-page-info').textContent = `Page ${txPage} of ${maxPage} (${txs.length} records)`;
  qs('#tx-prev').disabled = txPage <= 1;
  qs('#tx-next').disabled = txPage >= maxPage;
}

function populateCatFilter() {
  const sel  = qs('#tx-cat-filter');
  const cats = [...new Set(allTransactions.map(t => t.category))].sort();
  sel.innerHTML = '<option value="">All Categories</option>';
  for (const c of cats) {
    const m = catMeta(c);
    const opt = document.createElement('option');
    opt.value = c; opt.textContent = `${m.icon} ${m.label}`;
    if (c === txCatFilter) opt.selected = true;
    sel.appendChild(opt);
  }
}

// ─── Edit Modal ───────────────────────────────────────────────────────────────
function openEditModal(id) {
  const tx = allTransactions.find(t => t._id === id);
  if (!tx) return;
  editingTxId = id;

  qs('#modal-desc').textContent = tx.description;
  qs('#modal-note').value = tx._note || '';

  const sel = qs('#modal-cat-select');
  sel.innerHTML = '';
  for (const [key, meta] of Object.entries(getCats())) {
    const opt = document.createElement('option');
    opt.value = key; opt.textContent = `${meta.icon} ${meta.label}`;
    if (key === tx.category) opt.selected = true;
    sel.appendChild(opt);
  }

  qs('#modal-custom-cat').value = '';
  qs('#modal-custom-color').value = '#6366f1';
  qs('#modal-overlay').classList.remove('hidden');
}

function saveEditModal() {
  const tx = allTransactions.find(t => t._id === editingTxId);
  if (!tx) return;

  const customName  = qs('#modal-custom-cat').value.trim();
  const customColor = qs('#modal-custom-color').value;

  if (customName) {
    const key = customName.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
    if (key) {
      if (!getCats()[key]) {
        customCategories[key] = { label: customName, color: customColor, icon: '🏷️' };
      }
      tx.category = key;
    }
  } else {
    tx.category = qs('#modal-cat-select').value;
  }

  tx._note = qs('#modal-note').value.trim();

  saveAll();
  closeEditModal();
  applyDateFilter();
  populateCatFilter();
  refreshAll();
  showToast('Saved.', 'success');
}

function closeEditModal() {
  qs('#modal-overlay').classList.add('hidden');
  editingTxId = null;
}

// ─── Chart Options ────────────────────────────────────────────────────────────
function barOptions() {
  return {
    responsive: true, maintainAspectRatio: true, animation: { duration: 350 },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#22263a', borderColor: '#2e3352', borderWidth: 1,
        titleColor: '#e2e8f0', bodyColor: '#8892b0', padding: 10,
        callbacks: { label: ctx => ` $${Number(ctx.raw).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: '#8892b0', maxRotation: 45 } },
      y: { grid: { color: 'rgba(46,51,82,0.5)' }, ticks: { color: '#8892b0', callback: v => '$' + v.toLocaleString() } },
    },
  };
}

// ─── Refresh ──────────────────────────────────────────────────────────────────
function refreshAll() {
  if (!filteredTransactions.length && allTransactions.length) applyDateFilter();
  updateStats();
  if (currentView === 'dashboard') {
    updateMonthlyChart(); updateCategoryChart(); updateStackedChart();
  } else if (currentView === 'categories') {
    updateCategoryBreakdown();
  } else if (currentView === 'transactions') {
    populateCatFilter(); renderTransactions();
  } else if (currentView === 'weekly') {
    updateWeeklyView();
  }
}

// ─── Utility ─────────────────────────────────────────────────────────────────
function qs(sel) { return document.querySelector(sel); }
function fmt(n)  { return '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fmtMonth(str) { const [y, m] = str.split('-'); return new Date(+y, +m - 1).toLocaleString('en-US', { month: 'short', year: '2-digit' }); }
function fmtDate(d) { return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); }
function truncate(s, n) { s = String(s); return s.length > n ? s.slice(0, n) + '…' : s; }
function escHtml(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

let _toastTimer;
function showToast(msg, type = 'info') {
  const el = qs('#toast');
  el.textContent = msg;
  el.className = `toast ${type}`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

// ─── Event Wiring ─────────────────────────────────────────────────────────────
function init() {
  loadAll();
  applyDateFilter();

  // Nav
  document.querySelectorAll('.nav-item').forEach(el => {
    el.addEventListener('click', e => {
      e.preventDefault();
      document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      el.classList.add('active');
      currentView = el.dataset.view;
      document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
      qs(`#view-${currentView}`).classList.add('active');
      qs('#view-title').textContent = el.textContent.trim().replace(/^[^\w]+/, '');
      if (currentView === 'categories') selectedBreakdownCat = null;
      refreshAll();
    });
  });

  // CSV import
  qs('#upload-btn').addEventListener('click', () => qs('#csv-input').click());
  qs('#csv-input').addEventListener('change', async e => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    qs('#upload-status').textContent = 'Reading…';
    await handleCSVFiles(files);
    qs('#upload-status').textContent = '';
    e.target.value = '';
  });

  // JSON backup load
  qs('#backup-load-btn').addEventListener('click', () => qs('#backup-input').click());
  qs('#backup-input').addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    importJSONBackup(await file.text());
    e.target.value = '';
  });

  // Export menu
  qs('#export-btn').addEventListener('click', e => {
    e.stopPropagation();
    qs('#export-menu').classList.toggle('hidden');
  });
  document.addEventListener('click', () => qs('#export-menu').classList.add('hidden'));

  document.querySelectorAll('.export-item').forEach(btn => {
    btn.addEventListener('click', () => {
      qs('#export-menu').classList.add('hidden');
      const fmt = btn.dataset.format;
      if (fmt === 'json')   exportJSON();
      else if (fmt === 'csv')  exportDelimited(',', 'csv');
      else if (fmt === 'tsv')  exportDelimited('\t', 'tsv');
      else if (fmt === 'print') window.print();
      else if (fmt === 'remap') {
        columnMapping = null; saveAll();
        showToast('Column mapping cleared. Import a CSV to re-configure.', 'info');
      }
    });
  });

  // Date filter
  qs('#filter-apply').addEventListener('click', () => {
    filterStart = qs('#filter-start').value || null;
    filterEnd   = qs('#filter-end').value   || null;
    applyDateFilter(); refreshAll();
  });
  qs('#filter-reset').addEventListener('click', () => {
    filterStart = filterEnd = null;
    qs('#filter-start').value = ''; qs('#filter-end').value = '';
    applyDateFilter(); refreshAll();
  });

  // Chart type toggle
  document.querySelectorAll('.toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      monthlyChartType = btn.dataset.chartType;
      updateMonthlyChart();
    });
  });

  // Transaction filters
  qs('#tx-search').addEventListener('input', e => { txSearchVal = e.target.value; txPage = 1; renderTransactions(); });
  qs('#tx-cat-filter').addEventListener('change', e => { txCatFilter = e.target.value; txPage = 1; renderTransactions(); });
  qs('#tx-sort').addEventListener('change', e => { txSortVal = e.target.value; txPage = 1; renderTransactions(); });
  qs('#tx-prev').addEventListener('click', () => { txPage--; renderTransactions(); });
  qs('#tx-next').addEventListener('click', () => { txPage++; renderTransactions(); });

  // Edit button (delegation)
  qs('#tx-body').addEventListener('click', e => {
    const btn = e.target.closest('.edit-btn');
    if (btn) openEditModal(btn.dataset.id);
  });

  // Edit modal
  qs('#modal-close').addEventListener('click', closeEditModal);
  qs('#modal-cancel').addEventListener('click', closeEditModal);
  qs('#modal-save').addEventListener('click', saveEditModal);
  qs('#modal-overlay').addEventListener('click', e => { if (e.target === qs('#modal-overlay')) closeEditModal(); });

  // Column mapper modal
  qs('#cm-cancel').addEventListener('click', () => {
    pendingImportFiles = [];
    qs('#col-map-overlay').classList.add('hidden');
  });
  qs('#cm-save').addEventListener('click', applyColMapping);
  qs('#col-map-overlay').addEventListener('click', e => { if (e.target === qs('#col-map-overlay')) { pendingImportFiles = []; qs('#col-map-overlay').classList.add('hidden'); } });

  // Category deselect
  qs('#cat-deselect').addEventListener('click', () => { selectedBreakdownCat = null; updateCategoryBreakdown(); });

  // Weekly nav
  qs('#week-prev').addEventListener('click', () => { weekOffset--; updateWeeklyView(); });
  qs('#week-next').addEventListener('click', () => { weekOffset++; updateWeeklyView(); });

  refreshAll();
}

document.addEventListener('DOMContentLoaded', init);
