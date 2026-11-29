(function () {
  'use strict';

  var view = document.getElementById('view');
  var titleEl = document.getElementById('title');
  var whoEl = document.getElementById('who');
  var state = { tab: 'today', me: null, busy: false, err: '' };

  /* ---------- small helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function money(n) {
    var v = Number(n || 0);
    return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function today() { return iso(new Date()); }
  function mondayOf(d) {
    var x = new Date(d + 'T12:00:00');
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return iso(x);
  }
  function addDays(d, n) {
    var x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return iso(x);
  }
  function pretty(d) {
    if (!d) return '';
    var x = new Date(d + 'T12:00:00');
    return x.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function tel(p) { return String(p || '').replace(/[^0-9+]/g, ''); }

  function show(html) { view.innerHTML = html; }
  function loading(what) {
    show('<div class="empty">Loading ' + esc(what || '') + '&hellip;</div>');
  }
  function failed(e) {
    var m = (e && e.message) || 'something went wrong';
    show('<div class="err">' + esc(m) + '</div>' +
         '<button class="btn" data-act="retry">Try again</button>');
  }

  /* ---------- pairing ---------- */
  function pairScreen() {
    titleEl.textContent = 'Set up this phone';
    whoEl.textContent = '';
    show(
      '<div class="card">' +
        '<div class="t">This phone is not set up yet</div>' +
        '<div class="s" style="margin-top:6px">Paste the setup code you were sent. ' +
        'It pairs this phone to you, and only your own work will show here.</div>' +
        '<label class="f"><span>Setup code</span>' +
        '<input id="k" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></label>' +
        '<div style="height:14px"></div>' +
        '<button class="btn primary" data-act="pair">Set up this phone</button>' +
      '</div>');
  }

  /* ---------- today ---------- */
  /* A man on a roof wants one answer: what is next. Not a menu of twelve
     tiles. His day runs down the page in order, and the only buttons under it
     are the three things he actually does on site. */
  function todayScreen() {
    var office = isOffice();
    titleEl.textContent = office ? 'Today' : 'My day';
    loading('your day');
    var d = today();
    var work = [API.jobs(d, d)];
    if (office) work.push(API.reviewQueue().catch(function () { return []; }));

    Promise.all(work).then(function (r) {
      var jobs = r[0] || [], review = r[1] || [];
      var html = '';

      if (office && review.length) {
        html += '<div class="hd">Booked by the crew &middot; needs you</div>';
        review.forEach(function (j) {
          html += '<div class="card"><div class="row"><div class="grow">' +
            '<div class="t ellipsis">' + esc(j.customer_name || j.title || 'New job') + '</div>' +
            '<div class="s ellipsis">' + esc(j.address || '') + '</div>' +
            '<div class="s">' + esc(pretty(j.scheduled_day)) + (j.booked_by ? ' &middot; booked by ' + esc(j.booked_by) : '') + '</div>' +
            '</div><span class="pill warn">new</span></div>' +
            '<div style="height:10px"></div>' +
            '<button class="btn quiet" data-act="reviewed" data-id="' + esc(j.id) + '">Got it</button>' +
            '</div>';
        });
      }

      html += '<div class="dayhead"><div class="dh-day">' + esc(pretty(d)) + '</div>' +
              '<div class="dh-n">' + jobs.length + (jobs.length === 1 ? ' job' : ' jobs') + '</div></div>';

      if (!jobs.length) {
        html += '<div class="empty">Nothing booked for today.</div>';
      } else {
        html += '<div class="timeline">';
        jobs.forEach(function (j) { html += timelineCard(j); });
        html += '</div>';
      }

      html += '<div class="actions">' +
        '<button class="btn primary" data-act="book">I booked a job</button>' +
        '<button class="btn" data-act="newclosing">Close a job</button>' +
        '<button class="btn quiet" data-act="inspect">Start an inspection</button>' +
        (office ? '<button class="btn quiet" data-act="alljobs">The whole board</button>' : '') +
        '</div>';
      show(html);
    }).catch(gate);
  }

  function timelineCard(j) {
    var t = String(j.window_from || '').slice(0, 5);
    var t2 = String(j.window_to || '').slice(0, 5);
    /* The office needs to see whose job it is. The technician already knows. */
    var meta = [];
    if (isOffice() && (j.who || j.tech_name)) meta.push(j.who || j.tech_name);
    if (j.source_company) meta.push(j.source_company);
    return '<div class="tl" data-job="' + esc(j.id) + '">' +
      '<div class="tl-time">' + (t ? esc(t) : '&mdash;') + (t2 ? '<i>' + esc(t2) + '</i>' : '') + '</div>' +
      '<div class="tl-body">' +
        '<div class="t ellipsis">' + esc(j.customer_name || j.title || 'Job') + '</div>' +
        (j.title && j.customer_name ? '<div class="tl-what ellipsis">' + esc(j.title) + '</div>' : '') +
        '<div class="s ellipsis">' + esc(j.address || '') + '</div>' +
        (meta.length ? '<div class="tl-meta ellipsis">' + esc(meta.join(' \u00b7 ')) + '</div>' : '') +
        (j.customer_phone
          ? '<div class="tl-act"><a class="lnk" href="tel:' + esc(tel(j.customer_phone)) + '">Call</a>' +
            '<a class="lnk" href="sms:' + esc(tel(j.customer_phone)) + '">Text</a>' +
            (j.address ? '<a class="lnk" target="_blank" rel="noopener" href="https://maps.google.com/?q=' + encodeURIComponent(j.address) + '">Map</a>' : '') +
            '</div>'
          : '') +
      '</div></div>';
  }

  /* ---------- a job the technician booked himself ---------- */
  function bookForm() {
    titleEl.textContent = 'A job I booked';
    show('<div class="card">' +
      '<div class="s">Put it in here and the office has it straight away.</div>' +
      '<label class="f"><span>Customer</span><input id="b_name" type="text"></label>' +
      '<label class="f"><span>Phone</span><input id="b_phone" type="tel" inputmode="tel"></label>' +
      '<label class="f"><span>Address</span><input id="b_addr" type="text"></label>' +
      '<label class="f"><span>What is the job</span><input id="b_title" type="text"></label>' +
      '<label class="f"><span>Day</span><input id="b_day" type="date" value="' + today() + '"></label>' +
      '<div class="btns2" style="margin-top:14px">' +
        '<label class="f" style="margin:0"><span>From</span><input id="b_from" type="time"></label>' +
        '<label class="f" style="margin:0"><span>To</span><input id="b_to" type="time"></label>' +
      '</div>' +
      '<label class="f"><span>Anything they told you</span><textarea id="b_note"></textarea></label>' +
      '<div style="height:16px"></div>' +
      '<button class="btn primary" data-act="savebook">Send it to the office</button>' +
      '<button class="btn ghost" data-act="back">Cancel</button>' +
      '</div>');
  }

  function saveBook() {
    function v(id) { var e = document.getElementById(id); return e ? e.value : ''; }
    if (!v('b_name') && !v('b_addr')) { alert('A name or an address, at least.'); return; }
    var btn = document.querySelector('[data-act="savebook"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Sending\u2026'; }
    API.saveJob({
      customer_name: v('b_name'), customer_phone: v('b_phone'), address: v('b_addr'),
      title: v('b_title'), day: v('b_day'), from: v('b_from'), to: v('b_to'),
      description: v('b_note')
    }).then(function () { state.tab = 'today'; render(); })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = 'Send it to the office'; }
        alert(e.message);
      });
  }

  /* ---------- jobs ---------- */
  function jobsScreen() {
    titleEl.textContent = 'Jobs';
    loading('your jobs');
    var from = addDays(today(), -14), to = addDays(today(), 21);
    API.jobs(from, to).then(function (jobs) {
      if (!jobs || !jobs.length) { show('<div class="empty">No jobs in this stretch.</div>'); return; }
      var byDay = {}, order = [];
      jobs.forEach(function (j) {
        var d = j.scheduled_day || 'unscheduled';
        if (!byDay[d]) { byDay[d] = []; order.push(d); }
        byDay[d].push(j);
      });
      var html = '';
      order.sort().forEach(function (d) {
        html += '<div class="hd">' + (d === 'unscheduled' ? 'No date yet' : esc(pretty(d))) + '</div>';
        byDay[d].forEach(function (j) { html += jobCard(j); });
      });
      show(html);
    }).catch(gate);
  }


  /* ---------- calls ---------- */
  var MOOD = {
    angry:    ['bad',  'angry'],
    stressed: ['bad',  'stressed'],
    worried:  ['warn', 'worried'],
    calm:     ['ok',   'calm'],
    happy:    ['ok',   'happy'],
    unclear:  ['',     'unclear']
  };

  function ago(ts) {
    if (!ts) return '';
    var m = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
    if (m < 60) return m + 'm ago';
    var h = Math.round(m / 60);
    if (h < 48) return h + 'h ago';
    return Math.round(h / 24) + 'd ago';
  }

  function callsScreen() {
    titleEl.textContent = 'Calls';
    loading('the queue');
    API.callQueue().then(function (rows) {
      if (!rows || !rows.length) {
        show('<div class="empty">Nobody waiting on a call back.</div>' +
             '<div class="card"><div class="s">Calls land here the moment they come in, ' +
             'with a read on how the customer sounded. The one who needs you most sits at the top.</div></div>');
        return;
      }
      var html = '<div class="hd">' + rows.length + ' waiting &middot; most pressing first</div>';
      rows.forEach(function (c) {
        var mood = MOOD[c.mood] || ['', c.mood || ''];
        html += '<div class="card" data-call="' + esc(c.id) + '">' +
          '<div class="row">' +
            '<div class="grow">' +
              '<div class="t ellipsis">' + esc(c.customer_name || c.from_e164 || 'Unknown') + '</div>' +
              '<div class="s ellipsis">' + esc(c.address || c.from_e164 || '') + '</div>' +
            '</div>' +
            (mood[1] ? '<span class="pill ' + mood[0] + '">' + esc(mood[1]) + '</span>' : '') +
          '</div>' +
          (c.summary ? '<div class="s" style="margin-top:8px">' + esc(c.summary) + '</div>' : '') +
          '<div class="s" style="margin-top:6px">' + esc(ago(c.started_at)) +
            (c.answered === false ? ' &middot; never answered' : '') +
            (c.intent ? ' &middot; ' + esc(c.intent) : '') + '</div>' +
          '<div style="height:12px"></div>' +
          '<div class="btns2">' +
            '<a class="btn good" href="tel:' + esc(tel(c.from_e164)) + '">Call back</a>' +
            '<button class="btn" data-act="handled" data-id="' + esc(c.id) + '">Done</button>' +
          '</div>' +
        '</div>';
      });
      show(html);
    }).catch(gate);
  }

  /* ---------- customers ---------- */
  function peopleScreen() {
    titleEl.textContent = 'Customers';
    show('<div class="card">' +
         '<label class="f"><span>Search by name, address or phone</span>' +
         '<input id="q" type="search" autocomplete="off"></label></div>' +
         '<div id="res"></div>');
    var q = document.getElementById('q');
    var t = null;
    q.addEventListener('input', function () {
      clearTimeout(t);
      var v = q.value;
      t = setTimeout(function () { runSearch(v); }, 280);
    });
    q.focus();
  }

  function runSearch(v) {
    var box = document.getElementById('res');
    if (!box) return;
    if (!v || v.trim().length < 2) { box.innerHTML = ''; return; }
    API.customerSearch(v.trim()).then(function (rows) {
      if (!box) return;
      if (!rows || !rows.length) { box.innerHTML = '<div class="empty">Nobody by that.</div>'; return; }
      box.innerHTML = rows.map(function (c) {
        return '<div class="card tap" data-cust="' + esc(c.id) + '">' +
          '<div class="t ellipsis">' + esc(c.name || '(no name)') + '</div>' +
          '<div class="s ellipsis">' + esc(c.address || '') + '</div>' +
          (c.last_seen ? '<div class="s">last job ' + esc(pretty(c.last_seen)) + '</div>' : '') +
        '</div>';
      }).join('');
    }).catch(function (e) {
      if (box) box.innerHTML = '<div class="err">' + esc(e.message) + '</div>';
    });
  }

  function customerScreen(id) {
    titleEl.textContent = 'Customer';
    loading('this customer');
    API.customerHistory(id).then(function (h) {
      var c = h.customer || {};
      var name = ((c.first_name || '') + ' ' + (c.last_name || '')).trim() || '(no name)';
      var phone = c.phone_e164 || c.phone_raw || '';
      var html = '<div class="card">' +
        '<div class="t">' + esc(name) + '</div>' +
        '<div class="s">' + esc(c.address || '') + '</div>';
      if (phone) {
        html += '<div style="height:12px"></div><div class="btns2">' +
          '<a class="btn good" href="tel:' + esc(tel(phone)) + '">Call</a>' +
          '<a class="btn" href="sms:' + esc(tel(phone)) + '">Text</a></div>';
      }
      html += '</div>';

      var cl = h.closings || [];
      html += '<div class="hd">Work history (' + cl.length + ')</div>';
      if (!cl.length) html += '<div class="empty">Nothing closed yet.</div>';
      cl.forEach(function (x) {
        html += '<div class="card"><div class="row">' +
          '<div class="grow"><div class="t">' + esc(pretty(x.day)) + '</div>' +
          '<div class="s ellipsis">' + esc(x.address || '') + '</div></div>' +
          '<div class="money">' + money(x.collected) + '</div></div></div>';
      });

      var docs = h.documents || [];
      if (docs.length) {
        html += '<div class="hd">Papers (' + docs.length + ')</div>';
        docs.forEach(function (d) {
          html += '<div class="card"><div class="row"><div class="grow">' +
            '<div class="t">' + esc(d.kind) + '</div>' +
            '<div class="s">' + esc(String(d.created_at || '').slice(0, 10)) + '</div></div>' +
            (d.signed_at ? '<span class="pill ok">signed</span>' : '<span class="pill">' + esc(d.status) + '</span>') +
            '</div></div>';
        });
      }
      html += '<div style="height:10px"></div><button class="btn ghost" data-act="back">Back</button>';
      show(html);
    }).catch(failed);
  }

  /* ---------- pay ---------- */
  function payScreen() {
    titleEl.textContent = 'Pay';
    loading('your week');
    var from = mondayOf(today()), to = addDays(from, 6);
    Promise.all([API.paySummary(null, from, to), API.payLines(null, from, to)])
      .then(function (r) {
        var s = r[0] || {}, lines = r[1] || [];
        var html = '<div class="hd">' + esc(pretty(from)) + ' &ndash; ' + esc(pretty(to)) + '</div>';
        html += '<div class="card"><div class="sum">' +
          '<div><span>Jobs</span><span>' + (s.jobs || 0) + '</span></div>' +
          '<div><span>Collected</span><span class="money">' + money(s.collected) + '</span></div>' +
          '<div><span>Commission</span><span class="money">' + money(s.commission) + '</span></div>' +
          '<div><span>Tips</span><span class="money">' + money(s.tips) + '</span></div>' +
          '<div><span>Parts you paid for</span><span class="money">' + money(s.his_parts) + '</span></div>' +
          '<div><span>Earned</span><span class="money">' + money(s.earned) + '</span></div>' +
          '<div><span>Cash you are holding</span><span class="money">-' + money(s.cash_held) + '</span></div>' +
          '<div class="total"><span>To hand you</span><span class="money">' + money(s.to_hand) + '</span></div>' +
          '</div></div>';
        html += '<div class="hd">The jobs behind it</div>';
        if (!lines.length) html += '<div class="empty">Nothing closed this week yet.</div>';
        lines.forEach(function (l) {
          html += '<div class="card"><div class="row"><div class="grow">' +
            '<div class="t ellipsis">' + esc(l.customer || '(no name)') + '</div>' +
            '<div class="s">' + esc(pretty(l.day)) + ' &middot; ' + money(l.collected) +
            ' &middot; ' + Math.round(Number(l.rate) * 100) + '%' +
            (Number(l.tip) ? ' &middot; tip ' + money(l.tip) : '') + '</div></div>' +
            '<div class="money">' + money(l.his_share) + '</div></div></div>';
        });
        html += '<div class="card"><div class="s">A job still waiting on a deposit is not here. ' +
                'It earns nothing until the whole amount is in.</div></div>';
        show(html);
      }).catch(gate);
  }

  /* ---------- closing form ---------- */
  function closingForm() {
    titleEl.textContent = 'Close a job';
    show('<div class="card">' +
      '<label class="f"><span>Customer</span><input id="c_cust" type="text"></label>' +
      '<label class="f"><span>Address</span><input id="c_addr" type="text"></label>' +
      '<label class="f"><span>Day</span><input id="c_day" type="date" value="' + today() + '"></label>' +
      '<label class="f"><span>How did it end</span><select id="c_status">' +
        '<option value="paid">Paid in full</option>' +
        '<option value="deposit">Deposit only &mdash; job still open</option>' +
        '<option value="zero">Nothing collected</option>' +
        '<option value="cancelled">Cancelled</option>' +
      '</select></label>' +
      '<label class="f"><span>Collected</span><input id="c_coll" type="number" inputmode="decimal" step="0.01"></label>' +
      '<label class="f"><span>Paid by</span><select id="c_method">' +
        '<option value="">&mdash;</option><option value="cash">Cash</option><option value="check">Check</option>' +
        '<option value="card">Card</option><option value="zelle">Zelle</option><option value="other">Other</option>' +
      '</select></label>' +
      '<div class="hd2">If they paid in two ways</div>' +
      '<div class="btns2">' +
        '<label class="f" style="margin:0"><span>Second amount</span><input id="c_amt2" type="number" inputmode="decimal" step="0.01"></label>' +
        '<label class="f" style="margin:0"><span>Paid by</span><select id="c_method2">' +
          '<option value="">&mdash;</option><option value="cash">Cash</option><option value="check">Check</option>' +
          '<option value="card">Card</option><option value="zelle">Zelle</option><option value="other">Other</option>' +
        '</select></label>' +
      '</div>' +
      '<label class="f"><span>Tip</span><input id="c_tip" type="number" inputmode="decimal" step="0.01"></label>' +
      '<label class="f"><span>Parts</span><input id="c_parts" type="number" inputmode="decimal" step="0.01"></label>' +
      '<label class="f"><span>Who paid for the parts</span><select id="c_payer">' +
        '<option value="">&mdash;</option><option value="office">The company</option>' +
        '<option value="tech">I did, out of pocket</option></select></label>' +
      '<label class="f"><span>Where the job came from</span><select id="c_src">' +
        '<option value="aio">Our own lead</option><option value="supplier">A dispatcher</option>' +
      '</select></label>' +
      '<label class="f"><span>Cash already handed to the office</span><input id="c_cashin" type="number" inputmode="decimal" step="0.01"></label>' +
      '<label class="f"><span>Note</span><textarea id="c_note"></textarea></label>' +
      '<div style="height:16px"></div>' +
      '<button class="btn primary" data-act="saveclosing">Save this closing</button>' +
      '<button class="btn ghost" data-act="back">Cancel</button>' +
      '</div>');
  }

  function saveClosing() {
    function v(id) { var e = document.getElementById(id); return e ? e.value : ''; }
    var payload = {
      customer: v('c_cust'), address: v('c_addr'), day: v('c_day'),
      status: v('c_status'), collected: v('c_coll'), job_total: v('c_coll'),
      method: v('c_method'), tip: v('c_tip'), parts_amount: v('c_parts'),
      parts_paid_by: v('c_payer'), job_source: v('c_src'), note: v('c_note'),
      amount2: v('c_amt2'), method2: v('c_method2'), cash_in: v('c_cashin')
    };
    if (!payload.customer && !payload.address) { alert('Put a name or an address on it.'); return; }
    if (payload.status === 'paid' && !Number(payload.collected)) {
      alert('A closing that says paid has to say how much.'); return;
    }
    var btn = document.querySelector('[data-act="saveclosing"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    API.saveClosing(payload).then(function () {
      state.tab = 'pay'; render();
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Save this closing'; }
      alert(e.message);
    });
  }

  /* ---------- more ---------- */
  function moreScreen() {
    titleEl.textContent = 'More';
    var m = state.me || {};
    show('<div class="card">' +
        '<div class="t">' + esc(m.name || '') + '</div>' +
        '<div class="s">' + esc(m.role || '') + ' &middot; ' + esc((m.brand && m.brand.name) || '') + '</div>' +
      '</div>' +
      '<button class="btn" data-act="theme">Switch light / dark</button>' +
      '<button class="btn ghost" data-act="unpair">Unpair this phone</button>');
  }

  /* ---------- plumbing ---------- */
  function role() { return (state.me && state.me.role) || 'tech'; }
  function isOffice() { var r = role(); return r === 'owner' || r === 'office'; }

  /* Who sees what. The crew get two tabs, because every extra one is a thing to
     get lost in. The office runs the day but money stays with the owner. */
  var TABS = {
    owner:  { today: 1, calls: 1, people: 1, pay: 1, more: 1 },
    office: { today: 1, calls: 1, people: 1, more: 1 },
    tech:   { today: 1, pay: 1 }
  };
  function allowed() { return TABS[role()] || TABS.tech; }

  function gate(e) {
    if (e && e.needsPairing) { pairScreen(); return; }
    failed(e);
  }

  function render() {
    [].forEach.call(document.querySelectorAll('nav.tabs button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === state.tab);
    });
    var ok = allowed();
    [].forEach.call(document.querySelectorAll('nav.tabs button'), function (b) {
      b.style.display = ok[b.getAttribute('data-tab')] ? '' : 'none';
    });
    if (!ok[state.tab]) state.tab = 'today';
    if (!API.hasKey()) { pairScreen(); return; }
    if (state.tab === 'today') todayScreen();
    else if (state.tab === 'calls') callsScreen();
    else if (state.tab === 'jobs') jobsScreen();
    else if (state.tab === 'people') peopleScreen();
    else if (state.tab === 'pay') payScreen();
    else moreScreen();
  }

  document.addEventListener('click', function (ev) {
    var tab = ev.target.closest && ev.target.closest('nav.tabs button');
    if (tab) { state.tab = tab.getAttribute('data-tab'); render(); return; }

    var cust = ev.target.closest && ev.target.closest('[data-cust]');
    if (cust) { customerScreen(cust.getAttribute('data-cust')); return; }

    var act = ev.target.closest && ev.target.closest('[data-act]');
    if (!act) return;
    var a = act.getAttribute('data-act');
    if (a === 'retry') render();
    else if (a === 'back') render();
    else if (a === 'alljobs') jobsScreen();
    else if (a === 'inspect') { titleEl.textContent = 'Inspection'; Inspect.picker(); }
    else if (a === 'handled') {
      var id = act.getAttribute('data-id');
      act.disabled = true; act.textContent = '\u2026';
      API.callHandle(id).then(function () { callsScreen(); })
        .catch(function (e) { act.disabled = false; act.textContent = 'Done'; alert(e.message); });
    }
    else if (a === 'book') bookForm();
    else if (a === 'savebook') saveBook();
    else if (a === 'reviewed') {
      var rid = act.getAttribute('data-id');
      act.disabled = true; act.textContent = '\u2026';
      API.jobReviewed(rid).then(function () { todayScreen(); })
        .catch(function (e) { act.disabled = false; act.textContent = 'Got it'; alert(e.message); });
    }
    else if (a === 'newclosing') closingForm();
    else if (a === 'saveclosing') saveClosing();
    else if (a === 'theme') {
      var cur = document.documentElement.getAttribute('data-theme');
      document.documentElement.setAttribute('data-theme', cur === 'dark' ? 'light' : 'dark');
      try { localStorage.setItem('aio2.theme', document.documentElement.getAttribute('data-theme')); } catch (e) {}
    }
    else if (a === 'unpair') {
      if (confirm('Unpair this phone? You will need the setup code again.')) {
        API.setDeviceKey(''); state.me = null; render();
      }
    }
    else if (a === 'pair') {
      var k = (document.getElementById('k') || {}).value || '';
      if (k.trim().length < 16) { alert('That code looks too short.'); return; }
      API.setDeviceKey(k.trim());
      boot();
    }
  });

  global_render();
  function global_render() { window.renderApp = render; }

  function boot() {
    try {
      var th = localStorage.getItem('aio2.theme');
      if (th) document.documentElement.setAttribute('data-theme', th);
    } catch (e) {}
    titleEl.textContent = (window.CONFIG && window.CONFIG.name) || 'AIO Pro';
    if (!API.hasKey()) { pairScreen(); return; }
    API.me().then(function (m) {
      state.me = m;
      whoEl.textContent = (m && m.name) || '';
      render();
    }).catch(gate);
  }

  /* Nobody should have to refresh this app by hand. It watches for a newer
     build and swaps itself over when the screen is idle. */
  var upBusy = false;
  function checkBuild() {
    if (upBusy || document.hidden) return;
    upBusy = true;
    fetch('build.txt?z=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) {
        upBusy = false;
        if (!t) return;
        var live = t.trim();
        if (!live || !window.AIO_BUILD || live === window.AIO_BUILD) return;
        /* Reload at most once per build. If the browser keeps handing us a
           cached page, a second reload would only spin. */
        var tried = '';
        try { tried = sessionStorage.getItem('aio2.reloadedFor') || ''; } catch (e) {}
        if (tried === live) return;
        try { sessionStorage.setItem('aio2.reloadedFor', live); } catch (e) {}
        location.replace(location.pathname + '?b=' + live);
      })
      .catch(function () { upBusy = false; });
  }
  setInterval(checkBuild, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkBuild(); });
  window.addEventListener('online', checkBuild);

  /* The lists used to be pulled once and never again. Come back to the app and
     it checks for itself. */
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && API.hasKey() && state.tab !== 'people') render();
  });

  boot();
})();
