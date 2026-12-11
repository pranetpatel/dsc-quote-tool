/* Fills the two quotation templates. Works in the browser (window.PDFLib) and in Node (tests). */
(function (root) {
  const ROWS = { alarm: 14, cctv: 6 };

  function num(v) {
    if (v === null || v === undefined) return NaN;
    const s = String(v).replace(/[$,\s]/g, '');
    if (s === '') return NaN;
    return Number(s);
  }
  function money(n) {
    if (!isFinite(n)) return '';
    return n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function pct(n) { return isFinite(n) && n !== 0 ? String(+n.toFixed(3)) : ''; }

  // One line's amount: qty x price; a blank qty counts as 1 (e.g. "Installation" with only a price).
  function lineAmount(it) {
    const p = num(it.price);
    if (!isFinite(p)) return NaN;
    const q = num(it.qty);
    return (isFinite(q) ? q : 1) * p;
  }

  function totals(type, items, f) {
    let subtotal = 0, any = false;
    for (const it of items) { const a = lineAmount(it); if (isFinite(a)) { subtotal += a; any = true; } }
    if (type === 'alarm') {
      const dp = num(f.discount_pct) || 0;
      const discount = subtotal * dp / 100;
      const labour = num(f.labour) || 0;
      const taxable = subtotal - discount + labour;
      const tp = num(f.tax_pct) || 0;
      const tax = taxable * tp / 100;
      const total = taxable + tax;
      const ap = num(f.adv_pct);
      const balance = isFinite(ap) ? total * (1 - ap / 100) : NaN;
      return { any: any || labour > 0, subtotal, dp, discount, labour, tp, tax, total, ap, balance };
    }
    const hp = num(f.hst_pct) || 0;
    const tax = subtotal * hp / 100;
    return { any, subtotal, hp, tax, total: subtotal + tax };
  }

  function chunk(arr, n) {
    const out = [];
    for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
    return out.length ? out : [[]];
  }

  async function build(PDFLib, type, templateBytes, data, opts) {
    opts = opts || {};
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const items = (data.items || []).filter(it => String(it.desc || '').trim() || num(it.price) || num(it.qty));
    const groups = chunk(items, ROWS[type]);
    const multi = groups.length > 1;
    const flatten = multi || !!opts.flatten;
    const t = totals(type, items, data.fields || {});
    const out = multi ? await PDFDocument.create() : null;
    let single = null;

    for (let g = 0; g < groups.length; g++) {
      const doc = await PDFDocument.load(templateBytes);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const bold = await doc.embedFont(StandardFonts.HelveticaBold);
      const form = doc.getForm();
      const first = g === 0, last = g === groups.length - 1;

      const setText = (name, value, size, multiline) => {
        let f; try { f = form.getTextField(name); } catch (e) { return; }
        const v = value === undefined || value === null ? '' : String(value);
        if (f.isReadOnly && f.isReadOnly()) f.disableReadOnly();
        const w = f.acroField.getWidgets()[0];
        const rect = w.getRectangle();
        let s = size || 9.5;
        if (!multiline) {
          while (s > 7 && font.widthOfTextAtSize(v, s) > rect.width - 6) s -= 0.5;
        }
        f.acroField.setDefaultAppearance('/Helv ' + s + ' Tf 0 g');
        f.setText(v);
      };
      const setCheck = (name, on) => {
        let c; try { c = form.getCheckBox(name); } catch (e) { return; }
        on ? c.check() : c.uncheck();
      };
      const d = data.fields || {};

      if (type === 'alarm') {
        if (first) {
          setText('site_address', d.site_address); setText('site_contact', d.site_contact);
          (d.ptype || []).forEach((on, i) => setCheck('ptype_' + i, on));
          ['floors', 'area', 'entry_doors', 'windows', 'pets'].forEach(k => setText(k, d[k]));
          const sys = d.sys || {};
          setCheck('sys_wired', sys.wired); setCheck('sys_wireless', sys.wireless); setCheck('sys_hybrid', sys.hybrid); setCheck('sys_addr', sys.addr);
          const mon = d.mon || {};
          setCheck('mon_local', mon.local); setCheck('mon_central', mon.central); setCheck('mon_app', mon.app);
          (d.req || []).forEach((on, i) => setCheck('req_' + i, on));
          setText('remarks', d.remarks, 9, true);
          setText('survey_date', d.survey_date); setText('surveyed_by', d.surveyed_by); setText('install_duration', d.install_duration);
        }
        const rows = groups[g];
        for (let i = 0; i < ROWS.alarm; i++) {
          const it = rows[i], r = 'row' + (i + 1) + '_';
          setText(r + 'no', it ? String(g * ROWS.alarm + i + 1) : '');
          setText(r + 'desc', it ? it.desc : '');
          setText(r + 'qty', it ? it.qty : '');
          setText(r + 'price', it && isFinite(num(it.price)) ? money(num(it.price)) : '');
          setText(r + 'amt', it && isFinite(lineAmount(it)) ? money(lineAmount(it)) : '');
        }
        if (last && t.any) {
          setText('subtotal', money(t.subtotal));
          setText('discount_pct', pct(t.dp)); setText('discount_amt', t.dp ? money(t.discount) : '');
          setText('labour', t.labour ? money(t.labour) : '');
          setText('tax_pct', pct(t.tp)); setText('tax_amt', t.tp ? money(t.tax) : '');
          setText('grand_total', '$' + money(t.total));
          setText('adv_pct', isFinite(t.ap) ? pct(t.ap) || '0' : '');
          setText('balance_due', isFinite(t.balance) ? '$' + money(t.balance) : '');
        } else if (!last) {
          setText('subtotal', 'Continued on next page', 8);
        }
        if (last) {
          setText('warranty', d.warranty); setText('amc', d.amc);
          setText('notes', d.notes, 9, true);
          setText('acc_name', d.acc_name); setText('acc_date', d.acc_date);
        }
        // Clear anything left from the template we did not touch (signature stays blank for the customer).
        setText('acc_sig', '');
      } else {
        setText('quote_number', d.quote_number, 9); setText('quote_date', d.quote_date, 9);
        setText('project_scope', first ? d.project_scope : 'Continued from page ' + g, 9.5, true);
        const rows = groups[g];
        for (let i = 0; i < ROWS.cctv; i++) {
          const it = rows[i], r = 'item_' + (i + 1) + '_';
          setText(r + 'description', it ? it.desc : '');
          setText(r + 'qty', it ? it.qty : '');
          setText(r + 'unit_price', it && isFinite(num(it.price)) ? money(num(it.price)) : '');
          const a = it ? lineAmount(it) : NaN;
          setText(r + 'tax', it && d.line_tax && isFinite(a) && t.hp ? money(a * t.hp / 100) : '');
          setText(r + 'amount', isFinite(a) ? money(a) : '');
        }
        if (last && t.any) {
          setText('subtotal', money(t.subtotal));
          setText('hst', t.hp ? money(t.tax) + '  (' + pct(t.hp) + '%)' : '');
          setText('grand_total', '$' + money(t.total));
        } else if (!last) {
          setText('subtotal', 'Continued on next page', 8);
        }
        if (last) {
          setText('inclusions_exclusions', d.inclusions, 9, true);
          setText('terms_warranty_validity', d.terms, 9, true);
          setText('acceptance_customer_name', d.acc_name); setText('acceptance_date', d.acc_date);
        }
        setText('acceptance_signature', '');
      }

      form.updateFieldAppearances(font);
      if (flatten) form.flatten();

      if (multi) {
        const pages = doc.getPages();
        const n = groups.length;
        if (type === 'alarm') {
          // Keep page 1 (site details) once, then one equipment page per group.
          const keep = first ? [0, 1] : [1];
          const copied = await out.copyPages(doc, keep);
          copied.forEach(p => out.addPage(p));
        } else {
          const [p] = await out.copyPages(doc, [0]);
          out.addPage(p);
        }
      } else {
        single = doc;
      }
    }

    if (multi) {
      const font = await out.embedFont(StandardFonts.Helvetica);
      const pages = out.getPages();
      const n = pages.length;
      pages.forEach((p, i) => {
        const label = 'Page ' + (i + 1) + ' of ' + n;
        const h = p.getHeight();
        if (type === 'alarm') {
          p.drawRectangle({ x: 500, y: h - 63, width: 70, height: 18, color: rgb(0.121569, 0.227451, 0.372549) });
          p.drawText(label, { x: 559.3 - font.widthOfTextAtSize(label, 9), y: h - 56.6, size: 9, font, color: rgb(1, 1, 1) });
        } else {
          p.drawText(label, { x: 570 - font.widthOfTextAtSize(label, 8), y: h - 103, size: 8, font, color: rgb(1, 1, 1) });
        }
      });
      out.setTitle(type === 'alarm' ? 'Burglar Alarm Quotation' : 'CCTV System Quotation');
      return await out.save();
    }
    single.setTitle(type === 'alarm' ? 'Burglar Alarm Quotation' : 'CCTV System Quotation');
    return await single.save();
  }

  const api = { build, totals, lineAmount, money, num, ROWS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuoteFill = api;
})(typeof window !== 'undefined' ? window : globalThis);
