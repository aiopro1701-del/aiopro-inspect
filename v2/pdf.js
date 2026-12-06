/* The estimate as a PDF — the same document Refael has been writing by hand,
   built from what the app holds. Ported from the old app so the file the
   customer opens is identical, page for page. */
(function (global) {
  'use strict';

  var M = 43, PW = 612, PH = 792, CONTENT = PW - M * 2;
  var RUST = [179, 84, 30], SAND = [242, 239, 234], CREAM = [249, 245, 241];
  var INK = [26, 22, 20], MUTED = [122, 116, 110], RULE = [214, 208, 200];
  var PHOTO_BG = [243, 240, 234];

  /* The mark at the top of the page, carried over from the old app so the
     letterhead is the same one his customers already know. */
  var LOGO = 'data:image/jpeg;base64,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';

  var BRAND = {
    company: 'AIO Pro Chimney',
    legal: 'AIOPRO LLC',
    address: '1505 North and South Rd, St. Louis, MO 63130',
    phone: '3143792871',
    email: 'aiopro1701@gmail.com',
    web: 'aioprochimney.com',
    creds: 'Licensed General Contractor  ·  Insured  ·  CSIA Member  ·  NCSG Member  ·  BBB Accredited',
    owner: 'Refael Maman',
    preparedBy: 'Refael Maman, Owner'
  };

  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function money(n) {
    return '$' + (Number(n) || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function line(it) { return (num(it.qty) || 1) * num(it.price); }
  function real(it) { return !!(it && (it.name || it.desc || num(it.price))); }
  function letter(i) { return String.fromCharCode(65 + i); }

  function totals(o, tax) {
    var sub = (o.items || []).reduce(function (a, it) {
      return a + (it.opt ? 0 : line(it));
    }, 0);
    var disc = num(o.disc), taxed = Math.max(0, sub - disc);
    var t = taxed * num(tax) / 100;
    return { sub: sub, disc: disc, tax: t, total: taxed + t };
  }

  /* A description written as a paragraph is still a list of what gets done. */
  function bulletsFrom(text) {
    var t = String(text || '').trim();
    if (!t) return [];
    var parts = t.indexOf('\n') >= 0 ? t.split(/\n+/) : t.split(/;\s+|\.\s+(?=[A-Z0-9])/);
    return parts.map(function (p) {
      p = p.replace(/^[\s·•\-–]+/, '').trim();
      if (!p) return '';
      p = p.charAt(0).toUpperCase() + p.slice(1);
      return /[.!?]$/.test(p) ? p : p + '.';
    }).filter(Boolean);
  }

  function optName(o) {
    var nm = String((o && (o.name || o.title)) || '').trim();
    return /^(good|better|best|option\s*\w?\d*|the work)$/i.test(nm) ? '' : nm;
  }
  function itemKey(it) {
    return [String(it.name || '').trim(), String(it.desc || '').trim(),
            num(it.qty), num(it.price), it.opt ? 1 : 0].join('\u0001');
  }
  /* Option B that contains all of Option A plus more: say so once instead of
     repeating the whole of A underneath it. */
  function splitFromA(a, o) {
    var base = ((a && a.items) || []).filter(function (it) { return real(it) && !it.opt; });
    var mine = ((o && o.items) || []).filter(real);
    if (!base.length || mine.length <= base.length || num(a.disc)) return null;
    var used = mine.map(function () { return false; });
    var ok = base.every(function (b) {
      var k = itemKey(b);
      for (var j = 0; j < mine.length; j++) {
        if (!used[j] && itemKey(mine[j]) === k) { used[j] = true; return true; }
      }
      return false;
    });
    if (!ok) return null;
    return { base: base, rest: mine.filter(function (it, j) { return !used[j]; }) };
  }

  function imgRatio(doc, src) {
    try {
      var p = doc.getImageProperties(src);
      if (p && p.width > 0 && p.height > 0) return p.height / p.width;
    } catch (e) {}
    return 0.75;
  }
  function imgFit(doc, src, x, y, w, h, comp, opts) {
    opts = opts || {};
    var r = imgRatio(doc, src), iw = w, ih = w * r;
    if (ih > h) { ih = h; iw = h / r; }
    if (opts.bg) { doc.setFillColor(opts.bg[0], opts.bg[1], opts.bg[2]); doc.rect(x, y, w, h, 'F'); }
    var ix = opts.left ? x : x + (w - iw) / 2, iy = opts.top ? y : y + (h - ih) / 2;
    try { doc.addImage(src, 'JPEG', ix, iy, iw, ih, undefined, comp || 'FAST'); } catch (e) {}
  }
  function rowH(doc, list, cellW, minR, maxR) {
    var r = 0;
    list.forEach(function (src) { r = Math.max(r, imgRatio(doc, src)); });
    return cellW * Math.min(maxR || 1.34, Math.max(minR || 0.56, r || 0.75));
  }

  /* the standard fonts of a PDF know Latin only: anything else is dropped
     rather than printed as noise */
  function latin(s) {
    return String(s == null ? '' : s).replace(/\u2212/g, '-').replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"').replace(/[^\x09\x0a\x20-\x7e\xa0-\xff\u2013—\u2022\u2026]/g, '');
  }

  function fmtDate(v) {
    var s = String(v || '');
    if (!s) return '';
    var d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T00:00:00' : s);
    return isNaN(d.getTime()) ? s
      : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }

  /* e: { no, title, customer:{name,address,phone,email}, found, notes, tax,
          options:[{name,summary,items,disc}], preparedBy, visitDate }
     photos: [{ src, cap }] */
  function buildEstimatePdf(e, photos, ride) {
    if (!global.jspdf || !global.jspdf.jsPDF) throw new Error('the PDF engine did not load');
    e = e || {};
    /* ride is for the copy that goes behind an invoice:
       ride.doc     an open PDF - the estimate starts on a new page of it
       ride.signed  { name, on, signature, choices } - drawn as the copy that was signed
       ride.paidOn  not signed, but paid on that day - it says so where the lines to sign were */
    ride = ride || {};
    var sg = ride.signed || null, copy = !!(sg || ride.paidOn), GOOD = [43, 106, 69];
    var sgName = sg ? latin(sg.name || '').trim() : '';
    var used = (e.options || []).filter(function (o) {
      return (o.items || []).some(real);
    });
    if (!used.length) throw new Error('there is nothing priced on this estimate yet');

    var doc = ride.doc || new global.jspdf.jsPDF({ unit: 'pt', format: 'letter' });
    if (ride.doc) doc.addPage();
    var page0 = doc.getNumberOfPages();
    var W = CONTENT, y = M;
    var company = BRAND.company, phone = BRAND.phone, email = BRAND.email, addr = BRAND.address;
    var multi = used.length > 1;
    /* what was chosen when it was signed; one option is the only choice there is */
    var chosen = sg ? (sg.choices || []).map(Number) : [];
    if (copy && !chosen.length && (e.options || []).length === 1) chosen = [0];
    function tick(x0, y0, s, w) {             /* a tick, drawn - the font has none */
      draw(GOOD, w || 1.6);
      doc.line(x0, y0 + s * 0.5, x0 + s * 0.35, y0 + s * 0.85);
      doc.line(x0 + s * 0.35, y0 + s * 0.85, x0 + s, y0 + s * 0.1);
    }

    function fill(c) { doc.setFillColor(c[0], c[1], c[2]); }
    function ink(c) { doc.setTextColor(c[0], c[1], c[2]); }
    function draw(c, w) { doc.setDrawColor(c[0], c[1], c[2]).setLineWidth(w || 0.5); }
    function ens(h) { if (y + h > PH - 52) { doc.addPage(); y = M + 6; } }
    function centered(txt, yy, size, color, bold, space) {
      doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size); ink(color);
      var w = doc.getTextWidth(txt) + (space || 0) * Math.max(0, txt.length - 1);
      doc.text(txt, (PW - w) / 2, yy, space ? { charSpace: space } : undefined);
    }
    function sec(title, keep) {
      ens(54 + (keep || 0)); y += 24;
      doc.setFont('helvetica', 'bold').setFontSize(11.5); ink(INK);
      doc.text(title.toUpperCase(), M, y, { charSpace: 1.1 });
      y += 7; draw(RUST, 1.2); doc.line(M, y, PW - M, y); y += 14;
    }
    function para(text, size, color, bold) {
      doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size); ink(color);
      doc.splitTextToSize(String(text), W).forEach(function (ln) {
        ens(size + 4); doc.text(ln, M, y); y += size * 1.35;
      });
    }
    function bulletList(lines, size) {
      lines.forEach(function (t) {
        doc.setFont('helvetica', 'normal').setFontSize(size); ink(INK);
        var wl = doc.splitTextToSize(String(t), W - 18);
        ens(wl.length * size * 1.35 + 3);
        doc.text('•', M + 6, y);
        wl.forEach(function (ln, k) { doc.text(ln, M + 18, y + k * size * 1.35); });
        y += wl.length * size * 1.35 + 3;
      });
    }
    function optLabel(o, i) {
      var nm = optName(o);
      if (!multi) {
        if (nm) return nm;
        if ((o.items || []).length === 1) return o.items[0].name || 'Scope of work';
        return (e.title ? String(e.title).trim() + ' — ' : '') + 'full scope';
      }
      return 'Option ' + letter(i) + (nm ? ' — ' + nm : '');
    }
    function optSummary(o) {
      if (o.summary) return o.summary;
      var names = (o.items || []).map(function (it) { return it.name; }).filter(Boolean);
      if (names.length > 1) return names.join(', ') + '.';
      return bulletsFrom((o.items || [])[0] && o.items[0].desc).slice(0, 2).join(' ');
    }

    /* Letterhead */
    y += 14; imgFit(doc, LOGO, (PW - 46) / 2, y, 46, 46, 'FAST', { top: true }); y += 52;
    y += 18; centered(company.toUpperCase(), y, 22, RUST, true, 3.2); y += 15;
    doc.setFont('helvetica', 'italic').setFontSize(9); ink(MUTED);
    doc.text(BRAND.legal, (PW - doc.getTextWidth(BRAND.legal)) / 2, y); y += 13;
    centered([addr, phone, email, BRAND.web].join('  ·  '), y, 8.2, MUTED, false); y += 11;
    centered(BRAND.creds, y, 7.8, RUST, true); y += 9;
    draw(RUST, 1.6); doc.line(M, y, PW - M, y); y += 30;

    var title = String(e.title || '').trim();
    if (!title && !multi) title = optName(used[0]) ||
      (((used[0].items || []).length === 1 && used[0].items[0].name) || '');
    title = (title ? (/estimate/i.test(title) ? title : title + ' estimate') : 'Estimate').toUpperCase();
    doc.setFont('helvetica', 'bold').setFontSize(16);
    doc.splitTextToSize(title, W - 40).forEach(function (ln) {
      centered(ln, y, 16, INK, true, 1.6); y += 20;
    });
    y += 4;
    if (sg) {
      /* where it stands, the way the invoice in front of it says where it stands */
      var sst = 'SIGNED AND ACCEPTED' + (sg.on ? '  ·  ' + fmtDate(sg.on).toUpperCase() : '');
      draw(GOOD, 1.3); doc.roundedRect(M, y, W, 24, 5, 5, 'S');
      doc.setFont('helvetica', 'bold').setFontSize(10.5);
      var ssx = (PW - (doc.getTextWidth(sst) + 1.6 * Math.max(0, sst.length - 1))) / 2 + 8;
      tick(ssx - 18, y + 7.5, 10);
      ink(GOOD); doc.text(sst, ssx, y + 16, { charSpace: 1.6 });
      y += 24 + 12;
    }

    /* Info grid */
    var cu = e.customer || {};
    var grid = [
      ['CLIENT', cu.name || '', 'ESTIMATE NO.', String(e.no || '')],
      ['PHONE', cu.phone || '', 'DATE OF VISIT', fmtDate(e.visitDate || e.date)],
      ['EMAIL', cu.email || '', 'PREPARED BY', e.preparedBy || BRAND.preparedBy],
      sg ? ['PROPERTY', cu.address || cu.addr || '', sgName ? 'SIGNED BY' : 'SIGNED ON', sgName || fmtDate(sg.on)]
         : ['PROPERTY', cu.address || cu.addr || '', 'PRICES VALID', '30 days from this date']
    ];
    var cw = [78, 186, 92, W - 78 - 186 - 92];
    grid.forEach(function (row) {
      doc.setFont('helvetica', 'normal').setFontSize(10);
      var l1 = doc.splitTextToSize(row[1], cw[1] - 12), l3 = doc.splitTextToSize(row[3], cw[3] - 12);
      var h = Math.max(l1.length, l3.length, 1) * 12.5 + 12, x = M;
      [0, 1, 2, 3].forEach(function (c) {
        if (c % 2 === 0) { fill(SAND); doc.rect(x, y, cw[c], h, 'F'); }
        draw(RULE, 0.5); doc.rect(x, y, cw[c], h, 'S');
        if (c % 2 === 0) {
          doc.setFont('helvetica', 'bold').setFontSize(7.8); ink(MUTED);
          doc.text(row[c], x + 6, y + 15);
        } else {
          doc.setFont('helvetica', 'normal').setFontSize(10); ink(INK);
          doc.text(c === 1 ? l1 : l3, x + 6, y + 15);
        }
        x += cw[c];
      });
      y += h;
    });
    y += 6;

    /* At a glance */
    var pw = 128, lwid = W - pw;
    sec('At a glance', 60);
    used.forEach(function (o, i) {
      var t = totals(o, e.tax);
      doc.setFont('helvetica', 'bold').setFontSize(10.5);
      var nl = doc.splitTextToSize(optLabel(o, i), lwid - 16);
      doc.setFont('helvetica', 'normal').setFontSize(8.8);
      var sl = doc.splitTextToSize(optSummary(o) || ' ', lwid - 16);
      var h = 12 + nl.length * 13 + sl.length * 11 + 6;
      ens(h);
      fill(CREAM); doc.rect(M, y, W, h, 'F'); draw(RULE, 0.5);
      doc.rect(M, y, lwid, h, 'S'); doc.rect(M + lwid, y, pw, h, 'S');
      doc.setFont('helvetica', 'bold').setFontSize(10.5); ink(INK); doc.text(nl, M + 8, y + 15);
      doc.setFont('helvetica', 'normal').setFontSize(8.8); ink(MUTED);
      doc.text(sl, M + 8, y + 15 + nl.length * 13);
      doc.setFont('helvetica', 'bold').setFontSize(12); ink(INK);
      doc.text(money(t.total), PW - M - 8, y + h / 2 + 4, { align: 'right' });
      y += h;
    });
    if (!multi) {
      var tt = totals(used[0], e.tax), bh = 36;
      ens(bh); fill(RUST); doc.rect(M, y, W, bh, 'F');
      draw([255, 255, 255], 0.5); doc.line(M + lwid, y, M + lwid, y + bh);
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold').setFontSize(12); doc.text('TOTAL', M + 8, y + 15);
      doc.setFont('helvetica', 'normal').setFontSize(8.5);
      doc.text('All materials, fittings, labour, and cleanup included.', M + 8, y + 27);
      doc.setFont('helvetica', 'bold').setFontSize(16);
      doc.text(money(tt.total).replace(/\.00$/, ''), PW - M - 8, y + 23, { align: 'right' });
      y += bh + 4;
    } else {
      y += 18;
      para(copy
        ? 'More than one way to do the work was offered. The full scope of each is set out below' +
          (chosen.length ? ', and the one chosen is ticked on the last page.' : '.')
        : (used.length === 2
          ? 'Two ways to do the work. Choose one — you do not need both.'
          : 'Three ways to do the work. Choose one — you only need one.') +
          ' The full scope of each is set out below, and you tick your choice on the last page.',
        9.5, MUTED);
    }

    /* What we found */
    if (e.found && String(e.found).trim()) {
      sec('What we found'); para(String(e.found).trim(), 10.5, INK);
    }

    /* Scope and pricing */
    sec('Scope and pricing', 80);
    var nw = 28, prw = 110, cwid = W - nw - prw;
    used.forEach(function (o, oi) {
      var t = totals(o, e.tax);
      if (multi) {
        ens(120); y += oi > 0 ? 26 : 4;
        doc.setFont('helvetica', 'bold').setFontSize(11); ink(RUST);
        doc.text(optLabel(o, oi).toUpperCase(), M, y, { charSpace: 0.6 });
        y += 8;
      }
      ens(multi ? 20 : 90);
      fill(RUST); doc.rect(M, y, W, 20, 'F');
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold').setFontSize(7.8);
      doc.text('SCOPE', M + 8, y + 13);
      doc.text('PRICE', PW - M - 8, y + 13, { align: 'right' });
      y += 20;

      var n = 0;
      function row(name, bullets, qtyNote, priceText) {
        n++;
        doc.setFont('helvetica', 'bold').setFontSize(10.5);
        var nl = doc.splitTextToSize(String(name), cwid - 16);
        doc.setFont('helvetica', 'normal').setFontSize(8.8);
        var bl = [];
        bullets.forEach(function (b) {
          doc.splitTextToSize('·  ' + b, cwid - 16).forEach(function (ln, k) {
            bl.push(k ? '    ' + ln : ln);
          });
        });
        if (qtyNote) bl.push(qtyNote);
        if (bl.length > 45) bl = bl.slice(0, 44).concat(['    …']);
        var h = 12 + nl.length * 13 + bl.length * 11.5 + 8;
        if (y + h > PH - 52) { doc.addPage(); y = M + 6; }
        fill(CREAM); doc.rect(M, y, W, h, 'F'); draw(RULE, 0.5);
        doc.rect(M, y, nw, h, 'S');
        doc.rect(M + nw, y, cwid, h, 'S');
        doc.rect(M + nw + cwid, y, prw, h, 'S');
        doc.setFont('helvetica', 'bold').setFontSize(11); ink(RUST);
        doc.text(String(n), M + nw / 2, y + h / 2 + 4, { align: 'center' });
        doc.setFont('helvetica', 'bold').setFontSize(10.5); ink(INK);
        doc.text(nl, M + nw + 8, y + 15);
        doc.setFont('helvetica', 'normal').setFontSize(8.8); ink(MUTED);
        doc.text(bl, M + nw + 8, y + 15 + nl.length * 13);
        doc.setFont('helvetica', 'bold').setFontSize(10.5); ink(INK);
        doc.text(priceText, PW - M - 8, y + h / 2 + 4, { align: 'right' });
        y += h;
      }

      var extras = [];
      var split = oi > 0 ? splitFromA(used[0], o) : null;
      if (split) {
        var baseSum = split.base.reduce(function (a2, it) { return a2 + line(it); }, 0);
        row('Everything in Option A',
            split.base.map(function (it) { return it.name || 'Service'; }), '', money(baseSum));
      }
      (split ? split.rest : (o.items || [])).forEach(function (it) {
        if (!real(it)) return;
        if (it.opt) { extras.push(it); return; }
        var q = num(it.qty) || 1;
        row(it.name || 'Service', bulletsFrom(it.desc),
            q !== 1 ? 'Qty ' + q + ' × ' + money(num(it.price)) : '',
            num(it.price) > 0 ? money(line(it)) : 'Included');
      });

      function sumRow(label, val) {
        ens(22); draw(RULE, 0.5);
        doc.rect(M, y, W - prw, 20, 'S'); doc.rect(M + W - prw, y, prw, 20, 'S');
        doc.setFont('helvetica', 'normal').setFontSize(9.5); ink(INK);
        doc.text(label, M + W - prw - 8, y + 13, { align: 'right' });
        doc.text(val, PW - M - 8, y + 13, { align: 'right' });
        y += 20;
      }
      if (t.disc) sumRow('Discount', '-' + money(t.disc));
      if (t.tax) sumRow('Tax (' + num(e.tax) + '%)', money(t.tax));
      ens(26); fill(RUST); doc.rect(M, y, W, 24, 'F');
      draw([255, 255, 255], 0.5); doc.line(M + W - prw, y, M + W - prw, y + 24);
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold').setFontSize(11);
      doc.text(multi ? 'Option ' + letter(oi) + ' total' : 'TOTAL',
               M + W - prw - 8, y + 16, { align: 'right' });
      doc.text(money(t.total), PW - M - 8, y + 16, { align: 'right' });
      y += 24;

      if (extras.length) {
        ens(40); y += 14;
        doc.setFont('helvetica', 'bold').setFontSize(9.5); ink(RUST);
        doc.text('OPTIONAL ADD-ONS — not included in the total above', M, y, { charSpace: 0.4 });
        y += 8;
        extras.forEach(function (it) {
          var q2 = num(it.qty) || 1;
          row(it.name || 'Add-on', bulletsFrom(it.desc),
              q2 !== 1 ? 'Qty ' + q2 + ' × ' + money(num(it.price)) : '',
              num(it.price) > 0 ? '+ ' + money(line(it)) : 'Ask us');
        });
      }
    });

    /* Scope notes */
    var notes = String(e.notes || '').split(/\n+/).map(function (l) {
      return l.replace(/^[\s·•\-–]+/, '').trim();
    }).filter(Boolean);
    if (!notes.some(function (l) { return /valid/i.test(l); })) {
      notes.push('Prices valid 30 days. Licensed and insured.');
    }
    sec('Scope notes', 30); bulletList(notes, 10);

    /* The photos, grouped under the item they belong to */
    var pics = (photos || []).filter(function (p) {
      return p && /^data:image\/(jpeg|png);base64,/.test(p.src || '');
    }).slice(0, 12);
    if (pics.length) {
      var pcw = (W - 14) / 2, groups = [], byCap = {};
      pics.forEach(function (p) {
        var cap = String(p.cap || '').trim() || 'On site';
        if (!byCap[cap]) { byCap[cap] = []; groups.push(cap); }
        byCap[cap].push(p.src);
      });
      sec('Photos from the visit', 80);
      groups.forEach(function (cap) {
        var list = byCap[cap];
        ens(26);
        doc.setFont('helvetica', 'bold').setFontSize(10); ink(INK);
        doc.text(doc.splitTextToSize(cap, W)[0], M, y + 2); y += 13;
        for (var gi = 0; gi < list.length; gi += 2) {
          var pair = list.slice(gi, gi + 2);
          var rh = rowH(doc, pair, pcw, 0.56, 1.34);
          ens(rh + 12);
          pair.forEach(function (src, k) {
            var x = M + k * (pcw + 14);
            imgFit(doc, src, x, y, pcw, rh, 'SLOW', { bg: PHOTO_BG });
            draw(RULE, 0.5); doc.rect(x, y, pcw, rh);
          });
          y += rh + 10;
        }
        y += 4;
      });
    }

    /* Terms */
    sec('Terms & conditions', 30);
    para('A deposit may be required to schedule work, with the balance due on completion ' +
      'unless otherwise agreed. All work is performed to NFPA 211 and local codes. ' +
      'Workmanship warranted for one year unless stated otherwise. Prices reflect the ' +
      'conditions visible at the visit; if concealed damage is found once work begins, we ' +
      'stop and agree any change with you before continuing. ' + company + ' is not ' +
      'responsible for pre-existing conditions or for damage from continued use of a ' +
      'system reported as unsafe.', 8.6, MUTED);

    /* To go ahead - or, on the copy behind an invoice, how it was accepted */
    sec(sg ? 'Accepted and signed' : (ride.paidOn ? 'Payment received' : 'To go ahead'), 120);
    para(sg
      ? 'Accepted and signed online' + (sgName ? ' by ' + sgName : '') +
        (sg.on ? ' on ' + fmtDate(sg.on) : '') + '.' +
        (multi && chosen.length ? ' The option chosen is ticked below.' : '')
      : (ride.paidOn
        ? 'Payment toward this estimate was received on ' + fmtDate(ride.paidOn) +
          ' — the invoice and receipt are at the front of this file.'
        : 'Sign and send this page back, or call or text ' + phone +
          ' and we will book it in.' + (multi ? ' Tick the option you choose.' : '')), 10, INK);
    y += 8;
    used.forEach(function (o, i) {
      var t = totals(o, e.tax);
      ens(30); fill(CREAM); doc.rect(M, y, W, 28, 'F'); draw(RULE, 0.5);
      doc.rect(M, y, 36, 28, 'S');
      doc.rect(M + 36, y, W - 36 - prw, 28, 'S');
      doc.rect(M + W - prw, y, prw, 28, 'S');
      draw(INK, 0.8); doc.rect(M + 12, y + 8, 12, 12, 'S');
      if (copy && chosen.indexOf((e.options || []).indexOf(o)) >= 0) tick(M + 13.5, y + 9, 9.5, 1.8);
      doc.setFont('helvetica', 'normal').setFontSize(10); ink(INK);
      doc.text(doc.splitTextToSize(optLabel(o, i), W - 36 - prw - 16)[0], M + 44, y + 18);
      doc.setFont('helvetica', 'bold');
      doc.text(money(t.total), PW - M - 8, y + 18, { align: 'right' });
      y += 28;
    });
    var addOns = [];
    used.forEach(function (o) {
      (o.items || []).forEach(function (it) {
        if (it.opt && (it.name || num(it.price)) &&
            !addOns.some(function (a) { return a.name === it.name; })) addOns.push(it);
      });
    });
    if (addOns.length) {
      ens(24); y += 6;
      doc.setFont('helvetica', 'normal').setFontSize(9); ink(MUTED);
      doc.text(copy ? 'Optional add-ons offered — not in the total above unless agreed with us:'
                    : 'Optional add-ons — tick any you want:', M, y + 8); y += 14;
      addOns.forEach(function (it) {
        ens(24); draw(INK, 0.8); doc.rect(M + 12, y + 5, 11, 11, 'S');
        doc.setFont('helvetica', 'normal').setFontSize(10); ink(INK);
        doc.text(doc.splitTextToSize(String(it.name || 'Add-on'), W - 36 - prw - 16)[0], M + 44, y + 14);
        doc.setFont('helvetica', 'bold');
        doc.text(num(it.price) > 0 ? '+ ' + money(line(it)) : '', PW - M - 8, y + 14, { align: 'right' });
        y += 22;
      });
    }
    if (sg) {
      /* the signature as it was drawn, the name it was signed under, and the day */
      ens(170); y += 70;
      var drew = false;
      if (/^data:image\/png;base64,/.test(sg.signature || '')) {
        try {
          var ip = doc.getImageProperties(sg.signature), sr = ip.height / ip.width;
          var sw = 250, sh = sw * sr;
          if (sh > 58) { sh = 58; sw = sh / sr; }
          doc.addImage(sg.signature, 'PNG', M + 14, y - sh - 2, sw, sh, undefined, 'FAST');
          drew = true;
        } catch (er) {}
      }
      if (!drew && sgName) {
        doc.setFont('times', 'italic').setFontSize(20); ink(INK);
        doc.text(sgName, M + 14, y - 8);
      }
      if (sg.on) {
        doc.setFont('helvetica', 'normal').setFontSize(10.5); ink(INK);
        doc.text(fmtDate(sg.on), M + 326, y - 7);
      }
      draw(MUTED, 0.6); doc.line(M + 8, y, M + 300, y); doc.line(M + 320, y, PW - M - 8, y);
      doc.setFont('helvetica', 'normal').setFontSize(8.5); ink(MUTED);
      doc.text('Signature' + (sgName ? '  ·  ' + sgName : ''), M + 8, y + 12);
      doc.text('Date', M + 320, y + 12);
      y += 36;
    } else if (ride.paidOn) {
      ens(100); y += 22;
    } else {
      ens(150); y += 50;
      draw(MUTED, 0.6); doc.line(M + 8, y, M + 300, y); doc.line(M + 320, y, PW - M - 8, y);
      doc.setFont('helvetica', 'normal').setFontSize(8.5); ink(MUTED);
      doc.text('Signature', M + 8, y + 12); doc.text('Date', M + 320, y + 12);
      y += 36;
    }
    draw(RUST, 1); doc.line(M, y, PW - M, y); y += 18;
    doc.setFont('helvetica', 'normal').setFontSize(10); ink(INK);
    doc.text('Respectfully submitted,', M, y); y += 17;
    doc.setFont('helvetica', 'bold').setFontSize(12.5); doc.text(BRAND.owner, M, y); y += 13;
    doc.setFont('helvetica', 'normal').setFontSize(8.8); ink(MUTED);
    doc.text('Owner · ' + BRAND.legal + ' (' + company + ')', M, y); y += 11;
    doc.text([phone, email, BRAND.web].join('  ·  '), M, y);

    /* added to somebody else's file: whoever opened it numbers its pages */
    if (ride.doc) return { from: page0, to: doc.getNumberOfPages() };

    var pages = doc.getNumberOfPages();
    for (var p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal').setFontSize(7.5); ink(MUTED);
      doc.text(company + '  ·  Estimate ' + (e.no || '') + '  ·  Page ' + p + ' of ' + pages,
               PW / 2, PH - 24, { align: 'center' });
    }

    var first = String(cu.name || 'Customer').trim().split(/\s+/)[0].replace(/[^\w-]+/g, '') || 'Customer';
    var fn = company.replace(/[^\w]+/g, '-') + '-Estimate-' + first +
             (e.no ? '-' + e.no : '') + '.pdf';
    return { fn: fn, blob: doc.output('blob'), pages: pages };
  }


  /* The invoice and the receipt as one PDF: the letterhead of his estimates,
     the work, what has been paid and what is left. It reads its sums from the
     same place as the email and the page, so the three always agree. */
  function buildReceiptPdf(pl, number, more) {
    if (!global.jspdf || !global.jspdf.jsPDF) throw new Error('the PDF engine did not load');
    if (!global.IVR) throw new Error('the invoice did not load');
    var IV = global.IVR, v = IV.view(pl, number);
    /* more.est = { e, photos, signed }: the estimate the money was paid on, as a
       file. It goes in behind the invoice, in the same PDF. */
    var EST = (more && more.est && more.est.e && (more.est.e.options || []).some(function (o) {
      return (o.items || []).some(real);
    })) ? more.est : null;
    var doc = new global.jspdf.jsPDF({ unit: 'pt', format: 'letter' });
    var W = CONTENT, y = M, GOOD = [43, 106, 69];
    var company = BRAND.company;

    function fill(c) { doc.setFillColor(c[0], c[1], c[2]); }
    function ink(c) { doc.setTextColor(c[0], c[1], c[2]); }
    function draw(c, w) { doc.setDrawColor(c[0], c[1], c[2]).setLineWidth(w || 0.5); }
    function ens(h) { if (y + h > PH - 52) { doc.addPage(); y = M + 6; } }
    function centered(txt, yy, size, color, bold, space) {
      doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size); ink(color);
      var w = doc.getTextWidth(txt) + (space || 0) * Math.max(0, txt.length - 1);
      doc.text(txt, (PW - w) / 2, yy, space ? { charSpace: space } : undefined);
      return w;
    }
    function sec(title, keep, x, w) {
      if (x == null) { ens(46 + (keep || 0)); y += 18; }
      x = x == null ? M : x; w = w == null ? W : w;
      doc.setFont('helvetica', 'bold').setFontSize(11); ink(INK);
      doc.text(title.toUpperCase(), x, y, { charSpace: 1.1 });
      draw(RUST, 1.2); doc.line(x, y + 6, x + w, y + 6);
      if (x === M && w === W) y += 16;
    }
    /* the standard fonts of a PDF know Latin only: anything else would print
       as noise, so it is dropped rather than shown wrong */
    function safe(s) {
      return String(s == null ? '' : s).replace(/−/g, '-').replace(/[‘’]/g, "'")
        .replace(/[“”]/g, '"').replace(/[^\x09\x0a\x20-\x7e -ÿ–—•…]/g, '');
    }

    /* Letterhead - the one on the estimate */
    y += 14; imgFit(doc, LOGO, (PW - 46) / 2, y, 46, 46, 'FAST', { top: true }); y += 52;
    y += 18; centered(company.toUpperCase(), y, 22, RUST, true, 3.2); y += 15;
    doc.setFont('helvetica', 'italic').setFontSize(9); ink(MUTED);
    doc.text(BRAND.legal, (PW - doc.getTextWidth(BRAND.legal)) / 2, y); y += 13;
    centered([BRAND.address, IV.CO.phone, BRAND.email, BRAND.web].join('  ·  '), y, 8.2, MUTED, false); y += 11;
    centered(BRAND.creds, y, 7.8, RUST, true); y += 9;
    draw(RUST, 1.6); doc.line(M, y, PW - M, y); y += 26;

    /* What it is and where it stands */
    centered(v.unpaid ? 'INVOICE' : 'INVOICE & RECEIPT', y, 16, INK, true, 1.6); y += 15;
    var under = [v.number ? 'No. ' + v.number : '', IV.day(v.date)].filter(Boolean).join('  ·  ');
    if (under) { centered(safe(under), y, 9.5, MUTED, false); y += 12; }
    var sc = v.full ? GOOD : RUST;
    var st = v.status + (v.full ? '' : '  ·  BALANCE ' + IV.money(v.balance));
    draw(sc, 1.3); doc.roundedRect(M, y, W, 24, 5, 5, 'S');
    doc.setFont('helvetica', 'bold').setFontSize(10.5);
    var sw = doc.getTextWidth(st) + 1.6 * Math.max(0, st.length - 1), sx = (PW - sw) / 2 + (v.full ? 8 : 0);
    if (v.full) {
      /* a tick, drawn - the font has none */
      draw(GOOD, 1.6);
      doc.line(sx - 18, y + 12.5, sx - 14.5, y + 16); doc.line(sx - 14.5, y + 16, sx - 8, y + 8.5);
    }
    ink(sc); doc.text(st, sx, y + 16, { charSpace: 1.6 });
    y += 24 + 12;

    /* Who and what */
    var cu = v.customer;
    var grid = [
      ['BILLED TO', cu.name, 'INVOICE NO.', v.number],
      ['PHONE', cu.phone, 'DATE', IV.day(v.date)],
      ['EMAIL', cu.email, 'ESTIMATE NO.', v.estimate],
      ['PROPERTY', cu.address, v.unpaid ? '' : 'RECEIVED BY', v.by]
    ].filter(function (r) { return String(r[1] || '').trim() || String(r[3] || '').trim(); });
    var cw = [78, 186, 92, W - 78 - 186 - 92];
    grid.forEach(function (row) {
      doc.setFont('helvetica', 'normal').setFontSize(10);
      var l1 = doc.splitTextToSize(safe(row[1]) || ' ', cw[1] - 12), l3 = doc.splitTextToSize(safe(row[3]) || ' ', cw[3] - 12);
      var h = Math.max(l1.length, l3.length, 1) * 12.5 + 9.5, x = M;
      [0, 1, 2, 3].forEach(function (c) {
        if (c % 2 === 0) { fill(SAND); doc.rect(x, y, cw[c], h, 'F'); }
        draw(RULE, 0.5); doc.rect(x, y, cw[c], h, 'S');
        if (c % 2 === 0) {
          doc.setFont('helvetica', 'bold').setFontSize(7.8); ink(MUTED);
          doc.text(String(row[c]), x + 6, y + 13.5);
        } else {
          doc.setFont('helvetica', 'normal').setFontSize(10); ink(INK);
          doc.text(c === 1 ? l1 : l3, x + 6, y + 13.5);
        }
        x += cw[c];
      });
      y += h;
    });
    y += 4;

    /* The work */
    var nw = 28, prw = 110, cwid = W - nw - prw;
    sec('The work', 70);
    fill(RUST); doc.rect(M, y, W, 18, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold').setFontSize(7.8);
    doc.text('DESCRIPTION', M + 8, y + 12);
    doc.text('AMOUNT', PW - M - 8, y + 12, { align: 'right' });
    y += 18;
    v.lines.forEach(function (l, i) {
      doc.setFont('helvetica', 'bold').setFontSize(10.5);
      var nl = doc.splitTextToSize(safe(l.title), cwid - 16);
      doc.setFont('helvetica', 'normal').setFontSize(8.8);
      var bl = [];
      l.bullets.forEach(function (b) {
        doc.splitTextToSize('·  ' + safe(b), cwid - 16).forEach(function (ln, k) { bl.push(k ? '    ' + ln : ln); });
      });
      if (bl.length > 40) bl = bl.slice(0, 39).concat(['    …']);
      var h = 10 + nl.length * 12.5 + bl.length * 11 + (bl.length ? 5 : 1);
      if (y + h > PH - 52) { doc.addPage(); y = M + 6; }
      fill(CREAM); doc.rect(M, y, W, h, 'F'); draw(RULE, 0.5);
      doc.rect(M, y, nw, h, 'S'); doc.rect(M + nw, y, cwid, h, 'S'); doc.rect(M + nw + cwid, y, prw, h, 'S');
      doc.setFont('helvetica', 'bold').setFontSize(11); ink(RUST);
      doc.text(String(i + 1), M + nw / 2, y + h / 2 + 4, { align: 'center' });
      doc.setFont('helvetica', 'bold').setFontSize(10.5); ink(INK);
      doc.text(nl, M + nw + 8, y + 14, { lineHeightFactor: 1.19 });
      if (bl.length) {
        doc.setFont('helvetica', 'normal').setFontSize(8.8); ink(MUTED);
        doc.text(bl, M + nw + 8, y + 14 + nl.length * 12.5, { lineHeightFactor: 1.25 });
      }
      doc.setFont('helvetica', 'bold').setFontSize(10.5); ink(INK);
      doc.text(l.price ? IV.money(l.price) : 'Included', PW - M - 8, y + h / 2 + 4, { align: 'right' });
      y += h;
    });
    ens(22); fill(SAND); doc.rect(M, y, W, 20, 'F'); draw(RULE, 0.5); doc.rect(M, y, W, 20, 'S');
    doc.setFont('helvetica', 'bold').setFontSize(10.5); ink(INK);
    doc.text('Job total', M + W - prw - 8, y + 14, { align: 'right' });
    doc.text(IV.money(v.jobTotal), PW - M - 8, y + 14, { align: 'right' });
    y += 20;

    /* a row of a small table, anywhere on the page */
    function line(x, w, yy, label, val, o) {
      o = o || {};
      var aw = Math.min(prw, Math.max(74, w * 0.3));
      draw(RULE, 0.5);
      doc.rect(x, yy, w - aw, 18, 'S'); doc.rect(x + w - aw, yy, aw, 18, 'S');
      doc.setFont('helvetica', o.bold ? 'bold' : 'normal').setFontSize(o.bold ? 10 : 9.5); ink(INK);
      doc.text(doc.splitTextToSize(safe(label), w - aw - 14)[0], x + 7, yy + 12.3);
      if (o.rust) ink(RUST);
      doc.setFont('helvetica', 'bold');
      doc.text(val, x + w - 7, yy + 12.3, { align: 'right' });
    }
    function balance(x, w, yy) {
      fill(RUST); doc.rect(x, yy, w, 24, 'F');
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold').setFontSize(w < 300 ? 8.6 : 10.5);
      doc.text(v.unpaid ? 'AMOUNT DUE' : (v.full ? 'BALANCE DUE' : 'BALANCE DUE ON COMPLETION'), x + 9, yy + 15.5, { charSpace: w < 300 ? 0.4 : 0.8 });
      doc.setFontSize(13); doc.text(IV.money(v.balance), x + w - 9, yy + 16.5, { align: 'right' });
    }

    var payTitle = v.payments.length > 1 ? 'Payments received' : 'Payment received';
    var hL = v.unpaid ? 14 + 24 : 16 + v.payments.length * 18 + 4 + 24;
    var lp = v.last, gap = 16, cwL = (W - gap) / 2, xR = M + cwL + gap;
    var rowsR = v.extras ? 2 + (lp.tip > 0 ? 1 : 0) + (lp.fee > 0 ? 1 : 0) : 0, hR = 16 + rowsR * 18;

    /* The close is measured before the payments are drawn. If the two cannot
       both finish on this page they start the next one together - no page is
       ever left with nothing on it but a signature. */
    doc.setFont('helvetica', 'normal').setFontSize(9);
    var closing = doc.splitTextToSize((v.full
      ? 'Please keep this for your records. Any warranty on the work runs from the date above.'
      : (v.unpaid ? 'Please keep this for your records. We will send the updated invoice when a payment is received.'
        : 'Please keep this for your records. We will send the updated invoice when the balance is paid.')) +
      (EST ? ' The estimate you ' + (EST.signed ? 'signed' : 'were given') +
        (EST.e.no ? ' (' + safe(EST.e.no) + ')' : '') + ' follows this page.' : '') +
      ' Any question at all, call or text ' + IV.CO.phone.replace(/ /g, '\u00a0') + '.', W);
    var hClose = 20 + closing.length * 12 + 6 + 17 + 16 + 13 + 4, FLOOR = PH - 36;
    var hPay = v.extras ? 18 + Math.max(hL, hR) : hL + 18;
    if (y + hPay + hClose > FLOOR && y > M + 80 && hPay + hClose < FLOOR - M - 6) { doc.addPage(); y = M + 6; }

    if (v.extras) {
      /* what has been paid on the left; what this payment was made of on the right */
      ens(18 + Math.max(hL, hR) + 6); y += 18;
      var y0 = y;
      sec(payTitle, 0, M, cwL); var yl = y0 + 16;
      v.payments.forEach(function (p) { line(M, cwL, yl, IV.payLine(p), IV.money(p.work)); yl += 18; });
      yl += 4; balance(M, cwL, yl); yl += 24;
      sec('This payment', 0, xR, cwL); var yr = y0 + 16;
      line(xR, cwL, yr, 'Toward the job', IV.money(lp.work)); yr += 18;
      if (lp.tip > 0) { line(xR, cwL, yr, 'Tip — thank you', IV.money(lp.tip)); yr += 18; }
      if (lp.fee > 0) { line(xR, cwL, yr, 'Card processing fee', IV.money(lp.fee)); yr += 18; }
      line(xR, cwL, yr, IV.chargedLabel(lp), IV.money(lp.charged), { bold: true, rust: true }); yr += 18;
      y = Math.max(yl, yr);
    } else if (v.unpaid) {
      /* nothing has been received yet: no list of payments, only what is due */
      ens(40); y += 14; balance(M, W, y); y += 24;
    } else {
      sec(payTitle, hL - 16);
      v.payments.forEach(function (p) { ens(20); line(M, W, y, IV.payLine(p), IV.money(p.work)); y += 18; });
      ens(30); y += 4; balance(M, W, y); y += 24;
    }

    /* The close */
    if (y + hClose > FLOOR) { doc.addPage(); y = M + 6; }
    y += 20;
    doc.setFont('helvetica', 'normal').setFontSize(9); ink(MUTED);
    closing.forEach(function (ln) { doc.text(ln, M, y); y += 12; });
    y += 6; draw(RUST, 1); doc.line(M, y, PW - M, y); y += 17;
    doc.setFont('helvetica', 'normal').setFontSize(10); ink(INK);
    doc.text('Respectfully,', M, y); y += 16;
    doc.setFont('helvetica', 'bold').setFontSize(12.5); doc.text(BRAND.owner, M, y); y += 13;
    doc.setFont('helvetica', 'normal').setFontSize(8.8); ink(MUTED);
    doc.text('Owner · ' + BRAND.legal + ' (' + company + ')', M, y);

    /* the estimate he paid on, behind the invoice in the same file */
    var mine = doc.getNumberOfPages(), span = null;
    if (EST) {
      try {
        span = buildEstimatePdf(EST.e, EST.photos, { doc: doc, signed: EST.signed || null,
                                                     paidOn: EST.signed ? '' : (v.date || '') });
      } catch (er) {
        /* it could not be drawn: the invoice goes without it, and promises nothing */
        return buildReceiptPdf(pl, number);
      }
    }
    var pages = doc.getNumberOfPages();
    for (var pg = 1; pg <= pages; pg++) {
      doc.setPage(pg);
      doc.setFont('helvetica', 'normal').setFontSize(7.5); ink(MUTED);
      doc.text(company + '  ·  ' + (pg <= mine
          ? (v.unpaid ? 'Invoice ' : 'Invoice & receipt ') + safe(v.number)
          : 'Estimate ' + safe(EST.e.no || '') + (EST.signed ? '  ·  signed copy' : '')) +
        '  ·  Page ' + pg + ' of ' + pages, PW / 2, PH - 24, { align: 'center' });
    }
    var first = String(cu.name || 'Customer').trim().split(/\s+/)[0].replace(/[^\w-]+/g, '') || 'Customer';
    var fn = company.replace(/[^\w]+/g, '-') + (span ? '-Invoice-and-Estimate-' : '-Invoice-') + first +
             (v.number ? '-' + String(v.number).replace(/[^\w-]+/g, '') : '') + '.pdf';
    return { fn: fn, blob: doc.output('blob'), pages: pages, view: v, est: !!span };
  }

  global.AIOPDF = { estimate: buildEstimatePdf, receipt: buildReceiptPdf, money: money, bulletsFrom: bulletsFrom };
})(window);
