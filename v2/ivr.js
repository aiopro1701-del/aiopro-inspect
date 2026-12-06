/* The invoice and the receipt are one paper. The customer gets a single email
   with the work, what it cost, what has been paid and what is left - and the
   page behind the button and the PDF attached say exactly the same thing,
   because all three read their sums from this one file. */
(function (global) {
  'use strict';

  var CO = {
    name: 'AIO Pro Chimney', legal: 'AIOPRO LLC', owner: 'Refael Maman',
    phone: '(314) 379-2871', email: 'aiopro1701@gmail.com', web: 'aioprochimney.com',
    addr: '1505 North and South Rd, St. Louis, MO 63130',
    creds: 'Licensed General Contractor · Insured · CSIA Member · NCSG Member · BBB Accredited'
  };

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function r2(n) { return Math.round(num(n) * 100) / 100; }
  function money(n) {
    var v = r2(n);
    return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US',
      { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function day(s) {
    if (!s) return '';
    var v = String(s);
    var d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T12:00:00' : v);
    if (isNaN(d.getTime())) return v.slice(0, 10);
    return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function first(n) { return String(n || '').trim().split(/\s+/)[0] || 'there'; }
  function bullets(t) {
    return String(t || '').split(/\n+/).map(function (x) {
      return x.replace(/^[\s·•\-–]+/, '').trim();
    }).filter(Boolean);
  }
  /* how he paid, in the customer's words */
  function method(m) {
    var s = String(m || '').trim(), l = s.toLowerCase();
    if (!l) return '';
    if (/card|square|credit|debit|visa|master|amex|discover/.test(l)) return 'Card';
    if (/cash/.test(l)) return 'Cash';
    if (/check|cheque/.test(l)) return 'Check';
    if (/zelle/.test(l)) return 'Zelle';
    if (l === 'other') return '';
    return s;
  }

  /* Everything the three papers show, worked out once.
     pl is the document as it was saved; number is the one the office gave it. */
  function view(pl, number) {
    pl = pl || {};
    var c = pl.customer || {};
    var v = {
      number: String(number || pl.no || '').trim(),
      customer: { name: String(c.name || '').trim(), address: String(c.address || c.addr || '').trim(),
                  phone: String(c.phone || '').trim(), email: String(c.email || '').trim() },
      jobTitle: String(pl.title || '').trim(),
      estimate: String(pl.estimate || '').trim(),
      lines: [], payments: []
    };
    var jobTotal = 0;

    if (Number(pl.v) >= 2 && pl.job) {
      (pl.job.lines || []).forEach(function (l) {
        if (!l) return;
        var t = String(l.title || '').trim(), p = r2(l.price);
        if (!t && !p) return;
        v.lines.push({ title: t || 'Chimney work', bullets: bullets(l.detail), price: p });
      });
      jobTotal = r2(pl.job.total);
      if (!(jobTotal > 0)) jobTotal = r2(v.lines.reduce(function (s, l) { return s + l.price; }, 0));
      (pl.payments || []).forEach(function (p) {
        if (!p) return;
        var w = r2(p.work), t = r2(p.tip), f = r2(p.fee), ch = r2(p.charged);
        if (!(ch > 0)) ch = r2(w + t + f);
        if (!(ch > 0)) return;
        v.payments.push({ on: String(p.on || ''), label: String(p.label || 'Payment'),
                          method: method(p.method), work: w, tip: t, fee: f, charged: ch,
                          by: String(p.by || '') });
      });
    } else {
      /* a receipt written before the two papers became one */
      var tip = 0, fee = 0, work = 0, left = 0, total = 0, est = '';
      (pl.options || pl.items || []).forEach(function (o) {
        if (!o) return;
        var t = String(o.title || o.what || o.name || '').trim(), p = r2(o.price);
        var d = String(o.detail || o.desc || '');
        if (/^tip$/i.test(t)) { tip = r2(tip + p); return; }
        if (/^card processing/i.test(t)) { fee = r2(fee + p); return; }
        if (!t && !p) return;
        var m = /Job total \$([\d,]+(?:\.\d+)?)\s*\n\s*\$([\d,]+(?:\.\d+)?) still to pay/i.exec(d);
        if (m) { total = num(m[1]); left = num(m[2]); d = ''; }
        var e = /estimate\s+([A-Z]{2,4}-[\w-]+)/i.exec(t);
        if (e) est = e[1];
        work = r2(work + p);
        v.lines.push({ title: t || 'Chimney work', bullets: bullets(d), price: p });
      });
      var paid = r2(pl.paid);
      if (!(paid > 0)) paid = r2(work + tip + fee);
      if (!v.lines.length) {
        work = r2(paid - tip - fee);
        v.lines.push({ title: 'Chimney work', bullets: [], price: work });
      }
      if (total > 0 && left > 0) {
        /* a deposit: the line said what was paid, the job itself is the total */
        v.lines = [{ title: 'Chimney work', bullets: [], price: r2(total) }];
        jobTotal = r2(total);
      } else jobTotal = work;
      if (est && !v.estimate) v.estimate = est;
      v.payments.push({ on: String(pl.paidOn || ''), label: left > 0 ? 'Deposit' : 'Payment',
                        method: method(pl.method || 'Cash'), work: work, tip: tip, fee: fee,
                        charged: paid, by: String(pl.by || '') });
    }

    v.paidWork = r2(v.payments.reduce(function (s, p) { return s + p.work; }, 0));
    v.tips = r2(v.payments.reduce(function (s, p) { return s + p.tip; }, 0));
    v.fees = r2(v.payments.reduce(function (s, p) { return s + p.fee; }, 0));
    v.charged = r2(v.payments.reduce(function (s, p) { return s + p.charged; }, 0));
    /* a paper with no price on the job is a receipt for what was paid */
    if (!(jobTotal > 0)) jobTotal = v.paidWork;
    v.jobTotal = jobTotal;
    v.balance = Math.max(0, r2(jobTotal - v.paidWork));
    /* nothing received yet: it is an invoice, and not yet a receipt for anything.
       Its date is the day it was written - the day the estimate was signed. */
    v.unpaid = !v.payments.length;
    v.full = !v.unpaid && v.balance < 0.005;
    v.last = v.payments.length ? v.payments[v.payments.length - 1] : null;
    v.date = v.last ? v.last.on : String(pl.issued || '');
    v.status = v.unpaid ? 'AWAITING PAYMENT'
      : (v.full ? 'PAID IN FULL' : (v.payments.length > 1 ? 'PAYMENT RECEIVED' : 'DEPOSIT RECEIVED'));
    v.kind = v.unpaid ? 'Invoice' : 'Invoice & Receipt';
    /* the estimate the work was agreed on travels with the paper */
    var e = pl.est || null, sh = String((e && e.share) || '').trim();
    v.est = /^[a-z0-9]{6,40}$/.test(sh) ? {
      share: sh, number: String(e.number || v.estimate || '').trim(),
      signer: String(e.signer || '').trim(), signedOn: String(e.signedOn || '').trim()
    } : null;
    if (v.est && !v.estimate) v.estimate = v.est.number;
    v.by = (v.last && v.last.by) || String(pl.by || '');
    /* the last payment had something on top of the work */
    v.extras = !!(v.last && (v.last.tip > 0 || v.last.fee > 0));
    return v;
  }

  function payLine(p) {
    return [day(p.on), p.label, p.method].filter(Boolean).join(' · ');
  }
  function chargedLabel(p) {
    return p.method === 'Card' ? 'Charged to your card' : 'Total received';
  }

  /* the estimate behind the paper: where it opens, what it is called, how it was signed */
  function estUrl(v, base) {
    return (v && v.est) ? String(base || '') + 'sign.html?d=' + encodeURIComponent(v.est.share) : '';
  }
  function estName(v) {
    return (v && v.est) ? (v.est.signedOn ? 'The estimate you signed' : 'The estimate for this work') : '';
  }
  function estSaid(v) {
    if (!v || !v.est || !v.est.signedOn) return '';
    return 'Signed' + (v.est.signer ? ' by ' + v.est.signer : '') + ' on ' + day(v.est.signedOn);
  }

  function subject(v) {
    if (v.unpaid) return 'Your invoice from ' + CO.name + (v.number ? ' — ' + v.number : '');
    return 'Your invoice & receipt from ' + CO.name +
      (v.number ? ' — ' + v.number : '') +
      (v.full ? ' (paid in full)' : ' (deposit received)');
  }

  /* the sentence that says what just happened */
  function said(v) {
    var p = v.last;
    if (!p) {
      /* nothing paid yet: what the paper is, and what is due on it */
      var so = (v.est && v.est.signedOn) ? ' on ' + day(v.est.signedOn) : '';
      return 'Here is your invoice for the work you approved' + so + '. No payment has been received yet' +
        (v.balance > 0 ? '; the amount due is ' + money(v.balance) + '.' : '.');
    }
    var how = ({ Card: ' by card', Cash: ' in cash', Check: ' by check', Zelle: ' by Zelle' })[p.method];
    if (how == null) how = p.method ? ' by ' + p.method : '';
    var when = p.on ? ' on ' + day(p.on) : '';
    if (v.full) {
      return 'We received your payment of ' + money(p.charged) + when + how +
        '. Your invoice is paid in full — nothing more is due.';
    }
    return 'We received your ' + (v.payments.length > 1 ? 'payment' : 'deposit') + ' of ' +
      money(p.charged) + when + how + '. The balance of ' + money(v.balance) +
      ' is due on completion.';
  }

  function text(v, link, base) {
    var L = [];
    L.push('Hello ' + first(v.customer.name) + ',', '');
    L.push('Thank you for choosing ' + CO.name + '. ' + said(v), '');
    L.push((v.unpaid ? 'INVOICE' : 'INVOICE & RECEIPT') + (v.number ? ' ' + v.number : '') + (v.date ? ' - ' + day(v.date) : ''));
    if (v.customer.address) L.push('Property: ' + v.customer.address);
    L.push('');
    v.lines.forEach(function (l) { L.push(l.title + ': ' + (l.price ? money(l.price) : 'Included')); });
    L.push('Job total: ' + money(v.jobTotal), '');
    v.payments.forEach(function (p) { L.push(payLine(p) + ': ' + money(p.work)); });
    L.push((v.unpaid ? 'Amount due: ' : 'Balance due: ') + money(v.balance));
    if (v.extras) {
      L.push('');
      if (v.last.tip > 0) L.push('Tip - thank you: ' + money(v.last.tip));
      if (v.last.fee > 0) L.push('Card processing fee: ' + money(v.last.fee));
      L.push(chargedLabel(v.last) + ': ' + money(v.last.charged));
    }
    L.push('', 'View or print it here:', link, '');
    if (v.est && base) {
      L.push(estName(v) + (v.est.number ? ' (' + v.est.number + ')' : '') + ':', estUrl(v, base), '');
    }
    L.push(CO.owner, CO.name, CO.phone);
    return L.join('\n');
  }

  /* ----- the email -----
     Tables and inline styles only: that is what every mail app agrees on. */
  var RUST = '#B3541E', INK = '#1a1614', MUTED = '#7a746e', RULE = '#e0dacf',
      SAND = '#f2efea', CREAM = '#f9f5f1', OKC = '#2b6a45';
  var FONT = 'font-family:Arial,Helvetica,sans-serif;';

  function logoUrl(base) { return String(base || '') + 'logo.jpg'; }

  function emailHtml(v, link, o) {
    o = o || {};
    var pad = 'padding-left:28px;padding-right:28px;';
    function sec(t) {
      return '<tr><td style="' + pad + 'padding-top:26px"><div style="' + FONT + 'font-size:12.5px;' +
        'font-weight:bold;letter-spacing:1.2px;color:' + INK + ';padding-bottom:7px;' +
        'border-bottom:2px solid ' + RUST + '">' + esc(t) + '</div></td></tr>';
    }
    function row(l, r, opt) {
      opt = opt || {};
      return '<tr><td style="' + FONT + 'padding:10px 0;border-bottom:1px solid ' + RULE +
        ';font-size:14.5px;line-height:1.45;color:' + INK + ';' + (opt.bold ? 'font-weight:bold;' : '') +
        '">' + l + '</td><td align="right" valign="top" style="' + FONT + 'padding:10px 0 10px 14px;' +
        'border-bottom:1px solid ' + RULE + ';font-size:14.5px;white-space:nowrap;color:' + INK +
        ';font-weight:bold">' + r + '</td></tr>';
    }
    function bar(l, r, bg) {
      return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;' +
        'margin-top:10px"><tr><td bgcolor="' + bg + '" style="' + FONT + 'background:' + bg +
        ';color:#ffffff;font-size:13.5px;font-weight:bold;letter-spacing:1px;padding:13px 14px;' +
        'border-radius:8px 0 0 8px">' + l + '</td><td bgcolor="' + bg + '" align="right" style="' + FONT +
        'background:' + bg + ';color:#ffffff;font-size:18px;font-weight:bold;padding:13px 14px;' +
        'white-space:nowrap;border-radius:0 8px 8px 0">' + r + '</td></tr></table>';
    }
    function fact(k, val) {
      if (!String(val || '').trim()) return '';
      return '<tr><td width="112" bgcolor="' + SAND + '" style="' + FONT + 'width:112px;background:' + SAND + ';color:' + MUTED +
        ';font-size:10.5px;font-weight:bold;letter-spacing:.6px;padding:9px 10px;border-bottom:1px solid ' + RULE +
        ';white-space:nowrap" valign="top">' + esc(k) + '</td><td style="' + FONT + 'font-size:14px;color:' + INK +
        ';padding:8px 10px;border-bottom:1px solid ' + RULE + ';line-height:1.4">' + val + '</td></tr>';
    }

    var pre = v.last ? (v.full ? 'Paid in full' : 'Deposit received') + ' \u2014 ' + money(v.last.charged) +
      (v.last.on ? ' on ' + day(v.last.on) : '') + '. Thank you.'
      : 'Your invoice' + (v.number ? ' ' + v.number : '') + ' \u2014 ' + money(v.balance) + ' due.';
    var h = '<div style="background:#f6f3ee;padding:22px 8px;' + FONT + '">' +
      '<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;' +
      'color:#f6f3ee">' + esc(pre) + '</div>' +
      '<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" ' +
      'style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid ' + RULE +
      ';border-collapse:separate;border-radius:12px">';

    /* letterhead - the one on his estimates */
    h += '<tr><td align="center" style="padding:26px 22px 16px;border-bottom:2px solid ' + RUST + '">' +
      '<img src="' + esc(logoUrl(o.base)) + '" width="64" height="64" alt="" style="display:block;' +
        'margin:0 auto 12px;border-radius:12px;border:0">' +
      '<div style="' + FONT + 'color:' + RUST + ';font-weight:bold;font-size:21px;letter-spacing:5px">' +
        esc(CO.name.toUpperCase()) + '</div>' +
      '<div style="' + FONT + 'color:' + MUTED + ';font-size:12px;font-style:italic;margin-top:2px">' + esc(CO.legal) + '</div>' +
      '<div style="' + FONT + 'color:' + MUTED + ';font-size:11px;line-height:1.5;margin-top:5px">' +
        esc(CO.addr) + '<br>' + esc(CO.phone).replace(/ /g, '&nbsp;') + ' &middot; ' + esc(CO.email) + ' &middot; ' + esc(CO.web) + '</div>' +
      '<div style="' + FONT + 'color:' + RUST + ';font-size:10.5px;font-weight:bold;margin-top:5px;line-height:1.4">' +
        CO.creds.split(' · ').map(function (x) { return esc(x).replace(/ /g, '&nbsp;'); }).join(' &middot; ') +
        '</div></td></tr>';

    /* what paper this is, and where it stands */
    var sc = v.full ? OKC : RUST;
    h += '<tr><td align="center" style="' + pad + 'padding-top:24px"><div style="' + FONT + 'font-size:19px;' +
      'font-weight:bold;letter-spacing:2px;color:' + INK + '">' + (v.unpaid ? 'INVOICE' : 'INVOICE &amp; RECEIPT') + '</div><div style="' + FONT +
      'color:' + MUTED + ';font-size:13px;margin-top:4px">' + (v.number ? 'No. ' + esc(v.number) : '') +
      (v.number && v.date ? ' &middot; ' : '') + esc(day(v.date)) + '</div>' +
      '<div style="' + FONT + 'margin-top:14px;border:2px solid ' + sc + ';color:' + sc + ';font-weight:bold;' +
      'font-size:13px;letter-spacing:2px;padding:9px 12px;border-radius:8px">' +
      (v.full ? '&#10003;&nbsp; ' : '') + esc(v.status) +
      (v.full ? '' : ' &middot; BALANCE ' + esc(money(v.balance))) + '</div></td></tr>';

    h += '<tr><td style="' + pad + 'padding-top:18px;' + FONT + 'font-size:15px;line-height:1.55;color:' + INK + '">' +
      'Hello ' + esc(first(v.customer.name)) + ',<br><br>Thank you for choosing ' + esc(CO.name) + '. ' +
      esc(said(v)) + (v.unpaid ? (o.pdf ? ' A PDF copy is attached for your records.' : '')
      : ' This email is your invoice and your receipt in one' +
      (!o.pdf ? '.' : ((o.estPdf && v.est)
        ? '. The attached PDF holds both, followed by the estimate you ' + (v.est.signedOn ? 'signed' : 'were given') + '.'
        : ', and a PDF copy is attached for your records.'))) + '</td></tr>';

    h += '<tr><td style="' + pad + 'padding-top:18px"><table role="presentation" width="100%" cellpadding="0" ' +
      'cellspacing="0" style="border-collapse:collapse;border:1px solid ' + RULE + '">' +
      fact('BILLED TO', esc(v.customer.name)) +
      fact('PROPERTY', esc(v.customer.address)) +
      fact('ESTIMATE NO.', esc(v.estimate)) +
      fact('RECEIVED BY', esc(v.by)) +
      '</table></td></tr>';

    h += sec('THE WORK');
    h += '<tr><td style="' + pad + '"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
      'style="border-collapse:collapse">';
    v.lines.forEach(function (l) {
      var b = l.bullets.length
        ? '<div style="color:#5f5953;font-size:13px;line-height:1.5;font-weight:normal;margin-top:3px">' +
          l.bullets.map(function (x) { return '&bull; ' + esc(x); }).join('<br>') + '</div>' : '';
      h += row('<b>' + esc(l.title) + '</b>' + b, l.price ? esc(money(l.price)) : 'Included');
    });
    h += '<tr><td bgcolor="' + SAND + '" style="' + FONT + 'background:' + SAND + ';padding:11px 10px;font-size:14.5px;' +
      'font-weight:bold;color:' + INK + '">Job total</td><td bgcolor="' + SAND + '" align="right" style="' + FONT +
      'background:' + SAND + ';padding:11px 10px;font-size:15.5px;font-weight:bold;color:' + INK +
      ';white-space:nowrap">' + esc(money(v.jobTotal)) + '</td></tr></table></td></tr>';

    if (v.unpaid) {
      /* nothing has been received: no list of payments, only what is due */
      h += '<tr><td style="' + pad + 'padding-top:14px">' + bar('AMOUNT DUE', esc(money(v.balance)), RUST) + '</td></tr>';
    } else {
    h += sec(v.payments.length > 1 ? 'PAYMENTS RECEIVED' : 'PAYMENT RECEIVED');
    h += '<tr><td style="' + pad + '"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
      'style="border-collapse:collapse">';
    v.payments.forEach(function (p) { h += row(esc(payLine(p)), esc(money(p.work))); });
    h += '</table>' + bar(v.full ? 'BALANCE DUE' : 'BALANCE DUE ON COMPLETION', esc(money(v.balance)), RUST) + '</td></tr>';
    }

    if (v.extras) {
      var p = v.last;
      h += sec('THIS PAYMENT');
      h += '<tr><td style="' + pad + '"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" ' +
        'style="border-collapse:collapse">' +
        row('Toward the job', esc(money(p.work))) +
        (p.tip > 0 ? row('Tip &mdash; thank you', esc(money(p.tip))) : '') +
        (p.fee > 0 ? row('Card processing fee', esc(money(p.fee))) : '') +
        '<tr><td style="' + FONT + 'padding:11px 0;font-size:15px;font-weight:bold;color:' + INK + '">' +
          esc(chargedLabel(p)) + '</td><td align="right" style="' + FONT + 'padding:11px 0 11px 14px;font-size:16px;' +
          'font-weight:bold;color:' + RUST + ';white-space:nowrap">' + esc(money(p.charged)) + '</td></tr>' +
        '</table></td></tr>';
    }

    /* the estimate the money was paid on: named, and one tap away */
    var eu = estUrl(v, o.base);
    if (eu) {
      var under = [estSaid(v), o.estPdf ? 'A copy is in the attached PDF, behind the invoice.' : ''].filter(Boolean);
      h += sec(estName(v).toUpperCase());
      h += '<tr><td style="' + pad + 'padding-top:12px;' + FONT + 'font-size:14.5px;line-height:1.5;color:' + INK + '">' +
        '<b>Estimate' + (v.est.number ? ' ' + esc(v.est.number) : '') + '</b>' +
        (v.jobTitle ? ' &mdash; ' + esc(v.jobTitle) : '') +
        (under.length ? '<div style="color:#5f5953;font-size:13px;margin-top:3px">' + under.map(esc).join('<br>') + '</div>' : '') +
        '</td></tr>';
    }
    function btn(href, label, solid) {
      return '<a href="' + esc(href) + '" style="' + FONT + 'display:inline-block;margin:0 5px 10px;padding:14px 22px;' +
        'border-radius:8px;font-weight:bold;text-decoration:none;font-size:15px;background:' + (solid ? RUST : '#ffffff') +
        ';color:' + (solid ? '#ffffff' : RUST) + ';border:2px solid ' + RUST + '">' + label + '</a>';
    }
    h += '<tr><td align="center" style="' + pad + 'padding-top:26px">' +
      btn(link, eu ? (v.unpaid ? 'View the invoice' : 'View the invoice &amp; receipt') : 'View or print it', true) +
      (eu ? btn(eu, v.est.signedOn ? 'View the signed estimate' : 'View the estimate', false) : '') + '</td></tr>';

    h += '<tr><td style="' + pad + 'padding-top:20px;' + FONT + 'font-size:13px;line-height:1.55;color:#5f5953">' +
      (v.full
        ? 'Please keep this for your records. Any warranty on the work runs from the date above.'
        : (v.unpaid ? 'Please keep this for your records. We will send the updated invoice when a payment is received.'
          : 'Please keep this for your records. We will send the updated invoice when the balance is paid.')) +
      ' Any question at all, reply to this email or call or text ' + esc(CO.phone) + '.</td></tr>';

    h += '<tr><td style="' + pad + 'padding-top:20px;padding-bottom:26px;' + FONT + 'color:#57534e;font-size:13px;' +
      'line-height:1.5">Respectfully,<br><b style="color:' + INK + ';font-size:15px">' + esc(CO.owner) + '</b><br>' +
      'Owner &middot; ' + esc(CO.legal) + ' (' + esc(CO.name) + ')</td></tr>';

    return h + '</table></div>';
  }

  global.IVR = { CO: CO, view: view, money: money, day: day, bullets: bullets, method: method,
                 subject: subject, text: text, emailHtml: emailHtml, said: said, payLine: payLine,
                 chargedLabel: chargedLabel, logoUrl: logoUrl, first: first,
                 estUrl: estUrl, estName: estName, estSaid: estSaid };
})(typeof window !== 'undefined' ? window : globalThis);
