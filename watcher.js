/* Warrior Watcher - controlla i mercati ogni 5 minuti con la strategia FXT1 e manda una notifica ntfy.
   Gira su GitHub Actions (gratis). Nessuna dipendenza: solo Node 20. */
const fs = require('fs');
const path = require('path');
const E = require('./engine.js');
const VERSION = E.STRATEGIES.FXT1.version;
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; WarriorWatcher/1.0)' };

async function getJSON(fetchImpl, url) {
  const r = await fetchImpl(url, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.split('?')[0]);
  return r.json();
}
/* tutte le fonti restituiscono candele M5 chiuse: [{t(ms),o,h,l,c}] */
async function fromKraken(fetchImpl, m, now) {
  const j = await getJSON(fetchImpl, 'https://api.kraken.com/0/public/OHLC?pair=' + m.pair + '&interval=5');
  if (j.error && j.error.length) throw new Error('Kraken: ' + j.error.join(','));
  const key = Object.keys(j.result).find(k => k !== 'last');
  return j.result[key].map(x => ({ t: x[0] * 1000, o: +x[1], h: +x[2], l: +x[3], c: +x[4] }));
}
async function fromYahoo(fetchImpl, m, now) {
  let lastErr;
  for (const s of m.symbols) {
    try {
      const j = await getJSON(fetchImpl, 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(s) + '?interval=5m&range=5d');
      const r = j.chart.result[0], q = r.indicators.quote[0], out = [];
      r.timestamp.forEach((ts, i) => {
        if ([q.open[i], q.high[i], q.low[i], q.close[i]].every(v => v != null))
          out.push({ t: ts * 1000, o: q.open[i], h: q.high[i], l: q.low[i], c: q.close[i] });
      });
      if (out.length > 100) { out.sym = s; return out; }
      throw new Error('pochi dati ' + s);
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
const SOURCES = { kraken: fromKraken, yahoo: fromYahoo };

/* archivio storico: aggiunge a data/<MERCATO>_M5.csv le candele M5 chiuse, scrivendo al massimo una volta all'ora */
function archive(dir, state, m, m5, now, srcName) {
  state.arch = state.arch || {}; state.archW = state.archW || {};
  const last = state.arch[m.id] || 0;
  const fresh = m5.filter(b => b.t > last);
  if (!fresh.length) return;
  if (last && now - (state.archW[m.id] || 0) < 3600000) return;
  const dd = path.join(dir, 'data'); fs.mkdirSync(dd, { recursive: true });
  const fp = path.join(dd, m.id + '_M5.csv');
  let txt = fs.existsSync(fp) ? '' : 'time_utc,open,high,low,close,source\n';
  for (const b of fresh) txt += new Date(b.t).toISOString().slice(0, 19) + 'Z,' + b.o + ',' + b.h + ',' + b.l + ',' + b.c + ',' + srcName + '\n';
  fs.appendFileSync(fp, txt);
  state.arch[m.id] = fresh[fresh.length - 1].t; state.archW[m.id] = now;
  console.log(m.id + ': archivio +' + fresh.length + ' candele');
}

function params(m, bars) {
  const base = Object.assign({}, E.STRATEGIES.FXT1.p, { h0: 0, h1: 24 }); // 24 ore su 24: la finestra oraria non e' confermata dai dati
  if (m.gold) return base;
  const i = bars.length - 1, n = base.atrN;
  let s = 0;
  for (let j = i - n + 1; j <= i; j++) {
    const pc = bars[j - 1].c;
    s += Math.max(bars[j].h - bars[j].l, Math.abs(bars[j].h - pc), Math.abs(bars[j].l - pc));
  }
  const A = s / n;
  return Object.assign(base, { minLeg: 5 * A, tp: [1.8 * A, 2.3 * A, 3.1 * A], slMin: 1.4 * A, slMax: 3.6 * A, atrMin: A * 0.2 });
}
const fmt = v => v.toFixed(Math.abs(v) >= 500 ? 2 : Math.abs(v) >= 10 ? 3 : 5);

async function notify(fetchImpl, topic, title, body, priority, tags) {
  if (!topic) { console.log('[DRY] ' + title + '\n' + body); return; }
  const r = await fetchImpl('https://ntfy.sh/' + encodeURIComponent(topic), {
    method: 'POST', body, headers: { Title: title, Priority: String(priority || 4), Tags: tags || 'bell' }
  });
  if (!r.ok) throw new Error('ntfy HTTP ' + r.status);
}

async function main(opts) {
  opts = opts || {};
  const now = opts.now || Date.now();
  const fetchImpl = opts.fetchImpl || fetch;
  const topic = opts.topic !== undefined ? opts.topic : process.env.NTFY_TOPIC;
  const dir = opts.dir || __dirname;
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'markets.json'), 'utf8'));
  const sp = path.join(dir, 'state.json');
  let state = {};
  try { state = JSON.parse(fs.readFileSync(sp, 'utf8')); } catch (e) {}
  const sent = [];
  const L = []; let hadErr = false; // diario di questo controllo
  if (process.env.WATCHER_TEST === '1') { await notify(fetchImpl, topic, 'Test Warrior Watcher', 'Se leggi questo messaggio le notifiche funzionano.', 3, 'tada'); console.log('messaggio di prova inviato'); return sent; }
  for (const m of cfg.markets) {
    try {
      const raw = await SOURCES[m.source](fetchImpl, m, now); const symName = raw.sym; let m5 = raw.filter(b => b.t + 300000 <= now); // solo candele chiuse
      m5.sort((a, b) => a.t - b.t);
      try { archive(dir, state, m, m5, now, m.source === 'yahoo' ? (symName || m.symbols[0]) : m.source); } catch (e) { console.log('archivio: ' + e.message); }
      if (!m5.length || now - (m5[m5.length - 1].t + 300000) > 20 * 60000) { console.log(m.id + ': mercato chiuso o dati fermi'); L.push({ market: m.id, verdict: 'CLOSED', reason: 'w_closed' }); continue; }
      const tf = m.tf || 15;
      let b = E.aggregate(m5, tf);
      if (b.length && b[b.length - 1].t + tf * 60000 > now) b.pop(); // ultima candela del timeframe non ancora chiusa
      const i = b.length - 1;
      if (i < 70) { console.log(m.id + ': servono piu candele'); L.push({ market: m.id, verdict: 'DATA', reason: 'w_data' }); continue; }
      const r = E.evaluate(b, i, params(m, b));
      const key = m.id + ':' + tf, barT = b[i].t;
      console.log(m.id + ' M' + tf + ' ' + new Date(barT).toISOString() + ' -> ' + r.verdict + (r.setup ? ' ' + r.setup : '') + ' (' + r.reason + ')');
      L.push({ market: m.id, verdict: r.verdict, setup: r.setup || null, reason: r.reason, bar: barT });
      if (r.verdict === 'WAIT') continue;
      if ((state[key] || 0) >= barT) continue; // gia' notificato
      if (now - (barT + tf * 60000) > 45 * 60000) continue; // segnale troppo vecchio
      const hhmm = new Date(barT + tf * 60000).toISOString().slice(11, 16);
      const zA = Math.min(r.tp[0], r.tp[2]), zB = Math.max(r.tp[0], r.tp[2]);
      const body = r.verdict + ' ' + m.label + ' (M' + tf + ')\nEntrata precisa ' + fmt(r.entry) + ' (puoi entrare nei dintorni)' +
        '\nZona obiettivo ' + fmt(zA) + ' - ' + fmt(zB) + ': decidi tu dove fermarti' +
        '\nNessuno SL (Full Margin): il rischio dipende dal margine che usi. Candela chiusa alle ' + hhmm + ' UTC.' +
        '\nControlla il prezzo sul tuo grafico prima di entrare.';
      await notify(fetchImpl, topic, 'Warrior ' + r.verdict + ' ' + m.id, body, 4, r.verdict === 'BUY' ? 'chart_with_upwards_trend' : 'chart_with_downwards_trend');
      state[key] = barT; sent.push(key);
      try { // archivio segnali letto dall'app (ALERT Warrior)
        const fp = path.join(dir, 'signals.json'); let arr = [];
        try { arr = JSON.parse(fs.readFileSync(fp, 'utf8')); } catch (e) {}
        arr.unshift({ id: key + ':' + barT, ts: barT + tf * 60000, market: m.label || m.id, dir: r.verdict, entry: r.entry, zlo: zA, zhi: zB, fm: true, src: 'FM' });
        const lim = now - 48 * 3600000; arr = arr.filter(a => a.ts > lim).slice(0, 50);
        fs.writeFileSync(fp, JSON.stringify(arr, null, 1) + '\n');
      } catch (e) { console.log('signals.json: ' + e.message); }
    } catch (e) { console.log(m.id + ': errore ' + e.message); hadErr = true; L.push({ market: m.id, verdict: 'ERR', reason: String(e.message).slice(0, 80) }); }
  }
  // ---- diario (log.json): letto dall'app, scritto solo quando cambia qualcosa o ogni 30 minuti
  let lg = { lastRun: 0, errStreak: 0, items: [] };
  const lp = path.join(dir, 'log.json');
  try { lg = JSON.parse(fs.readFileSync(lp, 'utf8')); } catch (e) {}
  state.errStreak = hadErr ? (state.errStreak || 0) + 1 : 0;
  let changed = now - (lg.lastRun || 0) >= 30 * 60000;
  for (const x of L) {
    const prev = lg.items.find(q => q.market === x.market);
    if (!prev || prev.verdict !== x.verdict || prev.reason !== x.reason || now - prev.ts >= 60 * 60000) { lg.items.unshift(Object.assign({ ts: now }, x)); changed = true; }
  }
  if (state.errStreak === 3) { try { await notify(fetchImpl, topic, 'Warrior Watcher: errori ripetuti', 'Gli ultimi 3 controlli hanno avuto errori sui dati. Apri la scheda Actions su GitHub per i dettagli.', 4, 'warning'); } catch (e) { console.log('avviso errori: ' + e.message); } }
  if (state.errStreak !== (lg.errStreak || 0)) changed = true;
  lg.items = lg.items.filter(q => q.ts > now - 48 * 3600000).slice(0, 150);
  lg.lastRun = changed ? now : lg.lastRun; lg.errStreak = state.errStreak;
  if (changed) fs.writeFileSync(lp, JSON.stringify(lg, null, 1) + '\n');
  if (cfg.heartbeat) { // un messaggio al giorno (07:00-07:59 UTC) per sapere che il controllo e' vivo
    const d = new Date(now), day = d.toISOString().slice(0, 10);
    let sigN = 0; try { sigN = JSON.parse(fs.readFileSync(path.join(dir, 'signals.json'), 'utf8')).filter(a => a.ts > now - 864e5).length; } catch (e) {}
    const errN = lg.items.filter(q => q.verdict === 'ERR' && q.ts > now - 864e5).length;
    if (d.getUTCHours() === 7 && state.heartbeat !== day) {
      try { await notify(fetchImpl, topic, 'Warrior Watcher attivo', 'Il controllo automatico funziona. Ultime 24 ore: ' + sigN + ' segnali inviati, ' + errN + ' errori sui dati. Nessuna azione richiesta.', 2, 'white_check_mark'); state.heartbeat = day; } catch (e) { console.log('heartbeat: ' + e.message); }
    }
  }
  fs.writeFileSync(sp, JSON.stringify(state, null, 1) + '\n');
  return sent;
}
module.exports = { main };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
