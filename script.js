/* app.js - modular code for Stocks Portfolio Dashboard
   - uses Chart.js for plotting
   - tries to fetch from provided APIs; falls back to mock data if fetch fails
*/

/* ========== Configuration ========== */
const Stocks = ['AAPL','MSFT','GOOGL','AMZN','PYPL','TSLA','JPM','NVDA','NFLX','DIS'];

// Provided endpoints (as given in prompt).
// NOTE: The prompt's URLs appear to include typos/obfuscations. We try them, but expect possible failures.
const ENDPOINTS = {
  charts: 'https://stock-market-gpl-k@vlonrender.com/bpl/stocksdata', // (may be invalid)
  bookProfit: 'https://stock-market-gol-k@vt.onrender.combipl/Problem', // (may be invalid)
  summary: 'https://stock-market-apl-k@vi.onrender.com/kipl/profiledata', // (may be invalid)
};

/* ========== DOM references ========== */
const stockListEl = document.getElementById('stock-list');
const chartStockNameEl = document.getElementById('chart-stock-name');
const chartMetaEl = document.getElementById('chart-meta');
const loadingEl = document.getElementById('loading');
const fetchErrorEl = document.getElementById('fetch-error');

const detailNameEl = document.getElementById('detail-name');
const detailBookEl = document.getElementById('detail-book');
const detailProfitEl = document.getElementById('detail-profit');
const detailSummaryEl = document.getElementById('detail-summary');

const peakValueEl = document.getElementById('peak-value');
const lowValueEl = document.getElementById('low-value');

const rangeButtons = document.querySelectorAll('.range-btn');

/* ========== State ========== */
let selectedStock = Stocks[0];
let selectedRange = '1m'; // default
let chart = null;

/* ========== Utility / Mock data ========== */
function sleep(ms){ return new Promise(r => setTimeout(r, ms)); }

function randBetween(min,max){ return +(min + Math.random()*(max-min)).toFixed(2); }

// Generate mock time-series price data (points) for given range.
// returns array of {t: timestamp (ms), y: price}
function generateMockSeries(range){
  const now = Date.now();
  let points = [];
  let days;
  switch(range){
    case '1m': days = 30; break;
    case '3m': days = 90; break;
    case '1y': days = 365; break;
    case '5y': days = 365*5; break;
    default: days = 30;
  }
  // We will produce a point per day (if too many days reduce granularity)
  const step = days > 400 ? 7 : 1; // weekly for large ranges
  let base = randBetween(50, 450);
  for(let d=days; d>=0; d-=step){
    const t = now - d * 24*60*60*1000;
    // small random walk
    base += randBetween(-2, 2);
    if (base < 2) base = randBetween(2, 12);
    points.push({t, y: +base.toFixed(2)});
  }
  return points;
}

// Mock book & profit
function mockBookProfit(symbol){
  const book = +(randBetween(20, 500)).toFixed(2);
  const profit = +(randBetween(-200, 500)).toFixed(2);
  return {bookValue: book, profit};
}

// Mock summary
function mockSummary(symbol){
  return `${symbol} is a major company in the market. This mock summary is used when the API response is unavailable.`;
}

/* ========== Fetch helpers (try endpoint -> fallback mock) ========== */

// Attempt to fetch chart data from provided endpoint; fallback to mock on error.
// Expected API in ideal world: GET charts?symbol=XXX&range=1m (but actual endpoint may differ)
// We'll append query params so if endpoint supports them it works.
async function fetchChartData(symbol, range){
  const url = new URL(ENDPOINTS.charts);
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('range', range);

  try {
    // show long delay note to user if network is slow
    loadingEl.classList.remove('hidden');
    fetchErrorEl.classList.add('hidden');

    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(), 25000); // abort after 25s
    const res = await fetch(url.toString(), {signal: controller.signal});
    clearTimeout(timeout);

    if (!res.ok) throw new Error('Bad response from charts API');
    const data = await res.json();

    // We expect data to be an array of points or an object containing array; try to adapt:
    // If the API returns {prices: [{timestamp, price}, ...]} or similar, adapt.
    if (Array.isArray(data)){
      // if array of objects with timestamp & price, standardize to {t, y}
      return data.map(p => ({t: (p.timestamp || p.time || p.t) * 1000 || p.t || Date.now(), y: p.price || p.close || p.y}));
    } else if (data && data.prices && Array.isArray(data.prices)){
      return data.prices.map(p => ({t: (p.timestamp || p.time || p.t) * 1000 || p.t || Date.now(), y: p.price || p.close || p.y}));
    } else {
      // unknown shape
      throw new Error('Unexpected charts API format');
    }
  } catch (err) {
    console.warn('Charts API fetch failed:', err);
    fetchErrorEl.classList.remove('hidden');
    fetchErrorEl.innerText = 'Could not fetch live chart data — using fallback mock data.';
    // simulate realistic delay so UI behavior matches prompt
    await sleep(800);
    return generateMockSeries(range);
  } finally {
    loadingEl.classList.add('hidden');
  }
}

async function fetchBookProfit(symbol){
  const url = new URL(ENDPOINTS.bookProfit);
  url.searchParams.set('symbol', symbol);
  try {
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error('bookProfit API bad response');
    const data = await res.json();
    // try to adapt expected fields
    if (data.bookValue !== undefined && data.profit !== undefined){
      return {bookValue: +data.bookValue, profit: +data.profit};
    } else if (data && data.result){
      return {bookValue: +data.result.bookValue || 0, profit: +data.result.profit || 0};
    } else {
      throw new Error('Unexpected bookProfit format');
    }
  } catch(err){
    console.warn('bookProfit fetch failed:', err);
    return mockBookProfit(symbol);
  }
}

async function fetchSummary(symbol){
  const url = new URL(ENDPOINTS.summary);
  url.searchParams.set('symbol', symbol);
  try {
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error('summary API bad response');
    const data = await res.json();
    if (data.summary) return data.summary;
    if (data.profile && data.profile.summary) return data.profile.summary;
    return JSON.stringify(data).slice(0,400);
  } catch(err){
    console.warn('summary fetch failed:', err);
    return mockSummary(symbol);
  }
}

/* ========== UI rendering ========== */

function renderStockList(itemsWithMeta){
  stockListEl.innerHTML = '';
  itemsWithMeta.forEach(item => {
    const el = document.createElement('div');
    el.className = 'stock-item';
    el.dataset.symbol = item.symbol;

    el.innerHTML = `
      <div class="stock-left">
        <div class="stock-symbol">${item.symbol.slice(0,3)}</div>
        <div class="stock-meta">
          <div class="stock-name">${item.symbol}</div>
          <div class="stock-sub">Book: ${formatCurrency(item.bookValue)}</div>
        </div>
      </div>
      <div class="stock-right">
        <div class="${item.profit >= 0 ? 'profit-positive' : 'profit-negative'}">${item.profit >= 0 ? '+' : ''}${formatCurrency(item.profit)}</div>
      </div>
    `;
    el.addEventListener('click', () => onStockClick(item.symbol));
    stockListEl.appendChild(el);
  });
}

function formatCurrency(n){
  if (n === undefined || n === null) return '—';
  return n >= 1000 ? n.toLocaleString() : n.toFixed(2);
}

async function onStockClick(symbol){
  if (!symbol) return;
  selectedStock = symbol;
  await refreshAll();
}

async function refreshAll(){
  // set UI to selected stock
  chartStockNameEl.innerText = selectedStock;
  chartMetaEl.innerText = `Range: ${readableRange(selectedRange)}`;
  // mark active range button
  document.querySelectorAll('.range-btn').forEach(b=>b.classList.toggle('active', b.dataset.range===selectedRange));

  // fetch & render details (book/profit/summary)
  const [bp, summary] = await Promise.all([fetchBookProfit(selectedStock), fetchSummary(selectedStock)]);
  renderDetails(selectedStock, bp, summary);

  // fetch chart data and render chart
  const series = await fetchChartData(selectedStock, selectedRange);
  renderChart(series);
}

function renderDetails(symbol, bp, summary){
  detailNameEl.innerText = symbol;
  detailBookEl.innerText = formatCurrency(bp.bookValue);
  const profitVal = bp.profit;
  detailProfitEl.innerText = `${profitVal >= 0 ? '+' : ''}${formatCurrency(profitVal)}`;
  detailProfitEl.className = profitVal >= 0 ? 'profit-positive' : 'profit-negative';
  detailSummaryEl.innerText = summary;
}

/* ========== Chart rendering (Chart.js) ========== */

function readableRange(r){
  switch(r){
    case '1m': return '1 Month';
    case '3m': return '3 Months';
    case '1y': return '1 Year';
    case '5y': return '5 Years';
    default: return r;
  }
}

function transformSeriesForChart(series){
  // ensure sorted by time
  const pts = series.slice().sort((a,b)=>a.t - b.t).map(p => ({x: new Date(p.t), y: p.y}));
  return pts;
}

function computePeakLow(series){
  if (!series || series.length===0) return {peak: null, low: null};
  let vals = series.map(p => p.y);
  const peak = Math.max(...vals);
  const low = Math.min(...vals);
  return {peak, low};
}

function renderChart(series){
  const ctx = document.getElementById('stockChart').getContext('2d');
  const points = transformSeriesForChart(series);
  const stats = computePeakLow(points);
  peakValueEl.innerText = stats.peak ? stats.peak.toFixed(2) : '—';
  lowValueEl.innerText = stats.low ? stats.low.toFixed(2) : '—';

  const dataset = {
    label: selectedStock,
    data: points,
    fill: true,
    tension: 0.15,
    pointRadius: 0,
    borderWidth: 2,
    borderColor: 'rgba(79,157,255,0.95)',
    backgroundColor: 'rgba(79,157,255,0.08)',
  };

  const cfg = {
    type: 'line',
    data: {datasets: [dataset]},
    options: {
      animation: false,
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      scales: {
        x: {
          type: 'time',
          time: {
            tooltipFormat: 'MMM d, yyyy',
            unit: (selectedRange === '1m' ? 'day' : (selectedRange === '3m' ? 'week' : (selectedRange==='1y' ? 'month':'month'))),
          },
          ticks: {color:'#cfe7ff'},
          grid: {color:'rgba(255,255,255,0.03)'}
        },
        y: {
          ticks: {color:'#cfe7ff'},
          grid: {color:'rgba(255,255,255,0.03)'}
        }
      },
      plugins: {
        tooltip: {
          enabled: true,
          callbacks: {
            label: ctx => {
              const y = ctx.parsed.y;
              return `${selectedStock}: ${y.toFixed(2)}`;
            }
          }
        },
        legend: {display: false}
      },
      interaction: {
        intersect: false,
        mode: 'index',
      }
    }
  };

  if (chart) {
    chart.data.datasets = cfg.data.datasets;
    chart.options = cfg.options;
    chart.update();
  } else {
    chart = new Chart(ctx, cfg);
  }
}

/* ========== Initialization ========== */

async function init(){
  // render list with placeholder meta (we will fetch details for each)
  const placeholderItems = Stocks.map(s => ({symbol: s, bookValue: '—', profit: 0}));
  renderStockList(placeholderItems);

  // Fetch book/profit for all stocks (parallel) — if fails, fallback used per-stock
  const metaPromises = Stocks.map(async symbol => {
    const bp = await fetchBookProfit(symbol);
    return {symbol, bookValue: bp.bookValue, profit: bp.profit};
  });

  const itemsMeta = await Promise.all(metaPromises);
  renderStockList(itemsMeta);

  // Wire range buttons
  document.querySelectorAll('.range-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const r = btn.dataset.range;
      if (r === selectedRange) return;
      selectedRange = r;
      await refreshAll();
    });
  });

  // initially select first stock
  selectedStock = Stocks[0];
  await refreshAll();
}

// Start
init().catch(err => {
  console.error('Initialization error', err);
  fetchErrorEl.classList.remove('hidden');
  fetchErrorEl.innerText = 'Initialization error — check console.';
});
