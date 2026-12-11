/* Quote builder UI. Everything stays in this browser (localStorage); nothing is sent anywhere. */
(function () {
  'use strict';
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const QF = window.QuoteFill;
  const CAT = window.CATALOG;

  const LS = {
    get(k, d) { try { const v = localStorage.getItem('qb.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('qb.' + k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  };

  const PTYPE = ['House / Villa', 'Apartment', 'Shop / Retail', 'Office', 'Warehouse / Factory', 'Other'];
  const SYS = [['wired', 'Wired'], ['wireless', 'Wireless'], ['hybrid', 'Hybrid'], ['addr', 'Addressable']];
  const MON = [['local', 'Local alarm only'], ['central', 'Central monitoring'], ['app', 'App / remote access']];
  const REQ = ['Door contacts', 'PIR motion', 'Glass-break', 'Vibration / shock', 'Outdoor detectors', 'Smoke / heat',
    'Panic button', 'Keypad(s)', 'Indoor siren', 'Outdoor siren / strobe', 'GSM / IP dialer', 'Backup battery'];
  // Which detection box an added product ticks, by words in its model or name.
  const REQ_RULES = [
    [0, /door|window contact|\bcontact\b|DC\d|ODC|PG9945|PG9975|PG9303|PG9307|PG9312/i],
    [1, /motion|\bPIR\b|PG9914|PG9904|PG9924|PG9984|LC-?\d|BV-?\d|W1[26]/i],
    [2, /glass|PG9922|DG50|AC-?101/i],
    [3, /shock|vibration|PG9935/i],
    [4, /outdoor (motion|detector|pir)|PG9994|PG9902|PG9744/i],
    [5, /smoke|heat|PG9926|PG9916|PG9936/i],
    [6, /panic|PG9949|PG9938/i],
    [7, /keypad|HS2LCD|HS2ICN|HS2TCH|HS2LED|PK55|RFK55/i],
    [9, /outdoor siren|strobe|PG9911|PG9920/i],
    [8, /siren|PG9901/i],
    [10, /communicator|\bGSM\b|\bLTE\b|cellular|\bTL\d|3G\d|\bIP\b/i],
    [11, /battery|\bBD\d/i]
  ];

  function today() {
    return new Date().toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function nextQuoteNo() {
    const d = new Date();
    const ym = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0');
    const c = LS.get('counter', {});
    const n = (c[ym] || 0) + 1;
    return ym + '-' + String(n).padStart(2, '0');
  }
  function bumpQuoteNo(no) {
    const m = /^(\d{4})-(\d+)$/.exec(no || '');
    if (!m) return;
    const c = LS.get('counter', {});
    if ((c[m[1]] || 0) < +m[2]) { c[m[1]] = +m[2]; LS.set('counter', c); }
  }

  function blank(type) {
    if (type === 'alarm') {
      return { items: [], fields: { ptype: PTYPE.map(() => false), sys: {}, mon: {}, req: REQ.map(() => false),
        survey_date: today(), tax_pct: '13', discount_pct: '', labour: '', adv_pct: '', warranty: '', amc: '' } };
    }
    return { items: [], fields: { quote_number: nextQuoteNo(), quote_date: today(), hst_pct: '13', line_tax: false } };
  }

  let state = LS.get('draft', null);
  if (!state || !state.alarm || !state.cctv) state = { type: 'alarm', alarm: blank('alarm'), cctv: blank('cctv') };
  let prices = LS.get('prices', {});     // key -> price string
  let mine = LS.get('mine', []);         // [{t, d}] items typed by hand, offered again in search
  const cur = () => state[state.type];
  const save = () => LS.set('draft', state);

  // ---------- catalogue ----------
  function shortName(p) {
    let n = p.n.replace(/^(PowerSeries Neo|PowerSeries Pro|PowerSeries|PowerG|MAXSYS|Alexor|IMPASSA|iotega|IQ Pro)\s+/i, '');
    if (n.toUpperCase() === p.m.toUpperCase()) return p.m;
    return p.m + ' ' + n;
  }
  const keyOf = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  function allItems() {
    const t = state.type;
    const out = [];
    mine.filter(x => x.t === t).forEach(x => out.push({ src: 'mine', label: x.d, sub: 'Your item', desc: x.d, key: keyOf(x.d), cat: 'Your items', fam: '' }));
    CAT.common.filter(x => x.t === t).forEach(x => out.push({ src: 'common', label: x.d, sub: t === 'cctv' ? 'CCTV item' : 'Common item', desc: x.d, key: keyOf(x.d), cat: t === 'cctv' ? 'CCTV' : 'Common', fam: '' }));
    CAT.dsc.forEach(p => out.push({ src: 'dsc', label: p.m, sub: p.n, meta: p.c + ' · ' + p.f, desc: shortName(p), key: keyOf(p.m), cat: p.c, fam: p.f, model: p.m }));
    const seen = new Set();
    return out.filter(x => (seen.has(x.key) ? false : (seen.add(x.key), true)));
  }
  let filt = { q: '', cat: 'All', fam: '' };

  function score(it, words) {
    const hay = (it.label + ' ' + it.sub + ' ' + it.cat + ' ' + it.fam).toLowerCase();
    const model = (it.model || it.label).toLowerCase().replace(/[^a-z0-9]/g, '');
    let s = 0;
    for (const w of words) {
      const wn = w.replace(/[^a-z0-9]/g, '');
      if (wn && model.startsWith(wn)) s += 10;
      else if (wn && model.includes(wn)) s += 6;
      else if (hay.includes(w)) s += 3;
      else return -1;
    }
    if (it.src === 'mine') s += 2; else if (it.src === 'common') s += 1;
    return s;
  }

  function renderCats() {
    const box = $('#cats');
    box.textContent = '';
    const cats = ['All'];
    allItems().forEach(x => { if (!cats.includes(x.cat)) cats.push(x.cat); });
    if (!cats.includes(filt.cat)) filt.cat = 'All';
    cats.forEach(c => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = c;
      b.setAttribute('aria-pressed', String(c === filt.cat));
      b.onclick = () => { filt.cat = c; filt.fam = ''; renderCats(); renderFam(); renderResults(); };
      box.appendChild(b);
    });
  }
  function renderFam() {
    const sel = $('#fam');
    const fams = [];
    allItems().forEach(x => { if (x.fam && (filt.cat === 'All' || x.cat === filt.cat) && !fams.includes(x.fam)) fams.push(x.fam); });
    fams.sort();
    sel.textContent = '';
    const o0 = document.createElement('option'); o0.value = ''; o0.textContent = 'All product families'; sel.appendChild(o0);
    fams.forEach(f => { const o = document.createElement('option'); o.value = f; o.textContent = f; sel.appendChild(o); });
    if (!fams.includes(filt.fam)) filt.fam = '';
    sel.value = filt.fam;
    sel.parentElement.hidden = fams.length < 2;
  }
  function renderResults() {
    const box = $('#results');
    box.textContent = '';
    const words = filt.q.toLowerCase().split(/\s+/).filter(Boolean);
    let list = allItems().filter(x => (filt.cat === 'All' || x.cat === filt.cat) && (!filt.fam || x.fam === filt.fam));
    if (words.length) {
      list = list.map(x => [x, score(x, words)]).filter(a => a[1] >= 0).sort((a, b) => b[1] - a[1]).map(a => a[0]);
    }
    const inQuote = new Map();
    cur().items.forEach(it => inQuote.set(it.key, (inQuote.get(it.key) || 0) + (QF.num(it.qty) || 0)));
    const MAX = 80;
    list.slice(0, MAX).forEach(x => {
      const row = document.createElement('div'); row.className = 'res';
      const t = document.createElement('div');
      const b = document.createElement('b'); b.textContent = x.label; t.appendChild(b);
      if (x.sub && x.sub !== x.label) { const n = document.createElement('div'); n.className = 'n'; n.textContent = x.sub; t.appendChild(n); }
      const p = prices[x.key];
      const m = document.createElement('div'); m.className = 'meta';
      m.textContent = (x.meta ? x.meta : '') + (p ? (x.meta ? ' · ' : '') + 'Last price $' + p : '');
      if (m.textContent) t.appendChild(m);
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'add';
      const q = inQuote.get(x.key);
      btn.textContent = q ? 'Add (' + q + ')' : 'Add';
      if (q) btn.classList.add('in');
      btn.setAttribute('aria-label', 'Add ' + x.label);
      btn.onclick = () => addItem(x);
      row.appendChild(t); row.appendChild(btn);
      box.appendChild(row);
    });
    if (!list.length) {
      const e = document.createElement('div'); e.className = 'more';
      e.textContent = 'Nothing matches. Use "Add your own line" for anything that isn\'t listed.';
      box.appendChild(e);
    } else if (list.length > MAX) {
      const e = document.createElement('div'); e.className = 'more';
      e.textContent = 'Showing ' + MAX + ' of ' + list.length + '. Type more of the name or model to narrow it down.';
      box.appendChild(e);
    }
  }

  function autoTick(text) {
    if (state.type !== 'alarm') return;
    const f = cur().fields;
    let changed = false;
    for (const [i, re] of REQ_RULES) {
      if (re.test(text) && !f.req[i]) { f.req[i] = true; changed = true; break; }
    }
    if (changed) renderTicks();
  }

  function addItem(x) {
    const items = cur().items;
    const ex = items.find(it => it.key === x.key);
    if (ex) ex.qty = String((QF.num(ex.qty) || 0) + 1);
    else items.push({ key: x.key, desc: x.desc, qty: '1', price: prices[x.key] || '' });
    autoTick(x.desc + ' ' + (x.sub || ''));
    save(); renderLines(); renderResults(); renderTotals();
  }

  // ---------- quote lines ----------
  function renderLines() {
    const box = $('#lines');
    box.textContent = '';
    const items = cur().items;
    if (!items.length) {
      const e = document.createElement('div'); e.className = 'empty';
      e.textContent = 'No equipment yet. Search on the left and press Add.';
      box.appendChild(e);
    }
    items.forEach((it, i) => {
      const row = document.createElement('div'); row.className = 'ln';
      const no = document.createElement('div'); no.className = 'no'; no.textContent = String(i + 1);
      const d = document.createElement('input'); d.className = 'desc'; d.value = it.desc; d.setAttribute('aria-label', 'Description, line ' + (i + 1));
      d.oninput = () => { it.desc = d.value; save(); };
      d.onchange = () => { if (it.custom) it.key = keyOf(it.desc); autoTick(it.desc); save(); };

      const qty = document.createElement('div'); qty.className = 'qty';
      const minus = document.createElement('button'); minus.type = 'button'; minus.textContent = '−'; minus.setAttribute('aria-label', 'One less');
      const qi = document.createElement('input'); qi.value = it.qty; qi.inputMode = 'decimal'; qi.setAttribute('aria-label', 'Quantity, line ' + (i + 1));
      const plus = document.createElement('button'); plus.type = 'button'; plus.textContent = '+'; plus.setAttribute('aria-label', 'One more');
      const setQ = v => { it.qty = v; qi.value = v; save(); amt.textContent = amtText(it); renderTotals(); };
      minus.onclick = () => setQ(String(Math.max(0, (QF.num(it.qty) || 0) - 1)));
      plus.onclick = () => setQ(String((QF.num(it.qty) || 0) + 1));
      qi.oninput = () => { it.qty = qi.value; save(); amt.textContent = amtText(it); renderTotals(); };
      qty.append(minus, qi, plus);

      const pr = document.createElement('input'); pr.className = 'pr'; pr.value = it.price; pr.placeholder = 'Unit $'; pr.inputMode = 'decimal';
      pr.setAttribute('aria-label', 'Unit price, line ' + (i + 1));
      pr.oninput = () => { it.price = pr.value; save(); amt.textContent = amtText(it); renderTotals(); };
      pr.onchange = () => {
        const v = String(pr.value).replace(/[$,\s]/g, '');
        if (v && isFinite(Number(v))) { prices[it.key || keyOf(it.desc)] = v; LS.set('prices', prices); }
      };

      const bt = document.createElement('div'); bt.className = 'lnbtn';
      const mk = (txt, lab, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.setAttribute('aria-label', lab); b.title = lab; b.onclick = fn; return b; };
      bt.append(
        mk('↑', 'Move up', () => { if (i > 0) { items.splice(i - 1, 0, items.splice(i, 1)[0]); save(); renderLines(); } }),
        mk('↓', 'Move down', () => { if (i < items.length - 1) { items.splice(i + 1, 0, items.splice(i, 1)[0]); save(); renderLines(); } }),
        mk('✕', 'Remove line', () => { items.splice(i, 1); save(); renderLines(); renderResults(); renderTotals(); })
      );
      const amt = document.createElement('div'); amt.className = 'amt'; amt.textContent = amtText(it);
      row.append(no, d, qty, pr, bt, amt);
      box.appendChild(row);
    });
    const rows = QF.ROWS[state.type];
    if (items.length > rows) {
      const n = document.createElement('p'); n.className = 'hint';
      n.textContent = 'The form holds ' + rows + ' lines a page, so this quote will run to ' + Math.ceil(items.length / rows) + ' equipment pages.';
      box.appendChild(n);
    }
  }
  function amtText(it) {
    const a = QF.lineAmount(it);
    return isFinite(a) ? 'Amount $' + QF.money(a) : 'Add a unit price to get the amount';
  }

  function renderTotals() {
    const t = QF.totals(state.type, cur().items, cur().fields);
    const box = $('#tot'); box.textContent = '';
    const row = (a, b, big) => { const r = document.createElement('div'); r.className = 'tr' + (big ? ' big' : ''); const x = document.createElement('span'); x.textContent = a; const y = document.createElement('span'); y.textContent = b; r.append(x, y); box.appendChild(r); };
    row('Subtotal', '$' + QF.money(t.subtotal));
    if (state.type === 'alarm') {
      if (t.dp) row('Discount (' + t.dp + '%)', '−$' + QF.money(t.discount));
      if (t.labour) row('Installation / labour', '$' + QF.money(t.labour));
      if (t.tp) row('Tax (' + t.tp + '%)', '$' + QF.money(t.tax));
      row('Grand total', '$' + QF.money(t.total), true);
      if (isFinite(t.ap) && t.ap) row('Balance after ' + t.ap + '% deposit', '$' + QF.money(t.balance));
    } else {
      if (t.hp) row('HST (' + t.hp + '%)', '$' + QF.money(t.tax));
      row('Grand total', '$' + QF.money(t.total), true);
    }
  }

  // ---------- form fields ----------
  function renderTicks() {
    const f = cur().fields;
    const mkTick = (box, label, get, set) => {
      const l = document.createElement('label'); const c = document.createElement('input'); c.type = 'checkbox';
      c.checked = !!get(); c.onchange = () => { set(c.checked); save(); };
      l.append(c, document.createTextNode(label)); box.appendChild(l);
    };
    if (state.type !== 'alarm') return;
    const p = $('#ptype'); p.textContent = '';
    PTYPE.forEach((t, i) => mkTick(p, t, () => f.ptype[i], v => { f.ptype[i] = v; }));
    const s = $('#sys'); s.textContent = '';
    SYS.forEach(([k, t]) => mkTick(s, t, () => f.sys[k], v => { f.sys[k] = v; }));
    const m = $('#mon'); m.textContent = '';
    MON.forEach(([k, t]) => mkTick(m, t, () => f.mon[k], v => { f.mon[k] = v; }));
    const r = $('#req'); r.textContent = '';
    REQ.forEach((t, i) => mkTick(r, t, () => f.req[i], v => { f.req[i] = v; }));
  }
  function renderFields() {
    const f = cur().fields;
    $$('[data-k]').forEach(el => {
      const k = el.dataset.k;
      if (el.type === 'checkbox') el.checked = !!f[k]; else el.value = f[k] == null ? '' : f[k];
    });
  }
  function bindFields() {
    $$('[data-k]').forEach(el => {
      const ev = el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        const f = cur().fields;
        f[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value;
        save(); renderTotals();
      });
    });
    // The customer named in Site contact is usually the one who accepts the quote.
    $('[data-k=site_contact]').addEventListener('change', e => {
      const f = cur().fields;
      if (!f.acc_name) { f.acc_name = e.target.value.split(/[,\-–(]| \d/)[0].trim(); save(); renderFields(); }
    });
  }

  function setType(t) {
    state.type = t; save();
    $('#tab-alarm').setAttribute('aria-selected', String(t === 'alarm'));
    $('#tab-cctv').setAttribute('aria-selected', String(t === 'cctv'));
    $('#form-alarm').hidden = t !== 'alarm'; $('#pay-alarm').hidden = t !== 'alarm';
    $('#form-cctv').hidden = t !== 'cctv'; $('#pay-cctv').hidden = t !== 'cctv';
    $('#qtitle').textContent = t === 'alarm' ? 'Equipment & services' : 'Equipment & services (CCTV)';
    filt = { q: $('#q').value, cat: 'All', fam: '' };
    renderAll();
  }
  function renderAll() { renderTicks(); renderFields(); renderCats(); renderFam(); renderResults(); renderLines(); renderTotals(); msg(''); }

  // ---------- PDF ----------
  const tplCache = {};
  async function template(t) {
    if (!tplCache[t]) {
      const r = await fetch('templates/' + t + '.pdf');
      if (!r.ok) throw new Error('Could not load the blank form');
      tplCache[t] = new Uint8Array(await r.arrayBuffer());
    }
    return tplCache[t];
  }
  function fileName() {
    const f = cur().fields;
    const who = state.type === 'alarm' ? (f.acc_name || f.site_address || '') : (f.acc_name || f.quote_number || '');
    const base = (state.type === 'alarm' ? 'Alarm quote' : 'CCTV quote') + (who ? ' - ' + who : '');
    return base.replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) + '.pdf';
  }
  let lastUrl = null;
  function msg(text, cls, link) {
    const m = $('#msg'); m.textContent = text || ''; m.className = 'msg' + (cls ? ' ' + cls : '');
    if (link) { m.append(' '); const a = document.createElement('a'); a.href = link.href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = link.text; m.appendChild(a); }
  }
  async function makePdf() {
    const btn = $('#b-pdf');
    btn.disabled = true; msg('Making the PDF…');
    try {
      const q = cur();
      const bytes = await QF.build(window.PDFLib, state.type, await template(state.type), { items: q.items, fields: q.fields }, { flatten: $('#lock').checked });
      rememberMine();
      if (state.type === 'cctv') bumpQuoteNo(q.fields.quote_number);
      if (lastUrl) URL.revokeObjectURL(lastUrl);
      lastUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a'); a.href = lastUrl; a.download = fileName();
      document.body.appendChild(a); a.click(); a.remove();
      msg('Downloaded ' + a.download + '.', 'ok', { href: lastUrl, text: 'Open it' });
      return bytes;
    } catch (e) {
      msg('Something went wrong making the PDF: ' + (e && e.message ? e.message : e), 'err');
      throw e;
    } finally { btn.disabled = false; }
  }
  // Lines typed by hand are offered in search next time.
  function rememberMine() {
    const known = new Set(allItems().map(x => x.key));
    cur().items.forEach(it => {
      const d = String(it.desc || '').trim();
      if (d && !known.has(keyOf(d)) && it.custom) { mine.push({ t: state.type, d }); known.add(keyOf(d)); }
      const p = String(it.price || '').replace(/[$,\s]/g, '');
      if (p && isFinite(Number(p))) prices[it.key || keyOf(d)] = p;
    });
    LS.set('mine', mine); LS.set('prices', prices);
  }

  // ---------- dialogs ----------
  const dlg = $('#dlg');
  function openDlg(title, build) { $('#dlg-t').textContent = title; const b = $('#dlg-b'); b.textContent = ''; build(b); if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  $('#dlg-x').onclick = () => (dlg.close ? dlg.close() : dlg.removeAttribute('open'));

  function quoteTitle(q, type) {
    const f = q.fields;
    return (type === 'alarm' ? 'Alarm' : 'CCTV') + ': ' + (f.acc_name || f.site_address || f.quote_number || 'No name');
  }
  function savedDlg() {
    openDlg('Saved quotes', b => {
      const list = LS.get('saved', []);
      if (!list.length) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = 'Nothing saved yet. Press "Save quote" to keep one here. Saved quotes stay on this device.'; b.appendChild(p); return; }
      list.slice().reverse().forEach((s, ri) => {
        const i = list.length - 1 - ri;
        const r = document.createElement('div'); r.className = 'sq';
        const t = document.createElement('div'); t.textContent = s.title;
        const sm = document.createElement('small'); sm.textContent = new Date(s.at).toLocaleString('en-CA') + ' · ' + s.data.items.length + ' lines'; t.appendChild(sm);
        const ld = document.createElement('button'); ld.className = 'btn2'; ld.textContent = 'Open';
        ld.onclick = () => { state[s.type] = JSON.parse(JSON.stringify(s.data)); dlg.close(); setType(s.type); };
        const del = document.createElement('button'); del.className = 'btn2'; del.textContent = 'Delete';
        del.onclick = () => { if (confirm('Delete "' + s.title + '"?')) { list.splice(i, 1); LS.set('saved', list); savedDlg(); } };
        r.append(t, ld, del); b.appendChild(r);
      });
    });
  }
  function toCsv(rows) { return rows.map(r => r.map(c => /[",\n]/.test(c) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(',')).join('\n'); }
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function pricesDlg() {
    openDlg('Price list', b => {
      const p = document.createElement('p'); p.className = 'hint';
      p.textContent = 'Every unit price you type is remembered on this device and filled in next time. Export it to keep a copy or move it to another phone or computer.';
      b.appendChild(p);
      const act = document.createElement('div'); act.className = 'rowact';
      const ex = document.createElement('button'); ex.className = 'btn2'; ex.textContent = 'Export CSV';
      ex.onclick = () => {
        const rows = [['item', 'unit_price']].concat(Object.keys(prices).sort().map(k => [k, prices[k]]));
        const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
        const a = document.createElement('a'); a.href = url; a.download = 'price-list.csv'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      };
      const iml = document.createElement('label'); iml.className = 'btn2'; iml.textContent = 'Import CSV';
      const fi = document.createElement('input'); fi.type = 'file'; fi.accept = '.csv,text/csv'; fi.hidden = true; iml.appendChild(fi);
      fi.onchange = async () => {
        const f = fi.files[0]; if (!f) return;
        let n = 0;
        parseCsv(await f.text()).forEach((r, i) => {
          if (r.length < 2) return; const k = keyOf(r[0]); const v = String(r[1]).replace(/[$,\s]/g, '');
          if (i === 0 && !isFinite(Number(v))) return;
          if (k && v && isFinite(Number(v))) { prices[k] = v; n++; }
        });
        LS.set('prices', prices); pricesDlg(); msg('Imported ' + n + ' prices.', 'ok');
      };
      act.append(ex, iml); b.appendChild(act);
      const keys = Object.keys(prices).sort();
      if (!keys.length) { const e = document.createElement('p'); e.className = 'hint'; e.textContent = 'No prices saved yet.'; b.appendChild(e); }
      keys.forEach(k => {
        const r = document.createElement('div'); r.className = 'sq';
        const t = document.createElement('div'); t.textContent = k;
        const v = document.createElement('input'); v.value = prices[k]; v.inputMode = 'decimal'; v.style.width = '100px'; v.setAttribute('aria-label', 'Price for ' + k);
        v.onchange = () => { const x = v.value.replace(/[$,\s]/g, ''); if (x && isFinite(Number(x))) { prices[k] = x; LS.set('prices', prices); } };
        const del = document.createElement('button'); del.className = 'btn2'; del.textContent = 'Remove';
        del.onclick = () => { delete prices[k]; LS.set('prices', prices); pricesDlg(); };
        r.append(t, v, del); b.appendChild(r);
      });
      if (mine.length) {
        const h = document.createElement('h2'); h.style.marginTop = '18px'; h.textContent = 'Your own items'; b.appendChild(h);
        mine.forEach((m, i) => {
          const r = document.createElement('div'); r.className = 'sq';
          const t = document.createElement('div'); t.textContent = m.d; const sm = document.createElement('small'); sm.textContent = m.t === 'alarm' ? 'Alarm' : 'CCTV'; t.appendChild(sm);
          const del = document.createElement('button'); del.className = 'btn2'; del.textContent = 'Remove';
          del.onclick = () => { mine.splice(i, 1); LS.set('mine', mine); pricesDlg(); renderCats(); renderResults(); };
          r.append(t, document.createElement('span'), del); b.appendChild(r);
        });
      }
    });
  }

  // ---------- wire up ----------
  $('#tab-alarm').onclick = () => setType('alarm');
  $('#tab-cctv').onclick = () => setType('cctv');
  $('#q').addEventListener('input', e => { filt.q = e.target.value; renderResults(); });
  $('#fam').addEventListener('change', e => { filt.fam = e.target.value; renderResults(); });
  $('#b-custom').onclick = () => {
    cur().items.push({ key: '', desc: '', qty: '1', price: '', custom: true }); save(); renderLines();
    const ins = $$('#lines .desc'); if (ins.length) ins[ins.length - 1].focus();
  };
  $('#b-pdf').onclick = () => { makePdf().catch(() => {}); };
  $('#b-save').onclick = () => {
    const list = LS.get('saved', []);
    list.push({ type: state.type, at: Date.now(), title: quoteTitle(cur(), state.type), data: JSON.parse(JSON.stringify(cur())) });
    LS.set('saved', list.slice(-100)); rememberMine(); msg('Saved. Find it under Saved quotes.', 'ok');
  };
  $('#b-saved').onclick = savedDlg;
  $('#b-prices').onclick = pricesDlg;
  $('#b-new').onclick = () => {
    if (cur().items.length && !confirm('Start a new ' + (state.type === 'alarm' ? 'alarm' : 'CCTV') + ' quote? Save this one first if you want to keep it.')) return;
    state[state.type] = blank(state.type); save(); renderAll();
  };
  bindFields();
  setType(state.type);

  window.QuoteApp = { makePdf, addItem, allItems, state: () => state };
})();
