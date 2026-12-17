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
  /* the day where he is standing, not the day in London */
  function iso(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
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

  function asBar() {
    return window.AS_PERSON
      ? '<div class="asbar">You are in ' + esc(state.asName || 'his') +
        '\u2019s app <button class="lnk" data-act="as-off">Stop</button></div>'
      : '';
  }

  function asBar() {
    return window.AS_PERSON
      ? '<div class="asbar">You are in ' + esc(state.asName || 'his') +
        '\u2019s app <button class="lnk" data-act="as-off">Stop</button></div>'
      : '';
  }
  function show(html) { view.innerHTML = asBar() + html; keepSave(); threadFit(); }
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
    mark('tab');
    var office = isOffice();
    /* Tomorrow is one tap away, so a day loaded the evening before can be
       looked over before it starts. */
    var tmrw = !!state.tomorrow;
    titleEl.textContent = tmrw ? 'Tomorrow' : (office ? 'Today' : 'My day');
    loading(tmrw ? 'tomorrow' : 'your day');
    var d = tmrw ? addDays(today(), 1) : today();
    /* Today's page also carries the next day that has work on it. A man who
       opens the app the evening before sees tomorrow's stops under today -
       nothing to find, nothing to tap. */
    var work = [API.jobs(d, tmrw ? d : addDays(d, 7))];
    if (office) work.push(API.reviewQueue().catch(function () { return []; }));
    if (office) work.push(API.waStatus ? API.waStatus().catch(function () { return null; }) : Promise.resolve(null));
    if (office) work.push(API.jobsOff().catch(function () { return null; }));
    var wonAt = -1;
    if (!office) { wonAt = work.length; work.push(signedMine()); }

    Promise.all(work).then(function (r) {
      var all = r[0] || [], review = r[1] || [];
      var dayOf = function (j) { return String(j.scheduled_day || d).slice(0, 10); };
      var jobs = all.filter(function (j) { return dayOf(j) === d; });
      var nd = '', next = [];
      if (!tmrw) {
        all.forEach(function (j) { var sd = dayOf(j); if (sd > d && (!nd || sd < nd)) nd = sd; });
        if (nd) next = all.filter(function (j) { return dayOf(j) === nd; });
      }
      var html = '';
      var waN = office && r[2] ? Number(r[2].pending || 0) : 0;
      var waSrv = office && r[2] && r[2].relay_pending ? 1 : 0;
      if (waN || waSrv) {
        html += '<div class="card wa-go" data-act="go-wa"><div class="row"><div class="grow">' +
          '<div class="t">WhatsApp \u00b7 ' + (waN ? waN + ' waiting for your OK' : 'a server is asking to be let in') + '</div>' +
          '<div class="s">Nothing goes out until you look.</div></div><span class="pill warn">open</span></div></div>';
      }

      /* his own customers who signed and have paid nothing yet: the job is won and waits for its deposit */
      var won = wonAt > 0 ? (r[wonAt] || []) : [];
      if (won.length && !tmrw) html += signedCard(won);

      var cbN = office && r[3] && r[3].callback ? r[3].callback.length : 0;
      if (cbN) {
        html += '<div class="card tap cb-go" data-act="go-calls"><div class="row"><div class="grow">' +
          '<div class="t">Call-backs \u00b7 ' + cbN + ' waiting for a new day</div>' +
          '<div class="s">Customers who did not know when they can. Tap to see them.</div></div>' +
          '<span class="pill warn">open</span></div></div>';
      }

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
        html += '<div class="empty' + (next.length ? ' small' : '') + '">' +
          (tmrw ? 'Nothing booked for tomorrow yet.' : 'Nothing booked for today.') + '</div>';
      } else {
        html += '<div class="swipe">';
        jobs.forEach(function (j, i) { html += swipeCard(j, i + 1, jobs.length); });
        html += '</div>';
        html += '<div class="swipehint">Swipe for the next stop &middot; tap a stop to open it</div>';
      }

      /* the next day with work on it, right under today */
      if (next.length) {
        html += '<div class="nd-tag">' + (nd === addDays(d, 1) ? 'Tomorrow' : 'Coming up') + '</div>' +
          '<div class="dayhead nd-head"><div class="dh-day">' + esc(pretty(nd)) + '</div>' +
          '<div class="dh-n">' + next.length + (next.length === 1 ? ' job' : ' jobs') + '</div></div>' +
          '<div class="swipe">';
        next.forEach(function (j, i) { html += swipeCard(j, i + 1, next.length); });
        html += '</div>' +
          '<div class="swipehint">Swipe for the next stop &middot; tap a stop to open it</div>';
      }

      /* The day screen offers only what he can actually do standing outside a
         house. Booking work into the diary and closing a job he was never
         given both belong somewhere else - a job is closed from inside the
         job. The secretary's day is the opposite: hers is the diary. */
      var sec = role() === 'office';
      html += '<div class="actions">' +
        '<button class="btn" data-act="day-flip">' + (tmrw ? 'Back to today' : "Tomorrow's schedule") + '</button>' + (sec
        ? '<button class="btn primary" data-act="book">Book a job</button>' +
          '<button class="btn" data-act="alljobs">The whole board</button>' +
          '<button class="btn" data-act="go-calls">Calls to return</button>' +
          '<button class="btn quiet" data-act="go-chase">Waiting on an answer</button>'
        : '<button class="btn primary" data-act="newwork">New job</button>' +
          '<button class="btn" data-act="pay-new">Make a payment</button>' +
          (office ? '<button class="btn quiet" data-act="alljobs">The whole board</button>' : '')
      ) + '</div>';
      show(html);
    }).catch(gate);
  }

  /* ---------- a stop, as a card he swipes through ----------
     One job fills the screen, in the order he drives them. Tapping it opens
     the job itself, where everything he can do on site is one button away. */
  function swipeCard(j, n, of) {
    remember(j);
    var t = String(j.window_from || '').slice(0, 5);
    var t2 = String(j.window_to || '').slice(0, 5);
    return '<div class="jcard" data-job="' + esc(j.id) + '">' +
      '<div class="jc-top"><span class="jc-no">Stop ' + n + ' of ' + of + '</span>' +
        '<span class="jc-time">' + (t ? esc(t) + (t2 ? '–' + esc(t2) : '') : 'No time yet') + '</span></div>' +
      '<div class="jc-name ellipsis">' + esc(j.customer_name || j.title || 'Job') + '</div>' +
      (j.title && j.customer_name ? '<div class="jc-what ellipsis">' + esc(j.title) + '</div>' : '') +
      '<div class="jc-addr">' + esc(j.address || '') + '</div>' +
      (j.source_company ? '<div class="jc-co">' + esc(j.source_company) + '</div>' : '') +
      '<div class="jc-open">Open this stop</div>' +
      '</div>';
  }

  /* ---------- one job, everything he can do on site ---------- */
  function jobOpen(id) {
    var j = SAYS[String(id)];
    if (!j) { return; }
    state.onJob = j;
    mark('job', id);
    titleEl.textContent = j.customer_name || 'Job';
    var t = String(j.window_from || '').slice(0, 5);
    var t2 = String(j.window_to || '').slice(0, 5);
    var ph = j.customer_phone ? tel(j.customer_phone) : '';
    var html = '<div class="card jobhead">' +
      '<div class="t">' + esc(j.customer_name || 'Job') + '</div>' +
      (j.title ? '<div class="jc-what">' + esc(j.title) + '</div>' : '') +
      '<div class="s">' + (t ? esc(t) + (t2 ? '–' + esc(t2) : '') : 'No time yet') + '</div>' +
      '<div class="s">' + esc(j.address || '') + '</div>' +
      (j.source_company ? '<div class="s">' + esc(j.source_company) + '</div>' : '') +
      '<div style="height:12px"></div>' +
      '<div class="btns3">' +
        (ph ? '<a class="btn good" href="tel:' + esc(ph) + '">Call</a>' : '') +
        (ph ? '<button class="btn" data-act="say" data-job="' + esc(j.id) + '">Text</button>' : '') +
        (j.address ? '<a class="btn" target="_blank" rel="noopener" href="https://maps.google.com/?q=' +
          encodeURIComponent(j.address) + '">Map</a>' : '') +
      '</div></div>';

    if (j.description) {
      html += '<div class="card"><div class="hd2">What you need to know</div>' +
        '<div class="note">' + esc(j.description) + '</div></div>';
    }

    html += '<div class="actions">' +
      '<button class="btn primary" data-act="job-ins">Start the inspection</button>' +
      '<button class="btn" data-act="job-est">Write an estimate</button>' +
      '<button class="btn" data-act="job-close">Close this job</button>' +
      '<button class="btn ghost" data-act="back">Back to the day</button>' +
      '</div>';
    show(html);
  }

  /* Everything he starts from a job already knows who it is for. */
  function jobCustomer() {
    var j = state.onJob || {};
    return { name: j.customer_name || '', address: j.address || '',
             phone: j.customer_phone || '', email: '' };
  }

  function timelineCard(j) {
    remember(j);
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
            '<a class="lnk" data-act="say" data-job="' + esc(j.id) + '">Text</a>' +
            (j.address ? '<a class="lnk" target="_blank" rel="noopener" href="https://maps.google.com/?q=' + encodeURIComponent(j.address) + '">Map</a>' : '') +
            '</div>'
          : '') +
      '</div></div>';
  }

  /* ---------- the things he says to a customer ----------
     Tapping Text used to open an empty message and leave him to type it on a
     roof. These are the eight messages he actually sends, already filled in
     with the name, the time and the address. He can still change a word
     before it goes - it opens in his own messages app, from his own number. */

  var SAYS = {};                       /* job id -> the job, so the sheet can read it */

  function remember(j) { if (j && j.id) SAYS[String(j.id)] = j; return j; }

  function firstName(n) {
    n = String(n || '').trim();
    if (!n) return 'there';
    return n.split(/\s+/)[0];
  }

  function dayWord(d) {
    if (!d) return '';
    var t = today();
    if (String(d) === t) return 'today';
    if (String(d) === addDays(t, 1)) return 'tomorrow';
    var p = String(d).split('-');
    var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return dt.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  }

  function sayList(j) {
    j = j || {};
    var who = firstName(j.customer_name);
    var addr = j.address || 'your place';
    var d = dayWord(j.scheduled_day);
    var t1 = String(j.window_from || '').slice(0, 5);
    var t2 = String(j.window_to || '').slice(0, 5);
    var when = d ? (t1 && t2 ? d + ' between ' + t1 + ' and ' + t2 : d) : '';
    var out = [];
    if (when) out.push(['Confirm the time',
      'Hi ' + who + ', this is AIO Pro Chimney. We are set for ' + when + ' at ' + addr + '. See you then.']);
    out.push(['They cancelled - confirm it',
      'Hi ' + who + ', AIO Pro Chimney here. Your appointment' + (when ? ' for ' + when : '') +
      ' is cancelled and nothing is booked on our side. Thank you for letting us know.']);
    out.push(['On my way',
      'Hi ' + who + ', AIO Pro Chimney here. I am on my way to ' + addr + ', about 20 minutes out.']);
    out.push(['Running late',
      'Hi ' + who + ', AIO Pro Chimney here. I am running about 20 minutes behind. I will be there as soon as I can.']);
    out.push(['I am outside',
      'Hi ' + who + ', AIO Pro Chimney here. I am outside at ' + addr + '.']);
    out.push(['Nobody came to the door',
      'Hi ' + who + ', AIO Pro Chimney here. I am at ' + addr + ' and could not reach you. Please give me a call.']);
    out.push(['Call me back',
      'Hi ' + who + ', AIO Pro Chimney here. Please give me a call when you get a chance.']);
    out.push(['Thanks, and a review',
      'Thank you ' + who + '. If we did a good job today, a short Google review for AIO Pro Chimney would mean a lot to us.']);
    return out;
  }

  function saySheet(id) {
    var j = SAYS[String(id)];
    if (!j || !j.customer_phone) return;
    var to = tel(j.customer_phone);
    var rows = sayList(j).map(function (r) {
      return '<a class="btn" href="sms:' + esc(to) + '?&body=' + encodeURIComponent(r[1]) + '">' + esc(r[0]) + '</a>';
    }).join('');
    var el = document.createElement('div');
    el.className = 'sheet saysheet';
    el.id = 'saysheet';
    el.innerHTML = '<div class="sheet-top">' +
        '<div class="t">Text ' + esc(j.customer_name || 'the customer') + '</div>' +
        '<div class="s">It opens in your messages. Change anything you like before you send it.</div>' +
      '</div>' +
      '<div class="say-list">' + rows +
        '<a class="btn" href="sms:' + esc(to) + '">Write my own</a>' +
        '<button class="btn ghost" data-act="say-close">Close</button>' +
      '</div>';
    document.body.appendChild(el);
  }

  function sayClose() {
    var el = document.getElementById('saysheet');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  /* ---------- a customer who is not on the list ----------
     Someone stops him in the street, a neighbour asks while he is on the
     roof. He is not booking it into the diary - he is doing the work now. */
  function newWork() {
    state.onJob = null;
    mark('newwork');
    titleEl.textContent = 'New job';
    show('<div class="card"><div class="s">For a customer who is not on your day. ' +
        'Pick what you are doing and fill in the name as you go.</div></div>' +
      '<div class="actions">' +
        '<button class="btn primary" data-act="job-ins">Start an inspection</button>' +
        '<button class="btn" data-act="job-est">Write an estimate</button>' +
        '<button class="btn" data-act="pay-new">Make an invoice</button>' +
        '<button class="btn ghost" data-act="back">Back</button>' +
      '</div>');
  }

  /* ---------- the invoice, and taking the card for it ----------
     Name, the lines of work, a total, and the card taken on this phone
     through Square. No paper, no second app. */
  var INV = null;

  function invBlank() {
    var c = jobCustomer();
    return { name: c.name, address: c.address, phone: c.phone, email: '',
             items: [{ what: '', desc: '', price: '' }], paid: 0, sent: false,
             method: '', rcptId: '', rcptShare: '',
             docId: '', number: '', share: '',
             job: (state.onJob || {}).id || null };
  }


  /* Square's cut, worked out so that what lands in his account is exactly the
     price of the work. Adding 3.3% of the job is not enough: Square takes its
     percentage of the LARGER amount too, so the figure is grossed up. On a
     $100 job that is $3.72, not $3.60, and he is not twelve cents short.
     The rate is the Square Free plan's: 3.3% + 30c on a payment link.

     Only ever added when he chooses it. A surcharge on a debit card is against
     the card network rules, and a payment link cannot tell which card is
     coming, so this is never automatic. */
  var FEE_STORE = 'aio2.fee2';     /* a new name, so a phone still holding the old 2.9% lets go of it */
  var FEE = (function () {
    var d = { on: false, pct: 3.3, flat: 0.30 };
    try { localStorage.removeItem('aio2.fee'); } catch (e) {}
    try {
      var r = JSON.parse(localStorage.getItem(FEE_STORE) || 'null');
      if (r) { d.pct = Number(r.pct) || d.pct; d.flat = Number(r.flat) || d.flat; }
    } catch (e) {}
    return d;
  })();
  function feeSave() {
    try { localStorage.setItem(FEE_STORE, JSON.stringify({ pct: FEE.pct, flat: FEE.flat })); } catch (e) {}
  }
  function feeOn(base) {
    var p = Number(FEE.pct) / 100, f = Number(FEE.flat);
    if (!(base > 0) || p <= 0 || p >= 1) return 0;
    return Math.round(((base + f) / (1 - p) - base) * 100) / 100;
  }
  function invWork() {
    var t = 0;
    (INV.items || []).forEach(function (i) { t += Number(i.price) || 0; });
    return Math.round(t * 100) / 100;
  }

  function invTotal() {
    var w = invWork();
    return Math.round((w + (FEE.on ? feeOn(w) : 0)) * 100) / 100;
  }

  function invRead() {
    var n = document.getElementById('iv_name'); if (n) INV.name = n.value;
    var a = document.getElementById('iv_addr'); if (a) INV.address = a.value;
    var p = document.getElementById('iv_phone'); if (p) INV.phone = p.value;
    var m = document.getElementById('iv_email'); if (m) INV.email = m.value;
    [].forEach.call(document.querySelectorAll('.iv_what'), function (e) {
      INV.items[Number(e.getAttribute('data-i'))].what = e.value;
    });
    [].forEach.call(document.querySelectorAll('.iv_price'), function (e) {
      INV.items[Number(e.getAttribute('data-i'))].price = e.value;
    });
    [].forEach.call(document.querySelectorAll('.iv_desc'), function (e) {
      INV.items[Number(e.getAttribute('data-i'))].desc = e.value;
    });
  }

  /* ---------- the price list, inside the payment ----------
     Every item the company has ever priced sits under the Work box and
     narrows as he types. One tap fills the line. What is not there yet he
     writes once - with the AI tidying it if he likes - and it joins the list
     for everybody the moment the customer pays. */
  var IVBUSY = [];
  function ivBusy(it) { return IVBUSY.indexOf(it) >= 0; }

  /* The same work goes by more than one name: he types "cleaning", the list
     says "sweep"; he types "fireplace mortar", the list says "Fire box mortar".
     A word finds a line when the line says it, or says what that word is also
     called on a chimney. The names that fit come before the lines that only
     mention the word in what they cover. */
  var CAT_ALSO = { sweep: ['clean'], sweeping: ['sweep', 'clean'], swept: ['sweep', 'clean'], clean: ['sweep'], cleaning: ['sweep', 'clean'],
                   firebox: ['fire box'], fireplace: ['fire box', 'firebox'], tuckpointing: ['tuck pointing'], tuckpoint: ['tuck point'],
                   inspect: ['inspection'], waterproofing: ['waterproof'], lining: ['liner'], logs: ['log'], bricks: ['brick'], brick: ['bricks'] };
  function catWordIn(hay, w) {
    if (hay.indexOf(w) >= 0) return true;
    var also = CAT_ALSO.hasOwnProperty(w) ? CAT_ALSO[w] : [];
    for (var k = 0; k < also.length; k++) if (hay.indexOf(also[k]) >= 0) return true;
    return false;
  }
  function catSearch(rows, q) {
    var words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return (rows || []).slice();
    var inName = [], inText = [];
    (rows || []).forEach(function (r) {
      var nm = String(r.name || '').toLowerCase(), all = nm + ' ' + String(r.descr || '').toLowerCase();
      if (words.every(function (w) { return catWordIn(nm, w); })) inName.push(r);
      else if (words.every(function (w) { return catWordIn(all, w); })) inText.push(r);
    });
    return inName.concat(inText);
  }
  /* a line of the list with no price on it yet shows none - never "$0.00" */
  function catPrice(p) { return Number(p) > 0 ? estMoney(p) : ''; }

  function catFind(name) {
    var n = String(name || '').trim().toLowerCase();
    if (!n || !CAT.rows) return null;
    for (var i = 0; i < CAT.rows.length; i++) {
      if (String(CAT.rows[i].name || '').trim().toLowerCase() === n) return CAT.rows[i];
    }
    return null;
  }

  /* A name that is on his price list is his own name for that work. The AI
     does not give it another one: the same work under two names becomes two
     lines on the list the next time he saves. It comes back spelled the way
     the list spells it. */
  function catName(name) {
    var on = catFind(name);
    return on ? String(on.name || '').trim() : '';
  }

  function invIsNew(it) {
    return !!(it && String(it.what || '').trim() && !it.cat && CAT.rows && !catFind(it.what));
  }

  /* The price list learns a line it has not seen. A line that is already on
     it is only counted as used: a price bent for one customer must not become
     the list price, and words written for one house must not become the
     list's. A blank on the list - no price yet, nothing about what it covers
     - is the one thing a later use may fill in. The list is read first, so a
     line is never taken for new only because the list had not loaded. */
  function catTeach(items) {
    items = (items || []).filter(function (it) { return it && String(it.name || '').trim(); });
    if (!items.length) return;
    var go = function (rows) {
      var fresh = false;
      items.forEach(function (it) {
        var n = String(it.name).trim(), low = n.toLowerCase(), known = null;
        rows.forEach(function (r) { if (!known && String(r.name || '').trim().toLowerCase() === low) known = r; });
        if (!known) fresh = true;
        API.catalogPut(n, known && String(known.descr || '').trim() ? '' : String(it.desc || ''),
                       known && Number(known.price) > 0 ? 0 : (Number(it.price) || 0)).catch(function () {});
      });
      if (fresh) CAT.rows = null;            /* a new line: the list is read again the next time it is opened */
    };
    if (CAT.rows && CAT.rows.length) go(CAT.rows);
    else API.catalog().then(function (rows) { go(rows || []); }).catch(function () {});
  }

  function catNeed() {
    if (CAT.rows || CAT.loading) return;
    CAT.loading = true; CAT.err = false;
    API.catalog().then(function (rows) {
      CAT.loading = false; CAT.rows = rows || [];
      if (INV && INV.sugFor != null) invSug(INV.sugFor);
      if (CHG && GI.sugFor != null) chgSug(GI.sugFor);
    }).catch(function () {
      CAT.loading = false; CAT.err = true;
      if (INV && INV.sugFor != null) invSug(INV.sugFor);
      if (CHG && GI.sugFor != null) chgSug(GI.sugFor);
    });
  }

  function invSug(i) {
    [].forEach.call(document.querySelectorAll('.iv_sug'), function (b) {
      if (b.id !== 'iv_sug_' + i || !INV || INV.sugFor !== i) b.innerHTML = '';
    });
    var box = document.getElementById('iv_sug_' + i);
    if (!box || !INV || INV.sugFor !== i) return;
    if (!CAT.rows) {
      box.innerHTML = '<div class="ainote' + (CAT.err ? ' bad' : '') + '">' +
        (CAT.err ? 'The price list did not load. Check the signal and tap the box again.'
                 : 'Loading the price list\u2026') + '</div>';
      catNeed();
      return;
    }
    var inp = document.querySelector('.iv_what[data-i="' + i + '"]');
    var q = String(inp ? inp.value : '').trim().toLowerCase();
    var words = q.split(/\s+/).filter(Boolean);
    var list = CAT.rows.filter(function (r) {
      var hay = (String(r.name || '') + ' ' + String(r.descr || '')).toLowerCase();
      return words.every(function (w) { return hay.indexOf(w) >= 0; });
    });
    if (q) {
      /* a match in the name beats a match in the small print */
      var inName = list.filter(function (r) { return String(r.name || '').toLowerCase().indexOf(q) >= 0; });
      list = inName.concat(list.filter(function (r) { return inName.indexOf(r) < 0; }));
    }
    INV.sugList = list;
    var h = '';
    if (list.length) {
      h += '<div style="max-height:270px;overflow-y:auto;-webkit-overflow-scrolling:touch;' +
        'border:1px solid var(--line);border-radius:12px;margin:8px 0 2px;background:var(--card)">';
      list.forEach(function (r, n) {
        h += '<button type="button" data-act="iv-sug" data-i="' + i + '" data-n="' + n + '" ' +
          'style="display:flex;width:100%;gap:12px;justify-content:space-between;align-items:center;' +
          'text-align:left;padding:12px;border:0;border-bottom:1px solid var(--line);' +
          'background:transparent;color:var(--ink);font:inherit;font-size:15px">' +
          '<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
            esc(r.name) + '</span>' +
          '<b style="white-space:nowrap">' + estMoney(r.price) + '</b></button>';
      });
      h += '</div>';
    } else {
      h += '<div class="ainote">Nothing on the price list like that yet.</div>';
    }
    if (q && !catFind(q)) {
      h += '<div class="btns2" style="margin-top:8px">' +
        '<button class="btn" data-act="iv-ai" data-i="' + i + '">Write it nicely with AI</button>' +
        '<button class="btn quiet" data-act="iv-keep" data-i="' + i + '">Add it as I wrote it</button>' +
        '</div>' +
        '<div class="ainote">A new item joins the price list when he pays.</div>';
    } else {
      h += '<button class="lnk" data-act="iv-keep" data-i="' + i + '">Hide the list</button>';
    }
    box.innerHTML = h;
  }

  function invAi(i) {
    invRead();
    var it = INV.items[i];
    if (!it || ivBusy(it)) return;
    INV.sugFor = null;
    var raw = [it.what, it.desc].filter(function (x) { return String(x || '').trim(); }).join('. ').trim();
    if (raw.length < 4) { it.aiErr = 'Write a few words about the work first.'; invScreen(); return; }
    IVBUSY.push(it); it.aiErr = '';
    invScreen();
    var known = (CAT.rows || []).slice(0, 25).map(function (r) { return r.name; }).join('; ');
    var done = function () {
      var k = IVBUSY.indexOf(it); if (k >= 0) IVBUSY.splice(k, 1);
      /* only redraw if he is still looking at this payment */
      if (INV && INV.items.indexOf(it) >= 0 && document.getElementById('iv_name')) invScreen();
    };
    API.ai('item', raw, { known: known }).then(function (r) {
      if (!r || !r.name) throw new Error('nothing came back');
      if (document.getElementById('iv_name')) invRead();   /* whatever he typed meanwhile */
      it.raw = { what: it.what || '', desc: it.desc || '' };
      it.what = r.name; it.desc = r.desc || it.desc || ''; it.cat = false;
      done();
    }).catch(function (e) {
      it.aiErr = aiWhy(e);
      done();
    });
  }

  /* Anything he wrote by hand joins the price list. A line that is already
     on the list is only counted as used: a price he bent for one customer
     must not become the list price. */
  function invLearn() {
    (INV.items || []).forEach(function (it) {
      var n = String(it.what || '').trim();
      if (!n || it.cat) return;
      it.cat = true;
      var known = catFind(n);
      API.catalogPut(n, known ? '' : (it.desc || ''), known ? 0 : (Number(it.price) || 0))
        .then(function () { if (!known) CAT.rows = null; })
        .catch(function () { it.cat = false; });
    });
  }

  function invScreen(fresh) {
    if (fresh || !INV) INV = invBlank();
    catNeed();
    mark('inv');
    titleEl.textContent = 'Payment';
    var h = '<div class="card">' +
      '<label class="f"><span>Customer</span><input id="iv_name" type="text" value="' + esc(INV.name || '') + '"></label>' +
      '<label class="f"><span>Address</span><input id="iv_addr" type="text" value="' + esc(INV.address || '') + '"></label>' +
      '<div class="btns2">' +
        '<label class="f" style="margin:0"><span>Phone</span><input id="iv_phone" type="tel" inputmode="tel" value="' + esc(INV.phone || '') + '"></label>' +
        '<label class="f" style="margin:0"><span>Email for the receipt</span><input id="iv_email" type="email" inputmode="email" value="' + esc(INV.email || '') + '"></label>' +
      '</div>' +
      '</div>';

    h += '<div class="hd">What he is paying for</div>';
    INV.items.forEach(function (it, i) {
      h += '<div class="card opt-edit"><div class="btns2">' +
        '<label class="f" style="margin:0;flex:2"><span>Work</span>' +
          '<input class="iv_what" data-i="' + i + '" type="text" autocomplete="off" ' +
            'placeholder="Type it, or pick from the list" value="' + esc(it.what || '') + '"></label>' +
        '<label class="f" style="margin:0"><span>Price</span>' +
          '<input class="iv_price" data-i="' + i + '" type="number" inputmode="decimal" step="0.01" value="' + esc(it.price === 0 || it.price ? it.price : '') + '"></label>' +
        '</div>' +
        '<div class="iv_sug" id="iv_sug_' + i + '"></div>' +
        '<textarea class="iv_desc" data-i="' + i + '" rows="2" ' +
          'placeholder="What it covers \u2014 one line each, they print as bullets.">' +
          esc(it.desc || '') + '</textarea>' +
        '<div style="display:flex;gap:18px;flex-wrap:wrap;margin:6px 0 2px">' +
          '<button class="lnk" data-act="iv-ai" data-i="' + i + '"' + (ivBusy(it) ? ' disabled' : '') + '>' +
            (ivBusy(it) ? 'Writing\u2026' : 'Write it nicely with AI') + '</button>' +
          (it.raw ? '<button class="lnk" data-act="iv-ai-undo" data-i="' + i + '">Put my words back</button>' : '') +
        '</div>' +
        (it.aiErr ? '<div class="ainote bad">' + esc(it.aiErr) + '</div>' : '') +
        (invIsNew(it) ? '<div class="ainote">New item. It joins the price list when he pays, so nobody writes it twice.</div>' : '') +
        (INV.items.length > 1 ? '<button class="lnk danger" data-act="iv-del" data-i="' + i + '">Remove</button>' : '') +
        '</div>';
    });
    h += '<div class="btns2">' +
      '<button class="btn" data-act="iv-pick">The whole price list</button>' +
      '<button class="btn quiet" data-act="iv-add">Add another line</button>' +
      '</div>';
    var work = invWork(), fee = FEE.on ? feeOn(work) : 0;
    h += '<label class="check feeline">' +
      '<input type="checkbox" data-act="iv-fee"' + (FEE.on ? ' checked' : '') + '>' +
      '<div><div style="font-weight:700">Add the card processing to the total</div>' +
      '<div class="b">' + esc(FEE.pct) + '% + ' + money(FEE.flat) +
        ' \u2014 what Square takes, so you keep the full price. ' +
        'Card only; never add it to a debit card.</div></div></label>';
    if (FEE.on && work > 0) {
      h += '<div class="esttotal quiet"><span>The work</span><b>' + money(work) + '</b></div>';
      h += '<div class="esttotal quiet"><span>Card processing</span><b>' + money(fee) + '</b></div>';
    }
    h += '<div class="esttotal"><span>Total</span><b id="iv_total">' + money(invTotal()) + '</b></div>';

    if (INV.paid) {
      h += '<div class="card paid-card">' +
        '<div class="paid-tick">\u2713</div>' +
        '<div class="paid-big">Thank you</div>' +
        '<div class="paid-sum">' + money(INV.paid) + ' paid</div>' +
        '<div class="s">' + esc(INV.name || '') + (INV.address ? ' \u00b7 ' + esc(INV.address) : '') + '</div>' +
        (INV.sent ? '<div class="paid-sent">Receipt sent</div>' : '') +
        '</div>';

      /* How he was paid goes on the receipt. Nothing chosen means cash. */
      h += '<div class="hd">How he paid</div><div class="chips">';
      PAY_WAYS.forEach(function (m) {
        h += '<button class="chip' + ((INV.method || 'Cash') === m ? ' on' : '') +
             '" data-act="iv-how" data-m="' + esc(m) + '">' + esc(m) + '</button>';
      });
      h += '</div>';

      if (INV.rcptShare) {
        var rl = rcptLink(INV.rcptShare);
        var rmsg = receiptText(rl);
        h += '<div class="card good-note"><b>' + (INV.rcptNo ? esc(INV.rcptNo) + ' \u00b7 ' : '') + 'Invoice &amp; receipt ready</b>' +
          '<div class="s">' + (INV.rcptSent
            ? 'Emailed to ' + esc(INV.email) + ' \u2014 the invoice and the receipt in one' + (INV.rcptPdf ? ', with the PDF.' : '.')
            : (INV.rcptErr
               ? 'The email did not go: ' + esc(INV.rcptErr)
               : (INV.email ? 'Sending it to ' + esc(INV.email) + '\u2026'
                            : 'No email on file \u2014 text him the link below.'))) + '</div>' +
          '<div style="margin-top:8px"><a class="lnk" target="_blank" rel="noopener" href="' +
            esc(rl) + '">Open it</a></div></div>';
        h += '<div class="actions">' +
          (INV.phone ? '<a class="btn primary" data-act="iv-sent" href="sms:' + esc(tel(INV.phone)) +
            '?&body=' + encodeURIComponent(rmsg) + '">Text it to him</a>' : '') +
          (INV.email && !INV.rcptSent
            ? '<button class="btn" data-act="iv-remail">Send the email again</button>' : '') +
          '<button class="btn" data-act="iv-close">Close the job</button>' +
          '<button class="btn ghost" data-act="back">Back</button></div>';
      } else {
        h += '<div class="actions">' +
          '<button class="btn primary" data-act="iv-receipt">Send the invoice &amp; receipt</button>' +
          '<button class="btn" data-act="iv-close">Close the job</button>' +
          '<button class="btn ghost" data-act="back">Back</button></div>';
      }

    } else {
      h += '<div class="actions">' +
        '<button class="btn primary" data-act="iv-charge">Take the card</button>' +
        '<button class="btn" data-act="iv-paid-other">He paid another way</button>' +
        '<button class="btn ghost" data-act="back">Back</button></div>';
    }
    show(h);
  }

  var PAY_WAYS = ['Card (Square)', 'Zelle', 'Cash', 'Check'];

  function rcptLink(share) {
    return location.origin + location.pathname.replace(/[^/]*$/, '') +
           'receipt.html?d=' + encodeURIComponent(share);
  }

  /* The same paper for a payment taken on the Payment screen: the lines he
     wrote are the invoice, and what came in is the receipt. Saved as a
     document, so it has a number and a link and sits on the customer's file. */
  function invPaper() {
    var who = (state.me && state.me.name) || '';
    var work = invWork(), paid = r2(INV.paid), fee = FEE.on ? feeOn(work) : 0;
    if (!(fee > 0) || fee >= paid) fee = 0;
    var lines = (INV.items || []).filter(function (i) { return i.what || Number(i.price); })
      .map(function (i) { return { title: i.what || 'Chimney work', detail: i.desc || '', price: r2(i.price) }; });
    var old = lines.slice();
    if (fee > 0) old.push({ title: 'Card processing', detail: '', price: fee });
    return {
      v: 2,
      customer: { name: INV.name, address: INV.address, phone: INV.phone, email: INV.email },
      title: '', estimate: '',
      job: { lines: lines, total: r2(paid - fee) },
      payments: [{ on: today(), label: 'Payment in full', method: INV.method || 'Cash',
                   work: r2(paid - fee), tip: 0, fee: fee, charged: paid, by: who }],
      options: old, paid: paid, method: INV.method || 'Cash', paidOn: today(), by: who
    };
  }
  function invReceipt() {
    invRead();
    if (!(INV.paid > 0)) { alert('Nothing has been paid yet.'); return; }
    var btn = document.querySelector('[data-act="iv-receipt"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Preparing\u2026'; }
    var mine = INV, pl = invPaper();
    API.saveDoc({ id: INV.rcptId || '', kind: 'receipt', title: INV.name || '', payload: pl }).then(function (r) {
      mine.rcptId = r.id; mine.rcptShare = r.share_id; mine.rcptNo = r.number || ''; mine.rcptPl = pl;
      WORK.rows = SIGNED.rows = null;
      invRcptMail(mine);
      if (INV === mine) invScreen();
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Send the invoice & receipt'; }
      alert(e.message);
    });
  }

  /* It goes out by itself. He takes the money, and the customer has the
     invoice and the receipt in her inbox before he is back in the van. */
  function invRcptMail(mine) {
    mine = mine || INV;
    var to = String(mine.email || '').trim();
    if (!mine.rcptShare || !mailOk(to)) return;
    mine.rcptErr = ''; mine.rcptSent = false;
    ivrSend(mine.rcptShare, mine.rcptPl || invPaper(), mine.rcptNo || '', to, function (ok, err, pdf) {
      mine.rcptSent = !!ok; mine.rcptPdf = !!(ok && pdf);
      if (ok && mine.rcptId) API.docSent(mine.rcptId).catch(function () {});
      mine.rcptErr = ok ? '' : (err || 'the mailer did not answer');
      /* still on this payment's screen: say how it went, keeping whatever he has typed since */
      if (INV === mine && VIEW.name === 'inv' && document.getElementById('iv_name')) { invRead(); invScreen(); }
    });
  }

  /* What the customer gets: what he paid for, what it cost, and who from.
     Short enough to read on a lock screen. */
  function receiptText(link) {
    var first = String(INV.name || '').split(' ')[0];
    return (first ? first + ', ' : '') +
      'thank you \u2014 ' + money(INV.paid) + ' received. ' +
      'Here is your invoice and receipt from AIO Pro Chimney: ' + link;
  }

  function invCharge() {
    invRead();
    var t = invTotal();
    if (!(t > 0)) { alert('Put a price on it first.'); return; }
    if (!INV.name) { alert('Whose payment is it?'); return; }
    var what = INV.items.filter(function (i) { return i.what; })
      .map(function (i) { return i.what; }).join(', ') || 'Chimney work';
    invLearn();
    var btn = document.querySelector('[data-act="iv-charge"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Asking Square…'; }
    API.squareLink(t, what, INV.job, {
      name: INV.name, phone: INV.phone, email: INV.email, address: INV.address
    }).then(function (r) {
      SQ.amount = t; SQ.link = r.url; SQ.open = true; SQ.from = 'invoice'; SQ.msg = ''; SQ.hand = false; SQ.busy = false;
      sqSheet();
      if (btn) { btn.disabled = false; btn.textContent = 'Take the card'; }
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Take the card'; }
      alert(e.message);
    });
  }

  /* ---------- a job the technician booked himself ---------- */
  function bookForm() {
    mark('book');
    /* The office and the owner book for the crew: they say whose day the job
       goes onto. A technician books his own, as he always has. */
    var boss = role() === 'owner' || role() === 'office';
    titleEl.textContent = boss ? 'Book a job' : 'A job I booked';
    show('<div class="card">' +
      '<div class="s">' + (boss ? 'It goes straight onto the day of whoever you give it to.' : 'Put it in here and the office has it straight away.') + '</div>' +
      '<label class="f"><span>Customer</span><input id="b_name" type="text"></label>' +
      '<label class="f"><span>Phone</span><input id="b_phone" type="tel" inputmode="tel"></label>' +
      '<label class="f"><span>Address</span><input id="b_addr" type="text"></label>' +
      '<label class="f"><span>What is the job</span><input id="b_title" type="text"></label>' +
      (boss ? '<label class="f"><span>Who has it</span><select id="b_who"><option value="">Me, for now &mdash; I will hand it out later</option></select></label>' : '') +
      '<label class="f"><span>Day</span><input id="b_day" type="date" value="' + today() + '"></label>' +
      '<div class="btns2" style="margin-top:14px">' +
        '<label class="f" style="margin:0"><span>From</span><input id="b_from" type="time"></label>' +
        '<label class="f" style="margin:0"><span>To</span><input id="b_to" type="time"></label>' +
      '</div>' +
      '<label class="f"><span>Anything they told you</span><textarea id="b_note"></textarea></label>' +
      '<div style="height:16px"></div>' +
      '<button class="btn primary" data-act="savebook">' + (boss ? 'Book it' : 'Send it to the office') + '</button>' +
      '<button class="btn ghost" data-act="back">Cancel</button>' +
      '</div>');
    if (boss) {
      API.crew().then(function (rows) {
        var s = document.getElementById('b_who'), me = (state.me && state.me.person_id) || '';
        if (!s) return;
        (rows || []).forEach(function (p) {
          if (!p || !p.id || p.id === me) return;
          var o = document.createElement('option');
          o.value = p.id; o.textContent = p.name || '';
          s.appendChild(o);
        });
      }).catch(function () {});
    }
    sqCheck();
  }

  function saveBook() {
    function v(id) { var e = document.getElementById(id); return e ? e.value : ''; }
    if (!v('b_name') && !v('b_addr')) { alert('A name or an address, at least.'); return; }
    var btn = document.querySelector('[data-act="savebook"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Sending\u2026'; }
    API.saveJob({
      customer_name: v('b_name'), customer_phone: v('b_phone'), address: v('b_addr'),
      title: v('b_title'), day: v('b_day'), from: v('b_from'), to: v('b_to'),
      description: v('b_note'), assigned_to: v('b_who')
    }).then(function () { API.gcalSync(); state.tab = 'today'; render(); })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = document.getElementById('b_who') ? 'Book it' : 'Send it to the office'; }
        alert(e.message);
      });
  }

  /* ---------- jobs ---------- */
  function jobsScreen() {
    titleEl.textContent = 'Jobs';
    loading('your jobs');
    var from = addDays(today(), -14), to = addDays(today(), 21);
    API.jobs(from, to).then(function (jobs) {
      if (!jobs || !jobs.length) { show(flashHtml() + '<div class="empty">No jobs in this stretch.</div>'); return; }
      var byDay = {}, order = [];
      jobs.forEach(function (j) {
        var d = j.scheduled_day || 'unscheduled';
        if (!byDay[d]) { byDay[d] = []; order.push(d); }
        byDay[d].push(j);
      });
      var t = today(), html = flashHtml();
      var days = order.sort();
      var ahead = days.filter(function (d) { return d === 'unscheduled' || d >= t; });
      var behind = days.filter(function (d) { return d !== 'unscheduled' && d < t; }).reverse();

      function block(list) {
        list.forEach(function (d) {
          html += '<div class="dayrow"><span>' +
            (d === 'unscheduled' ? 'No date yet' : esc(pretty(d))) + '</span>' +
            '<i>' + byDay[d].length + '</i></div>';
          byDay[d].forEach(function (j) { html += boardCard(j); });
        });
      }
      block(ahead);
      if (behind.length) { html += '<div class="hd">Behind us</div>'; block(behind); }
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

  /* A job that left the board: on the call-back list, or cancelled lately. */
  function offCard(j) {
    var cb = j.kind === 'callback', ph = j.customer_phone ? tel(j.customer_phone) : '';
    var was = offWas(j);
    var waited = !cb && !!j.waited;               /* cancelled while it waited on the call-back list */
    return '<div class="card offc" data-off="' + esc(j.id) + '">' +
      '<div class="row"><div class="grow">' +
        '<div class="t ellipsis">' + esc(j.customer_name || j.title || 'Job') + '</div>' +
        (j.address ? '<div class="s ellipsis">' + esc(j.address) + '</div>' : '') +
        (j.title && j.customer_name ? '<div class="tl-what ellipsis">' + esc(j.title) + '</div>' : '') +
      '</div><span class="pill ' + (cb ? 'warn">call back' : 'quiet">cancelled') + '</span></div>' +
      (waited ? '<div class="s" style="margin-top:8px">Was waiting for a new day' + (was ? ' · last booked for ' + esc(was) : '') + '</div>'
              : (was ? '<div class="s" style="margin-top:8px">Was booked for ' + esc(was) + '</div>' : '')) +
      (j.note ? '<div class="s offnote" style="margin-top:4px">' + esc(j.note) + '</div>' : '') +
      '<div class="s" style="margin-top:4px">' + esc(ago(j.at)) + (j.by ? ' · ' + esc(j.by) : '') + '</div>' +
      (cb
        ? '<div style="height:12px"></div><div class="btns2">' +
            (ph ? '<a class="btn good" href="tel:' + esc(ph) + '">Call</a>' : '<span></span>') +
            '<button class="btn" data-act="off-book" data-id="' + esc(j.id) + '">Book it again</button></div>' +
          '<div class="wfoot"><button class="lnk danger" data-act="off-cancel" data-id="' + esc(j.id) + '">He cancelled</button></div>'
        : '<div class="wfoot"><button class="lnk" data-act="off-back" data-id="' + esc(j.id) + '">' +
            (waited ? 'Put it back on the call-back list' : 'Put it back on the board') + '</button></div>') +
      '</div>';
  }

  function callsScreen() {
    titleEl.textContent = 'Calls';
    loading('the queue');
    Promise.all([API.callQueue(),
                 isOffice() ? API.jobsOff().catch(function () { return null; }) : Promise.resolve(null)])
      .then(function (r) {
      var rows = r[0] || [], off = r[1] || {};
      var cb = off.callback || [], cx = off.cancelled || [];
      OFF.rows = {};
      cb.concat(cx).forEach(function (j) { OFF.rows[String(j.id)] = j; });
      var html = flashHtml();
      if (cb.length) {
        html += '<div class="hd">Waiting for a new day &middot; ' + cb.length + '</div>';
        cb.forEach(function (j) { html += offCard(j); });
      }
      if (!rows.length) {
        html += (cb.length || cx.length)
          ? '<div class="hd">Calls</div><div class="empty small">Nobody waiting on a call back.</div>'
          : '<div class="empty">Nobody waiting on a call back.</div>' +
            '<div class="card"><div class="s">Calls land here the moment they come in, ' +
            'with a read on how the customer sounded. The one who needs you most sits at the top.</div></div>';
      } else {
        html += '<div class="hd">' + rows.length + ' waiting &middot; most pressing first</div>';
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
      }
      if (cx.length) {
        html += '<div class="hd">Cancelled lately &middot; ' + cx.length + '</div>';
        cx.forEach(function (j) { html += offCard(j); });
      }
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
  /* The weekly report. It opens on this week and walks back a week at a
     time, so last week and the one before are always there to look at.
     Every closing of the week is on it: the paid ones with what they earned,
     and under them the deposits and the jobs that brought nothing in. */
  var PAY = { off: 0 };

  function payScreen() {
    titleEl.textContent = 'Weekly report';
    loading('the week');
    var from = addDays(mondayOf(today()), -7 * PAY.off), to = addDays(from, 6);
    var who = window.AS_PERSON || null;
    var me = who || (state.me && state.me.person_id) || '';
    Promise.all([API.paySummary(who, from, to), API.payLines(who, from, to),
                 API.closings(from, to).catch(function () { return []; })])
      .then(function (r) {
        var s = r[0] || {}, lines = r[1] || [];
        var byId = {};
        (r[2] || []).forEach(function (c) { byId[c.id] = c; });
        var rest = (r[2] || []).filter(function (c) {
          return c.status !== 'paid' && (!me || c.tech_id === me);
        });
        var html = '<div class="btns2" style="margin-bottom:10px">' +
          '<button class="btn quiet" data-act="pay-week" data-d="1">&lsaquo; Week before</button>' +
          '<button class="btn quiet" data-act="pay-week" data-d="-1"' + (PAY.off <= 0 ? ' disabled' : '') +
            '>Week after &rsaquo;</button></div>';
        html += '<div class="hd">' + esc(pretty(from)) + ' &ndash; ' + esc(pretty(to)) +
          (PAY.off === 0 ? ' &middot; this week' : '') + '</div>';
        html += '<div class="card"><div class="sum">' +
          '<div><span>Jobs</span><span>' + (s.jobs || 0) + '</span></div>' +
          '<div><span>Collected</span><span class="money">' + money(s.collected) + '</span></div>' +
          '<div><span>Commission</span><span class="money">' + money(s.commission) + '</span></div>' +
          '<div><span>Tips</span><span class="money">' + money(s.tips) + '</span></div>' +
          '<div><span>Parts you paid for</span><span class="money">' + money(s.his_parts) + '</span></div>' +
          (Number(s.bonus) ? '<div><span>Review bonus</span><span class="money">' + money(s.bonus) + '</span></div>' : '') +
          '<div><span>Earned</span><span class="money">' + money(s.earned) + '</span></div>' +
          '<div><span>Cash you are holding</span><span class="money">-' + money(s.cash_held) + '</span></div>' +
          '<div class="total"><span>To hand you</span><span class="money">' + money(s.to_hand) + '</span></div>' +
          (s.paid ? '<div class="paidline"><span>Paid' + (s.paid.day ? ' &middot; ' + esc(pretty(String(s.paid.day).slice(0, 10))) : '') +
            '</span><span class="money">' + money(s.paid.amount) + '</span></div>' : '') +
          '</div></div>';
        html += '<div class="hd">The jobs behind it</div>';
        if (!lines.length) html += '<div class="empty">' + (PAY.off === 0
          ? 'Nothing closed this week yet.' : 'Nothing was closed that week.') + '</div>';
        var inPay = {};
        lines.forEach(function (l) {
          var rb = byId[l.closing_id] ? Number(byId[l.closing_id].review_bonus) || 0 : 0;
          /* a cancelled job that kept money: he earns his share of what was kept */
          var cx = !!(byId[l.closing_id] && byId[l.closing_id].status === 'cancelled');
          inPay[l.closing_id] = true;
          html += '<div class="card" data-cl="' + esc(l.closing_id) + '"><div class="row"><div class="grow">' +
            '<div class="t ellipsis">' + esc(l.customer || '(no name)') + '</div>' +
            '<div class="s">' + esc(pretty(l.day)) + ' &middot; ' +
              (cx ? 'cancelled &middot; ' + money(l.collected) + ' kept' : money(l.collected)) +
            ' &middot; ' + Math.round(Number(l.rate) * 100) + '%' +
            (Number(l.tip) ? ' &middot; tip ' + money(l.tip) : '') +
            (rb ? ' &middot; review&nbsp;' + money(rb) : '') + '</div></div>' +
            '<div class="money">' + money(l.his_share) + '</div></div></div>';
        });
        var deps = rest.filter(function (c) { return c.status === 'deposit'; });
        var kept = rest.filter(function (c) { return c.status === 'cancelled' && Number(c.collected) > 0 && !inPay[c.id]; });
        var none = rest.filter(function (c) { return c.status !== 'deposit' && kept.indexOf(c) < 0 && !inPay[c.id]; });
        if (deps.length) {
          html += '<div class="hd">Deposits taken &middot; still open</div>';
          deps.forEach(function (c) {
            html += '<div class="card"><div class="row"><div class="grow">' +
              '<div class="t ellipsis">' + esc(c.customer || '(no name)') + '</div>' +
              '<div class="s">' + esc(pretty(c.day)) + ' &middot; ' + money(c.collected) + ' of ' +
                money(c.job_total) + '</div></div>' +
              '<span class="pill warn">open</span></div></div>';
          });
        }
        if (kept.length) {
          html += '<div class="hd">Cancelled &middot; money kept</div>';
          kept.forEach(function (c) {
            html += '<div class="card"><div class="row"><div class="grow">' +
              '<div class="t ellipsis">' + esc(c.customer || '(no name)') + '</div>' +
              '<div class="s">' + esc(pretty(c.day)) + ' &middot; ' + money(c.collected) + ' kept' +
                (Number(c.job_total) > 0 ? ' of a ' + money(c.job_total) + ' job' : '') + '</div></div>' +
              '<span class="pill quiet">cancelled</span></div></div>';
          });
          html += '<div class="card"><div class="s">A cancelled job is not in the pay above. ' +
                  'What happens with the money that was kept is settled with the office.</div></div>';
        }
        if (none.length) {
          html += '<div class="hd">Nothing collected</div>';
          none.forEach(function (c) {
            html += '<div class="card"><div class="row"><div class="grow">' +
              '<div class="t ellipsis">' + esc(c.customer || '(no name)') + '</div>' +
              '<div class="s">' + esc(pretty(c.day)) + (c.address ? ' &middot; ' + esc(c.address) : '') + '</div></div>' +
              '<span class="pill quiet">' + esc(c.status === 'cancelled' ? 'cancelled'
                : (c.status === 'zero' ? 'no charge' : (c.status || ''))) + '</span></div></div>';
          });
        }
        html += '<div class="card"><div class="s">A job on a deposit waits under My Work, in Open jobs. ' +
                'It earns nothing until the whole amount is in, and it lands on the report of the week it is paid in full.</div></div>';
        if (PAY.off > 0) html += '<button class="btn ghost" data-act="pay-week" data-d="0">Back to this week</button>';
        show(html);
        payPhotos(lines.map(function (l) { return l.closing_id; }));
      }).catch(gate);
  }

  /* Which of the jobs on the report have photos: said on the line, one tap to see them. */
  function payPhotos(ids) {
    ids = (ids || []).filter(function (x) { return /^[0-9a-f-]{36}$/i.test(String(x || '')); });
    if (!ids.length) return;
    API.closingPhotoCounts(ids).then(function (m) {
      Object.keys(m || {}).forEach(function (id) {
        var card = document.querySelector('.card[data-cl="' + id + '"]'), n = Number(m[id]) || 0;
        if (!card || !(n > 0) || card.querySelector('[data-act="ph-view"]')) return;
        var d = document.createElement('div');
        d.className = 'wfoot';
        d.innerHTML = '<button class="lnk" data-act="ph-view" data-id="' + esc(id) + '">Photos &middot; ' + n + '</button>';
        card.appendChild(d);
      });
    }).catch(function () {});
  }
  function photosScreen(id) {
    mark('photos', id);
    titleEl.textContent = 'Photos';
    loading('the photos');
    API.closingPhotos(id).then(function (rows) {
      if (VIEW.name !== 'photos') return;
      var h = '';
      ['before', 'after'].forEach(function (k) {
        var L = (rows || []).filter(function (p) { return p && p.kind === k && /^data:image\//.test(String(p.data || '')); });
        if (!L.length) return;
        h += '<div class="hd">' + (k === 'before' ? 'Before' : 'After') + ' &middot; ' + L.length + '</div>';
        L.forEach(function (p) { h += '<div class="phbig"><img src="' + esc(p.data) + '" alt=""></div>'; });
      });
      var fromJob = BACK.length && BACK[BACK.length - 1].view && BACK[BACK.length - 1].view.name === 'openjob';
      show((h || '<div class="empty">No photos on this job.</div>') +
        '<div class="actions">' + (fromJob ? '<button class="btn ghost" data-act="ph-back">Back to the job</button>'
          : '<button class="btn ghost" data-act="go-pay">Back to the report</button>') + '</div>');
    }).catch(gate);
  }

  /* ---------- taking the money ----------
     One way in for every payment: a deposit on an estimate, the rest of an
     open job, or a job closed on the spot. It runs the way a card terminal
     does - what he is paying, a tip if he wants to leave one, how he pays,
     one screen to check it, then the charge. The closing is written the
     moment the money is in. What the weekly report needs is asked after the
     customer has paid, never before.

     A closing is still one of two things. Paid in full: it goes on the
     weekly report. Or a deposit: the job is open, it carries its full price
     and what is in so far, and it waits under Open jobs until the rest is
     paid - that day the same closing is finished, and only then does it earn. */

  var CHG = null;

  /* where the estimate on the screen stands, if it has been saved */
  function estStatusNow() {
    var od = state.openDoc;
    return String((estDraft && estDraft.status) ||
                  (od && estDraft && od.id === estDraft.id ? od.status : '') || '');
  }

  function payWay(m) {
    m = String(m || '').toLowerCase();
    if (/cash/.test(m)) return 'cash';
    if (/check|cheque/.test(m)) return 'check';
    if (/card|square|credit|debit/.test(m)) return 'card';
    if (/zelle/.test(m)) return 'zelle';
    return m ? 'other' : '';
  }

  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

  /* Square's cut, worked out so that what lands in the account is exactly
     the price of the work. A card tapped on the phone costs less than one
     typed into a page, so the two are kept apart. */
  var SQ_RATE = { tap: [0.026, 0.15], link: [0.033, 0.30] };
  function sqFee(base, how) {
    var r = SQ_RATE[how || 'link'];
    if (!(base > 0)) return 0;
    return r2((base + r[1]) / (1 - r[0]) - base);
  }

  var WAYS = [
    { k: 'tap',   t: 'Tap the card',            s: 'Needs the Square Point of Sale app on this phone', rate: '2.6% + 15¢', card: 'tap' },
    { k: 'here',  t: 'Card on this phone',      s: 'He types the card, or Apple Pay / Google Pay', rate: '3.3% + 30¢', card: 'link' },
    { k: 'send',  t: 'Send him a payment link', s: 'He pays from his own phone', rate: '3.3% + 30¢', card: 'link' },
    { k: 'cash',  t: 'Cash' },
    { k: 'check', t: 'Check' },
    { k: 'zelle', t: 'Zelle' },
    { k: 'other', t: 'Another way' }
  ];
  function wayOf(k) { for (var i = 0; i < WAYS.length; i++) { if (WAYS[i].k === k) return WAYS[i]; } return null; }
  function wayMethod(k) { var w = wayOf(k); return w ? (w.card ? 'card' : w.k) : ''; }
  var WAY_SAY = { tap: 'card, tapped', here: 'card', send: 'card, by link', cash: 'cash', check: 'check', zelle: 'Zelle', other: '' };
  var WAY_RCPT = { tap: 'Card (Square)', here: 'Card (Square)', send: 'Card (Square)', cash: 'Cash', check: 'Check', zelle: 'Zelle', other: '' };

  function sqPhone() {
    var ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'android';
    if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
    /* an iPad on recent iOS calls itself a Mac; the touch count tells them apart */
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) return 'ios';
    return '';
  }

  function newId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }

  function chgNew(o) {
    var fee = false;
    try { fee = localStorage.getItem('aio2.cardfee') === '1'; } catch (e) {}
    CHG = { kind: 'job', doc: null, number: '', edit: null, person: window.AS_PERSON || '',
            cust: '', addr: '', phone: '', email: '',
            total: '', before: 0, beforeWay: '', tipBefore: 0,
            mode: 'full', unit: 'pct', pct: 50, part: '',
            tip: 0, tipOther: false, askTip: false, way: '', fee: fee,
            step: 'amount', msg: '', busy: false, newId: newId(),
            det: { parts: '', payer: '', src: 'aio', cashin: '', note: '' } };
    Object.keys(o || {}).forEach(function (k) { CHG[k] = o[k]; });
    GI.sugFor = null; GI.list = []; GI.note = null; GI.undo = null;
    chgTicket();
    chgDayJobs();
    chgScope();
    return CHG;
  }

  /* Where the job came from is written on the ticket, so nobody is asked.
     If this payment is for the job he is standing on - the same address, or
     failing that the same name - the closing is tied to that ticket and
     takes its source from it. */
  function chgTicket() {
    var j = state.onJob, e = CHG.edit;
    if (e && e.job_id) { CHG.srcAuto = true; return; }      /* an open job already tied to its ticket */
    if (!j || !j.id) return;
    function n(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
    var same = (n(j.address) && n(j.address) === n(CHG.addr)) ||
               (!n(CHG.addr) && n(j.customer_name) && n(j.customer_name) === n(CHG.cust));
    if (CHG.kind === 'job' && !CHG.cust && !CHG.addr) same = false;
    if (!same) return;
    CHG.job = { id: j.id, co: j.source_company || '' };
    /* an open job keeps the source it was sold under; a new closing takes the ticket's */
    if (!e) CHG.det.src = j.source_company ? 'supplier' : 'aio';
    CHG.srcAuto = true;
    /* the closing belongs to the man whose stop it is, whoever holds the phone */
    if (!e && j.assigned_to && (role() === 'owner' || role() === 'office')) CHG.person = j.assigned_to;
    if (!CHG.what && CHG.kind === 'job') CHG.what = ticketWhat(j.title);
  }

  /* The street line of an address, said one way: "1169 Karon Drive, St.
     Charles" and "1169 karon dr" are the same door. No house number, no door. */
  var ADDR_SHORT = { street: 'st', drive: 'dr', road: 'rd', avenue: 'ave', lane: 'ln', court: 'ct', boulevard: 'blvd',
                     place: 'pl', circle: 'cir', trail: 'trl', terrace: 'ter', parkway: 'pkwy', highway: 'hwy',
                     north: 'n', south: 's', east: 'e', west: 'w' };
  function addrDoor(s) {
    var k = String(s || '').split(',')[0].toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!/^\d/.test(k)) return '';
    return k.split(' ').map(function (w) { return ADDR_SHORT[w] || w; }).join(' ');
  }
  /* The stops of today, for a closing that was not started from one. They are
     on the day screen already; this is for a page that came back straight
     into a closing. */
  function chgDayJobs() {
    var day = today();
    if (chgDayJobs.busy || Object.keys(SAYS).some(function (k) { return String((SAYS[k] || {}).scheduled_day || '').slice(0, 10) === day; })) return;
    chgDayJobs.busy = true;
    API.jobs(day, day).then(function (l) { chgDayJobs.busy = false; (l || []).forEach(remember); })
      .catch(function () { chgDayJobs.busy = false; });
  }
  /* He did not start from the stop - "New job", or a payment from the day
     screen - and wrote the customer in himself. If that door is a stop on his
     own day it is that job: the closing is tied to its ticket and takes its
     source from it, exactly as if he had opened the stop first. One stop
     only: two that fit, or another man's stop, and nothing is assumed. */
  function chgTieDay() {
    if (!CHG || CHG.job || CHG.edit) return;
    function n(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
    var door = addrDoor(CHG.addr), a = n(CHG.addr), c = n(CHG.cust);
    if (!a && !c) return;
    var who = CHG.person || (state.me && state.me.person_id) || '', day = today(), hit = [];
    Object.keys(SAYS).forEach(function (k) {
      var j = SAYS[k];
      if (!j || !j.id || String(j.scheduled_day || '').slice(0, 10) !== day || j.status === 'cancelled') return;
      if (who && j.assigned_to && j.assigned_to !== who) return;
      var same = door ? addrDoor(j.address) === door : (a ? n(j.address) === a : (!!c && n(j.customer_name) === c));
      if (same) hit.push(j);
    });
    if (hit.length !== 1) return;
    CHG.job = { id: hit[0].id, co: hit[0].source_company || '' };
    CHG.det.src = hit[0].source_company ? 'supplier' : 'aio';
    CHG.srcAuto = true;
    if (!CHG.phone && hit[0].customer_phone) CHG.phone = hit[0].customer_phone;   /* the ticket's number, for his receipt */
  }

  /* From an estimate: a deposit, or all of it. */
  function depositFrom(d) {
    chgNew({ kind: 'est', doc: d.id || null, number: d.number || '',
             cust: d.customer || '', addr: d.address || '', phone: d.phone || '', email: d.email || '',
             total: Number(d.total) > 0 ? r2(d.total) : '', mode: 'part' });
    chgShow();
  }

  /* From Open jobs: the rest came in, or another part of it. The same closing
     is finished, dated the day it was paid in full, with the deposit as the
     second way he paid. */
  function openClose(row, carry) {
    var total = Number(row.job_total) || 0, dep = Number(row.collected) || 0;
    var o = { kind: 'open', edit: row, cust: row.customer || '', addr: row.address || '',
              total: total || '', before: dep, beforeWay: payWay(row.method),
              tipBefore: Number(row.tip) || 0, mode: 'full',
              det: { parts: Number(row.parts_amount) || '', payer: row.parts_paid_by || '',
                     src: row.job_source || 'aio', cashin: Number(row.cash_in) || '', note: row.note || '' } };
    Object.keys(carry || {}).forEach(function (k) { if (carry[k] != null && carry[k] !== '') o[k] = carry[k]; });
    chgNew(o);
    chgShow();
  }

  /* The street line of an address, written one way: "5028 Baldcypress Court,
     St. Louis" and "5028 baldcypress ct, Saint Louis, MO 63128" are one house. */
  var STREET = { drive: 'dr', court: 'ct', road: 'rd', street: 'st', avenue: 'ave', lane: 'ln', place: 'pl',
                 boulevard: 'blvd', circle: 'cir', trail: 'trl', parkway: 'pkwy', terrace: 'ter', highway: 'hwy',
                 north: 'n', south: 's', east: 'e', west: 'w' };
  function streetKey(s) {
    return String(s || '').split(',')[0].toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      .split(' ').map(function (w) { return STREET[w] || w; }).join(' ');
  }
  /* The open job behind the stop he is standing on: his own, at the same
     house, taken on an earlier day. Exactly one, or none - two open jobs at
     one address is for him to choose under Open jobs, not for the app to guess. */
  function jobOpenJob(j) {
    var key = streetKey(j && j.address);
    if (!j || !/^\d+ \S/.test(key)) return Promise.resolve(null);
    var who = j.assigned_to || window.AS_PERSON || ((state.me && state.me.person_id) || '');
    var day = today();
    return API.closings().then(function (cl) {
      var hit = (cl || []).filter(function (c) {
        return c.status === 'deposit' && streetKey(c.address) === key && (!who || c.tech_id === who) &&
               String(c.day || '').slice(0, 10) < day;
      });
      return hit.length === 1 ? hit[0] : null;
    }).catch(function () { return null; });
  }

  /* ----- a closing he walked out of -----
     Before any money is taken a closing lives only on the screen. Walking out
     of it - the arrow, Cancel, another tab, the phone throwing the page away -
     used to lose it: coming back began a blank one. It is kept instead, on
     the phone, for two hours (the last six of them), and coming back to the
     same customer puts it in front of him where he left it. */
  var DRAFT_KEY = 'aio2.drafts', DRAFT_AGE = 2 * 3600 * 1000;
  function chgDrafts() {
    try {
      var l = JSON.parse(localStorage.getItem(DRAFT_KEY) || '[]') || [], now = Date.now();
      return l.filter(function (d) { return d && d.chg && d.chg.newId && d.at && now - d.at < DRAFT_AGE; });
    } catch (e) { return []; }
  }
  function chgDraftsPut(l) { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(l.slice(-6))); } catch (e) {} }
  function chgDraftDrop(id) { chgDraftsPut(chgDrafts().filter(function (d) { return d.chg.newId !== id; })); }
  function chgDraftKeep() {
    var c = CHG;
    if (!c || c.edit || c.paid || c.saved || c.saving || c.step === 'done' || c.step === 'wait' ||
        c.kind !== 'job' || !Array.isArray(c.items)) return;
    if (!c.items.some(function (i) { return i && (String(i.what || '').trim() || Number(i.price)); })) return;
    /* nothing of his own in it yet: only the line the ticket wrote for him, with no price on it */
    if (c.items.length === 1 && c.items[0].auto && !Number(c.items[0].price) && !String(c.items[0].desc || '').trim()) return;
    try {
      var copy = JSON.parse(JSON.stringify(c));
      copy.busy = false; copy.msg = ''; copy.tapAsk = false; copy.draftNote = false;
      var l = chgDrafts().filter(function (d) { return d.chg.newId !== copy.newId; });
      l.push({ at: Date.now(), chg: copy });
      chgDraftsPut(l);
    } catch (e) {}
  }
  /* The form that was just opened, if he was in the middle of that same one:
     the same stop, or the same name and address. Never another man's, never
     a paid one. A form opened blank ("New job") could be for anybody, so
     nothing is put on it: what he left on such a form is offered there. */
  function chgDraftBack() {
    var b = CHG;
    if (!b || b.edit || b.kind !== 'job') return false;
    function n(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
    var hit = null;
    chgDrafts().forEach(function (d) {
      var a = d.chg, same;
      if ((a.person || '') !== (b.person || '')) return;
      if (b.ins && !(a.ins && a.ins.id === b.ins.id)) return;      /* a payment for an inspection is that inspection's */
      if (b.job && b.job.id) same = !!(a.job && a.job.id === b.job.id);
      else if (n(b.cust) || n(b.addr)) same = !(a.job && a.job.id) && n(a.cust) === n(b.cust) && n(a.addr) === n(b.addr);
      else same = false;      /* a form opened blank is never guessed at: what he left is offered on it instead */
      if (same) hit = d;                                           /* the latest that fits */
    });
    if (!hit) return false;
    chgDraftDrop(hit.chg.newId);
    CHG = hit.chg;
    CHG.busy = false; CHG.msg = ''; CHG.draftNote = true;
    GI.sugFor = null; GI.list = []; GI.note = null; GI.undo = null;
    return true;
  }
  /* "Start over": the same customer, nothing written. */
  function chgFresh() {
    var c = CHG;
    if (!c || c.edit || c.paid || c.kind !== 'job') return;
    chgDraftDrop(c.newId);
    c.items = [chgItemBlank()]; c.disc = ''; c.total = ''; c.mode = 'full'; c.unit = 'pct'; c.pct = 50; c.part = '';
    c.tip = 0; c.tipOther = false; c.askTip = false; c.way = ''; c.msg = ''; c.draftNote = false; c.tidyPass = false;
    c.tapRef = ''; c.tapAsk = false; c.tapLeft = false; c.byHand = false;
    c.step = 'items'; c.newId = newId(); c.what = c.what0 || '';
    if (c.blank) { c.cust = ''; c.addr = ''; c.phone = ''; c.email = ''; c.job = null; c.srcAuto = false; c.det.src = 'aio'; }
    chgItemsFirst(); chgShow(); window.scrollTo(0, 0);
  }
  /* What he left unfinished on a form he had opened blank: offered on the
     next blank form, newest first, never put there by itself. */
  function chgDraftOffers() {
    var b = CHG;
    if (!b || !b.blank || b.edit || b.kind !== 'job' || b.draftNote) return [];
    return chgDrafts().filter(function (d) {
      return d.chg.blank && (d.chg.person || '') === (b.person || '') && d.chg.newId !== b.newId;
    }).reverse().slice(0, 3);
  }
  function chgDraftOfferHtml() {
    var l = chgDraftOffers();
    if (!l.length) return '';
    function ago(at) { var m = Math.max(1, Math.round((Date.now() - at) / 60000)); return m < 60 ? m + ' min ago' : 'over an hour ago'; }
    return '<div class="card draftpick" id="g_drafts"><div class="s">Left unfinished — tap to pick it up:</div>' + l.map(function (d) {
      var c = d.chg, sum = r2((c.items || []).reduce(function (t, i) { return t + chgItLine(i); }, 0));
      return '<button class="btn quiet" data-act="chg-draft" data-id="' + esc(c.newId) + '">' +
        esc(c.cust || c.addr || chgItTitle((c.items || [])[0])) + (sum > 0 ? ' · ' + money(sum) : '') + ' · ' + ago(d.at) + '</button>';
    }).join('') + '</div>';
  }
  function chgDraftPick(id) {
    var hit = null;
    chgDrafts().forEach(function (d) { if (d.chg.newId === id) hit = d; });
    if (!hit) { chgShow(); return; }
    chgDraftDrop(id);
    CHG = hit.chg;
    CHG.busy = false; CHG.msg = ''; CHG.draftNote = true;
    GI.sugFor = null; GI.list = []; GI.note = null; GI.undo = null;
    chgShow(); window.scrollTo(0, 0);
  }
  /* The arrow in the corner, inside a closing: one step back, the same as
     "Back" under the screen. It leaves the closing only from its first step. */
  function chgStepBack() {
    if (!CHG || VIEW.name !== 'charge') return false;
    if (CHG.step === 'done' || CHG.step === 'wait' || CHG.busy || CHG.saving) return false;
    if (chgSeq().indexOf(CHG.step) <= 0) return false;
    chgBack();
    return true;
  }

  /* A job closed on the spot, with no paper behind it. */
  function closingForm(o) {
    o = o || {};
    chgNew({ kind: 'job', cust: o.cust || '', addr: o.addr || '', phone: o.phone || '', email: o.email || '',
             items: [chgItemBlank()], step: 'items', bareOk: true, blank: !o.cust && !o.addr });
    CHG.what0 = CHG.what || '';
    chgItemsFirst();
    chgDraftBack();
    chgShow();
  }

  /* The money is already in - an invoice paid a minute ago. Only the closing
     is left to write. */
  function closePaid(o) {
    chgNew({ kind: 'job', cust: o.cust || '', addr: o.addr || '', phone: o.phone || '', email: o.email || '',
             total: r2(o.amount), mode: 'full', way: o.way || 'other' });
    CHG.det.note = o.note || '';
    CHG.noRcpt = true;
    CHG.paid = { amount: r2(o.amount), base: r2(o.amount), tip: 0, fee: 0, way: CHG.way, at: Date.now() };
    CHG.step = 'done';
    chgSave();
    chgShow();
  }

  /* ----- the sums ----- */
  function chgDue() {            /* what is still owed on the job before this payment */
    var t = Number(CHG.total) || 0, b = Number(CHG.before) || 0;
    return t > b ? r2(t - b) : 0;
  }
  function chgBase() {           /* the work being paid for now, before tip and fee */
    if (CHG.mode === 'full') return chgDue();
    if (CHG.mode !== 'part') return 0;
    if (CHG.unit === 'pct') return r2((Number(CHG.total) || 0) * (Number(CHG.pct) || 0) / 100);
    return r2(CHG.part);
  }
  function chgTip() { return (CHG.mode === 'full' || CHG.mode === 'part') ? Math.max(0, r2(CHG.tip)) : 0; }
  function chgFee() {
    var w = wayOf(CHG.way);
    if (!w || !w.card || !CHG.fee) return 0;
    return sqFee(r2(chgBase() + chgTip()), w.card);
  }
  function chgCharge() { return r2(chgBase() + chgTip() + chgFee()); }
  function chgLeft() { var l = r2(chgDue() - chgBase()); return l > 0 ? l : 0; }

  function chgSeq() {
    if (!(chgBase() > 0) && CHG.mode === 'full' && Number(CHG.before) > 0) return ['amount', 'review'];
    var q = chgItemized() ? ['items', 'amount'] : ['amount'];
    if (CHG.mode === 'full' || chgTip() > 0 || CHG.step === 'tip') q.push('tip');
    q.push('pay', 'review');
    return q;
  }

  /* what the line is called - on the review, on Square's page and on the receipt */
  function chgItemName() {
    var before = Number(CHG.before) > 0, est = CHG.number ? 'estimate ' + CHG.number : '';
    if (CHG.mode === 'part') return (before ? 'Part payment' : 'Deposit') + (est ? ' — ' + est : '');
    if (before) return 'Balance' + (est ? ' — ' + est : '');
    return est ? 'Estimate ' + CHG.number : ((chgItemized() && chgItemsName()) || 'Chimney work');
  }
  function chgLabel() {
    var before = Number(CHG.before) > 0;
    if (CHG.mode === 'part') {
      return (before ? 'Part payment' : 'Deposit') +
        (CHG.unit === 'pct' && CHG.pct ? ' · ' + CHG.pct + '% of ' + money(CHG.total) : '');
    }
    return before ? 'Balance' : (CHG.number ? 'Estimate ' + CHG.number : 'The work');
  }
  function chgLines() {
    var L = [[chgLabel(), chgBase()]], t = chgTip(), f = chgFee();
    if (t > 0) L.push(['Tip', t]);
    if (f > 0) L.push(['Card processing fee', f]);
    return L;
  }

  /* ----- what he is paying for -----
     A payment with no estimate behind it begins with the items: each line is
     one piece of work, picked from the price list or written in, with its
     price. They become the lines of his invoice, and their sum is the job.
     Then the amount, the tip, how he pays with the card fee, and one screen
     to check it - always in that order. */
  var GI = { sugFor: null, list: [], busy: [], note: null, undo: null };

  function chgItemBlank() { return { what: '', desc: '', price: '' }; }
  function chgItemized() { return !!(CHG && CHG.kind === 'job' && Array.isArray(CHG.items)); }
  function chgItemsLive(C) {
    return (((C || CHG) || {}).items || []).filter(function (i) {
      return i && (String(i.what || '').trim() || Number(i.price));
    });
  }
  /* How many of it. A line is one piece of work unless he says more: five
     chimney sweeps in one house are one line, five times its price. The
     price on the line is always the price for one. */
  function chgItQty(i) {
    var q = Math.floor(Number(i && i.qty));
    return q > 1 ? Math.min(q, 99) : 1;
  }
  function chgItLine(i) { return r2(chgItQty(i) * (Number(i && i.price) || 0)); }
  /* the line as it is read back to him and printed: "Chimney sweep × 5" */
  function chgItTitle(i) {
    var q = chgItQty(i);
    return (String((i && i.what) || '').trim() || 'Chimney work') + (q > 1 ? ' × ' + q : '');
  }
  /* what more than one comes to, said under the stepper: "5 × $289.00 = $1,445.00" */
  function chgItQtySum(i) {
    var q = chgItQty(i), p = Number(i && i.price) || 0;
    return (q > 1 && p > 0) ? q + ' × ' + money(p) + ' = ' + money(chgItLine(i)) : '';
  }
  function chgItemsSum() {
    return r2(((CHG || {}).items || []).reduce(function (s, i) { return s + chgItLine(i); }, 0));
  }
  /* A discount on the job: an amount taken off what the lines add up to -
     never more than the lines. The lines keep their own prices, so the price
     list learns the real ones and the invoice shows what was taken off. */
  function chgDiscOf(C) {
    C = C || CHG;
    if (!C || C.kind !== 'job' || !Array.isArray(C.items)) return 0;
    var d = r2(C.disc), s = r2(C.items.reduce(function (t, i) { return t + chgItLine(i); }, 0));
    return d > 0 ? Math.min(d, s) : 0;
  }
  function chgItemsNet() { return r2(chgItemsSum() - chgDiscOf()); }
  /* how the total is made up, said under it: "$479.00 less a $50.00 discount" */
  function chgDiscSay() {
    var d = chgDiscOf();
    return d > 0 ? money(chgItemsSum()) + ' less a ' + money(d) + ' discount' : '';
  }
  /* the job is worth what its lines add up to, less the discount */
  function chgItemsSync() {
    if (!chgItemized()) return;
    var t = chgItemsNet();
    CHG.total = t > 0 ? t : '';
  }
  /* what the lines are called in one breath - on Square's page and on a short note */
  function chgItemsName() {
    var n = chgItemsLive().filter(function (i) { return String(i.what || '').trim(); }).map(function (i) { return chgItTitle(i); });
    if (!n.length) return '';
    var s = n[0] + (n.length > 1 ? ' + ' + (n.length - 1) + ' more' : '');
    return s.length > 90 ? s.slice(0, 89) + '…' : s;
  }
  function chgItemsRead() {
    if (!CHG || !Array.isArray(CHG.items)) return;
    function each(cls, fn) {
      [].forEach.call(document.querySelectorAll('.' + cls), function (e) {
        var it = CHG.items[Number(e.getAttribute('data-i'))];
        if (it) fn(it, e.value);
      });
    }
    each('gi_what', function (it, v) { it.what = v; });
    each('gi_price', function (it, v) { it.price = v; });
    each('gi_qty', function (it, v) { it.qty = v; });
    each('gi_desc', function (it, v) { it.desc = v; });
  }
  function chgIsNew(it) {
    return !!(it && !it.auto && String(it.what || '').trim() && !it.cat && CAT.rows && !catFind(it.what));
  }
  function chgCheckItems() {
    if (!CHG.cust && !CHG.addr) return 'Put a name or an address on it.';
    var live = chgItemsLive();
    if (!live.length) return 'Put in what he is paying for, and the price.';
    for (var i = 0; i < live.length; i++) {
      if (!String(live[i].what || '').trim()) return 'Say what the ' + money(chgItLine(live[i])) + ' is for.';
    }
    if (!(chgItemsSum() > 0)) return 'Put the price in.';
    if (r2(CHG.disc) < 0) return 'A discount is an amount taken off the total. Put it in without a minus.';
    if (r2(CHG.disc) > chgItemsSum()) return 'The discount is more than the job comes to.';
    if (r2(CHG.disc) > 0 && !(chgItemsNet() > 0)) return 'The discount takes the whole price. Put in a smaller one.';
    return '';
  }

  /* The price list, under the box he is typing in. It narrows as he types;
     one tap fills the line. */
  function chgSug(i) {
    [].forEach.call(document.querySelectorAll('.gi_sug'), function (b) {
      if (b.id !== 'g_isug' + i || GI.sugFor !== i) b.innerHTML = '';
    });
    var box = document.getElementById('g_isug' + i);
    if (!box || !CHG || GI.sugFor !== i) return;
    if (!CAT.rows) {
      box.innerHTML = '<div class="ainote' + (CAT.err ? ' bad' : '') + '">' +
        (CAT.err ? 'The price list did not load. Check the signal and tap the box again.'
                 : 'Loading the price list…') + '</div>';
      catNeed();
      return;
    }
    var inp = document.querySelector('.gi_what[data-i="' + i + '"]');
    var q = String(inp ? inp.value : '').trim().toLowerCase();
    var list = catSearch(CAT.rows, q);
    GI.list = list;
    var h = '';
    if (list.length) {
      h += '<div style="max-height:270px;overflow-y:auto;-webkit-overflow-scrolling:touch;' +
        'border:1px solid var(--line);border-radius:12px;margin:8px 0 2px;background:var(--card)">';
      list.forEach(function (r, n) {
        h += '<button type="button" data-act="chg-it-sug" data-i="' + i + '" data-n="' + n + '" ' +
          'style="display:flex;width:100%;gap:12px;justify-content:space-between;align-items:center;' +
          'text-align:left;padding:11px 12px;border:0;border-bottom:1px solid var(--line);' +
          'background:transparent;color:var(--ink);font:inherit;font-size:15px">' +
          '<span style="min-width:0;flex:1"><span class="gi_sn">' + esc(r.name) + '</span>' +
            (String(r.descr || '').trim() ? '<span class="gi_sd">' + esc(String(r.descr).trim().split('\n')[0]) + '</span>' : '') +
          '</span>' +
          '<b style="white-space:nowrap">' + catPrice(r.price) + '</b></button>';
      });
      h += '</div>';
    } else {
      h += '<div class="ainote">Nothing on the price list like that yet.</div>';
    }
    if (q && !catFind(q)) {
      h += '<div class="btns2" style="margin-top:8px">' +
        '<button class="btn" data-act="chg-it-ai" data-i="' + i + '">Write it nicely with AI</button>' +
        '<button class="btn quiet" data-act="chg-it-keep" data-i="' + i + '">Add it as I wrote it</button>' +
        '</div>' +
        (role() === 'owner' ? '<div class="ainote">A new item joins the price list when he pays.</div>' : '');
    } else {
      h += '<button class="lnk" data-act="chg-it-keep" data-i="' + i + '">Hide the list</button>';
    }
    box.innerHTML = h;
  }

  function chgItemAi(i) {
    chgRead();
    var it = CHG.items[i], mine = CHG;
    if (!it || GI.busy.indexOf(it) >= 0) return;
    GI.sugFor = null;
    var raw = [it.what, it.desc].filter(function (x) { return String(x || '').trim(); }).join('. ').trim();
    if (raw.length < 4) { it.aiErr = 'Write a few words about the work first.'; chgShow(); return; }
    GI.busy.push(it); it.aiErr = '';
    chgShow();
    var known = (CAT.rows || []).slice(0, 25).map(function (r) { return r.name; }).join('; ');
    var here = function () {
      return CHG === mine && mine.step === 'items' && VIEW.name === 'charge' &&
             mine.items.indexOf(it) >= 0 && !!document.getElementById('g_itotal');
    };
    var done = function () {
      var k = GI.busy.indexOf(it); if (k >= 0) GI.busy.splice(k, 1);
      if (here()) chgShow();              /* only redraw if he is still looking at these items */
    };
    API.ai('item', raw, { known: known }).then(function (r) {
      if (!r || !r.name) throw new Error('nothing came back');
      if (here()) chgRead();              /* whatever he typed meanwhile */
      it.raw = { what: it.what || '', desc: it.desc || '' };
      it.what = r.name; it.desc = r.desc || it.desc || '';
      it.cat = false; it.auto = false; it.ok = true;
      done();
    }).catch(function (e) {
      it.aiErr = aiWhy(e);
      done();
    });
  }

  /* ----- the lines of the invoice, put in order by the AI -----
     A line picked from the price list is already written the house way. A
     line he wrote by hand goes through the AI once, before he moves on: its
     name and what it covers, never its price. He sees what changed, and one
     tap puts his own words back. */
  function chgItemsRaw() {
    return chgItemsLive().filter(function (i) {
      return !i.ok && (String(i.what || '').trim() || String(i.desc || '').trim());
    });
  }
  function chgItemsApply(raw, r) {
    if (!Array.isArray(r) || r.length !== raw.length) return null;
    var known = tidyKnown(JSON.stringify(raw.map(function (i) { return [i.what, i.desc]; })));
    var count = { kept: 0 }, n = 0, undo = [];
    raw.forEach(function (it, k) {
      var ri = r[k] || {}, was = { it: it, what: String(it.what || ''), desc: String(it.desc || '') }, hit = false, t;
      if (was.what.trim()) {
        t = catName(was.what) || tidyTakeName(ri.name, was.what, known, count);
        if (t !== was.what) { it.what = t; hit = true; }
      }
      if (was.desc.trim()) {              /* what he wrote is tidied; nothing is written for him on an invoice */
        t = tidyTake(ri.desc, was.desc, tidySteps, 0, known, count);
        if (t !== was.desc) { it.desc = t; hit = true; }
      }
      if (hit) { n++; undo.push(was); }
    });
    return { n: n, kept: count.kept, undo: undo };
  }
  function chgItemsTidy() {
    var mine = CHG, raw = chgItemsRaw();
    var words = { items: raw.map(function (i) { return { name: String(i.what || ''), desc: String(i.desc || '') }; }) };
    var still = function () { return CHG === mine && mine.step === 'items' && VIEW.name === 'charge'; };
    tidyAsk('invoice', words, 'the lines of the invoice', 'Skip it',
            function () { if (still()) { mine.tidyPass = true; chgNext(); } },
            function (err, r) {
      if (!still()) return;
      var res = err ? null : chgItemsApply(raw, r && r.items);
      if (!res) {
        mine.tidyPass = true;
        GI.note = { bad: true, text: 'The AI could not tidy the wording: ' + (err ? aiWhy(err) : 'its answer did not fit these lines.'),
                    more: 'Press Continue to go on with it as it is.' };
        chgShow(); window.scrollTo(0, 0);
        return;
      }
      raw.forEach(function (i) { i.ok = true; });
      if (!res.n) { chgNext(); return; }
      GI.undo = res.undo;
      GI.note = { done: true, changed: [res.n === 1 ? '1 line' : res.n + ' lines'], kept: res.kept };
      chgItemsSync(); chgShow(); window.scrollTo(0, 0);
    });
  }
  function chgItemsUndo() {
    (GI.undo || []).forEach(function (u) {
      if (CHG && CHG.items && CHG.items.indexOf(u.it) >= 0) { u.it.what = u.what; u.it.desc = u.desc; u.it.ok = true; }
    });
    GI.undo = null;
    GI.note = { text: 'Your own words are back.' };
    chgShow(); window.scrollTo(0, 0);
  }

  /* Anything he wrote by hand joins the price list the moment the customer
     pays. A line that is already on the list is only counted as used: a price
     he bent for one customer must not become the list price. A line the app
     filled in for him, and he never touched, is not taught to the list. */
  function chgLearn() {
    if (!CHG || !Array.isArray(CHG.items)) return;
    CHG.items.forEach(function (it) {
      var n = String((it && it.what) || '').trim();
      if (!n || it.cat) return;
      var known = catFind(n);
      if (it.auto && !known) return;
      it.cat = true;
      API.catalogPut(n, known ? '' : (it.desc || ''), known ? 0 : (Number(it.price) || 0))
        .then(function () { if (!known) CAT.rows = null; })
        .catch(function () { it.cat = false; });
    });
  }

  function chgItemCard(it, i) {
    var busy = GI.busy.indexOf(it) >= 0;
    return '<div class="card opt-edit"><div class="gi_row">' +
      '<label class="f" style="margin:0"><span>Work</span>' +
        '<input class="gi_what" id="g_iw' + i + '" data-i="' + i + '" type="text" autocomplete="off" ' +
          'placeholder="Type it, or pick from the list" value="' + esc(it.what || '') + '"></label>' +
      '<label class="f" style="margin:0"><span id="g_ipl' + i + '">' + (chgItQty(it) > 1 ? 'Price for one' : 'Price') + '</span>' +
        '<input class="gi_price" id="g_ip' + i + '" data-i="' + i + '" type="number" inputmode="decimal" step="0.01" ' +
          'placeholder="0.00" value="' + esc(it.price === 0 || it.price ? it.price : '') + '"></label>' +
      '</div>' +
      '<div class="gi_sug" id="g_isug' + i + '"></div>' +
      /* how many of it: one, unless he says more */
      '<div class="gi_qrow"><span class="gi_ql">How many</span>' +
        '<button type="button" class="gi_qb" data-act="chg-it-qty" data-i="' + i + '" data-d="-1" aria-label="One less">&minus;</button>' +
        '<input class="gi_qty" id="g_iq' + i + '" data-i="' + i + '" type="number" inputmode="numeric" min="1" max="99" step="1" ' +
          'aria-label="How many" value="' + chgItQty(it) + '">' +
        '<button type="button" class="gi_qb" data-act="chg-it-qty" data-i="' + i + '" data-d="1" aria-label="One more">+</button></div>' +
      '<div class="gi_qsum" id="g_il' + i + '">' + chgItQtySum(it) + '</div>' +
      '<textarea class="gi_desc" id="g_id' + i + '" data-i="' + i + '" rows="2" ' +
        'placeholder="What it covers — one line each, they print as bullets.">' +
        esc(it.desc || '') + '</textarea>' +
      '<div style="display:flex;gap:18px;flex-wrap:wrap;margin:6px 0 2px">' +
        '<button class="lnk" data-act="chg-it-ai" data-i="' + i + '"' + (busy ? ' disabled' : '') + '>' +
          (busy ? 'Writing…' : 'Write it nicely with AI') + '</button>' +
        (it.raw ? '<button class="lnk" data-act="chg-it-undo" data-i="' + i + '">Put my words back</button>' : '') +
        (CHG.items.length > 1 ? '<button class="lnk danger" data-act="chg-it-del" data-i="' + i + '">Remove</button>' : '') +
      '</div>' +
      (it.aiErr ? '<div class="ainote bad">' + esc(it.aiErr) + '</div>' : '') +
      (chgIsNew(it) && role() === 'owner' ? '<div class="ainote">New item. It joins the price list when he pays, so nobody writes it twice.</div>' : '') +
      '</div>';
  }

  function chgItemsScreen() {
    catNeed();
    if (!CHG.items.length) CHG.items.push(chgItemBlank());
    var note = GI.note;
    GI.note = null;
    var h = chgTop() + chgDraftOfferHtml() + tidyNoteHtml(note, 'chg-it-back', 'Read it through, then press Continue.') +
      '<div class="card">' +
        '<label class="f" style="margin-top:0"><span>Customer</span><input id="g_cust" type="text" value="' + esc(CHG.cust) + '"></label>' +
        '<label class="f"><span>Address</span><input id="g_addr" type="text" value="' + esc(CHG.addr) + '"></label>' +
      '</div>' +
      '<div class="hd">What he is paying for</div>';
    CHG.items.forEach(function (it, i) { h += chgItemCard(it, i); });
    h += '<button class="btn additem" data-act="chg-it-add">+ Add another item</button>' +
        '<button class="btn quiet" data-act="chg-it-list">Pick from the whole price list</button>' +
      '<div class="card gi_disc"><label class="f" style="margin:0"><span>Discount &middot; an amount off the total</span>' +
        '<input id="g_disc" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0.00" value="' +
        esc(Number(CHG.disc) > 0 ? CHG.disc : '') + '"></label></div>' +
      '<div class="esttotal"><span>Total</span><b id="g_itotal">' + money(chgItemsNet()) + '</b></div>' +
      '<div class="gi_dsum" id="g_dsum">' + chgDiscSay() + '</div>' +
      chgMsg() +
      '<div class="actions"><button class="btn primary" data-act="chg-next">Continue</button>' +
      '<button class="btn ghost" data-act="back">Cancel</button></div>';
    if (CHG.bareOk) {
      h += '<div class="chg-bare"><span>Nothing to take on this job?</span>' +
        '<button class="lnk" data-act="chg-bare" data-m="zero">Nothing was collected</button>' +
        '<button class="lnk" data-act="chg-bare" data-m="cancelled">The job was cancelled</button></div>';
    }
    show(h);
  }

  /* every tap on the items screen */
  function chgItemsAct(a, act) {
    if (!chgItemized()) return;
    if (a === 'chg-it-back') { chgItemsUndo(); return; }
    var i = Number(act.getAttribute('data-i'));
    chgRead(); CHG.msg = '';
    if (a === 'chg-it-add') { GI.sugFor = null; CHG.items.push(chgItemBlank()); chgShow(); }
    else if (a === 'chg-it-del') {
      GI.sugFor = null;
      CHG.items.splice(i, 1);
      if (!CHG.items.length) CHG.items.push(chgItemBlank());
      chgItemsSync(); chgShow();
    }
    else if (a === 'chg-it-list') { GI.sugFor = null; pickSheet(0, 'chg'); }
    else if (a === 'chg-it-sug') {
      var r = (GI.list || [])[Number(act.getAttribute('data-n'))];
      if (r && CHG.items[i]) {
        CHG.items[i] = { what: r.name, desc: r.descr || '', price: Number(r.price) > 0 ? r.price : '',
                         qty: chgItQty(CHG.items[i]), cat: true, ok: true };
        API.catalogPut(r.name, '', 0).catch(function () {});   /* counts the use, changes nothing */
      }
      GI.sugFor = null; chgItemsSync(); chgShow();
      var pz = document.getElementById('g_ip' + i);
      if (pz && !pz.value) pz.focus();
    }
    else if (a === 'chg-it-keep') {
      GI.sugFor = null; chgShow();
      var pe = document.getElementById('g_ip' + i);
      if (pe && !pe.value) pe.focus();
    }
    else if (a === 'chg-it-ai') chgItemAi(i);
    else if (a === 'chg-it-qty') {
      /* the figures follow on the spot; the screen is not drawn again, so nothing jumps under his thumb */
      var qi = CHG.items[i];
      if (qi) {
        qi.qty = chgItQty({ qty: chgItQty(qi) + (Number(act.getAttribute('data-d')) || 0) });
        var qe = document.getElementById('g_iq' + i);
        if (qe) qe.value = qi.qty;
        chgLive();
      }
    }
    else if (a === 'chg-it-undo') {
      var it = CHG.items[i];
      if (it && it.raw) { it.what = it.raw.what; it.desc = it.raw.desc; it.raw = null; it.ok = true; }
      chgShow();
    }
    else if (a === 'chg-bare') {
      if (!CHG.cust && !CHG.addr) { CHG.msg = 'Put a name or an address on it.'; chgShow(); return; }
      GI.sugFor = null;
      CHG.mode = act.getAttribute('data-m') === 'cancelled' ? 'cancelled' : 'zero';
      CHG.step = 'amount'; chgShow(); window.scrollTo(0, 0);
    }
  }

  /* The list opens under the Work box he is in, and closes when he moves on. */
  document.addEventListener('focusin', function (ev) {
    var el = ev.target;
    if (!CHG || !el || !el.closest || CHG.step !== 'items' || !chgItemized()) return;
    if (/\bgi_what\b/.test(el.className || '')) {
      GI.sugFor = Number(el.getAttribute('data-i'));
      chgSug(GI.sugFor);
    } else if (GI.sugFor != null && !el.closest('.gi_sug')) {
      GI.sugFor = null;
      chgSug(-1);
    }
  });
  /* A line he types into is his own writing again: it is not a price-list
     line any more, and it has not been through the AI. */
  document.addEventListener('input', function (ev) {
    var el = ev.target, cls = String((el && el.className) || '');
    if (!CHG || !el || !/\bgi_(what|desc)\b/.test(cls) || !chgItemized()) return;
    var i = Number(el.getAttribute('data-i')), name = /\bgi_what\b/.test(cls);
    chgItemsRead();
    var it = CHG.items[i];
    if (it) { it.ok = false; if (name) { it.cat = false; it.auto = false; } }
    if (name) { GI.sugFor = i; chgSug(i); }
  });

  /* The number he leaves in the "How many" box is the number that counts: a
     whole one, from 1 to 99. An empty box is one. */
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!CHG || !el || !/\bgi_qty\b/.test(String(el.className || '')) || !chgItemized()) return;
    var it = CHG.items[Number(el.getAttribute('data-i'))];
    if (!it) return;
    it.qty = chgItQty({ qty: el.value });
    el.value = it.qty;
    chgLive();
  });

  /* Money for work with no estimate behind it - a visit he has just
     inspected, or a payment started from the day screen. It is the same road
     as closing a job: the items first. */
  function payForm(o) {
    o = o || {};
    chgNew({ kind: 'job', head: 'Take payment', cust: o.cust || '', addr: o.addr || '', phone: o.phone || '', email: o.email || '',
             items: (o.items && o.items.length) ? o.items : [chgItemBlank()], step: 'items', ins: o.ins || null,
             blank: !o.cust && !o.addr && !(o.items && o.items.length) });
    CHG.what0 = CHG.what || '';
    chgItemsFirst();
    chgDraftBack();
    chgShow();
  }
  /* On the job he is standing on, the ticket already says what the work is:
     it is written on the first line for him to correct, and he puts the price on it. */
  function chgItemsFirst() {
    var f = CHG.items && CHG.items[0];
    if (f && CHG.items.length === 1 && !String(f.what || '').trim() && !Number(f.price) && CHG.what) {
      f.what = CHG.what; f.auto = true;
    }
    chgItemsSync();
  }

  /* ----- the screens ----- */
  var CHG_NAMES = { items: 'Items', amount: 'Amount', tip: 'Tip', pay: 'Payment', review: 'Review' };

  function chgShow() {
    if (!CHG) { render(); return; }
    mark('charge');
    var s = CHG.step;
    titleEl.textContent = s === 'done' ? 'Payment received'
      : (s === 'wait' ? 'Payment link' : (CHG.head || (CHG.kind === 'job' ? 'Close a job' : 'Take payment')));
    if (s === 'items' && chgItemized()) chgItemsScreen();
    else if (s === 'tip') chgTipScreen();
    else if (s === 'pay') chgPayScreen();
    else if (s === 'review') chgReviewScreen();
    else if (s === 'wait') chgWaitScreen();
    else if (s === 'done') chgDoneScreen();
    else chgAmountScreen();
  }

  function chgTop() {
    var q = chgSeq(), at = q.indexOf(CHG.step), h = '<div class="chg-steps" id="g_step">';
    q.forEach(function (k, i) {
      h += '<span class="' + (i === at ? 'on' : (i < at ? 'done' : '')) + '"' +
           (i < at ? ' data-act="chg-goto" data-s="' + k + '" role="button" aria-label="Back to ' + CHG_NAMES[k] + '"' : '') + '><i>' +
           (i < at ? '✓' : (i + 1)) + '</i>' + CHG_NAMES[k] + '</span>';
    });
    return h + '</div>' + (CHG.draftNote
      ? '<div class="ainote draftnote" id="g_draft">This is the closing you started before — nothing was lost. ' +
        '<button class="lnk" data-act="chg-fresh">Start over</button></div>' : '');
  }
  function chgWho() {
    var bits = [];
    if (CHG.addr) bits.push(esc(CHG.addr));
    if (CHG.number) bits.push('Estimate ' + esc(CHG.number));
    return '<div class="chg-who"><div class="t ellipsis">' + esc(CHG.cust || 'Customer') + '</div>' +
           (bits.length ? '<div class="s ellipsis">' + bits.join(' · ') + '</div>' : '') + '</div>';
  }
  function chgPick(mode, title, sub) {
    return '<button class="chg-pick' + (CHG.mode === mode ? ' on' : '') + '" data-act="chg-mode" data-m="' + mode + '">' +
      '<i></i><span class="grow"><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span></button>';
  }
  function chgPartSum() {
    var b = chgBase(), total = Number(CHG.total) || 0;
    if (!(total > 0)) return 'Put in the price of the job first.';
    if (!(b > 0)) return 'How much is he paying now?';
    return '<b>' + money(b) + '</b> now · ' + money(chgLeft()) + ' stays open';
  }
  function chgMsg() { return '<div class="chg-msg" id="g_msg">' + esc(CHG.msg || '') + '</div>'; }

  function chgAmountScreen() {
    var job = CHG.kind === 'job', before = Number(CHG.before) || 0;
    var itz = chgItemized(), bare = CHG.mode === 'zero' || CHG.mode === 'cancelled';
    var h = chgTop();
    if (job && !itz) {
      h += '<div class="card">' +
        '<label class="f" style="margin-top:0"><span>Customer</span><input id="g_cust" type="text" value="' + esc(CHG.cust) + '"></label>' +
        '<label class="f"><span>Address</span><input id="g_addr" type="text" value="' + esc(CHG.addr) + '"></label>' +
        '<label class="f"><span>What was done \u00b7 it goes on his invoice</span><input id="g_what" type="text" ' +
          'placeholder="Chimney sweep and inspection" value="' + esc(CHG.what || '') + '"></label></div>';
    } else h += chgWho();
    if (CHG.viaStop && CHG.edit && before > 0) {
      h += '<div class="card good-note stopnote"><b>This stop is your open job from ' +
        esc(pretty(String(CHG.edit.day || '').slice(0, 10))) + '.</b>' +
        '<div class="s">' + money(before) + ' is already in' + (CHG.beforeWay ? ' (' + esc(CHG.beforeWay) + ')' : '') +
        '. What he pays now finishes that same job.</div>' +
        '<button class="lnk" data-act="job-close-new">Not that job &middot; close this visit on its own</button></div>';
    } else if (CHG.viaStop && CHG.edit) {
      h += '<div class="card good-note stopnote"><b>This stop is your open job from ' +
        esc(pretty(String(CHG.edit.day || '').slice(0, 10))) + '.</b>' +
        '<div class="s">Nothing is in on it yet. What he pays now goes on that same job.</div>' +
        '<button class="lnk" data-act="job-close-new">Not that job &middot; close this visit on its own</button></div>';
    }

    if (itz) {
      /* the price of the job is what its items add up to */
      var nIt = chgItemsLive().length;
      if (!bare || chgItemsSum() > 0) {
        h += '<div class="card"><div class="chg-line strong" style="padding-top:0"><span>Job total</span><b>' + money(chgDue()) + '</b></div>' +
          '<div class="s" style="margin-top:6px">' + nIt + (nIt === 1 ? ' item' : ' items') +
          (chgDiscOf() > 0 ? ' · ' + money(chgDiscOf()) + ' discount' : '') +
          ' · <button class="lnk" data-act="chg-goto" data-s="items">Change the items</button></div></div>';
      }
    } else h += '<div class="card">' +
      '<label class="f" style="margin-top:0"><span>' + (job ? 'Price of the job' : 'Job total') + '</span>' +
        '<div class="chg-money"><b>$</b><input id="g_total" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="' +
        esc(CHG.total || '') + '"></div></label>' +
      (before > 0
        ? '<div class="chg-line"><span>Already paid' + (CHG.beforeWay ? ' · ' + esc(CHG.beforeWay) : '') + '</span><b>' + money(before) + '</b></div>' +
          '<div class="chg-line strong"><span>Still to pay</span><b id="g_due">' + money(chgDue()) + '</b></div>'
        : '') +
      '</div>';

    h += '<div class="hd">What is he paying now</div>' +
      chgPick('full', before > 0 ? 'The rest of it' : 'The full amount', '<span id="g_fullamt">' + money(chgDue()) + '</span>') +
      chgPick('part', before > 0 ? 'Another part of it' : 'A deposit',
              before > 0 ? 'The job stays open' : 'The job moves to Open jobs until the rest is paid');
    if (CHG.mode === 'part') {
      h += '<div class="card chg-part">' +
        '<div class="seg"><button class="' + (CHG.unit === 'pct' ? 'on' : '') + '" data-act="chg-unit" data-u="pct">Percent</button>' +
        '<button class="' + (CHG.unit === 'amt' ? 'on' : '') + '" data-act="chg-unit" data-u="amt">Amount</button></div>';
      if (CHG.unit === 'pct') {
        h += '<div class="chips chg-chips">';
        [25, 30, 50].forEach(function (p) {
          h += '<button class="chip' + (Number(CHG.pct) === p ? ' on' : '') + '" data-act="chg-pct" data-p="' + p + '">' + p + '%</button>';
        });
        h += '</div><label class="f" style="margin-top:0"><span>Or another percent</span>' +
          '<div class="chg-money"><input id="g_pct" type="number" inputmode="decimal" step="1" min="1" max="99" value="' +
          esc(CHG.pct || '') + '"><b>%</b></div></label>';
      } else {
        h += '<label class="f" style="margin-top:0"><span>' + (before > 0 ? 'Paying now' : 'Deposit') + '</span>' +
          '<div class="chg-money"><b>$</b><input id="g_part" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="' +
          esc(CHG.part || '') + '"></div></label>';
      }
      h += '<div class="chg-sum" id="g_partsum">' + chgPartSum() + '</div></div>';
    }
    if (job && (!itz || CHG.bareOk)) {
      h += chgPick('zero', 'Nothing was collected', 'No charge on this one') +
           chgPick('cancelled', 'The job was cancelled', '');
      if (CHG.mode === 'zero' || CHG.mode === 'cancelled') {
        h += '<div class="card"><label class="f" style="margin-top:0"><span>Note</span><textarea id="g_note">' +
             esc(CHG.det.note || '') + '</textarea></label></div>';
      }
    }
    if (chgCanCancel()) {
      h += '<div class="hd">Not going ahead?</div>' +
        chgPick('cancelled', 'The job was cancelled', 'It leaves Open jobs');
      if (CHG.mode === 'cancelled') h += chgCancelAsk();
    }
    h += chgMsg() + '<div class="actions"><button class="btn primary" data-act="chg-next"' + (CHG.busy ? ' disabled' : '') + '>' +
      (CHG.busy ? 'Saving…' : (CHG.mode === 'cancelled' && chgCanCancel() ? 'Save · the job is cancelled'
        : (CHG.mode === 'zero' || CHG.mode === 'cancelled' ? 'Save it' : 'Continue'))) + '</button>' +
      (itz ? '<button class="btn ghost" data-act="chg-back">Back</button>'
           : '<button class="btn ghost" data-act="back">Cancel</button>') + '</div>';
    show(h);
  }

  /* The tip is its own screen, turned to the customer, so nobody has to ask
     for it out loud - and it stays its own line all the way to the receipt. */
  function chgTipChoices() {
    var b = chgBase();
    if (b > 0 && b <= 400) {
      return [10, 15, 20].map(function (p) { return { label: p + '%', amt: Math.max(1, Math.round(b * p / 100)), pct: true }; });
    }
    return [20, 50, 100].map(function (a) { return { label: '$' + a, amt: a }; });
  }
  function chgTipLine() {
    var t = chgTip();
    return t > 0 ? 'The work ' + money(chgBase()) + ' + <b>tip ' + money(t) + '</b> = ' + money(r2(chgBase() + t))
                 : 'No tip added';
  }
  function chgTipScreen() {
    var tip = chgTip(), h = chgTop() +
      '<div class="chg-ask"><div class="q">Would you like to add a tip?</div>' +
      '<div class="s">' + money(chgBase()) + ' for the work' + (CHG.cust ? ' · ' + esc(CHG.cust) : '') + '</div></div>' +
      '<div class="chg-tips">';
    chgTipChoices().forEach(function (c) {
      h += '<button class="chg-tip' + (!CHG.tipOther && tip === c.amt ? ' on' : '') + '" data-act="chg-tip" data-a="' + c.amt + '">' +
           '<b>' + c.label + '</b>' + (c.pct ? '<small>' + money(c.amt) + '</small>' : '') + '</button>';
    });
    h += '</div>' +
      '<button class="chg-pick' + (!CHG.tipOther && !(tip > 0) ? ' on' : '') + '" data-act="chg-tip" data-a="0"><i></i>' +
        '<span class="grow"><b>No tip</b></span></button>' +
      '<button class="chg-pick' + (CHG.tipOther ? ' on' : '') + '" data-act="chg-tipother"><i></i>' +
        '<span class="grow"><b>Another amount</b></span></button>';
    if (CHG.tipOther) {
      h += '<div class="card"><label class="f" style="margin-top:0"><span>Tip</span><div class="chg-money"><b>$</b>' +
        '<input id="g_tipother" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="' + esc(tip || '') + '"></div></label></div>';
    }
    h += '<div class="chg-sum" id="g_tipline">' + chgTipLine() + '</div>' +
      '<div class="actions"><button class="btn primary" data-act="chg-next">Continue</button>' +
      '<button class="btn ghost" data-act="chg-back">Back</button></div>';
    show(h);
  }

  function chgPayScreen() {
    var phone = sqPhone(), sub = r2(chgBase() + chgTip());
    var h = chgTop() + chgWho() +
      '<div class="chg-total"><span>' + esc(chgLabel()) + '</span><b>' + money(sub) + '</b>' +
      (chgTip() > 0 ? '<small>' + money(chgBase()) + ' + ' + money(chgTip()) + ' tip</small>' : '') + '</div>' +
      '<div class="hd">How is he paying</div>';
    WAYS.forEach(function (w) {
      if (w.k === 'tap' && !phone) return;
      var off = (w.k === 'here' || w.k === 'send') && SQ.on === false;
      h += '<button class="chg-pick way' + (CHG.way === w.k ? ' on' : '') + (off ? ' off' : '') + '" data-act="chg-way" data-w="' + w.k + '"' +
        (off ? ' disabled' : '') + '><i></i><span class="grow"><b>' + w.t + '</b>' +
        (off ? '<small>Square is not connected yet. Refael connects it once under The business.</small>'
             : (w.k === 'tap' && tapOff()
                 ? '<small class="warn">The Square app did not open on this phone last time. It needs the Square Point of Sale app, signed in. “Card on this phone” needs no app.</small>'
                 : (w.s ? '<small>' + w.s + '</small>' : ''))) + '</span>' +
        (w.rate ? '<em>' + w.rate + '</em>' : '') + '</button>';
    });
    var cw = wayOf(CHG.way);
    if (cw && cw.card) {
      h += '<label class="chg-switch"><input type="checkbox" id="g_fee"' + (CHG.fee ? ' checked' : '') + '>' +
        '<span class="grow"><b>Add the card fee to his total</b><small id="g_feesay">' + money(sqFee(sub, cw.card)) +
        ' — what Square keeps, so the full price reaches you</small></span></label>';
    }
    h += chgMsg() + '<div class="actions"><button class="btn primary" data-act="chg-next">Continue</button>' +
      '<button class="btn ghost" data-act="chg-back">Back</button></div>';
    show(h);
    if (SQ.on === null) {
      API.squareStatus().then(function (r) {
        SQ.on = !!(r && r.connected);
        if (SQ.on === false && CHG && CHG.step === 'pay') chgShow();
      }).catch(function () {});
    }
  }

  function chgGoLabel() {
    var a = money(chgCharge()), b = money(r2(chgBase() + chgTip()));
    if (CHG.busy) return 'Asking Square…';
    if (!(chgBase() > 0)) return 'Close the job';
    return { tap: 'Charge ' + a + ' · tap the card', here: 'Charge ' + a + ' · open the card page',
             send: 'Make the payment link · ' + a, cash: 'He paid ' + b + ' in cash',
             check: 'He paid ' + b + ' by check', zelle: 'He paid ' + b + ' by Zelle' }[CHG.way] || ('He paid ' + b);
  }

  function chgReviewScreen() {
    var w = wayOf(CHG.way), left = chgLeft(), nothing = !(chgBase() > 0);
    function row(a, b, cls) { return '<div class="ln' + (cls ? ' ' + cls : '') + '"><span>' + a + '</span><b>' + b + '</b></div>'; }
    var h = chgTop() + '<div class="chg-bill">' +
      '<div class="who"><b>' + esc(CHG.cust || 'Customer') + '</b>' + (CHG.addr ? '<span>' + esc(CHG.addr) + '</span>' : '') + '</div>';
    if (Number(CHG.before) > 0) {
      h += row('Job total', money(CHG.total), 'quiet') + row('Already paid', '− ' + money(CHG.before), 'quiet');
    }
    var its = (chgItemized() && !(Number(CHG.before) > 0)) ? chgItemsLive() : [];
    if (!nothing && its.length) {
      /* his order: the items, the amount, the tip, the card fee */
      var whole = CHG.mode === 'full';
      its.forEach(function (i) {
        h += row(esc(chgItTitle(i)), money(chgItLine(i)), whole ? '' : 'quiet');
      });
      var dsc = chgDiscOf();
      if (dsc > 0) h += row('Discount', '− ' + money(dsc), whole ? '' : 'quiet');
      if (!whole) h += row('Job total', money(CHG.total), 'quiet');
      else if (its.length > 1 || dsc > 0 || chgTip() > 0 || chgFee() > 0) h += row('Amount', money(chgBase()), 'sub');
      chgLines().slice(whole ? 1 : 0).forEach(function (l) { h += row(esc(l[0]), money(l[1]), l[0] === 'Tip' ? 'tip' : ''); });
    } else if (!nothing) chgLines().forEach(function (l) { h += row(esc(l[0]), money(l[1]), l[0] === 'Tip' ? 'tip' : ''); });
    h += '<div class="tot"><span>' + (w && w.card ? 'Total on the card' : 'Total now') + '</span><b>' + money(chgCharge()) + '</b></div>' +
      '<div class="after">' + (nothing ? 'Nothing more to take. Closing it puts the job on the weekly report.'
        : (left > 0 ? money(left) + ' stays open on the job after this.' : 'This pays the job in full.')) + '</div>';
    if (w && !nothing) {
      h += '<div class="how"><span>Paying by</span><b>' + esc(w.t) + '</b>' +
           '<button class="lnk" data-act="chg-goto" data-s="pay">Change</button></div>';
    }
    h += '</div>';
    if (!nothing && !(chgTip() > 0)) {
      h += '<div class="chg-more"><button class="lnk" data-act="chg-goto" data-s="tip">Add a tip</button>' +
        (CHG.way === 'send' ? '<label><input type="checkbox" id="g_asktip"' + (CHG.askTip ? ' checked' : '') +
          '> Let him add a tip himself on the payment page</label>' : '') + '</div>';
    }
    /* The card was handed to the Square app and no answer has come back.
       A press of the thumb never writes a payment down. A phone that did not
       leave this app has no Square app that could have taken the card: there
       is nothing to record. One that did go over to it has to say what Square
       shows - the amount, typed - and the closing is marked for the office. */
    var out = !!(CHG.tapRef && CHG.way === 'tap' && !nothing);
    var away = !!CHG.tapLeft;
    var opening = out && !away && (Date.now() - (Number(CHG.tapAt) || 0) < tapWait());
    var ask = !!(CHG.tapRef && away && CHG.tapAsk && !nothing);
    if (out && !away && !opening) tapOff(true);
    if (out) {
      h += '<div class="card warn-note tapnote" id="g_tapnote" data-tap="' + (opening ? 'opening' : (away ? 'away' : 'never')) + '">' + (opening
        ? '<b>Opening the Square app…</b><div class="s">' + (sqPhone() === 'ios' ? 'If the iPhone asks to open Square, press Open. ' : '') +
          'Take the card there. It brings you back here by itself a few seconds ' +
          'after the card goes through. Still on Square’s screen? Press New Sale there.</div>'
        : (away
          ? '<b>No answer came back from Square. Nothing is recorded yet.</b><div class="s">Look at the Square app. If it shows ' +
            'this payment as complete, record it below. If the card was not taken, tap it again or take it another way.</div>'
          : '<b>The Square app did not open on this phone. Nothing was charged.</b><div class="s">Tapping a card needs the ' +
            'Square Point of Sale app on this phone, signed in with your own Square login. ' + sqGet() +
            ' Until then take the card another way: “Card on this phone” needs no app.</div>')) + '</div>';
    }
    if (ask) {
      h += '<div class="card tapask"><div class="t">Record ' + money(CHG.tapAmt || chgCharge()) + ' as taken in the Square app?</div>' +
        '<div class="s">Only if the Square app shows this payment as complete. It goes to the office marked ' +
        '“recorded by hand”, to be checked against Square.</div>' +
        '<label class="f"><span>The amount the Square app shows as paid</span>' +
        '<input id="g_tapamt" type="number" inputmode="decimal" step="0.01" placeholder="0.00"></label></div>';
    }
    var goB = function (cls, label) {
      return '<button class="btn' + cls + '" data-act="chg-go"' + (CHG.busy ? ' disabled' : '') + '>' + label + '</button>';
    };
    h += chgMsg() + '<div class="actions">' + (
      opening ? ''
      : ask ? '<button class="btn primary" data-act="chg-tapok">Record it</button>' +
              '<button class="btn" data-act="chg-tapno">Cancel</button>'
      : (out && away) ? goB('', 'It was not paid — tap the card again') +
              '<button class="btn" data-act="chg-goto" data-s="pay">Take it another way</button>' +
              '<button class="btn" data-act="chg-tapask">The Square app shows it as paid — record it</button>'
      : out ? '<button class="btn primary" data-act="chg-goto" data-s="pay">Take the card another way</button>' +
              goB('', 'Try the Square app again')
      : goB(' primary', chgGoLabel()) +
              (CHG.tapRef && away ? '<button class="btn" data-act="chg-tapask">The Square app took the card — record it</button>' : '')
      ) + (ask ? '' : '<button class="btn ghost" data-act="chg-back">Back</button>') + '</div>';
    show(h);
  }

  /* ----- moving through it ----- */
  function chgRead() {
    if (!CHG) return;
    function v(id) { var e = document.getElementById(id); return e ? e.value : null; }
    function c(id) { var e = document.getElementById(id); return e ? !!e.checked : null; }
    var x;
    if ((x = v('g_cust')) != null) CHG.cust = x.trim();
    if ((x = v('g_addr')) != null) CHG.addr = x.trim();
    if ((x = v('g_disc')) != null) CHG.disc = x === '' ? '' : r2(x);
    if ((x = v('g_what')) != null) CHG.what = x.trim();
    if ((x = v('g_total')) != null) CHG.total = x === '' ? '' : r2(x);
    if ((x = v('g_pct')) != null) CHG.pct = x === '' ? '' : Number(x);
    if ((x = v('g_part')) != null) CHG.part = x === '' ? '' : r2(x);
    if ((x = v('g_note')) != null) CHG.det.note = x;
    if ((x = v('g_cback')) != null) CHG.cback = x === '' ? '' : r2(x);
    if ((x = v('g_cwhy')) != null) CHG.cwhy = x;
    if (CHG.tipOther && (x = v('g_tipother')) != null) CHG.tip = r2(x);
    if ((x = v('g_phone')) != null) CHG.phone = x.trim();
    if ((x = v('g_email')) != null) CHG.email = x.trim();
    if ((x = v('g_parts')) != null) CHG.det.parts = x;
    if ((x = v('g_payer')) != null) CHG.det.payer = x;
    if ((x = v('g_src')) != null) CHG.det.src = x;
    if ((x = v('g_cashin')) != null) CHG.det.cashin = x;
    if ((x = v('g_dnote')) != null) CHG.det.note = x;
    if ((x = c('g_fee')) != null) {
      CHG.fee = x;
      try { localStorage.setItem('aio2.cardfee', x ? '1' : '0'); } catch (e) {}
    }
    if ((x = c('g_asktip')) != null) CHG.askTip = x;
    chgItemsRead(); chgItemsSync();
  }

  /* Every figure on the screen follows what he types, as he types it. */
  function chgLive() {
    if (!CHG) return;
    chgRead();
    function put(id, html) { var e = document.getElementById(id); if (e) e.innerHTML = html; }
    put('g_due', money(chgDue()));
    put('g_fullamt', money(chgDue()));
    put('g_partsum', chgPartSum());
    put('g_tipline', chgTipLine());
    put('g_itotal', money(chgItemsNet()));
    put('g_dsum', chgDiscSay());
    (CHG.items || []).forEach(function (it, n) {
      put('g_il' + n, chgItQtySum(it));
      put('g_ipl' + n, chgItQty(it) > 1 ? 'Price for one' : 'Price');
    });
    var pe = document.getElementById('g_pct');
    if (pe) {
      [].forEach.call(document.querySelectorAll('[data-act="chg-pct"]'), function (b) {
        b.classList.toggle('on', Number(b.getAttribute('data-p')) === Number(pe.value));
      });
    }
    keepSave();
  }

  function chgCheckAmount() {
    var total = Number(CHG.total) || 0, before = Number(CHG.before) || 0;
    if (!CHG.cust && !CHG.addr) return 'Put a name or an address on it.';
    if (CHG.mode === 'cancelled' && chgCanCancel() && before > 0) {
      if (!CHG.cdep) return 'Say what happened with the ' + money(before) + ' he already paid.';
      if (CHG.cdep === 'part') {
        if (!(r2(CHG.cback) > 0)) return 'Put in how much was given back.';
        if (r2(CHG.cback) >= before) return 'That is all of it. Choose “It was given back to him” instead.';
      }
    }
    if (CHG.mode === 'zero' || CHG.mode === 'cancelled') return '';
    if (!(total > 0)) {
      return chgItemized() ? 'Nothing is priced yet. Tap Change the items and put the price in.'
        : (CHG.kind === 'job' ? 'Put in the price of the job.' : 'Put in the job total.');
    }
    if (CHG.mode === 'full') {
      return total < before ? 'More than that is already in. Check the job total.' : '';
    }
    var b = chgBase();
    if (!(b > 0)) return 'Put in how much he is paying now.';
    if (r2(before + b) >= total) {
      return 'That covers the whole job. Choose “' + (before > 0 ? 'The rest of it' : 'The full amount') + '” instead.';
    }
    return '';
  }

  function chgNext() {
    chgRead(); CHG.msg = '';
    CHG.draftNote = false;
    chgTieDay();
    var s = CHG.step;
    if (s === 'items') {
      if (TIDY.busy) return;
      var badI = chgCheckItems();
      if (badI) { CHG.msg = badI; chgShow(); return; }
      CHG.items = chgItemsLive(); chgItemsSync();
      GI.sugFor = null;
      /* what he wrote by hand goes through the AI once before the invoice is made of it */
      if (!CHG.tidyPass && chgItemsRaw().length) { chgItemsTidy(); return; }
      CHG.tidyPass = false;
      CHG.what = chgItemsName();
      if (CHG.mode === 'zero' || CHG.mode === 'cancelled') CHG.mode = 'full';
    }
    if (s === 'amount') {
      var bad = chgCheckAmount();
      if (bad) { CHG.msg = bad; chgShow(); return; }
      if (CHG.mode === 'cancelled' && chgCanCancel()) { chgCancelOpen(); return; }
      if (CHG.mode === 'zero' || CHG.mode === 'cancelled') { chgSaveBare(); return; }
    }
    if (s === 'pay' && !CHG.way) { CHG.msg = 'Pick how he is paying.'; chgShow(); return; }
    var q = chgSeq(), i = q.indexOf(s);
    CHG.step = q[Math.min(q.length - 1, i + 1)];
    chgShow(); window.scrollTo(0, 0);
  }
  function chgBack() {
    chgRead(); CHG.msg = '';
    var q = chgSeq(), i = q.indexOf(CHG.step);
    if (i <= 0) { goBack(); return; }
    CHG.step = q[i - 1];
    /* a deposit skips the tip screen on the way back too, unless a tip is on it */
    if (CHG.step === 'tip' && CHG.mode === 'part' && !(chgTip() > 0)) CHG.step = 'amount';
    chgShow(); window.scrollTo(0, 0);
  }

  /* ----- taking it ----- */
  function chgGo() {
    if (CHG.busy) return;
    chgRead(); CHG.msg = '';
    CHG.byHand = false;
    if (!(chgBase() > 0)) { chgPaid({}); return; }
    if (CHG.way === 'tap') { chgTap(); return; }
    if (CHG.way === 'here' || CHG.way === 'send') { chgLink(CHG.way === 'send'); return; }
    chgPaid({});
  }

  function chgLink(send) {
    var amt = chgCharge();
    CHG.busy = true; chgShow();
    var name = chgItemName();
    var lines = chgLines().map(function (l, i) { return { name: i === 0 ? name : l[0], amount: l[1] }; });
    var meta = null;
    if (send) { meta = JSON.parse(JSON.stringify(CHG)); meta.busy = false; meta.msg = ''; }
    API.squareLink(amt, name + (CHG.cust ? ' — ' + CHG.cust : ''), null,
                   { name: CHG.cust, phone: CHG.phone, email: CHG.email, address: CHG.addr },
                   { lines: lines, tipping: !!(send && CHG.askTip && !(chgTip() > 0)), meta: meta })
      .then(function (r) {
        if (!CHG) return;
        CHG.busy = false;
        if (!r || !r.url) { CHG.msg = 'Square did not give a link back.'; chgShow(); return; }
        CHG.link = { url: r.url, id: r.id || '', order: r.order_id || '', amount: amt, at: Date.now() };
        if (send) { CHG.step = 'wait'; pendAdd(); WORK.rows = SIGNED.rows = null; WORK.links = null; chgShow(); chgPoll(); return; }
        SQ.link = r.url; SQ.id = r.id || ''; SQ.amount = amt; SQ.from = 'chg'; SQ.open = true;
        SQ.msg = ''; SQ.hand = false; SQ.busy = false;
        chgShow(); sqSheet();
      })
      .catch(function (e) { if (!CHG) return; CHG.busy = false; CHG.msg = e.message; chgShow(); });
  }

  /* The card tapped on the phone, through the Square app. It is the cheapest
     way to take a card. The application id and the address Square returns to
     are public by design; the access token never comes near this file. */
  var SQ_APP_ID = 'sq0idp-0mnY-cpV4a6KeurVp3oyGg';
  var SQ_RETURN = 'https://aiopro1701-del.github.io/aiopro-inspect/v2/';

  function sqTapUrl(amount, note, ref) {
    var cents = Math.round(Number(amount) * 100);
    if (!(cents > 0)) return '';
    var kind = sqPhone();
    if (kind === 'ios') {
      return 'square-commerce-v1://payment/create?data=' + encodeURIComponent(JSON.stringify({
        amount_money: { amount: String(cents), currency_code: 'USD' },
        callback_url: SQ_RETURN,
        client_id: SQ_APP_ID,
        version: '1.3',
        state: String(ref || ''),
        notes: String(note || '').slice(0, 500),
        /* auto_return: the Square app hands the phone back by itself once the card has gone through */
        options: { supported_tender_types: ['CREDIT_CARD'], auto_return: true }
      }));
    }
    if (kind === 'android') {
      /* browser_fallback_url matters: without it a phone with no Square app
         lands on a dead link instead of back on this screen. */
      return 'intent:#Intent;action=com.squareup.pos.action.CHARGE;package=com.squareup;' +
        'S.browser_fallback_url=' + encodeURIComponent(SQ_RETURN + '?nosquare=1') + ';' +
        'S.com.squareup.pos.WEB_CALLBACK_URI=' + SQ_RETURN + ';' +
        'S.com.squareup.pos.CLIENT_ID=' + SQ_APP_ID + ';' +
        'S.com.squareup.pos.API_VERSION=v2.0;' +
        /* Without this the Square app sits on its "Receipt sent" screen until
           somebody presses New Sale, and this app never hears that the card
           went through. 3200 is the shortest wait Square allows. */
        'l.com.squareup.pos.AUTO_RETURN_TIMEOUT_MS=3200;' +
        'i.com.squareup.pos.TOTAL_AMOUNT=' + cents + ';' +
        'S.com.squareup.pos.CURRENCY_CODE=USD;' +
        'S.com.squareup.pos.REQUEST_METADATA=' + encodeURIComponent(String(ref || '')) + ';' +
        'S.com.squareup.pos.TENDER_TYPES=com.squareup.pos.TENDER_CARD,com.squareup.pos.TENDER_CARD_ON_FILE;' +
        'end';
    }
    return '';
  }

  /* What came back from the Square app. Apple returns one json blob, Android
     its own parameters one at a time. Both reduce to the same small answer. */
  function sqReadReturn(search) {
    var q;
    try { q = new URLSearchParams(search != null ? search : location.search); } catch (e) { return null; }
    if (q.get('data')) {
      var d = null; try { d = JSON.parse(q.get('data')); } catch (e2) { return null; }
      if (!d) return null;
      return { ok: d.status === 'ok' && !d.error_code, txn: d.transaction_id || d.client_transaction_id || '',
               offline: !d.transaction_id, err: d.error_code || '', ref: d.state || '' };
    }
    var cid = q.get('com.squareup.pos.CLIENT_TRANSACTION_ID');
    var sid = q.get('com.squareup.pos.SERVER_TRANSACTION_ID');
    var er  = q.get('com.squareup.pos.ERROR_CODE');
    if (cid || sid || er) {
      return { ok: !er, txn: sid || cid || '', offline: !sid, err: er || '',
               ref: q.get('com.squareup.pos.REQUEST_METADATA') || '' };
    }
    return null;
  }
  function sqSay(r) {
    if (!r) return '';
    if (r.err === 'payment_canceled' || r.err === 'com.squareup.pos.ERROR_TRANSACTION_CANCELED') return 'The payment was cancelled on the Square app. Nothing was taken.';
    if (r.err === 'com.squareup.pos.ERROR_NO_NETWORK') return 'The Square app had no connection. Nothing was taken.';
    if (r.err === 'com.squareup.pos.ERROR_NO_EMPLOYEE_LOGGED_IN') return 'Nobody is signed in to the Square app on this phone.';
    if (r.err === 'not_logged_in') return 'Nobody is signed in to the Square app on this phone. Open the Square app, sign in, and tap the card again. Nothing was taken.';
    if (r.err === 'no_network_connection') return 'The Square app had no connection. Nothing was taken.';
    if (r.err === 'could_not_perform') return 'The Square app has a payment open that was never finished. Open the Square app, finish or cancel that one, and tap the card again.';
    if (r.err === 'user_not_active') return 'The Square account signed in on this phone cannot take cards yet. Nothing was taken.';
    if (r.err === 'unsupported_api_version') return 'The Square app on this phone is too old. Update it and tap the card again. Nothing was taken.';
    if (r.err === 'amount_too_small') return 'Square does not take an amount this small on a card. Nothing was taken.';
    if (r.err === 'amount_too_large') return 'Square does not take an amount this large in one payment. Nothing was taken.';
    return 'Square did not take it: ' + (r.err || 'no reason given') + '.';
  }

  /* A phone the Square app did not open on is remembered, so "Tap the card"
     says so the next time instead of leading him there again. Any answer
     from Square clears it. */
  var TAP_WAIT = 4000, TAP_WAIT_IOS = 12000, chgTapT = null;
  /* An iPhone asks "Open in Square?" before it goes over, and a man reading that for the first time
     takes longer than four seconds. Android goes straight over - or straight back, marked. */
  function tapWait() { return sqPhone() === 'ios' ? TAP_WAIT_IOS : TAP_WAIT; }
  /* where the app that takes the tap is got from - Square's own listing in the shop of that phone */
  function sqGet() {
    var k = sqPhone();
    var u = k === 'ios' ? 'https://apps.apple.com/app/id335393788'
          : (k === 'android' ? 'https://play.google.com/store/apps/details?id=com.squareup' : '');
    return u ? '<a class="lnk" id="g_sqget" target="_blank" rel="noopener" href="' + u + '">Get the Square app</a>.' : '';
  }
  function tapOff(v) {
    try {
      if (v === true) localStorage.setItem('aio2.notap', '1');
      else if (v === false) localStorage.removeItem('aio2.notap');
      return localStorage.getItem('aio2.notap') === '1';
    } catch (e) { return false; }
  }

  function chgTap() {
    var amt = chgCharge(), ref = 'c' + Date.now().toString(36);
    var url = sqTapUrl(amt, chgItemName() + (CHG.cust ? ' - ' + CHG.cust : ''), ref);
    if (!url) { CHG.msg = 'Tapping a card works on a phone with the Square app on it.'; chgShow(); return; }
    CHG.tapRef = ref; CHG.tapAmt = amt;
    CHG.tapAt = Date.now(); CHG.tapLeft = false; CHG.tapAsk = false; CHG.byHand = false;
    CHG.msg = '';
    chgShow();            /* this writes it down before the jump */
    keepSave();
    /* still on this page a few seconds on: the Square app never took the phone over */
    clearTimeout(chgTapT);
    chgTapT = setTimeout(function () {
      if (CHG && CHG.tapRef === ref && !CHG.tapLeft && CHG.step === 'review' && VIEW.name === 'charge' && !document.hidden) chgShow();
    }, tapWait() + 150);
    location.href = url;
  }
  /* Back from the Square app. It may have brought him back in a fresh page,
     so what the payment was for is read from what the phone wrote down. */
  function chgTapBack(r) {
    if (!CHG) return;
    CHG.step = 'review'; CHG.busy = false;
    if (r.ref && CHG.tapRef && r.ref !== CHG.tapRef) {
      CHG.msg = 'Square came back about a different payment. Check the Square app before you take this one again.';
      chgShow(); return;
    }
    tapOff(false);
    if (r.ok) { CHG.way = 'tap'; CHG.byHand = false; CHG.tapAsk = false; chgPaid({ txn: r.txn, offline: r.offline }); return; }
    CHG.tapRef = '';
    CHG.msg = sqSay(r);
    chgShow();
  }

  /* ----- a link he pays from his own phone ----- */
  var PEND_KEY = 'aio2.paylinks';
  function pendAll() { try { return JSON.parse(localStorage.getItem(PEND_KEY) || '[]') || []; } catch (e) { return []; } }
  function pendPut(l) { try { localStorage.setItem(PEND_KEY, JSON.stringify(l.slice(-30))); } catch (e) {} }
  function pendAdd() {
    var L = CHG.link, c = JSON.parse(JSON.stringify(CHG));
    c.busy = false; c.msg = '';
    var l = pendAll().filter(function (p) { return p.link_id !== L.id; });
    l.push({ link_id: L.id, order_id: L.order, url: L.url, amount: L.amount, created_at: new Date().toISOString(), meta: c });
    pendPut(l);
  }
  function pendDrop(id) { pendPut(pendAll().filter(function (p) { return p.link_id !== id; })); }
  /* the office keeps the list; the phone's own copy is only for when the office cannot be reached */
  function pendLoad() {
    return API.payLinks().then(function (l) { return l || []; }).catch(function () { return pendAll(); });
  }
  function pendOpen(p) {
    var m = p.meta || {};
    CHG = m;
    CHG.link = { url: p.url, id: p.link_id, order: p.order_id, amount: Number(p.amount) || 0, at: Date.parse(p.created_at) || Date.now() };
    CHG.step = 'wait'; CHG.busy = false; CHG.msg = '';
    if (!CHG.det) CHG.det = { parts: '', payer: '', src: 'aio', cashin: '', note: '' };
    chgShow(); chgPoll();
  }

  function chgLinkText() {
    var first = String(CHG.cust || '').trim().split(/\s+/)[0] || '';
    return (first ? first + ', here' : 'Here') + ' is your secure payment link from AIO Pro Chimney for ' +
           money((CHG.link || {}).amount) + ': ' + ((CHG.link || {}).url || '');
  }
  function chgWaitScreen() {
    var L = CHG.link || {};
    var h = '<div class="card paid-card chg-wait"><div class="chg-spin"></div>' +
      '<div class="paid-big">Waiting for him to pay</div>' +
      '<div class="paid-sum">' + money(L.amount) + '</div>' +
      '<div class="s">' + esc(CHG.cust || '') + (CHG.cust ? ' · ' : '') + esc(chgItemName()) + '</div>' +
      '<div class="s" style="margin-top:8px">' + (CHG.noCheck
        ? 'Square tells you when it is paid. Then press “He paid” below.'
        : 'This screen ticks by itself the moment the payment comes in.') + '</div></div>' +
      '<div class="hd">Send him the link</div><div class="card">' +
      '<label class="f" style="margin-top:0"><span>His mobile</span><input id="g_phone" type="tel" inputmode="tel" value="' + esc(CHG.phone || '') + '"></label>' +
      '<button class="btn primary" data-act="chg-text" style="margin-top:14px">Text him the link</button>' +
      '<label class="f"><span>His email</span><input id="g_email" type="email" inputmode="email" autocapitalize="off" ' +
        'autocorrect="off" value="' + esc(CHG.email || '') + '"></label>' +
      '<button class="btn" data-act="chg-mail" style="margin-top:14px">' + (CHG.mailSent ? 'Email it again' : 'Email him the link') + '</button>' +
      '<div class="ainote' + (CHG.mailBad ? ' bad' : '') + '" id="g_mailmsg">' + esc(CHG.mailSay || (chgPaperId()
        ? 'Goes out from the company Gmail, with a button that opens the payment page.'
        : 'Opens your mail app with the letter ready. You press send.')) + '</div>' +
      (navigator.share ? '<button class="btn" data-act="chg-share" style="margin-top:10px">Send it another way</button>' : '') +
      '<button class="btn" data-act="chg-copy" style="margin-top:10px">Copy the link</button></div>' +
      chgMsg() +
      '<div class="actions"><button class="btn" data-act="chg-check">Check now</button>' +
      '<button class="btn" data-act="chg-paidlink">He paid — record it</button>' +
      '<button class="btn ghost" data-act="chg-leave">Leave it waiting</button>' +
      '<button class="lnk danger" data-act="chg-drop" style="display:block;margin:16px auto 0">Cancel this link</button></div>';
    show(h);
  }
  /* ----- the payment link by email -----
     From the company Gmail, the way his estimates go: what it is for, what
     it comes to, and one button. The mailer sends for a paper of the
     sender's own, so a link that hangs on an estimate, an inspection or an
     invoice goes out under that paper. A payment with no paper behind it
     opens his own mail app with the letter ready - as "Text him the link"
     opens his messages. */
  function chgPaperId() { return CHG.doc || (CHG.ins && CHG.ins.id) || (CHG.inv && CHG.inv.id) || ''; }
  function chgPaperShare() {
    var id = chgPaperId();
    if (!id) return Promise.resolve('');
    return API.doc(id).then(function (d) { return (d && d.share_id) || ''; }, function () { return ''; });
  }
  function chgLinkLetter() {
    var L = CHG.link || {}, CO = (window.IVR && window.IVR.CO) || {}, RUST = '#b3541e';
    var call = CO.phone || '(314) 379-2871', sum = money(L.amount), url = L.url || '';
    var street = String(CHG.addr || '').split(',')[0].trim();
    /* the same lines his Square page shows: the work, a tip, the card fee */
    var rows = chgLines().map(function (l, i) { return [i === 0 ? chgItemName() : l[0], l[1]]; });
    function row(a, b, bold) {
      return '<tr><td style="padding:6px 0;border-bottom:1px solid #eee;' + (bold ? 'font-weight:bold;' : '') + '">' + esc(a) + '</td>' +
        '<td style="padding:6px 0 6px 12px;border-bottom:1px solid #eee;text-align:right;white-space:nowrap;' +
        (bold ? 'font-weight:bold;color:' + RUST + ';' : '') + '">' + esc(b) + '</td></tr>';
    }
    var h = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1c1917;max-width:580px">' +
      '<p style="margin:0 0 10px">Hello ' + esc(firstName(CHG.cust)) + ',</p>' +
      '<p style="margin:0 0 12px">Here is your secure payment link from AIO Pro Chimney' +
        (CHG.addr ? ' for the work at ' + esc(CHG.addr) : '') + '.</p>' +
      '<table role="presentation" style="border-collapse:collapse;width:100%;max-width:520px;margin:4px 0 4px">';
    rows.forEach(function (r) { h += row(r[0], money(r[1]), rows.length === 1); });
    if (rows.length > 1) h += row('Total', sum, true);
    h += '</table>' +
      '<div style="margin:22px 0 6px"><a href="' + esc(url) + '" style="display:inline-block;padding:13px 22px;' +
        'border-radius:8px;font-weight:bold;text-decoration:none;font-family:Arial,sans-serif;font-size:15px;' +
        'background:' + RUST + ';color:#ffffff;border:2px solid ' + RUST + '">Pay ' + esc(sum) + ' securely</a></div>' +
      '<p style="margin:14px 0 10px">The button opens a secure payment page run by Square. Any question at all, ' +
        'just reply to this email or call or text ' + esc(call) + '.</p>' +
      '<p style="margin:22px 0 0;color:#57534e;font-size:13px;line-height:1.5">Respectfully,<br>' +
        '<b style="color:#1c1917;font-size:15px">' + esc(CO.owner || 'Refael Maman') + '</b><br>' +
        'Owner · ' + esc(CO.legal || 'AIOPRO LLC') + ' (' + esc(CO.name || 'AIO Pro Chimney') + ')<br>' +
        esc([call, CO.email, CO.web].filter(Boolean).join(' · ')) + '<br>' +
        (CO.addr ? esc(CO.addr) + '<br>' : '') + esc(CO.creds || '') + '</p></div>';
    var text = 'Hello ' + firstName(CHG.cust) + ',\n\nHere is your secure payment link from AIO Pro Chimney for ' + sum + ':\n' + url +
      '\n\nAny question at all, call or text ' + call + '.\n\n' + (CO.owner || 'Refael Maman') + '\n' + (CO.name || 'AIO Pro Chimney');
    return { subject: 'Your Secure Payment Link' + (street ? ' — ' + street : ''), html: h, text: text };
  }
  function chgLinkMail() {
    chgRead();
    var mine = CHG, to = String(mine.email || '').trim(), L = mine.link || {};
    function say(t, bad) {
      mine.mailSay = t; mine.mailBad = !!bad;
      var n = document.getElementById('g_mailmsg');
      if (n && CHG === mine) { n.textContent = t; n.className = 'ainote' + (bad ? ' bad' : ''); }
      keepSave();
    }
    function btn(t, off) {
      var b = document.querySelector('[data-act="chg-mail"]');
      if (b && CHG === mine) { b.textContent = t; b.disabled = !!off; }
    }
    if (mine.mailBusy) return;
    if (!mailOk(to)) {
      say('Put his email address in first.', true);
      var e0 = document.getElementById('g_email'); if (e0) e0.focus();
      return;
    }
    if (!L.url) { say('There is no link to send yet.', true); return; }
    var letter = chgLinkLetter();
    function own() {            /* no paper of his behind it, or the company Gmail will not send for him */
      say('Your mail app is opening with the letter ready. Press send there.');
      location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(letter.subject) + '&body=' + encodeURIComponent(letter.text);
    }
    mine.mailBusy = true; btn('Sending…', true); say('');
    chgPaperShare().then(function (share) {
      if (!share) { mine.mailBusy = false; btn('Email him the link', false); own(); return; }
      return fetch(MAILER, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'send', v2: true, key: API.key(), id: share, kind: 'paylink', base: ivrBase(),
                               to: to, subject: letter.subject, message: letter.text, html: letter.html, noPdf: true })
      }).then(function (r) { return r.json(); }).then(function (j) {
        mine.mailBusy = false;
        if (j && j.ok) { mine.mailSent = true; btn('Email it again', false); say('Sent to ' + to + ' from the company Gmail.'); return; }
        btn(mine.mailSent ? 'Email it again' : 'Email him the link', false);
        if (/not allowed/i.test((j && j.error) || '')) { own(); return; }
        say('Not sent: ' + ((j && j.error) || 'the mailer did not answer') + '.', true);
      });
    }).catch(function (e) {
      mine.mailBusy = false; btn(mine.mailSent ? 'Email it again' : 'Email him the link', false);
      say('Not sent: ' + ((e && e.message) || 'no signal') + '. Try again, or use “Send it another way”.', true);
    });
  }

  var chgPollT = null;
  function chgPoll(now) {
    clearTimeout(chgPollT);
    if (!CHG || CHG.step !== 'wait' || CHG.noCheck) return;
    chgPollT = setTimeout(function () {
      if (!CHG || CHG.step !== 'wait') return;
      if (document.hidden || !document.getElementById('g_phone')) { chgPoll(); return; }
      var L = CHG.link || {};
      API.squareCheck(L.order, L.id).then(function (r) {
        if (!CHG || CHG.step !== 'wait' || (CHG.link || {}).id !== L.id) return;
        if (r && r.paid) { chgLinkPaid(r); return; }
        if (now) { CHG.msg = 'Not paid yet.'; var m = document.getElementById('g_msg'); if (m) m.textContent = CHG.msg; }
        chgPoll();
      }).catch(function (e) {
        if (!CHG || CHG.step !== 'wait') return;
        if (/unknown op/i.test(e.message || '')) { CHG.noCheck = true; chgShow(); return; }
        if (now) { CHG.msg = e.message; var m2 = document.getElementById('g_msg'); if (m2) m2.textContent = CHG.msg; }
        chgPoll();
      });
    }, now ? 0 : 6000);
  }
  /* Paid. Only one phone may write the closing for it, so it is claimed
     at the office first. */
  function chgLinkPaid(r) {
    var L = CHG.link || {};
    function go() {
      pendDrop(L.id); WORK.rows = SIGNED.rows = null; WORK.links = null;
      var extra = r && Number(r.tip) > chgTip() ? r2(r.tip) : 0;
      if (extra) { CHG.tip = extra; CHG.tipOther = true; }
      chgPaid({ amount: r && Number(r.total) > 0 ? r2(r.total) : 0 });
    }
    API.payLinkDone(L.id, true).then(function (ok) {
      if (ok === false) {
        pendDrop(L.id); WORK.rows = SIGNED.rows = null; WORK.links = null;
        CHG = null; WORK.open = null; WORK.filter = 'open'; state.tab = 'estimates';
        alert('This payment was already recorded from another phone.');
        chgHome(); return;
      }
      go();
    }).catch(go);
  }

  function chgDrop() {
    var L = CHG.link || {};
    if (!confirm('Cancel this payment link? He will not be able to pay with it.')) return;
    API.squareVoid(L.id).catch(function () {});
    API.payLinkDone(L.id, false).catch(function () {});
    pendDrop(L.id); WORK.rows = SIGNED.rows = null; WORK.links = null;
    CHG.link = null; CHG.step = 'review'; CHG.msg = 'The link is cancelled. Nothing was taken.';
    chgShow();
  }

  /* ----- paid ----- */
  function chgPaid(info) {
    info = info || {};
    chgDraftDrop(CHG.newId);
    var base = chgBase(), tip = chgTip(), fee = chgFee();
    var amount = info.amount > 0 ? info.amount : r2(base + tip + fee);
    CHG.paid = { amount: amount, base: base, tip: tip, fee: fee, way: base > 0 ? CHG.way : '',
                 txn: info.txn || '', offline: !!info.offline, at: Date.now() };
    /* the note says what happened, once */
    var bits = [CHG.det.note || ''], w = wayOf(CHG.paid.way);
    if (CHG.kind === 'est' && CHG.number) bits.push((CHG.mode === 'part' ? 'Deposit on estimate ' : 'Estimate ') + CHG.number);
    if (CHG.ins && CHG.ins.number) bits.push('Inspection ' + CHG.ins.number);
    chgLearn();
    if (w && w.card) {
      bits.push('Paid ' + money(amount) + ' on the card through Square' +
        (CHG.paid.way === 'tap' ? ', tapped' : (CHG.paid.way === 'send' ? ', by payment link' : '')) +
        (fee > 0 ? ' (card fee ' + money(fee) + ' paid by the customer)' : ''));
      if (CHG.byHand && !info.txn) bits.push('RECORDED BY HAND - Square did not confirm this payment. Check it in Square.');
    } else if (CHG.kind === 'open' && CHG.mode === 'part') {
      bits.push('+ ' + money(base) + (WAY_SAY[CHG.paid.way] ? ' ' + WAY_SAY[CHG.paid.way] : '') + ' on ' + today());
    }
    CHG.det.note = bits.filter(Boolean).join(' | ');
    CHG.step = 'done'; CHG.tapRef = ''; CHG.busy = false; CHG.msg = '';
    chgSave();
    chgRcptAuto();
    chgShow(); window.scrollTo(0, 0);
  }

  /* What goes to the office. It means exactly what the old closing form
     meant, field for field - only the way of asking has changed. */
  function chgPayload() {
    chgTieDay();
    var p = CHG.paid, ed = CHG.edit, d = CHG.det;
    var total = Number(CHG.total) || 0, before = Number(CHG.before) || 0;
    var full = CHG.mode === 'full', m = wayMethod(p.way);
    if (!CHG.paidDay) CHG.paidDay = full ? today() : ((ed && String(ed.day || '').slice(0, 10)) || today());
    var o = {
      customer: CHG.cust, address: CHG.addr, day: CHG.paidDay,
      status: full ? 'paid' : 'deposit',
      job_total: total,
      collected: full ? total : r2(before + p.base),
      method: (before > 0 && (!full || !(p.base > 0)) && CHG.beforeWay) ? CHG.beforeWay : m,
      tip: r2((Number(CHG.tipBefore) || 0) + p.tip) || '',
      parts_amount: d.parts, parts_paid_by: d.payer, job_source: d.src || 'aio',
      note: d.note || '', amount2: '', method2: '', cash_in: d.cashin
    };
    if (full && before > 0 && p.base > 0) { o.amount2 = before; o.method2 = CHG.beforeWay || ''; }
    if (ed) {
      /* Finishing an open job changes that same closing. Everything not asked
         here is carried over as it was, and it stays with the man whose job
         it is, whoever presses the button. */
      o.id = ed.id;
      if (ed.tech_id) o.person_id = ed.tech_id;
      if (ed.customer_id) o.customer_id = ed.customer_id;
      if (ed.job_id) o.job_id = ed.job_id;
      else if (CHG.viaStop && CHG.job && CHG.job.id) o.job_id = CHG.job.id;
      if (ed.pay_rate != null && ed.pay_rate !== '') o.pay_rate = ed.pay_rate;
      o.sub_amount = ed.sub_amount || 0;
    } else {
      o.id = CHG.newId;                               /* the same id every time, so a retry can never write it twice */
      if (CHG.job && CHG.job.id) o.job_id = CHG.job.id;
      if (CHG.person) o.person_id = CHG.person;       /* he is in that man's app, so it is that man's closing */
    }
    return o;
  }

  /* The closing is written down the moment the money is in. The office - and
     the WhatsApp group - is told when he has finished the screen that follows:
     "Save and finish", "Done", or walking out of it. Until then every save says
     "pending" and the server keeps the closing to itself, so the group gets it
     once, with the parts and his words on it, not before them. `last` is that
     final save. (A closing nobody finishes is let go by the server after a
     quarter of an hour, so none is ever swallowed.) */
  function chgSave(after, last) {
    var docId = CHG.doc, full = CHG.mode === 'full', mine = CHG;
    var o = chgPayload();
    if (!last) o.pending = true;
    CHG.saving = true; CHG.saveErr = '';
    keepSave();
    API.saveClosing(o).then(function () {
      mine.saving = false; mine.saved = true; mine.held = !last; mine.heldPut = null;
      WORK.rows = SIGNED.rows = null; WORK.open = null;
      if (docId && !mine.docDone) {
        mine.docDone = true;
        API.docState(docId, full ? 'closed' : 'booked').catch(function () {});
      }
      if (mine.goNow) {
        /* he walked out while this was still on its way: it is let go as it stands */
        mine.goNow = false;
        if (!last) { mine.held = false; var o2 = JSON.parse(JSON.stringify(o)); delete o2.pending; API.saveClosing(o2).catch(function () {}); }
      }
      else if (after) after();
      else if (CHG === mine && CHG.step === 'done') chgShow();
    }).catch(function (e) {
      mine.goNow = false;
      mine.saving = false; mine.saveErr = (e && e.message) || 'It did not save.';
      if (CHG === mine && CHG.step === 'done') chgShow();
    });
  }

  /* He walked out of the "paid" screen without pressing its button: what is
     written down is told as it stands. A deposit he meant to finish on the
     spot ("Take the rest now") and then left is told as the deposit it is. */
  function chgLetGo() {
    var c = CHG, o = null;
    if (!c) return;
    if (c.step === 'done' && c.paid) {
      if (c.saving) { c.goNow = true; return; }
      if (!c.held || c.saveErr) return;
      try { chgRead(); } catch (e) {}
      o = chgPayload(); c.held = false;
    } else if (c.heldPut) { o = c.heldPut; c.heldPut = null; }
    if (o) API.saveClosing(o).then(function () { WORK.rows = SIGNED.rows = null; WORK.open = null; }).catch(function () {});
  }

  /* nothing collected, or cancelled: a closing with no money in it */
  function chgSaveBare() {
    var o = { id: CHG.newId, customer: CHG.cust, address: CHG.addr, day: today(), status: CHG.mode,
              collected: '', job_total: '', method: '', tip: '', parts_amount: '', parts_paid_by: '',
              job_source: 'aio', note: CHG.det.note || '', amount2: '', method2: '', cash_in: '' };
    if (CHG.person) o.person_id = CHG.person;
    CHG.busy = true; chgShow();
    API.saveClosing(o).then(function () {
      WORK.rows = SIGNED.rows = null; WORK.open = null; CHG = null;
      PAY.off = 0; state.tab = 'pay'; chgHome();
    }).catch(function (e) { CHG.busy = false; CHG.msg = e.message; chgShow(); });
  }

  /* ----- an open job that will not be done -----
     The customer called it off, or it was sold and never happened. The same
     closing is marked cancelled, dated today, and leaves Open jobs. What
     happened with the money already paid is asked and written on it; what was
     kept stays on the closing as collected. The man whose job it was earns
     his share of what was kept; with nothing kept it is on no pay report. */
  function chgCanCancel() { return !!(CHG && CHG.kind === 'open' && CHG.edit && CHG.edit.id); }
  function chgOpt(act, val, on, title) {
    return '<button class="chg-pick' + (on ? ' on' : '') + '" data-act="' + act + '" data-v="' + val + '">' +
      '<i></i><span class="grow"><b>' + title + '</b></span></button>';
  }
  function chgCancelAsk() {
    var before = Number(CHG.before) || 0, h = '';
    if (before > 0) {
      h += '<div class="hd" id="g_cdep">The ' + money(before) + ' he already paid' +
          (CHG.beforeWay ? ' · ' + esc(CHG.beforeWay) : '') + '</div>' +
        chgOpt('chg-cdep', 'back', CHG.cdep === 'back', 'It was given back to him') +
        chgOpt('chg-cdep', 'keep', CHG.cdep === 'keep', 'We keep it') +
        chgOpt('chg-cdep', 'part', CHG.cdep === 'part', 'Part of it was given back');
      if (CHG.cdep === 'part') {
        h += '<div class="card"><label class="f" style="margin-top:0"><span>How much was given back</span>' +
          '<div class="chg-money"><b>$</b><input id="g_cback" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="' +
          esc(CHG.cback || '') + '"></div></label></div>';
      }
    }
    return h + '<div class="card"><label class="f" style="margin-top:0"><span>Why it was cancelled · a few words</span>' +
      '<textarea id="g_cwhy" rows="2">' + esc(CHG.cwhy || '') + '</textarea></label></div>';
  }
  function chgCancelOpen() {
    var ed = CHG.edit, d = CHG.det, before = Number(CHG.before) || 0;
    var back = before > 0 ? (CHG.cdep === 'back' ? before
      : (CHG.cdep === 'part' ? Math.min(before, Math.max(0, r2(CHG.cback))) : 0)) : 0;
    var kept = r2(before - back), why = String(CHG.cwhy || '').replace(/\s+/g, ' ').trim();
    var how = ed.method ? ' (' + ed.method + ')' : '';
    var bits = [d.note || '', 'Cancelled on ' + today() + (why ? ': ' + why : '')];
    if (before > 0) {
      bits.push(back >= before ? 'The ' + money(before) + how + ' already paid was given back to the customer'
        : (back > 0 ? money(back) + ' of the ' + money(before) + how + ' already paid was given back, ' + money(kept) + ' was kept'
                    : 'The ' + money(before) + how + ' already paid was kept'));
    }
    /* Everything not asked here is carried over as it was, and it stays with
       the man whose job it is, whoever presses the button. */
    var o = { id: ed.id, customer: CHG.cust, address: CHG.addr, day: today(), status: 'cancelled',
              job_total: Number(ed.job_total) || 0, collected: kept, method: kept > 0 ? (ed.method || '') : '',
              tip: Number(ed.tip) || '', parts_amount: d.parts, parts_paid_by: d.payer, job_source: d.src || 'aio',
              note: bits.filter(Boolean).join(' | '), amount2: '', method2: '', cash_in: d.cashin,
              sub_amount: ed.sub_amount || 0 };
    if (ed.tech_id) o.person_id = ed.tech_id;
    if (ed.customer_id) o.customer_id = ed.customer_id;
    if (ed.job_id) o.job_id = ed.job_id;
    if (ed.pay_rate != null && ed.pay_rate !== '') o.pay_rate = ed.pay_rate;
    CHG.busy = true; chgShow();
    API.saveClosing(o).then(function () {
      WORK.rows = SIGNED.rows = null; WORK.open = null; CHG = null;
      WORK.filter = 'open'; state.tab = 'estimates'; chgHome();
    }).catch(function (e) { CHG.busy = false; CHG.msg = (e && e.message) || 'It did not save.'; chgShow(); });
  }

  function chgHome() {
    BACK = []; VIEW = { name: 'tab', arg: null }; paintBack();
    render(); window.scrollTo(0, 0);
  }
  function chgFinish() {
    var full = CHG.mode === 'full';
    CHG = null;
    if (full) { PAY.off = 0; state.tab = 'pay'; }
    else { WORK.filter = 'open'; state.tab = 'estimates'; }
    chgHome();
  }

  /* ---------- the invoice and the receipt: one paper ----------
     When money comes in the customer gets one email: what the job is, what
     it cost, what has been paid and what is left, on the company letterhead,
     with the same thing attached as a PDF. A deposit starts the paper; the
     balance finishes that same paper, under the same number. */
  var MAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
  function mailOk(s) { return MAIL_RE.test(String(s || '').trim()); }
  function ivrBase() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }

  /* A ticket's title goes on the invoice only when it reads like words a
     customer would recognise - never a dispatcher's shorthand with a price. */
  function ticketWhat(t) {
    t = String(t || '').trim();
    if (!t || t.length > 60 || /[$#@]|https?:|\btest\b/i.test(t)) return '';
    return /^[A-Za-z0-9 ,.&+\/'()-]+$/.test(t) ? t : '';
  }

  /* The lines of the job, from the estimate behind it. */
  function ivrLinesOf(d) {
    var pl = (d && d.payload) || {}, opts = pl.options || [], tax = lnum(pl.tax);
    var pick = ((d && d.choices) || []).map(Number).filter(function (i) { return !!opts[i]; });
    if (!pick.length && opts.length === 1) pick = [0];
    var lines = [];
    pick.forEach(function (i) {
      var o = opts[i], sub = 0;
      var its = (o.items && o.items.length) ? o.items
        : [{ name: o.title || o.name, desc: o.detail, qty: 1, price: o.price }];
      its.forEach(function (it) {
        if (!it || it.opt) return;
        var q = lnum(it.qty) || 1, p = r2(q * lnum(it.price));
        var nm = String(it.name || '').trim();
        if (!nm && !p) return;
        sub += p;
        lines.push({ title: (nm || 'The work') + (q !== 1 ? ' × ' + q : ''), detail: String(it.desc || ''), price: p });
      });
      var disc = lnum(o.disc);
      if (disc > 0) { lines.push({ title: 'Discount', detail: '', price: -r2(disc) }); sub -= disc; }
      if (tax > 0 && sub > 0) lines.push({ title: 'Tax ' + tax + '%', detail: '', price: r2(sub * tax / 100) });
    });
    return lines;
  }

  /* What the paper needs and nobody should have to type again: the lines of
     the estimate, the customer's email, and - on an open job - the invoice
     the deposit already started. Asked for once, the moment the payment
     begins, so it is there long before the money is. */
  var SCOPE = { id: '', p: null };
  function chgScope() {
    var mine = CHG;
    if (!mine || mine.scopeAsked || mine.noRcpt) return;
    mine.scopeAsked = true;
    function from(d, loose) {
      if (!d) return;
      var pl = d.payload || {}, c = pl.customer || {};
      mine.scope = { title: String(pl.title || '').trim(), lines: ivrLinesOf(d), number: String(d.number || pl.no || ''), est: ivrEstRef(d) };
      if (loose === true) mine.scope.loose = true;
      if (!mine.email && c.email) mine.email = String(c.email).trim();
      if (!mine.phone && c.phone) mine.phone = String(c.phone).trim();
      if (!mine.number && mine.scope.number && mine.kind === 'est') mine.number = mine.scope.number;
    }
    var p = null;
    if (mine.doc) p = API.doc(mine.doc).then(from);
    else if (mine.kind === 'open' && mine.edit) {
      var e = mine.edit;
      var n = function (s) { return String(s || '').split(',')[0].toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); };
      var same = function (d) {
        return (n(e.address) && n(d.address) === n(e.address)) ||
               (!n(e.address) && n(e.customer) && n(d.customer) === n(e.customer));
      };
      p = (WORK.rows ? Promise.resolve(WORK.rows) : API.work()).then(function (list) {
        list = (list || []).filter(same);
        var rc = list.filter(function (d) { return d.kind === 'receipt'; }).slice(0, 4);
        var rank = function (d) {
          var s = String(d.status || '');
          return /booked/.test(s) ? 0 : (/signed/.test(s) ? 1 : (/closed/.test(s) ? 2 : 3));
        };
        var es = list.filter(function (d) {
          return d.kind === 'estimate' && /signed|booked|closed|sent/.test(String(d.status || ''));
        }).sort(function (a, b) { return rank(a) - rank(b); })[0];
        /* the invoice this job's deposit started is the one that names this closing */
        return rc.reduce(function (q, d) {
          return q.then(function (hit) {
            if (hit) return hit;
            return API.doc(d.id).then(function (full) {
              return (full && (full.payload || {}).closing === e.id) ? full : null;
            }).catch(function () { return null; });
          });
        }, Promise.resolve(null)).then(function (inv) {
          if (inv) {
            var ipl = inv.payload || {}, ic = ipl.customer || {};
            mine.inv = { id: inv.id, share: inv.share_id, number: inv.number || '', pl: ipl };
            if (!mine.email && ic.email) mine.email = String(ic.email).trim();
            if (!mine.phone && ic.phone) mine.phone = String(ic.phone).trim();
            /* a paper written before the estimate rode with it: the estimate it names, and no other */
            var named = (!ipl.est && ipl.estimate) ? list.filter(function (d) {
              return d.kind === 'estimate' && d.number === ipl.estimate;
            })[0] : null;
            return named ? API.doc(named.id).then(function (d) {
              var r = ivrEstRef(d);
              if (r) mine.estNow = r;
            }) : null;
          }
          var firm = !!es && /booked|signed|closed/.test(String(es.status || ''));
          return es ? API.doc(es.id).then(function (d) { from(d, !firm); }) : null;
        });
      });
    }
    if (!p) return;
    p = p.catch(function () {}).then(function () { if (CHG === mine) keepSave(); });
    SCOPE = { id: mine.newId, p: p };
  }
  /* Give what was asked for a moment to arrive, and never longer. */
  function chgScopeThen(mine, go) {
    if (!SCOPE.p || SCOPE.id !== mine.newId) { go(); return; }
    var done = false, once = function () { if (!done) { done = true; go(); } };
    SCOPE.p.then(once, once);
    setTimeout(once, 3500);
  }

  /* The paper, as it is saved. */
  function chgIvr(C) {
    C = C || CHG;
    var p = C.paid, total = Number(C.total) || 0, before = Number(C.before) || 0;
    var prev = (C.inv && C.inv.pl) || null, sc = C.scope || {};
    var who = (state.me && state.me.name) || '';
    var full = C.mode === 'full';

    /* the work */
    var lines, title, est;
    if (prev && prev.job && (prev.job.lines || []).length && Math.abs(r2(prev.job.total) - total) < 0.005) {
      lines = prev.job.lines; title = prev.title || ''; est = prev.estimate || '';
    } else {
      title = sc.title || ''; est = C.number || sc.number || '';
      var sl = sc.lines || [];
      var sum = r2(sl.reduce(function (s, l) { return s + (Number(l.price) || 0); }, 0));
      /* a payment that began with its items: they are the lines, as he wrote them */
      var il = chgItemsLive(C).map(function (i) {
        return { title: chgItTitle(i), detail: String(i.desc || ''), price: chgItLine(i) };
      });
      if (il.length && chgDiscOf(C) > 0) il.push({ title: 'Discount', detail: '', price: -chgDiscOf(C) });
      var isum = r2(il.reduce(function (s, l) { return s + l.price; }, 0));
      if (il.length && total > 0 && Math.abs(isum - total) < 0.005) lines = il;
      else if (sl.length && total > 0 && Math.abs(sum - total) < 0.005) lines = sl;
      else {
        /* an estimate at this address that was never accepted and does not add up to this job says nothing about it */
        if (sc.loose) { sl = []; title = ''; est = C.number || ''; }
        var names = sl.filter(function (l) { return l.title && l.price >= 0; }).map(function (l) { return l.title; });
        var head = String(C.what || '').trim() || title || 'Chimney work';
        lines = [{ title: head, detail: (names.length > 1 || (names.length === 1 && names[0] !== head)) ? names.join('\n') : '',
                   price: total > 0 ? total : p.base }];
      }
    }

    /* what was paid before this, and this */
    var pays = (prev && (prev.payments || []).length) ? prev.payments.slice() : [];
    var known = r2(pays.reduce(function (s, x) { return s + (Number(x.work) || 0); }, 0));
    if (before > known + 0.005) {
      pays.push({ on: (C.edit && String(C.edit.day || '').slice(0, 10)) || '',
                  label: pays.length ? 'Payment' : 'Deposit', method: C.beforeWay || '',
                  work: r2(before - known), tip: 0, fee: 0, charged: r2(before - known), by: '' });
    }
    if (p.amount > 0) {
      pays.push({ on: today(),
                  label: full ? (before > 0 ? 'Balance' : 'Payment in full') : (before > 0 ? 'Part payment' : 'Deposit'),
                  method: WAY_RCPT[p.way] || '', work: p.base, tip: p.tip, fee: p.fee, charged: p.amount,
                  by: who, ref: p.txn || '' });
    }
    var sumOf = function (k) { return r2(pays.reduce(function (s, x) { return s + (Number(x[k]) || 0); }, 0)); };
    var tips = sumOf('tip'), fees = sumOf('fee'), works = sumOf('work');
    /* the same figures the way an older reader of this paper expects them */
    var old = [{ title: 'Paid toward the job', detail: '', price: works }];
    if (tips > 0) old.push({ title: 'Tip', detail: 'Thank you', price: tips });
    if (fees > 0) old.push({ title: 'Card processing', detail: '', price: fees });
    /* the estimate this money is paid on rides with the paper */
    var ref = ivrEstOf(C);
    return {
      v: 2,
      customer: { name: C.cust, address: C.addr, phone: C.phone, email: C.email },
      title: title, estimate: est || (ref && ref.number) || '',
      est: (ref && ref.id && ref.share) ? { id: ref.id, share: ref.share, number: ref.number || est || '',
                                           signer: ref.signer || '', signedOn: ref.signedOn || '' } : null,
      closing: (C.edit && C.edit.id) || C.newId,
      job: { lines: lines, total: total > 0 ? total : r2(p.base) },
      payments: pays,
      options: old, paid: sumOf('charged'), method: WAY_RCPT[p.way] || 'Cash', paidOn: today(), by: who
    };
  }

  /* ---------- the estimate he paid on goes with the paper ----------
     The customer keeps one email with everything in it: the invoice, the
     receipt, and the estimate the money was paid on - the file itself, as it
     was signed, behind the invoice in the same PDF, and one tap away from the
     email and from the page. Only an estimate the app is sure of is sent. */
  var EST_DOCS = {};
  function ivrDayOf(iso) {            /* the day in St. Louis, whatever the phone thinks */
    var s = '';
    try { s = new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); } catch (e) {}
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : String(iso || '').slice(0, 10);
  }
  function ivrSignedOn(d) {
    if (!d || !d.signed_at) return '';
    return /^\d{4}-\d{2}-\d{2}$/.test(String(d.sign_date || '')) ? String(d.sign_date) : ivrDayOf(d.signed_at);
  }
  /* what the paper remembers of the estimate: enough to name it and to open it */
  function ivrEstRef(d) {
    if (!d || !d.id || !d.share_id || (d.kind && d.kind !== 'estimate')) return null;
    EST_DOCS[d.id] = d;
    /* an estimate brought over from the old app keeps its number inside it, not on it */
    return { id: d.id, share: d.share_id, number: String(d.number || (d.payload && d.payload.no) || ''),
             signer: d.signed_at ? String(d.signer_name || '').trim() : '', signedOn: ivrSignedOn(d) };
  }
  /* Which estimate this money is paid on, if any: the one the payment was
     started from, the one the paper already names, or one at the same address
     whose lines add up to this very job. Never a guess. */
  function ivrEstOf(C) {
    if (!C) return null;
    if (C.estNow && C.estNow.id) return C.estNow;
    var prev = (C.inv && C.inv.pl) || null, sc = C.scope || {};
    if (prev && prev.est && prev.est.id) return prev.est;
    if (!sc.est || !sc.est.id) return null;
    if (C.doc && C.doc === sc.est.id) return sc.est;
    var total = Number(C.total) || 0, sl = sc.lines || [];
    var sum = r2(sl.reduce(function (s, l) { return s + (Number(l.price) || 0); }, 0));
    return (sl.length && total > 0 && Math.abs(sum - total) < 0.005) ? sc.est : null;
  }
  /* An estimate that was not signed when the payment began may have been
     signed since - he signs, then he pays. Look once more, briefly. */
  function ivrEstFresh(mine, go) {
    var ref = ivrEstOf(mine);
    if (!ref || ref.signedOn) { go(); return; }
    var done = false, once = function () { if (!done) { done = true; go(); } };
    API.doc(ref.id).then(function (d) { var r = ivrEstRef(d); if (r && r.signedOn) mine.estNow = r; }).then(once, once);
    setTimeout(once, 2500);
  }

  /* His signature is a small drawing on a wide pad. The empty pad is cut away
     so that it prints at a size that reads. Whatever goes wrong, the drawing
     is used as it came. */
  function ivrSigTrim(src) {
    return new Promise(function (ok) {
      if (!/^data:image\/png;base64,/.test(String(src || ''))) { ok(''); return; }
      var done = false, out = function (s) { if (!done) { done = true; ok(s); } };
      setTimeout(function () { out(src); }, 1500);
      try {
        var im = new Image();
        im.onload = function () {
          try {
            var w = im.naturalWidth, h = im.naturalHeight;
            if (!(w > 0 && h > 0) || w * h > 6000000) { out(src); return; }
            var c = document.createElement('canvas'); c.width = w; c.height = h;
            var g = c.getContext('2d'); g.drawImage(im, 0, 0);
            var px = g.getImageData(0, 0, w, h).data, x0 = w, y0 = h, x1 = -1, y1 = -1, x, y, i;
            for (y = 0; y < h; y++) {
              for (x = 0; x < w; x++) {
                i = (y * w + x) * 4;
                if (px[i + 3] > 24 && px[i] + px[i + 1] + px[i + 2] < 690) {
                  if (x < x0) x0 = x;
                  if (x > x1) x1 = x;
                  if (y < y0) y0 = y;
                  if (y > y1) y1 = y;
                }
              }
            }
            if (x1 < 0) { out(''); return; }                    /* an empty pad is no signature */
            var m = Math.round(Math.max(w, h) * 0.012) + 2;
            x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
            x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
            var cw = x1 - x0 + 1, ch = y1 - y0 + 1, k = Math.min(1, 900 / cw);
            var c2 = document.createElement('canvas');
            c2.width = Math.max(1, Math.round(cw * k)); c2.height = Math.max(1, Math.round(ch * k));
            c2.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, c2.width, c2.height);
            out(c2.toDataURL('image/png'));
          } catch (e) { out(src); }
        };
        im.onerror = function () { out(src); };
        im.src = src;
      } catch (e) { out(src); }
    });
  }

  /* The estimate as a file: what it says, its photographs, and how it was
     signed. Asked for fresh, so a signature a minute old is on it. It answers
     within a few seconds or not at all, and it never fails loudly. */
  function ivrEstFile(ref) {
    return new Promise(function (ok) {
      if (!ref || !ref.id) { ok(null); return; }
      var d = null, shots = null, over = false, left = 2;
      function fin() {
        if (over) return;
        over = true;
        d = d || EST_DOCS[ref.id] || null;
        var pl = d && d.payload;
        if (!pl || !(pl.options || []).length) { ok(null); return; }
        /* an estimate from the older builder carries one price on the option itself: read it as one line */
        var opts = (pl.options || []).map(function (o) {
          o = o || {};
          if (o.items && o.items.length) return o;
          return { name: o.name || o.title || '', summary: o.summary || '', disc: o.disc,
                   items: [{ name: o.title || o.name || 'The work', desc: o.detail || '', qty: 1, price: o.price, opt: false }] };
        });
        var e = { no: String(d.number || pl.no || ref.number || ''), title: pl.title || '', customer: pl.customer || {},
                  found: pl.found || '', notes: pl.notes || '', tax: pl.tax || '', options: opts,
                  preparedBy: pl.preparedBy || '', visitDate: pl.visitDate || pl.date || '' };
        if (!d.signed_at) { ok({ e: e, photos: shots || [], signed: null }); return; }
        ivrSigTrim(d.signature).then(function (sig) {
          ok({ e: e, photos: shots || [],
               signed: { name: String(d.signer_name || '').trim(), on: ivrSignedOn(d), signature: sig,
                         choices: (d.choices || []).map(Number) } });
        });
      }
      function one() { if (--left <= 0) fin(); }
      setTimeout(fin, 5000);
      API.doc(ref.id).then(function (x) { if (x && x.id) { d = x; EST_DOCS[ref.id] = x; } }).then(one, one);
      API.docPhotos(ref.id).then(function (rows) {
        shots = (rows || []).map(function (r) { return { src: r.data, cap: r.item || '' }; });
      }).then(one, one);
    });
  }

  /* Hand the paper to the mailer. The PDF is the same paper as a file, with
     the estimate behind it; if the phone cannot build it in a few seconds the
     email goes with what there is - the customer never waits on it. */
  function ivrSend(share, pl, number, to, done) {
    var link = rcptLink(share), v = window.IVR.view(pl, number), base = ivrBase();
    var body = { action: 'send', v2: true, key: API.key(), id: share, kind: 'receipt', base: base, to: to,
                 subject: window.IVR.subject(v), message: window.IVR.text(v, link, base) };
    var gone = false, built = false, engine = false;
    function post(pdf) {
      if (gone) return;
      gone = true;
      if (pdf) { body.pdf = pdf.b64; body.pdfName = pdf.fn; } else body.noPdf = true;
      body.html = window.IVR.emailHtml(v, link, { base: base, pdf: !!pdf, estPdf: !!(pdf && pdf.est) });
      fetch(MAILER, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          done(!!(j && j.ok), (j && j.ok) ? '' : ((j && j.error) || 'the mailer did not answer'), !!pdf, !!(pdf && pdf.est));
        })
        .catch(function (e) { done(false, (e && e.message) || 'no signal', false, false); });
    }
    function build(est) {
      if (built || gone) return;
      built = true;
      var out = null;
      try { out = window.AIOPDF.receipt(pl, number, est ? { est: est } : null); } catch (e) { out = null; }
      if (!out) { post(null); return; }
      blobB64(out.blob).then(function (b64) { post({ b64: b64, fn: out.fn, est: !!out.est }); },
                             function () { post(null); });
    }
    var estFile = ivrEstFile(v.est ? pl.est : null);
    var t = setTimeout(function () { if (engine) build(null); else post(null); }, 9000);
    pdfReady().then(function () { engine = true; return estFile; })
      .then(function (est) { clearTimeout(t); build(est); })
      .catch(function () { clearTimeout(t); post(null); });
  }

  function chgRcptMail(mine) {
    var R = mine.rcpt, to = String(mine.email || '').trim();
    if (!R || !R.share || R.sending || !mailOk(to)) return;
    R.sending = true; R.err = '';
    ivrSend(R.share, R.pl, R.number, to, function (ok, err, pdf, est) {
      R.sending = false; R.sent = !!ok; R.to = ok ? to : ''; R.pdf = !!(ok && pdf); R.est = !!(ok && est);
      R.err = ok ? '' : (err || 'the mailer did not answer');
      if (ok && R.id) { API.docSent(R.id).catch(function () {}); WORK.rows = SIGNED.rows = null; }
      chgRepaint(mine);
    });
  }
  /* News about the paper changes only its own box on the paid screen. He may
     be typing the parts or a note right below it, and the screen must not
     move under his thumbs. Anything else on the glass is left alone. */
  function chgRepaint(mine) {
    if (CHG !== mine) return;
    if (mine.step === 'done' && VIEW.name === 'charge') {
      var box = document.getElementById('g_rcptbox');
      if (box) {
        var em = document.getElementById('g_email'), ph = document.getElementById('g_phone');
        if (em) mine.email = em.value.trim();
        if (ph) mine.phone = ph.value.trim();
        var tmp = document.createElement('div');
        tmp.innerHTML = chgRcptBlock();
        var nb = tmp.firstChild;
        if (nb) box.parentNode.replaceChild(nb, box); else box.parentNode.removeChild(box);
      } else { chgRead(); chgShow(); return; }
    }
    keepSave();
  }

  /* Write the paper and send it. The paper is written by itself the moment
     the money is in, so every job with money on it - an open job with a
     deposit as much as a closed one - has its invoice in the list. It is
     emailed by itself when his email is on file; without one it waits,
     ready, for an address or for the button that texts it. */
  function chgRcpt(auto) {
    if (!CHG) return;
    if (!auto) chgRead();
    var mine = CHG, p = mine.paid;
    if (!p || !(p.amount > 0) || mine.noRcpt || mine.rcptBusy) return;
    var ok = mailOk(mine.email);
    if (!auto && !ok && !mine.phone) { alert('Put his email or his mobile in, and the invoice can go to him.'); return; }
    if (!auto && mine.email && !ok) { alert('That email does not look right. Check it and send again.'); return; }
    if (mine.rcpt && mine.rcpt.share) {          /* already written: this is "send it" or "send it again" */
      mine.rcpt.sent = false;
      /* an address put in after the paper was written goes onto the paper before it goes out */
      var pcu = (mine.rcpt.pl && mine.rcpt.pl.customer) || null;
      if (pcu && mine.rcpt.id && (String(pcu.email || '') !== String(mine.email || '') || String(pcu.phone || '') !== String(mine.phone || ''))) {
        pcu.email = mine.email || ''; pcu.phone = mine.phone || '';
        API.saveDoc({ id: mine.rcpt.id, kind: 'receipt', title: mine.cust || '', payload: mine.rcpt.pl })
          .catch(function () {})                 /* the email still goes; the paper keeps what it had */
          .then(function () { WORK.rows = SIGNED.rows = null; chgRcptMail(mine); chgRepaint(mine); });
        return;
      }
      chgRcptMail(mine);
      chgRepaint(mine);
      return;
    }
    mine.rcptBusy = true; mine.rcptErr = '';
    if (!auto) chgRepaint(mine);
    chgScopeThen(mine, function () { ivrEstFresh(mine, function () {
      var pl;
      try { pl = chgIvr(mine); }
      catch (e) {
        mine.rcptBusy = false; mine.rcptErr = 'It could not be written.';
        chgRepaint(mine);
        return;
      }
      var save = function (id) {
        return API.saveDoc({ id: id || '', kind: 'receipt', title: mine.cust || '', payload: pl });
      };
      var first = (mine.inv && mine.inv.id) || '';
      save(first).catch(function (e) {
        /* the paper the deposit started belongs to somebody else's phone: start a new one */
        if (!first) throw e;
        return save('');
      }).then(function (r) {
        mine.rcptBusy = false;
        mine.rcpt = { id: r.id, share: r.share_id, number: r.number || (mine.inv && mine.inv.number) || '',
                      pl: pl, sent: false, sending: false, err: '', to: '' };
        WORK.rows = SIGNED.rows = null;
        chgRcptMail(mine);
        chgRepaint(mine);
      }).catch(function (e) {
        mine.rcptBusy = false; mine.rcptErr = (e && e.message) || 'It did not save.';
        chgRepaint(mine);
      });
    }); });
  }
  function chgRcptAuto() {
    if (CHG && CHG.paid && CHG.paid.amount > 0 && !CHG.noRcpt && !CHG.rcpt) chgRcpt(true);
  }

  function chgRcptBlock() {
    var p = CHG.paid, R = CHG.rcpt;
    if (!(p.amount > 0) || CHG.noRcpt) return '';
    var ok = mailOk(CHG.email);
    var h = '<div id="g_rcptbox"><div class="hd">Invoice &amp; receipt for the customer</div><div class="card">';
    if (R && R.share) {
      var link = rcptLink(R.share), first = String(CHG.cust || '').trim().split(/\s+/)[0];
      var text = (first ? first + ', ' : '') + 'thank you — ' + money(p.amount) +
                 ' received. Here is your invoice and receipt from AIO Pro Chimney: ' + link;
      h += '<b>' + (R.number ? esc(R.number) + ' · ' : '') + (R.sent ? 'sent' : 'ready') + '</b><div class="s" id="g_rcptsay">' +
        (R.sent ? 'Emailed to ' + esc(R.to || CHG.email) + ' — the invoice and the receipt in one' + (R.pdf ? (R.est ? ', with the PDF and the estimate he paid on.' : ', with the PDF.') : '.')
          : (R.err ? 'The email did not go: ' + esc(R.err)
            : (R.sending ? 'Sending it to ' + esc(CHG.email) + '…'
              : 'No email on it yet — put it in below, or text him the link.'))) + '</div>' +
        '<div style="margin-top:8px"><a class="lnk" target="_blank" rel="noopener" href="' + esc(link) + '">Open it</a></div>';
      if (!R.sending && !R.sent) {
        h += '<label class="f"><span>Email</span><input id="g_email" type="email" inputmode="email" value="' + esc(CHG.email || '') + '"></label>' +
          '<button class="btn" data-act="chg-rcpt" style="margin-top:12px">' + (R.err ? 'Send the email again' : 'Email it to him') + '</button>';
      }
      h += (CHG.phone ? '<a class="btn" style="margin-top:12px" href="sms:' + esc(tel(CHG.phone)) + '?&body=' +
          encodeURIComponent(text) + '">Text it to him</a>' : '');
    } else if (CHG.rcptBusy) {
      h += '<b>Writing the invoice…</b><div class="s">' +
        (ok ? 'It goes to ' + esc(CHG.email) + ' by itself.' : 'One moment.') + '</div>';
    } else {
      h += (CHG.rcptErr ? '<div class="ainote bad" style="margin:0 0 8px">It was not written: ' + esc(CHG.rcptErr) + '</div>' : '') +
        '<div class="s" style="margin-bottom:10px">One email: the invoice and the receipt together, with a PDF.</div>' +
        '<div class="btns2">' +
        '<label class="f" style="margin:0"><span>Email</span><input id="g_email" type="email" inputmode="email" value="' + esc(CHG.email || '') + '"></label>' +
        '<label class="f" style="margin:0"><span>Mobile</span><input id="g_phone" type="tel" inputmode="tel" value="' + esc(CHG.phone || '') + '"></label></div>' +
        '<button class="btn" data-act="chg-rcpt" style="margin-top:14px">Send him the invoice &amp; receipt</button>';
    }
    return h + '</div></div>';
  }

  function chgDoneScreen() {
    var p = CHG.paid, full = CHG.mode === 'full', d = CHG.det;
    var left = full ? 0 : r2((Number(CHG.total) || 0) - (Number(CHG.before) || 0) - p.base);
    var how = WAY_SAY[p.way] || '';
    var h = '<div class="card paid-card"><div class="paid-tick">✓</div>' +
      '<div class="paid-big">' + (p.amount > 0 ? money(p.amount) + ' paid' : 'Job closed') + '</div>' +
      (how && p.amount > 0 ? '<div class="paid-sum">by ' + esc(how) + '</div>' : '') +
      '<div class="s">' + esc(CHG.cust || '') + (CHG.addr ? ' · ' + esc(CHG.addr) : '') + '</div>' +
      (p.tip > 0 || p.fee > 0 ? '<div class="chg-split">' +
        '<span>The work <b>' + money(p.base) + '</b></span>' +
        (p.tip > 0 ? '<span>Tip <b>' + money(p.tip) + '</b></span>' : '') +
        (p.fee > 0 ? '<span>Card fee <b>' + money(p.fee) + '</b></span>' : '') + '</div>' : '') +
      (p.offline ? '<div class="s" style="margin-top:8px">Square took it offline. It will show in Square when the phone is back on the network.</div>' : '') +
      '</div>';

    if (CHG.saving) h += '<div class="card"><div class="s">Writing it down…</div></div>';
    else if (CHG.saveErr) {
      h += '<div class="card chg-bad"><b>' + (CHG.saved ? 'It is written down, but what you added here is not saved yet.'
                                                         : 'The money is in, but it is not written down yet.') + '</b>' +
        '<div class="s">' + esc(CHG.saveErr) + '</div>' +
        '<button class="btn primary" data-act="chg-resave" style="margin-top:12px">Try again</button></div>';
    } else {
      h += '<div class="card good-note"><b>' + (full ? 'Paid in full' : 'The job is open') + '</b><div class="s">' +
        (full ? 'It is on the weekly report, dated today.'
              : money(left) + ' is still to take. It waits under Open jobs until the rest is in.') + '</div></div>';
      if (CHG.held) {
        h += '<div class="card" id="g_goes"><div class="s">' +
          (full ? 'Put in the parts and your note below, then press <b>Save and finish</b>. That is when the closing goes to the WhatsApp group &mdash; once, with everything on it.'
                : 'Press <b>Done</b> and the deposit goes to the open-jobs group. If he pays the rest right now, press <b>Take the rest now</b> &mdash; then it goes out as one closing.') +
          '</div></div>';
      }
    }

    h += chgRcptBlock();

    if (full) {
      var cash = p.way === 'cash' || CHG.beforeWay === 'cash' || Number(d.cashin) > 0;
      h += '<div class="hd">For the weekly report</div><div class="card">' +
        '<div class="btns2">' +
          '<label class="f" style="margin:0"><span>Parts</span><input id="g_parts" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="' + esc(d.parts || '') + '"></label>' +
          '<label class="f" style="margin:0"><span>Who paid for them</span><select id="g_payer">' +
            '<option value="">&mdash;</option>' +
            '<option value="office"' + (d.payer === 'office' ? ' selected' : '') + '>The company</option>' +
            '<option value="tech"' + (d.payer === 'tech' ? ' selected' : '') + '>I did, out of pocket</option></select></label>' +
        '</div>' +
        (CHG.srcAuto
          ? '<div class="chg-line"><span>Where the job came from</span><b>' +
              (d.src === 'supplier' ? esc((CHG.job && CHG.job.co) || 'A dispatcher') : 'Our own lead') + '</b></div>' +
            '<div class="s" style="margin:2px 2px 0">Taken from the ticket.</div>'
          : '<label class="f"><span>Where the job came from</span><select id="g_src">' +
              '<option value="aio"' + (d.src !== 'supplier' ? ' selected' : '') + '>Our own lead</option>' +
              '<option value="supplier"' + (d.src === 'supplier' ? ' selected' : '') + '>A dispatcher</option></select></label>') +
        (cash ? '<label class="f"><span>Cash already handed to the office</span><input id="g_cashin" type="number" inputmode="decimal" step="0.01" placeholder="0.00" value="' + esc(d.cashin || '') + '"></label>' : '') +
        '<label class="f"><span>Note</span><textarea id="g_dnote">' + esc(d.note || '') + '</textarea></label>' +
        '</div>';
    }

    h += chgPhotoCard();

    h += '<div class="actions">' +
      '<button class="btn primary" data-act="chg-finish"' + (CHG.saving ? ' disabled' : '') + '>' + (full ? 'Save and finish' : 'Done') + '</button>' +
      (!full && CHG.saved ? '<button class="btn" data-act="chg-rest">Take the rest now</button>' : '') +
      '</div>';
    show(h);
    chgPhotoLoad();
  }

  /* ----- photos of the job: before and after -----
     Not a must. He adds what he has on the screen that follows the money,
     and each one goes to the office the moment it is chosen - shrunk first,
     a phone's photo is several megabytes. The closing itself remembers only
     a small picture of each, so the page stays light and can be put back. */
  var PH_MAX = 16;
  function chgPhotoId() { return CHG ? ((CHG.edit && CHG.edit.id) || CHG.newId || '') : ''; }
  function chgPhotoCard() {
    if (!CHG || !CHG.saved) return '';
    return '<div class="hd">Photos of the job</div><div class="card" id="g_ph">' + chgPhotoIn() + '</div>';
  }
  function chgPhotoIn() {
    var L = CHG.photos || [];
    var h = '<div class="s">Not a must. Add what you have &mdash; before, after, or both.</div>';
    ['before', 'after'].forEach(function (k) {
      var mine = L.filter(function (p) { return p.kind === k; });
      h += '<div class="phrow"><div class="phk">' + (k === 'before' ? 'Before' : 'After') + (mine.length ? ' &middot; ' + mine.length : '') + '</div><div class="phs">';
      mine.forEach(function (p) {
        h += '<span class="ph1"><img src="' + esc(p.thumb) + '" alt="">' +
             '<button class="phx" data-act="chg-ph-del" data-id="' + esc(p.id) + '" aria-label="Take this photo off">&times;</button></span>';
      });
      h += '<label class="phadd">+ Add<input type="file" accept="image/*" multiple data-ph="' + k + '" hidden></label></div></div>';
    });
    if (CHG.phBusy) h += '<div class="s" id="g_phbusy" style="margin-top:10px">Sending ' + CHG.phBusy + (CHG.phBusy === 1 ? ' photo' : ' photos') + '&hellip;</div>';
    if (CHG.phErr) h += '<div class="chg-msg" id="g_pherr">' + esc(CHG.phErr) + '</div>';
    return h;
  }
  function chgPhotoPaint() {
    var b = document.getElementById('g_ph');
    if (b && CHG) b.innerHTML = chgPhotoIn();
    keepSave();
  }
  /* a photo made small: `max` on its long side, as a JPEG */
  function photoShrink(img, max, q) {
    var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (w >= h && w > max) { h = Math.round(h * max / w); w = max; }
    else if (h > w && h > max) { w = Math.round(w * max / h); h = max; }
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/jpeg', q);
  }
  function chgPhotoPick(input) {
    var kind = input.getAttribute('data-ph'), files = [].slice.call(input.files || []), mine = CHG, id = chgPhotoId();
    input.value = '';
    if (!mine || !id || !files.length || (kind !== 'before' && kind !== 'after')) return;
    try { chgRead(); } catch (e) {}                    /* what he had typed stays typed */
    mine.photos = mine.photos || [];
    var room = PH_MAX - mine.photos.length - (mine.phBusy || 0);
    mine.phErr = files.length > room ? 'A closing holds ' + PH_MAX + ' photos. The rest were left out.' : '';
    files = files.slice(0, Math.max(0, room));
    mine.phBusy = (mine.phBusy || 0) + files.length;
    chgPhotoPaint();
    files.forEach(function (f) {
      var img = new Image(), url = URL.createObjectURL(f);
      function done(err) {
        URL.revokeObjectURL(url);
        mine.phBusy = Math.max(0, (mine.phBusy || 1) - 1);
        if (err) mine.phErr = err;
        if (CHG === mine) chgPhotoPaint();
      }
      img.onload = function () {
        var big, small;
        try { big = photoShrink(img, 1280, 0.72); small = photoShrink(img, 220, 0.6); }
        catch (e) { done('That photo could not be read.'); return; }
        API.closingPhotoPut(id, kind, big).then(function (r) {
          mine.photos.push({ id: (r && r.id) || '', kind: kind, thumb: small });
          done('');
        }).catch(function (e) { done('A photo was not saved: ' + ((e && e.message) || 'no answer') + '. Add it again.'); });
      };
      img.onerror = function () { done('That file is not a photo.'); };
      img.src = url;
    });
  }
  function chgPhotoDel(id) {
    var mine = CHG;
    if (!mine || !id) return;
    API.closingPhotoDel(id).then(function () {
      mine.photos = (mine.photos || []).filter(function (p) { return p.id !== id; });
      mine.phErr = '';
      if (CHG === mine) chgPhotoPaint();
    }).catch(function (e) {
      mine.phErr = 'It was not taken off: ' + ((e && e.message) || 'no answer') + '.';
      if (CHG === mine) chgPhotoPaint();
    });
  }
  /* An open job finished today may have photos from the day of its deposit: they are shown, once. */
  function chgPhotoLoad() {
    var mine = CHG, id = chgPhotoId();
    if (!mine || !mine.saved || !mine.edit || mine.phLoaded || !id) return;
    mine.phLoaded = true;
    API.closingPhotos(id).then(function (rows) {
      var have = {};
      (mine.photos || []).forEach(function (p) { have[p.id] = true; });
      (rows || []).filter(function (p) { return p && p.id && !have[p.id] && /^data:image\//.test(String(p.data || '')); }).forEach(function (p) {
        var img = new Image();
        img.onload = function () {
          var small = '';
          try { small = photoShrink(img, 220, 0.6); } catch (e) { return; }
          mine.photos = mine.photos || [];
          if (mine.photos.some(function (x) { return x.id === p.id; })) return;
          mine.photos.push({ id: p.id, kind: p.kind === 'before' ? 'before' : 'after', thumb: small });
          if (CHG === mine) chgPhotoPaint();
        };
        img.src = p.data;
      });
    }).catch(function () { mine.phLoaded = false; });
  }

  /* A deposit just taken, and he pays the rest on the spot: the open job is
     picked straight back up. */
  function chgRest() {
    var o = chgPayload(), was = CHG, R = was.rcpt;
    openClose({ id: o.id, customer: o.customer, address: o.address, job_total: o.job_total, collected: o.collected,
                method: o.method, day: o.day, status: 'deposit', tip: o.tip, note: o.note,
                parts_amount: o.parts_amount, parts_paid_by: o.parts_paid_by, job_source: o.job_source, cash_in: o.cash_in,
                tech_id: o.person_id || (state.me && state.me.person_id) || '',
                customer_id: o.customer_id || '', job_id: o.job_id || '',
                pay_rate: o.pay_rate, sub_amount: o.sub_amount || 0 },
              { email: was.email, phone: was.phone, number: was.number, what: was.what, scope: was.scope || null,
                items: was.items || null,
                inv: (R && R.id) ? { id: R.id, share: R.share, number: R.number, pl: R.pl } : null,
                scopeAsked: !!((R && R.id) || was.scope) });
    if (was.held && CHG && CHG !== was) CHG.heldPut = o;
    if (was.photos && was.photos.length && CHG && CHG !== was) { CHG.photos = was.photos; CHG.phLoaded = true; }
  }

  /* ---------- Square: the card page, opened over this one ----------
     The page cannot read a card itself, so Square makes a page the customer
     pays on and we show it over this one. He never leaves the app. The
     account token stays in the office database - this file is public. */

  var SQ = { on: null, busy: false, link: '', id: '', amount: 0, open: false, msg: '' };

  /* The bar under Square's own page. "He paid" is Square's to say: it is
     asked, and its yes records the payment. If it says no, or cannot be
     asked, nothing is written down on a press of the thumb - his word is
     taken only with the amount typed, and the closing is marked for the
     office. (An invoice of the older kind keeps its plain button.) */
  function sqBot() {
    var chg = SQ.from === 'chg';
    return (SQ.msg ? '<div class="chg-msg" id="sq_msg">' + esc(SQ.msg) + '</div>' : '') +
      (chg && SQ.hand
        ? '<label class="f"><span>The amount his screen shows as paid</span>' +
            '<input id="sq_amt" type="number" inputmode="decimal" step="0.01" placeholder="0.00"></label>' +
          '<button class="btn" data-act="sq-hand">Record it by hand</button>' +
          '<button class="btn" data-act="sq-done"' + (SQ.busy ? ' disabled' : '') + '>Ask Square again</button>'
        : '<button class="btn primary" data-act="sq-done"' + (SQ.busy ? ' disabled' : '') + '>He paid ' + money(SQ.amount) + '</button>') +
      '<button class="btn ghost" data-act="sq-fail">It did not go through</button>';
  }
  /* only the bar is drawn again: Square's page, and the card being typed into it, stay as they are */
  function sqBotPaint() { var b = document.getElementById('sq_bot'); if (b) b.innerHTML = sqBot(); }
  function sqSheet() {
    var el = document.getElementById('sqsheet');
    if (!SQ.open) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'sqsheet'; document.body.appendChild(el); }
    el.className = 'sheet';
    el.innerHTML =
      '<div class="sheet-top"><div><b>Card payment</b><div class="s">' + money(SQ.amount) + ' · on this phone</div></div>' +
        '<button class="btn ghost" data-act="sq-close">Close</button></div>' +
      '<iframe src="' + esc(SQ.link) + '" title="Square card payment"></iframe>' +
      '<div class="sheet-bot" id="sq_bot">' + sqBot() + '</div>';
  }
  function sqAsk() {
    var L = (CHG && CHG.link) || {};
    if (!CHG || CHG.step !== 'review' || SQ.busy) return;
    SQ.busy = true; SQ.msg = 'Asking Square…'; sqBotPaint();
    API.squareCheck(L.order, L.id).then(function (r) {
      SQ.busy = false;
      if (!SQ.open || SQ.from !== 'chg') return;
      if (r && r.paid) { SQ.msg = ''; SQ.hand = false; sqDone(); return; }
      SQ.msg = 'Square says this has not been paid yet. Nothing is recorded.'; SQ.hand = true; sqBotPaint();
    }).catch(function () {
      SQ.busy = false;
      if (!SQ.open || SQ.from !== 'chg') return;
      SQ.msg = 'Square could not be asked just now. Nothing is recorded.'; SQ.hand = true; sqBotPaint();
    });
  }
  function sqHand() {
    if (!CHG || CHG.step !== 'review' || SQ.from !== 'chg' || !SQ.hand) return;
    var e = document.getElementById('sq_amt'), v = e ? r2(e.value) : 0, w = r2(SQ.amount);
    if (!(v > 0) || Math.abs(v - w) > 0.004) {
      SQ.msg = 'That is not the amount of this payment. Record it only if his screen shows ' + money(w) + ' as paid.';
      sqBotPaint(); return;
    }
    CHG.byHand = true; SQ.msg = ''; SQ.hand = false;
    sqDone();
  }
  function sqDone() {
    SQ.open = false; sqSheet();
    if (SQ.from === 'invoice') {
      SQ.from = null;
      INV.paid = SQ.amount;
      INV.method = 'Card (Square)';
      invScreen();
      if (mailOk(INV.email) && !INV.rcptShare) invReceipt();
      return;
    }
    SQ.from = null;
    if (CHG && CHG.step === 'review') chgPaid({});
  }
  function sqFail() {
    SQ.open = false; sqSheet();
    if (SQ.from === 'invoice') { SQ.from = null; return; }
    SQ.from = null;
    if (CHG && CHG.step === 'review') {
      CHG.msg = 'Nothing was taken. Try again, or take it another way.';
      chgShow();
    }
  }
  /* When Square take the card they send the customer to a page of ours
     inside the same frame. That page is on our own origin, so it can speak
     - and that is what turns "he says it worked" into the app knowing. */
  window.addEventListener('message', function (ev) {
    if (!ev || !ev.data || ev.data.aioPaid !== true) return;
    if (String(ev.origin || '') !== location.origin) return;
    if (!SQ.open) return;
    sqDone();
  });

  function sqCheck() {
    if (SQ.on !== null) return;
    API.squareStatus().then(function (r) { SQ.on = !!(r && r.connected); })
      .catch(function () { SQ.on = null; });
  }

  /* ---------- estimates ----------
     The estimate is where the money is won or lost, so it gets room: what we
     found, the options the customer may choose from, and a signature page
     that updates its own total as he ticks. */

  function estMoney(n) {
    var v = Number(n || 0);
    return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function estWhere(d) {
    if (d.signed_at) return { cls: 'ok', txt: 'signed' };
    if (d.opened_at) return { cls: 'warn', txt: 'opened' + (d.open_count > 1 ? ' ×' + d.open_count : '') };
    if (d.sent_at) return { cls: '', txt: 'sent' };
    return { cls: 'quiet', txt: 'draft' };
  }

  /* My Work - everything he has produced, split the way he asked: invoices,
     estimates, inspections and reports, each with its date and the file
     itself one tap away. */

  var WORK = { rows: null, q: '', filter: 'all', open: null, names: {}, at: 0, busy: 0, timer: 0 };

  var WORK_KINDS = [
    { key: 'invoice',    label: 'Invoices',               match: ['invoice', 'receipt'] },
    { key: 'estimate',   label: 'Estimates',              match: ['estimate'] },
    { key: 'inspection', label: 'Inspections & reports',  match: ['inspection', 'report'] }
  ];
  var KIND_NAME = { estimate: 'Estimate', inspection: 'Inspection', report: 'Inspection report',
                    invoice: 'Invoice', receipt: 'Invoice & receipt' };

  /* The day a paper was made, on his own clock. */
  function workDay(s) {
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return String(s);
    var d = new Date(s);
    return isNaN(d) ? '' : iso(d);
  }
  function dayTitle(k) {
    if (!k) return 'No date';
    var x = new Date(k + 'T12:00:00');
    var same = x.getFullYear() === new Date().getFullYear();
    var t = x.toLocaleDateString('en-US', same
      ? { weekday: 'long', month: 'short', day: 'numeric' }
      : { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
    if (k === today()) t += ' \u00b7 today';
    else if (k === addDays(today(), -1)) t += ' \u00b7 yesterday';
    return t;
  }

  /* Open jobs: a deposit is in, the rest is not. Each man sees his own; the
     owner and the office see everybody's, with the man's name on it. */
  function openMine() {
    if (!WORK.open) return null;
    var who = window.AS_PERSON || (isOffice() ? '' : ((state.me && state.me.person_id) || ''));
    return WORK.open.filter(function (c) {
      return c.status === 'deposit' && (!who || c.tech_id === who);
    }).sort(function (a, b) { return String(b.day || '').localeCompare(String(a.day || '')); });
  }

  function openRow(c) {
    var total = Number(c.job_total) || 0, dep = Number(c.collected) || 0;
    var left = total > dep ? total - dep : 0;
    var by = WORK.names[c.tech_id] || '';
    return '<div class="card wrow ojrow" data-oj="' + esc(c.id) + '">' +
      '<div class="row"><div class="grow">' +
        '<div class="t ellipsis">' + esc(c.customer || '(no name)') + '</div>' +
        '<div class="s ellipsis">' + esc(c.address || '') + '</div>' +
        '<div class="tl-meta">Deposit ' + esc(pretty(c.day)) +
          (isOffice() && by ? ' \u00b7 ' + esc(by) : '') + '</div>' +
      '</div>' +
      '<div class="estright">' +
        (left ? '<div class="estsum">' + estMoney(left) + '</div><span class="pill warn">still to take</span>'
              : '<span class="pill warn">open</span>') +
      '</div></div>' +
      '<div class="s" style="margin-top:8px">' +
        (total ? 'Job ' + estMoney(total) + ' \u00b7 ' : '') + estMoney(dep) + ' in so far</div>' +
      (c.note ? '<div class="s" style="margin-top:4px">' + esc(c.note) + '</div>' : '') +
      '<div class="ojmore">Open the job \u00b7 papers, signature, photos \u203a</div>' +
      '<div class="wfoot wrap2"><button class="lnk" data-act="open-close" data-id="' + esc(c.id) +
        '">Take the rest \u00b7 close it</button>' +
        '<button class="lnk danger" data-act="open-cancel" data-id="' + esc(c.id) +
        '">The job was cancelled</button></div>' +
      '</div>';
  }

  /* An open job, opened. Who the customer is and how to call him; the papers tied to the job - the
     estimate he signed, by whom and when, the inspection, the invoice & receipt of the deposit - each
     with where it stands and the file itself; the work on it; its photos; and from here the rest is
     taken, or the job is cancelled. The papers are the server's own reading of the job (the same the
     WhatsApp bot sends with a closing); the owner and the office may open any job, a man only his. */
  var OJ = { id: '', papers: null };
  function ojFind(id) {
    return (WORK.open || []).filter(function (x) { return x.id === id; })[0] || null;
  }
  function openJobScreen(id) {
    mark('openjob', id);
    if (state.tab !== 'estimates') { state.tab = 'estimates'; try { tabsPaint(); } catch (e) {} }
    var c = ojFind(id);
    titleEl.textContent = (c && c.customer) || 'Open job';
    if (OJ.id !== id) OJ = { id: id, papers: null };
    if (c && OJ.papers) { ojDraw(c, OJ.papers); return; }
    loading('the job');
    (c ? Promise.resolve(c) : API.closings().then(function (cl) {
      WORK.open = cl || [];
      return ojFind(id);
    })).then(function (cc) {
      if (VIEW.name !== 'openjob' || VIEW.arg !== id) return;
      if (!cc) {
        show('<div class="empty">This job is not on the open list any more.</div>' +
             '<div class="actions"><button class="btn ghost" data-act="oj-back">Back</button></div>');
        return;
      }
      titleEl.textContent = cc.customer || 'Open job';
      return API.closingPapers(id).then(function (p) { return p || {}; }, function (e) {
        return { err: (e && e.message) || 'they could not be read' };
      }).then(function (p) {
        if (VIEW.name !== 'openjob' || VIEW.arg !== id) return;
        if (!p.err) OJ.papers = p;
        ojDraw(cc, p);
      });
    }).catch(gate);
  }
  function ojWhen(s) {
    if (!s) return '';
    var d = new Date(s);
    if (isNaN(d)) return '';
    return workDate(s) + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function ojPaper(d) {
    var kind = d.kind === 'receipt' ? 'Invoice & receipt' : (KIND_NAME[d.kind] || d.kind || 'Paper');
    var signed = d.signed === true || d.signed === 'true' || !!d.signed_at;
    var opened = Number(d.opened) || 0, sent = d.sent === true || d.sent === 'true' || !!d.sent_at;
    var w = signed ? { cls: 'ok', txt: 'signed' }
          : (opened ? { cls: 'ok', txt: 'opened \u00d7' + opened }
          : (sent ? { cls: 'quiet', txt: 'sent' } : { cls: 'quiet', txt: 'not sent' }));
    var lines = '';
    if (signed) lines += '<div class="tl-meta sgn">Signed by ' + esc(String(d.signer || '').trim() || 'the customer') +
      (d.signed_at ? ' \u00b7 ' + esc(ojWhen(d.signed_at)) : '') + '</div>';
    else if (sent) lines += '<div class="tl-meta">Sent' + (d.sent_at ? ' ' + esc(ojWhen(d.sent_at)) : '') +
      (opened ? ' \u00b7 opened' + (d.opened_at ? ' ' + esc(ojWhen(d.opened_at)) : '') : ' \u00b7 not opened yet') + '</div>';
    if (d.kind === 'receipt') lines += '<div class="tl-meta">The receipt of the money taken on this job</div>';
    var tap = d.kind === 'estimate' || d.kind === 'inspection';
    var file = d.share ? workFile({ share_id: d.share, kind: d.kind }) : '';
    return '<div class="card wrow"' + (tap ? ' data-doc="' + esc(d.id) + '"' : '') + '>' +
      '<div class="row"><div class="grow">' +
        '<div class="t">' + esc(kind) + (d.number ? ' \u00b7 ' + esc(d.number) : '') + '</div>' +
        (d.by ? '<div class="tl-meta">By ' + esc(d.by) + (d.at ? ' \u00b7 ' + esc(workDate(d.at)) : '') + '</div>' : '') +
        lines +
      '</div>' +
      '<div class="estright">' +
        (Number(d.total) > 0 ? '<div class="estsum">' + estMoney(d.total) + '</div>' : '') +
        '<span class="pill ' + w.cls + '">' + w.txt + '</span>' +
      '</div></div>' +
      ((file || tap) ? '<div class="wfoot">' + file +
        (tap ? '<button class="lnk" data-act="oj-doc" data-id="' + esc(d.id) + '"' + (file ? ' style="margin-left:18px"' : '') + '>' +
               (signed && d.kind === 'estimate' ? 'What was signed' : 'See it') + '</button>' : '') + '</div>' : '') +
      '</div>';
  }
  function ojDraw(c, p) {
    var total = Number(c.job_total) || 0, dep = Number(c.collected) || 0;
    var left = total > dep ? total - dep : 0;
    var by = WORK.names[c.tech_id] || '';
    var phone = String(p.phone || '').trim() ||
      ((String(c.note || '').match(/\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/) || [])[0] || '');
    var how = String(c.method || '').toLowerCase();
    how = how === 'card' ? 'card' : (how === 'cash' || how === 'check' || how === 'zelle' ? how : '');
    var h = '<div class="card">' +
      '<div class="row"><div class="grow">' +
        '<div class="t">' + esc(c.customer || '(no name)') + '</div>' +
        '<div class="s">' + esc(c.address || '') + '</div>' +
        '<div class="tl-meta">Deposit ' + esc(pretty(c.day)) + (by ? ' \u00b7 ' + esc(by) : '') + '</div>' +
      '</div>' +
      '<div class="estright">' +
        (left ? '<div class="estsum">' + estMoney(left) + '</div><span class="pill warn">still to take</span>'
              : '<span class="pill warn">open</span>') +
      '</div></div>' +
      '<div class="s" style="margin-top:8px">' + (total ? 'Job ' + estMoney(total) + ' \u00b7 ' : '') +
        estMoney(dep) + ' in so far' + (how ? ' (' + how + ')' : '') + '</div>' +
      (c.note ? '<div class="s" style="margin-top:4px">' + esc(c.note) + '</div>' : '') +
      (phone ? '<div class="wfoot"><a class="lnk" href="tel:' + esc(tel(phone)) + '" data-name="' + esc(c.customer || '') + '">Call ' + esc(phone) + '</a></div>' : '') +
      '</div>';
    var L = Array.isArray(p.papers) ? p.papers : [];
    h += '<div class="hd">Papers</div>';
    if (p.err) h += '<div class="card"><div class="s">The papers could not be read just now (' + esc(p.err) + ').</div>' +
      '<div class="wfoot"><button class="lnk" data-act="oj-again">Try again</button></div></div>';
    else if (!L.length) h += '<div class="card"><div class="s">No paper of the app is tied to this job: no estimate was signed in the app ' +
      'and no receipt was written for it. It was put in by hand, or from the WhatsApp group.</div></div>';
    L.forEach(function (d) { h += ojPaper(d); });
    var W = (Array.isArray(p.lines) ? p.lines : []).filter(function (x) { return x && String(x.title || '').trim(); });
    if (W.length) {
      h += '<div class="hd">The work</div><div class="card">';
      W.forEach(function (x, i) {
        h += '<div class="row ojline"' + (i ? '' : ' style="border-top:0;padding-top:0"') + '><div class="grow">' + esc(x.title) + '</div>' +
          (Number(x.price) ? '<div class="estsum">' + estMoney(x.price) + '</div>' : '') + '</div>';
      });
      h += '</div>';
    }
    if (Number(p.photos) > 0) {
      h += '<div class="hd">Photos</div><div class="card"><button class="lnk" data-act="ph-view" data-id="' + esc(c.id) + '">' +
        'Photos \u00b7 ' + Number(p.photos) + '</button></div>';
    }
    h += '<div class="actions">' +
      '<button class="btn primary" data-act="open-close" data-id="' + esc(c.id) + '">Take the rest \u00b7 close it</button>' +
      '<button class="btn ojcancel" data-act="open-cancel" data-id="' + esc(c.id) + '">The job was cancelled</button>' +
      '</div>';
    show(h);
  }

  function workDate(s) {
    if (!s) return '';
    var d = new Date(s);
    if (isNaN(d)) return '';
    var now = new Date();
    var same = d.getFullYear() === now.getFullYear();
    return d.toLocaleDateString('en-US', same
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function workFile(d) {
    if (!d.share_id) return '';
    var page = (d.kind === 'inspection' || d.kind === 'report') ? 'report.html'
             : (d.kind === 'receipt' ? 'receipt.html' : 'sign.html');
    return '<a class="lnk wfile" target="_blank" rel="noopener" href="' + page + '?d=' + esc(d.share_id) + '">Open the file</a>';
  }

  function workRow(d) {
    var w = estWhere(d);
    if (d.kind === 'receipt') w = d.sent_at ? { cls: 'ok', txt: 'sent' } : { cls: 'quiet', txt: 'not sent' };
    var money = (d.total && Number(d.total) > 0) ? estMoney(d.total) : '';
    /* An invoice nothing has been paid on yet - the one written when the
       estimate was signed. It shows what the job comes to, and that it waits. */
    var unpaid = d.kind === 'receipt' && d.unpaid === true;
    if (unpaid) {
      w = { cls: 'warn', txt: 'not paid yet' };
      money = Number(d.job_total) > 0 ? estMoney(d.job_total) : '';
    }
    var st = String(d.status || '');
    if (st === 'booked') w = { cls: 'warn', txt: 'open job' };
    /* An estimate can become an open job from right here: take the deposit. */
    var canDep = d.kind === 'estimate' && !/^(booked|closed|lost|dead|cancelled|signed-elsewhere)$/.test(st);
    var foot = (d.share_id ? workFile(d) : '') +
      (canDep ? '<button class="lnk" data-act="dep-doc" data-id="' + esc(d.id) + '"' +
                (d.share_id ? ' style="margin-left:18px"' : '') + '>Take payment</button>' : '') +
      ((d.kind === 'inspection' || d.kind === 'report')
        ? '<button class="lnk" data-act="ins-row" data-k="toest" data-id="' + esc(d.id) + '"' +
            (d.share_id ? ' style="margin-left:18px"' : '') + '>Estimate from it</button>' +
          '<button class="lnk" data-act="ins-row" data-k="toinv" data-id="' + esc(d.id) + '" style="margin-left:18px">Take payment</button>'
        : '');
    return '<div class="card wrow" data-doc="' + esc(d.id) + '">' +
      '<div class="row"><div class="grow">' +
        '<div class="t ellipsis">' + esc(d.customer || d.number || 'Document') + '</div>' +
        '<div class="s ellipsis">' + esc(d.address || '') + '</div>' +
        '<div class="tl-meta">' + esc(unpaid ? 'Invoice' : (KIND_NAME[d.kind] || d.kind || '')) +
          (d.number ? ' · ' + esc(d.number) : '') +
          (d.by ? ' · ' + esc(d.by) : '') + '</div>' +
        (d.signed_at ? '<div class="tl-meta sgn">Signed ' + esc(workDate(d.signed_at)) +
          (d.signer ? ' by ' + esc(d.signer) : '') + '</div>' : '') +
      '</div>' +
      '<div class="estright">' +
        (money ? '<div class="estsum">' + money + '</div>' : '') +
        '<span class="pill ' + w.cls + '">' + w.txt + '</span>' +
      '</div></div>' +
      (foot ? '<div class="wfoot">' + foot + '</div>' : '') +
      '</div>';
  }

  function workDraw() {
    var rows = (WORK.rows || []).filter(function (d) { return KIND_NAME[d.kind]; });
    var open = openMine();
    var n = String(WORK.q || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (n) {
      var bits = n.split(' ');
      rows = rows.filter(function (d) {
        var hay = [d.customer, d.address, d.number, d.signer, d.by]
          .join(' ').toLowerCase().replace(/\s+/g, ' ');
        return bits.every(function (w) { return hay.indexOf(w) >= 0; });
      });
      if (open) open = open.filter(function (c) {
        var hay = [c.customer, c.address, c.note, WORK.names[c.tech_id]]
          .join(' ').toLowerCase().replace(/\s+/g, ' ');
        return bits.every(function (w) { return hay.indexOf(w) >= 0; });
      });
    }
    var sdocs = openDocs(rows);
    var links = (WORK.links || []).filter(function (p) {
      if (!n) return true;
      var hay = [(p.meta || {}).cust, (p.meta || {}).addr].join(' ').toLowerCase();
      return n.split(' ').every(function (w) { return hay.indexOf(w) >= 0; });
    });
    var waiting = sdocs.length + links.length;

    var groups = WORK_KINDS.map(function (g) {
      return { g: g, list: rows.filter(function (d) { return g.match.indexOf(d.kind) >= 0; }) };
    });

    var html = '<div class="searchrow">' +
      '<input id="e_q" type="search" placeholder="Name, address or number" value="' + esc(WORK.q || '') + '"></div>' +
      '<button class="btn primary big" data-act="newwork">New work</button>';

    /* Everything together by default, each kind under its own heading, and a
       chip to look at one kind on its own. */
    html += '<div class="chips">' +
      '<button class="chip' + (WORK.filter === 'all' ? ' on' : '') +
      '" data-act="wk-filter" data-k="all">All ' + rows.length + '</button>' +
      '<button class="chip' + (WORK.filter === 'open' ? ' on' : '') +
      '" data-act="wk-filter" data-k="open">Open jobs ' + (open ? open.length + waiting : '\u2026') + '</button>';
    /* third in the row, so it is on the screen without sliding the chips along */
    html += '<button class="chip' + (WORK.filter === 'signed' ? ' on' : '') + '" data-act="wk-filter" data-k="signed">Signed ' +
      rows.filter(function (d) { return !!d.signed_at; }).length + '</button>';
    groups.forEach(function (x) {
      html += '<button class="chip' + (WORK.filter === x.g.key ? ' on' : '') +
        '" data-act="wk-filter" data-k="' + x.g.key + '">' +
        x.g.label + ' ' + x.list.length + '</button>';
    });
    html += '</div>';

    /* Open jobs have a page of their own. */
    if (WORK.filter === 'open') {
      if (!open) html += '<div class="empty">Loading the open jobs\u2026</div>';
      else if (!open.length && !waiting) {
        html += '<div class="empty">' + (n ? 'Nothing matches that.'
          : 'No open jobs. A job lands here when the customer signs, or when a deposit is taken on it.') + '</div>';
      } else {
        if (links.length) {
          html += '<div class="hd">Waiting for payment \u00b7 ' + links.length + '</div>';
          links.forEach(function (p) { html += linkRow(p); });
        }
        if (sdocs.length) {
          html += '<div class="hd">Signed \u00b7 nothing paid yet \u00b7 ' + sdocs.length + '</div>';
          sdocs.forEach(function (d) { html += openDocRow(d); });
        }
      }
      if (open && open.length) {
        var owed = 0;
        open.forEach(function (c) {
          var t = Number(c.job_total) || 0, dd = Number(c.collected) || 0;
          if (t > dd) owed += t - dd;
        });
        html += '<div class="hd">Open jobs \u00b7 ' + open.length +
          (owed ? ' \u00b7 ' + estMoney(owed) + ' still to take' : '') + '</div>';
        open.forEach(function (c) { html += openRow(c); });
      }
      show(html);
      return;
    }

    /* On the main page they are one line at the top, so the papers below
       are not pushed out of sight. */
    if (WORK.filter === 'all' && open && (open.length + waiting)) {
      html += '<div class="card tap" data-act="wk-filter" data-k="open"><div class="row"><div class="grow">' +
        '<div class="t">Open jobs \u00b7 ' + (open.length + waiting) + '</div>' +
        '<div class="s">Signed or part paid, with money still to take. Tap to see them.</div></div>' +
        '<span class="pill warn">open</span></div></div>';
    }

    /* Everything else by the day it was written, the newest day first, with
       that day's estimates and inspections under it. */
    /* "Signed" is every paper a customer signed, whatever kind it is, by the day he signed it. */
    var list = [], bySig = WORK.filter === 'signed';
    var when = function (d) { return bySig ? d.signed_at : d.at; };
    groups.forEach(function (x) {
      if (WORK.filter !== 'all' && !bySig && WORK.filter !== x.g.key) return;
      list = list.concat(bySig ? x.list.filter(function (d) { return !!d.signed_at; }) : x.list);
    });
    var byDay = {}, days = [];
    list.forEach(function (d) {
      var k = workDay(when(d));
      if (!byDay[k]) { byDay[k] = []; days.push(k); }
      byDay[k].push(d);
    });
    days.sort(function (a, b) { return a < b ? 1 : (a > b ? -1 : 0); });
    days.forEach(function (k) {
      var set = byDay[k].sort(function (a, b) { return String(when(b) || '').localeCompare(String(when(a) || '')); });
      html += '<div class="hd">' + esc(dayTitle(k)) + (set.length > 1 ? ' \u00b7 ' + set.length : '') + '</div>';
      set.forEach(function (d) { html += workRow(d); });
    });

    if (!list.length) html += '<div class="empty">' + (n ? 'Nothing matches that.' : (bySig ? 'No customer has signed a paper yet.' : 'Nothing here yet.')) + '</div>';
    show(html);
  }

  /* ---------- My Work keeps itself up to date ----------
     The papers are pulled once and kept, so the tab opens at once. They used
     to stay as they were until the app was closed and opened again: a
     customer signed, and the estimate was not on the open jobs. Now they are
     read again, quietly, every time he comes to the tab, comes back to the
     app, or the office says something happened - and once a minute while
     the list is in front of him. What is on the screen is drawn again only
     when something on it changed. */
  var WORK_EVERY = 5000, WORK_STALE = 60000;

  function workShow() {
    /* he has gone into a paper, or a sheet is open over the list: it is drawn the next time the list is */
    if (state.tab !== 'estimates' || !document.getElementById('e_q') || document.querySelector('.sheet')) return;
    var q = document.getElementById('e_q'), had = document.activeElement === q, at = had ? q.value.length : 0;
    workDraw();
    if (had) {                      /* he was in the search box: he still is */
      q = document.getElementById('e_q');
      if (q) { q.focus(); try { q.setSelectionRange(at, at); } catch (e) {} }
    }
  }

  function workAgain() {
    if (!WORK.rows || (WORK.busy && Date.now() - WORK.busy < 30000)) return;
    clearTimeout(WORK.timer);
    var wait = WORK_EVERY - (Date.now() - (WORK.at || 0));
    if (wait > 0) {                 /* read a moment ago: it is looked at once more when that moment is over */
      WORK.timer = setTimeout(function () {
        if (state.tab === 'estimates' && !document.hidden && API.hasKey()) workAgain();
      }, wait + 50);
      return;
    }
    var was = WORK.rows, who = window.AS_PERSON || '', changed = false;
    /* the list was put aside meanwhile - a paper saved, another man's app opened: the next look reads it whole */
    function still() { return WORK.rows === was && (window.AS_PERSON || '') === who; }
    function same(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; } }
    WORK.busy = Date.now();
    API.work().then(function (rows) {
      WORK.at = Date.now();
      if (!still()) { WORK.busy = 0; return; }
      rows = rows || [];
      if (!same(rows, was)) { WORK.rows = was = rows; changed = true; }
      return Promise.all([
        API.closings().catch(function () { return null; }),
        pendLoad().catch(function () { return null; })
      ]).then(function (r) {
        WORK.busy = 0;
        if (!still()) return;
        if (r[0] && !same(r[0], WORK.open)) { WORK.open = r[0]; changed = true; }
        if (r[1]) {
          var links = r[1].filter(function (p) {
            return !who || p.person_id === who || (p.meta || {}).person === who;
          });
          if (!same(links, WORK.links)) { WORK.links = links; changed = true; }
        }
        if (changed) workShow();
      });
    }).catch(function () { WORK.busy = 0; });
  }

  /* once a minute while the list itself is in front of him, whatever the office said or did not say */
  function workStale() {
    if (state.tab === 'estimates' && WORK.rows && document.getElementById('e_q') &&
        Date.now() - (WORK.at || 0) > WORK_STALE) workAgain();
  }

  function estimatesScreen(q) {
    mark('tab');
    titleEl.textContent = 'My Work';
    if (typeof q === 'string') WORK.q = q;
    if (WORK.rows) { workDraw(); workAgain(); return; }
    loading('your work');
    /* his day screen read these same papers a moment ago: that copy is used, and nothing is asked twice */
    var kept = signedKept(), keptAt = SIGNED.at;
    (kept ? Promise.resolve(kept) : API.work()).then(function (rows) {
      WORK.rows = rows || [];
      WORK.at = kept ? keptAt : Date.now();
      workDraw();
      /* the open jobs come in beside the papers, and never hold them up */
      WORK.open = null;
      API.closings().then(function (cl) {
        WORK.open = cl || [];
        if (state.tab === 'estimates' && document.getElementById('e_q')) workDraw();
      }).catch(function () {
        WORK.open = [];
        if (state.tab === 'estimates' && document.getElementById('e_q')) workDraw();
      });
      WORK.links = null;
      pendLoad().then(function (l) {
        var who = window.AS_PERSON || '';
        WORK.links = (l || []).filter(function (p) {
          return !who || p.person_id === who || (p.meta || {}).person === who;
        });
        if (state.tab === 'estimates' && document.getElementById('e_q')) workDraw();
      });
      if (isOffice()) {
        API.crew().then(function (cr) {
          (cr || []).forEach(function (p) { WORK.names[p.id || p.person_id] = p.name; });
          if (state.tab === 'estimates' && document.getElementById('e_q') && WORK.filter === 'open') workDraw();
        }).catch(function () {});
      }
    }).catch(gate);
  }

  /* the one being written, held here so a half-written estimate survives a
     tap away and back */
  var estDraft = null;

  function optBlank(n) { return { name: 'Option ' + n, summary: '', items: [], disc: '' }; }

  function estBlank() {
    return { id: '', title: '', customer: { name: '', address: '', phone: '', email: '' },
             found: '', notes: '', tax: '', options: [optBlank(1)] };
  }

  /* An estimate written in the old builder, or in the first version of this
     one, is pulled into the shape the app uses now: an option is a heading
     with priced lines under it. */
  function estNormalise(d) {
    d = d || estBlank();
    d.options = (d.options || []).map(function (o, i) {
      if (o && o.items) {
        return { name: o.name || o.title || ('Option ' + (i + 1)),
                 summary: o.summary || '',
                 items: o.items, disc: o.disc || '' };
      }
      var one = { name: o.title || '', desc: o.detail || '', qty: 1,
                  price: o.price === 0 || o.price ? o.price : '', opt: false };
      return { name: o.title || ('Option ' + (i + 1)), summary: o.summary || '',
               items: (one.name || one.price) ? [one] : [], disc: '' };
    });
    if (!d.options.length) d.options = [optBlank(1)];
    return d;
  }

  function estTotalOf(d) {
    var tax = lnum((d || {}).tax);
    return (((d || {}).options) || []).reduce(function (s, o) {
      return s + legacyOptTotal(o, tax);
    }, 0);
  }

  function itemRow(oi, ii, it) {
    return '<div class="iline" data-o="' + oi + '" data-i="' + ii + '">' +
      '<div class="row">' +
        '<input class="il_name" data-o="' + oi + '" data-i="' + ii + '" type="text" ' +
          'placeholder="What it is" value="' + esc(it.name || '') + '">' +
        '<button class="ilx" data-act="it-del" data-o="' + oi + '" data-i="' + ii + '">&times;</button>' +
      '</div>' +
      '<textarea class="il_desc" data-o="' + oi + '" data-i="' + ii + '" rows="2" ' +
        'placeholder="What it covers">' + esc(it.desc || '') + '</textarea>' +
      '<div class="il_bot">' +
        '<label><span>Qty</span><input class="il_qty" data-o="' + oi + '" data-i="' + ii + '" ' +
          'type="number" inputmode="decimal" step="1" value="' + esc(it.qty == null ? 1 : it.qty) + '"></label>' +
        '<label><span>Price</span><input class="il_price" data-o="' + oi + '" data-i="' + ii + '" ' +
          'type="number" inputmode="decimal" step="0.01" value="' +
          esc(it.price === 0 || it.price ? it.price : '') + '"></label>' +
        '<label class="il_opt"><input class="il_optional" data-o="' + oi + '" data-i="' + ii + '" ' +
          'type="checkbox"' + (it.opt ? ' checked' : '') + '><span>Optional</span></label>' +
      '</div>' +
    '</div>';
  }

  function estimateForm(d) {
    estDraft = estNormalise(d || estDraft || estBlank());
    mark('estform');
    titleEl.textContent = estDraft.id ? 'Estimate' : 'New estimate';
    var c = estDraft.customer || {};
    var tax = lnum(estDraft.tax);

    var h = estTidyNote() + '<div class="card">' +
      '<label class="f"><span>What this estimate is for</span><input id="e_title" type="text" ' +
        'placeholder="Chimney Cap, Crown Repair and Access Hole Closure" value="' +
        esc(estDraft.title || '') + '"></label>' +
      '<label class="f"><span>Customer</span><input id="e_name" type="text" value="' + esc(c.name || '') + '"></label>' +
      '<label class="f"><span>Address</span><input id="e_addr" type="text" value="' + esc(c.address || '') + '"></label>' +
      '<div class="btns2">' +
        '<label class="f" style="margin:0"><span>Phone</span><input id="e_phone" type="tel" inputmode="tel" value="' + esc(c.phone || '') + '"></label>' +
        '<label class="f" style="margin:0"><span>Email</span><input id="e_email" type="email" inputmode="email" value="' + esc(c.email || '') + '"></label>' +
      '</div>' +
      '<label class="f"><span>What we found</span><textarea id="e_found" rows="5" ' +
        'placeholder="Write it however it comes out. Short notes are fine \u2014 ' +
        'the button under here turns it into the paragraph he reads.">' +
        esc(estDraft.found || '') + '</textarea></label>' +
      '<button class="btn quiet ai" data-act="ai-found">Write it properly with AI</button>' +
      '<div class="ainote" id="e_found_msg"></div>' +
      '</div>';

    estDraft.options.forEach(function (o, i) {
      h += '<div class="card opt-edit">' +
        '<div class="row"><div class="grow">' +
          '<input class="e_o_name optname" data-o="' + i + '" type="text" value="' +
            esc(o.name || ('Option ' + (i + 1))) + '"></div>' +
          (estDraft.options.length > 1
            ? '<button class="lnk danger" data-act="est-del-opt" data-i="' + i + '">Remove</button>' : '') +
        '</div>' +
        '<textarea class="e_o_sum" data-o="' + i + '" rows="2" ' +
          'placeholder="One line he reads first \u2014 what gets done and why.">' +
          esc(o.summary || '') + '</textarea>';

      if (!(o.items || []).length) {
        h += '<div class="empty small">Nothing on this option yet.</div>';
      } else {
        (o.items || []).forEach(function (it, j) { h += itemRow(i, j, it); });
      }

      h += '<button class="btn quiet" data-act="it-pick" data-o="' + i + '">Add an item</button>';
      h += '<div class="il_bot one"><label><span>Discount ($)</span>' +
           '<input class="e_o_disc" data-o="' + i + '" type="number" inputmode="decimal" step="0.01" value="' +
           esc(o.disc || '') + '"></label></div>';
      h += '<div class="esttotal"><span>Option total</span><b data-ot="' + i + '">' +
           estMoney(legacyOptTotal(o, tax)) + '</b></div>';
      h += '</div>';
    });

    h += '<button class="btn quiet" data-act="est-add-opt">Add another option</button>';
    h += '<div class="card"><label class="f"><span>Scope notes</span>' +
      '<textarea id="e_notes" rows="5" placeholder="One per line. Warranty, what is not ' +
      'included, what you need from him on the day.">' + esc(estDraft.notes || '') +
      '</textarea></label></div>';
    h += '<div class="esttotal"><span>' +
      (estDraft.options.length > 1 ? 'If he takes everything' : 'Total') +
      '</span><b id="e_total">' + estMoney(estTotalOf(estDraft)) + '</b></div>';

    h += '<button class="btn quiet ai" data-act="est-tidy" style="margin-top:16px">Tidy the wording with AI</button>' +
      '<div class="ainote">It puts the whole estimate in order, the way Refael writes it. Prices are not touched. ' +
      'It also runs by itself the first time an estimate is sent.</div>';

    if (estDraft.id) h += docStatusRow(estDraft);

    h += '<div class="actions">' +
      '<button class="btn primary" data-act="est-save">Save</button>' +
      (estDraft.id ? '<button class="btn" data-act="est-send">Send it to him to sign</button>' : '') +
      (estDraft.id && !/^(booked|closed|lost)$/.test(estStatusNow())
        ? '<button class="btn" data-act="dep-doc" data-id="' + esc(estDraft.id) + '">Take payment</button>' : '') +
      '<button class="btn ghost" data-act="est-list">Back</button>' +
      '</div>';
    show(h);
  }

  function estRead() {
    function v(id) { var e = document.getElementById(id); return e ? e.value : ''; }
    var opts = (estDraft.options || []).map(function (o, i) {
      var nameEl = document.querySelector('.e_o_name[data-o="' + i + '"]');
      var discEl = document.querySelector('.e_o_disc[data-o="' + i + '"]');
      var items = (o.items || []).map(function (it, j) {
        function f(cls) {
          var e = document.querySelector('.' + cls + '[data-o="' + i + '"][data-i="' + j + '"]');
          return e ? (e.type === 'checkbox' ? e.checked : e.value) : null;
        }
        var n = f('il_name'), ds = f('il_desc'), q = f('il_qty'), p = f('il_price'), op = f('il_optional');
        return { name: n == null ? (it.name || '') : n,
                 desc: ds == null ? (it.desc || '') : ds,
                 qty:  q == null ? (it.qty == null ? 1 : it.qty) : q,
                 price: p == null ? (it.price || '') : p,
                 opt:  op == null ? !!it.opt : !!op };
      });
      var sumEl = document.querySelector('.e_o_sum[data-o="' + i + '"]');
      return { name: nameEl ? nameEl.value : (o.name || ('Option ' + (i + 1))),
               summary: sumEl ? sumEl.value : (o.summary || ''),
               items: items,
               disc: discEl ? discEl.value : (o.disc || '') };
    });
    return {
      id: estDraft && estDraft.id ? estDraft.id : '',
      title: v('e_title'),
      customer: { name: v('e_name'), address: v('e_addr'), phone: v('e_phone'), email: v('e_email') },
      found: v('e_found'),
      notes: v('e_notes'),
      tax: estDraft.tax || '',
      tidy: !!estDraft.tidy,
      options: opts
    };
  }

  function estSave(then) {
    var d = estRead();
    if (!d.customer.name && !d.customer.address) { alert('Put a name or an address on it.'); return; }
    d.options = d.options.map(function (o) {
      o.items = (o.items || []).filter(function (it) { return it.name || Number(it.price); });
      return o;
    }).filter(function (o) { return o.items.length; });
    if (!d.options.length) { alert('An estimate needs at least one item with a price.'); return; }
    /* What each option comes to is written on it. The server reads that
       figure the moment the customer signs: it is the total on the signed
       paper and in the alert that says he signed. */
    d.options.forEach(function (o) { o.price = r2(legacyOptTotal(o, lnum(d.tax))); });

    var btn = document.querySelector('[data-act="est-save"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }

    /* Anything he wrote by hand joins the price list for next time. What is
       already on the list keeps its own price and its own words. */
    catTeach(d.options.reduce(function (all, o) { return all.concat(o.items || []); }, []));

    var who = (state.me && state.me.name) || '';
    if (who && state.me && /owner/i.test(state.me.role || '')) who += ', Owner';
    API.saveDoc({ id: d.id, kind: 'estimate', title: d.customer.name,
                  payload: { title: d.title, customer: d.customer, found: d.found,
                             notes: d.notes, tax: d.tax, tidy: !!d.tidy,
                             options: d.options,
                             date: (estDraft && estDraft.date) || new Date().toISOString(),
                             preparedBy: who } })
      .then(function (r) {
        estDraft = { id: r.id, share_id: r.share_id, number: r.number, title: d.title,
                     customer: d.customer, found: d.found, notes: d.notes,
                     tax: d.tax, tidy: !!d.tidy, options: d.options };
        WORK.rows = SIGNED.rows = null;
        if (then) then(estDraft); else estimateForm(estDraft);
      })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
        alert(e.message);
      });
  }

  /* ---------- the price list he has built up ---------- */
  var CAT = { rows: null, q: '', forOpt: 0 };

  function pickSheet(oi, mode) {
    CAT.mode = mode || 'est';
    CAT.forOpt = oi;
    CAT.q = '';
    drawPick();
    if (CAT.rows) return;
    API.catalog().then(function (rows) { CAT.rows = rows || []; drawPick(); })
                 .catch(function () { CAT.rows = []; drawPick(); });
  }

  function drawPick() {
    var old = document.getElementById('picksheet');
    if (old) old.parentNode.removeChild(old);
    var rows = CAT.rows;
    var n = String(CAT.q || '').trim().toLowerCase();
    var list = !rows ? null : rows.filter(function (r) {
      return !n || (r.name + ' ' + (r.descr || '')).toLowerCase().indexOf(n) >= 0;
    });

    var h = '<div class="sheet" id="picksheet"><div class="sheet-in">' +
      '<div class="sheet-top"><b>Add an item</b>' +
        '<button class="lnk" data-act="pick-close">Close</button></div>' +
      '<input id="pk_q" type="search" placeholder="Search your price list" value="' + esc(CAT.q || '') + '">';

    if (!list) h += '<div class="empty">Loading your price list&hellip;</div>';
    else if (!list.length) h += '<div class="empty">Nothing matches that.</div>';
    else {
      h += '<div class="say-list">';
      list.forEach(function (r, i) {
        h += '<button class="card tap pickrow" data-act="pick-one" data-i="' + i + '">' +
          '<div class="row"><div class="grow">' +
            '<div class="t ellipsis">' + esc(r.name) + '</div>' +
            (r.descr ? '<div class="s ellipsis">' + esc(String(r.descr).split('\n')[0]) + '</div>' : '') +
          '</div><div class="estright"><div class="estsum">' + catPrice(r.price) + '</div>' +
          '<span class="pill quiet">' + (r.times || 1) + '&times;</span></div></div></button>';
      });
      h += '</div>';
    }

    h += '<div class="btns2 pickfoot">' +
         '<button class="btn" data-act="pick-ai">Write one with AI</button>' +
         '<button class="btn quiet" data-act="pick-blank">Write a new one' +
         (CAT.q ? ': &ldquo;' + esc(CAT.q) + '&rdquo;' : '') + '</button></div>';
    h += '</div></div>';

    var wrap = document.createElement('div');
    wrap.innerHTML = h;
    document.body.appendChild(wrap.firstChild);
    CAT.shown = list;
  }

  function pickClose() {
    var el = document.getElementById('picksheet');
    if (el) el.parentNode.removeChild(el);
  }

  function pickAdd(it) {
    if (CAT.mode === 'inv') {
      invRead();
      INV.items = (INV.items || []).filter(function (x) { return x.what || Number(x.price); });
      INV.items.push({ what: it.name, desc: it.desc || '', price: it.price || '', cat: true });
      catTeach([it]);
      pickClose();
      invScreen();
      return;
    }
    var viaAi = !!it.ai;
    delete it.ai;
    if (CAT.mode === 'chg') {
      pickClose();
      if (!chgItemized() || CHG.step !== 'items') return;
      chgRead();
      var onList = !!catFind(it.name);
      CHG.items = chgItemsLive();
      CHG.items.push({ what: it.name, desc: it.desc || '', price: it.price || '', cat: onList, ok: onList || viaAi });
      catTeach([it]);
      chgItemsSync(); CHG.msg = '';
      chgShow();
      return;
    }
    estDraft = estNormalise(estRead());
    var o = estDraft.options[CAT.forOpt];
    if (!o) return;
    o.items = o.items || [];
    o.items.push(it);
    estDraft.tidy = false;        /* something new is on it: it goes through the AI again before it is sent */
    pickClose();
    estimateForm(estDraft);
  }


  /* ---------- the writing help ---------- */

  /* What he scribbled becomes the paragraph the customer reads. His own
     words stay on screen until the better version comes back, so a failed
     call never costs him what he wrote. */
  function aiFoundGo() {
    var box = document.getElementById('e_found');
    var msg = document.getElementById('e_found_msg');
    var btn = document.querySelector('[data-act="ai-found"]');
    if (!box) return;
    var raw = (box.value || '').trim();
    if (raw.length < 8) {
      if (msg) msg.textContent = 'Write a few words about what you found first.';
      return;
    }
    var work = [];
    (estDraft.options || []).forEach(function (o) {
      (o.items || []).forEach(function (it) { if (it.name) work.push(it.name); });
    });
    if (btn) { btn.disabled = true; btn.textContent = 'Writing\u2026'; }
    if (msg) msg.textContent = '';
    API.ai('found', raw, { work: work.join(', ') }).then(function (r) {
      if (!r || !r.text) throw new Error('nothing came back');
      estDraft = estNormalise(estRead());
      estDraft.found = r.text;
      AI_UNDO = raw;
      estimateForm(estDraft);
      var m2 = document.getElementById('e_found_msg');
      if (m2) {
        m2.innerHTML = 'Rewritten. <button class="lnk" data-act="ai-found-undo">' +
          'Put my words back</button>';
      }
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Write it properly with AI'; }
      var m3 = document.getElementById('e_found_msg');
      if (m3) m3.textContent = aiWhy(e);
    });
  }
  var AI_UNDO = '';

  function aiWhy(e) {
    var m = (e && e.message) || '';
    if (/ANTHROPIC_KEY/i.test(m)) return 'The AI is not switched on yet \u2014 call Refael.';
    if (/bad key/i.test(m)) return 'This phone is not signed in. Close and open the app.';
    if (/404|Failed to fetch|NetworkError/i.test(m)) return 'No answer from the server. Try again.';
    return m || 'That did not work. Try again.';
  }

  /* An item written from scratch: he says what he needs, the app writes the
     line and its steps, he puts the price on it. It then joins the price
     list, so he only ever writes it once. */
  var AIIT = { text: '', busy: false, err: '', out: null };

  function aiItemSheet() {
    pickClose();
    AIIT = { text: CAT.q || '', busy: false, err: '', out: null };
    drawAiItem();
  }

  function drawAiItem() {
    var old = document.getElementById('aiitem');
    if (old) old.parentNode.removeChild(old);
    var o = AIIT.out;
    var h = '<div class="sheet" id="aiitem"><div class="sheet-in">' +
      '<div class="sheet-top"><b>Write an item with AI</b>' +
        '<button class="lnk" data-act="ai-item-close">Close</button></div>' +
      '<div class="aiscroll">' +
      '<label class="f"><span>What do you need to do?</span>' +
        '<textarea id="ai_in" rows="3" placeholder="Replace the cap, it does not fit the round liner">' +
        esc(AIIT.text || '') + '</textarea></label>' +
      '<button class="btn quiet ai" data-act="ai-item-go"' + (AIIT.busy ? ' disabled' : '') + '>' +
        (AIIT.busy ? 'Writing\u2026' : 'Generate the item') + '</button>' +
      (AIIT.err ? '<div class="ainote bad">' + esc(AIIT.err) + '</div>' : '');

    if (o) {
      h += '<div class="card">' +
        '<label class="f"><span>Item</span><input id="ai_name" type="text" value="' +
          esc(o.name || '') + '"></label>' +
        '<label class="f"><span>What it covers</span><textarea id="ai_desc" rows="6">' +
          esc(o.desc || '') + '</textarea></label>' +
        '<label class="f"><span>Price ($)</span><input id="ai_price" type="number" ' +
          'inputmode="decimal" step="0.01" value=""></label>' +
        '</div>';
    }
    h += '</div>';
    if (o) h += '<button class="btn primary" data-act="ai-item-add">' +
      (CAT.mode === 'inv' || CAT.mode === 'chg' ? 'Add it to the payment' : 'Add it to the estimate') + '</button>';
    h += '</div></div>';
    var wrap = document.createElement('div');
    wrap.innerHTML = h;
    document.body.appendChild(wrap.firstChild);
    var box = document.getElementById('ai_in');
    if (box && !o) box.focus();
  }

  function aiItemRead() {
    var t = document.getElementById('ai_in');
    if (t) AIIT.text = t.value;
    if (AIIT.out) {
      var n = document.getElementById('ai_name'), d = document.getElementById('ai_desc');
      if (n) AIIT.out.name = n.value;
      if (d) AIIT.out.desc = d.value;
    }
  }

  function aiItemGo() {
    aiItemRead();
    var raw = (AIIT.text || '').trim();
    if (raw.length < 4) { AIIT.err = 'Say what you need to do first.'; drawAiItem(); return; }
    AIIT.busy = true; AIIT.err = ''; drawAiItem();
    var known = (CAT.rows || []).slice(0, 25).map(function (r) { return r.name; }).join('; ');
    API.ai('item', raw, { known: known }).then(function (r) {
      AIIT.busy = false;
      AIIT.out = { name: r.name || '', desc: r.desc || '', summary: r.summary || '' };
      drawAiItem();
    }).catch(function (e) {
      AIIT.busy = false; AIIT.err = aiWhy(e); drawAiItem();
    });
  }

  function aiItemAdd() {
    aiItemRead();
    var o = AIIT.out;
    if (!o || !o.name) return;
    var pe = document.getElementById('ai_price');
    var price = pe ? pe.value : '';
    var el = document.getElementById('aiitem');
    if (el) el.parentNode.removeChild(el);
    CAT.rows = null;
    pickAdd({ name: o.name, desc: o.desc || '', qty: 1, price: price, opt: false, ai: true });
  }

  /* ---------- the writing, made professional by the AI ----------
     He writes it the way it comes out - on a roof, in a hurry, in shorthand,
     sometimes not in English. Before a paper goes to the customer the AI
     reads every piece of writing on it, works out exactly what he means, and
     writes that the way the company writes. On an estimate: the title, what
     we found, the line under each option, the items and what they cover, the
     notes. On an invoice: the lines he wrote by hand. Only the words go to
     the AI - no price, no quantity - and nothing it sends back can change a
     figure or turn one job into another. He reads the result before it
     leaves, and one tap puts his own words back. */
  var TIDY = { busy: false, undo: null, note: null, pass: false, stop: null, token: 0 };

  function tidyNums(s) {
    return (String(s || '').match(/\d+(?:[.,]\d+)*/g) || []).map(function (n) { return n.replace(/,/g, ''); });
  }
  /* a figure he wrote out in words is his figure too: "three rows" may come back as "3 rows" */
  var TIDY_SAID = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
                    ten: '10', eleven: '11', twelve: '12', fifteen: '15', twenty: '20', thirty: '30', forty: '40', fifty: '50',
                    'אחד': '1', 'אחת': '1', 'שני': '2', 'שתי': '2', 'שניים': '2', 'שתיים': '2', 'שלוש': '3', 'שלושה': '3',
                    'ארבע': '4', 'ארבעה': '4', 'חמש': '5', 'חמישה': '5', 'שש': '6', 'שישה': '6', 'שבע': '7', 'שבעה': '7',
                    'שמונה': '8', 'תשע': '9', 'תשעה': '9', 'עשר': '10', 'עשרה': '10' };
  function tidySaid(text) {
    var out = [];
    (String(text || '').toLowerCase().match(/[a-z]+|[א-ת]+/g) || []).forEach(function (w) {
      var n = TIDY_SAID.hasOwnProperty(w) ? TIDY_SAID[w] : null;
      if (!n && w.length > 2 && /[א-ת]/.test(w) && TIDY_SAID.hasOwnProperty(w.slice(1))) n = TIDY_SAID[w.slice(1)];   /* a letter in front */
      if (n) out.push(n);
    });
    return out;
  }
  function tidyKnown(text) {
    var known = {};
    tidyNums(text).concat(tidySaid(text)).forEach(function (n) { known[n] = 1; });
    return known;
  }
  function tidyLines(s) {
    return String(s || '').split(/\r?\n/).map(function (l) {
      return l.replace(/^[\s·•*\-–—]+/, '').replace(/\s+$/, '');
    }).filter(Boolean).join('\n');
  }
  function tidyPara(s) { return String(s || '').replace(/\s*\n+\s*/g, ' ').replace(/^["'\s]+|["'\s]+$/g, ''); }
  /* What an item covers is one step to a line. Where the AI ran two steps
     together on one line they are set apart again - at a full stop, where the
     next word starts a sentence. "St. Louis" is not the end of one. */
  function tidySteps(s) {
    return tidyLines(String(s || '').replace(/([a-z0-9)"'%])\.[ \t]+(?=[A-Z])/g, function (m, c, i, all) {
      var word = all.slice(0, i + 1).split(/\s+/).pop();
      return /^(?:St|No|Dr|Mr|Mrs|Ms|Co|Inc|Ltd|vs|approx|ft|in)$/i.test(word) ? m : c + '.\n';
    }));
  }

  /* One piece of writing, as the AI gave it back, against what he wrote. A
     piece it left alone stays. A piece that brings in a figure he never wrote
     - a size, a number of years, a price - is refused, and his words stay. */
  function tidyTake(next, was, fix, max, known, count) {
    if (next == null || typeof next !== 'string') return was;
    next = fix ? fix(next) : next.trim();
    if (!next || next === was) return was;
    var bad = (/\$/.test(next) && !/\$/.test(was)) || (max && next.length > max) ||
              tidyNums(next).some(function (n) { return !known[n]; });
    if (bad) { count.kept++; return was; }
    return next;
  }
  /* A name comes back the way a price list says it: shorthand written out,
     the spelling right, in English - "tp top 4 rows" is "Tuck pointing — top
     4 rows". It may not become other work. Every figure of his is still in
     it and none is new, and where he wrote it in English at least half of
     the things he named are still named: "Gas fireplace service" cannot come
     back as "Gas log system". A name that already starts with a capital is
     not recased - "Gas Valve Replacement" on the price list stays exactly
     that. */
  var TIDY_FILL = { the: 1, and: 1, 'for': 1, 'with': 1, from: 1, 'new': 1, old: 1, off: 1, out: 1, all: 1, fix: 1, clean: 1,
                    install: 1, replace: 1, remove: 1, repair: 1, change: 1, put: 1, make: 1, build: 1, need: 1, needs: 1, check: 1 };
  function tidyWords(s) {
    return (String(s || '').toLowerCase().match(/[a-z0-9]+/g) || []).filter(function (w) { return w.length > 2 || /\d/.test(w); });
  }
  function tidyLev(a, b) {
    var prev = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      var cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  function tidyNear(a, b) {
    if (a === b) return true;
    if (/\d/.test(a) || /\d/.test(b)) return false;                 /* a figure is never nearly another figure */
    var lo = Math.min(a.length, b.length), hi = Math.max(a.length, b.length);
    var big = a.length >= b.length ? a : b, small = a.length >= b.length ? b : a;
    if (lo >= 4 && (big.indexOf(small) === 0 || big.lastIndexOf(small) === big.length - small.length)) return true;
    var ba = a.replace(/[aeiou]/g, ''), bb = b.replace(/[aeiou]/g, '');
    if (lo >= 3 && ba.length >= 3 && ba === bb) return true;        /* "lvl" is "level", "chimny" is "chimney" */
    return tidyLev(a, b) <= (hi >= 8 ? 2 : 1);
  }
  function tidySameName(next, was) {
    var n = tidyWords(next);
    if (!n.length) return false;
    var has = tidyNums(next).concat(tidySaid(next));
    if (tidyNums(was).some(function (x) { return has.indexOf(x) < 0; })) return false;       /* a figure of his went missing */
    var w = tidyWords(was).filter(function (x) { return !/\d/.test(x) && !TIDY_FILL.hasOwnProperty(x); });
    if (!w.length) return true;               /* shorthand only, or not in English: there is no word of his to hold it to */
    var kept = w.filter(function (x) { return n.some(function (y) { return tidyNear(x, y); }); }).length;
    return kept * 2 >= w.length;
  }
  function tidyTakeName(next, was, known, count) {
    if (next == null || typeof next !== 'string') return was;
    var t = tidyPara(next);
    if (!t || t === was) return was;
    if (t.toLowerCase() === was.toLowerCase() && /^[A-Z]/.test(was.trim())) return was;     /* only the capitals differ */
    if (!tidySameName(t, was)) { count.kept++; return was; }
    return tidyTake(next, was, tidyPara, 120, known, count);
  }

  /* while the AI is reading, the paper is held still so nothing he types is lost under it */
  function tidySheet(on, what, skip, how) {
    var old = document.getElementById('tidysheet');
    if (old) old.parentNode.removeChild(old);
    if (!on) return;
    var wrap = document.createElement('div');
    wrap.innerHTML = '<div class="sheet" id="tidysheet"><div class="sheet-in tidyin">' +
      '<div class="card paid-card"><div class="chg-spin"></div>' +
      '<div class="paid-big">Tidying the wording…</div>' +
      '<div class="s" style="margin-top:8px">The AI is reading ' + what + ' and writing it up professionally, the way Refael writes it. ' +
        'It keeps what you said. Prices are not touched. ' + how + '</div></div>' +
      '<button class="btn ghost" data-act="tidy-stop">' + skip + '</button>' +
      '</div></div>';
    document.body.appendChild(wrap.firstChild);
  }
  function tidyStop() {
    var f = TIDY.stop;
    TIDY.token++; TIDY.busy = false; TIDY.stop = null; tidySheet(false);
    if (f) f();
  }
  /* one call to the AI, answered once: with what came back, or with why not */
  function tidyAsk(task, words, what, skip, onStop, done) {
    var token = ++TIDY.token, over = false;
    TIDY.busy = true; TIDY.stop = onStop || null;
    tidySheet(true, what, skip, task === 'estimate' ? 'It can take up to half a minute.' : 'It takes a few seconds.');
    var timer = setTimeout(function () { end(new Error('The AI took too long to answer.')); }, 90000);
    function end(err, r) {
      if (over || token !== TIDY.token) return;
      over = true; clearTimeout(timer);
      TIDY.busy = false; TIDY.stop = null; tidySheet(false);
      done(err, r);
    }
    /* his price list is read while the AI works, so a name that is on it is known to be his */
    var list = (CAT.rows && CAT.rows.length) ? null : Promise.race([
      API.catalog().then(function (rows) { if (!(CAT.rows && CAT.rows.length)) CAT.rows = rows || []; }, function () {}),
      new Promise(function (res) { setTimeout(res, 6000); })
    ]);
    API.ai(task, JSON.stringify(words)).then(function (r) {
      if (list) list.then(function () { end(null, r); }); else end(null, r);
    }, function (e) { end(e); });
  }

  /* ----- an estimate ----- */
  function estWords(d) {
    d = d || {};
    return {
      title: String(d.title || ''), found: String(d.found || ''),
      options: (d.options || []).map(function (o) {
        o = o || {};
        return { name: String(o.name || ''), summary: String(o.summary || ''),
                 items: (o.items || []).map(function (it) {
                   it = it || {};
                   return { name: String(it.name || ''), desc: String(it.desc || ''), optional: !!it.opt };
                 }) };
      }),
      notes: String(d.notes || '')
    };
  }

  /* What came back is laid over what he wrote, piece by piece. It has to be
     the same estimate: the same options, the same items, in the same order. */
  function estTidyApply(d, r) {
    var w = estWords(d), known = tidyKnown(JSON.stringify(w)), count = { kept: 0 };
    if (!r || typeof r !== 'object' || !Array.isArray(r.options) || r.options.length !== w.options.length) return null;
    for (var x = 0; x < w.options.length; x++) {
      var rx = r.options[x];
      if (!rx || !Array.isArray(rx.items) || rx.items.length !== w.options[x].items.length) return null;
    }
    var out = JSON.parse(JSON.stringify(d)), said = { title: 0, found: 0, sums: 0, items: 0, notes: 0 }, t;
    t = tidyTake(r.title, w.title, tidyPara, 90, known, count);
    if (t !== w.title) { out.title = t; said.title = 1; }
    if (w.found.trim()) {
      t = tidyTake(r.found, w.found, tidyPara, 0, known, count);
      if (t !== w.found) { out.found = t; said.found = 1; }
    }
    var multi = w.options.length > 1;
    w.options.forEach(function (o, i) {
      var ro = r.options[i], oo = out.options[i];
      if (multi) {
        t = tidyTake(ro.name, o.name, tidyPara, 120, known, count);
        if (t !== o.name) { oo.name = t; said.sums++; }
      }
      t = tidyTake(ro.summary, o.summary, tidyPara, 500, known, count);
      if (t !== o.summary) { oo.summary = t; said.sums++; }
      o.items.forEach(function (it, j) {
        var ri = ro.items[j] || {}, oi = oo.items[j], hit = false;
        if (!it.name.trim()) return;                        /* a line with no name is his to finish */
        t = catName(it.name) || tidyTakeName(ri.name, it.name, known, count);
        if (t !== it.name) { oi.name = t; hit = true; }
        t = tidyTake(ri.desc, it.desc, tidySteps, 0, known, count);
        if (t !== it.desc) { oi.desc = t; hit = true; }
        if (hit) said.items++;
      });
    });
    if (w.notes.trim()) {
      /* the notes are his terms: every line of his stays, and none is added.
         A line of his that says two things may come back as two lines. */
      var had = tidyLines(w.notes).split('\n').length;
      var things = w.notes.split(/[.;\n]+/).filter(function (x) { return /[a-z0-9א-ת]/i.test(x); }).length;
      t = tidyTake(r.notes, w.notes, tidyLines, 0, known, count);
      if (t !== w.notes) {
        var got = t.split('\n').length;
        if (got >= had && got <= Math.max(had + 1, things)) { out.notes = t; said.notes = 1; } else count.kept++;
      }
    }
    var changed = [];
    if (said.title) changed.push('the title');
    if (said.found) changed.push('what we found');
    if (said.sums) changed.push(said.sums === 1 ? 'the line under the option' : 'the lines under the options');
    if (said.items) changed.push(said.items === 1 ? '1 item' : said.items + ' items');
    if (said.notes) changed.push('the notes');
    return { d: out, changed: changed, kept: count.kept };
  }

  function estFresh() { TIDY.undo = null; TIDY.note = null; TIDY.pass = false; }
  function estSendNow() { TIDY.pass = false; estSave(function (d) { estSendSheet(d); }); }

  function estTidy(send) {
    if (TIDY.busy || !document.getElementById('e_name')) return;
    var before = estNormalise(estRead());
    estDraft = before;
    var w = estWords(before);
    var some = w.found.trim() || w.notes.trim() || w.options.some(function (o) {
      return o.summary.trim() || o.items.some(function (it) { return it.name.trim() || it.desc.trim(); });
    });
    if (!some) {
      if (send) { estSendNow(); return; }
      TIDY.note = { bad: true, text: 'Write the estimate first. There is nothing to tidy yet.' };
      estimateForm(estDraft); window.scrollTo(0, 0);
      return;
    }
    tidyAsk('estimate', w, 'the estimate', send ? 'Skip it and send it as it is' : 'Stop',
            send ? estSendNow : null, function (err, r) {
      if (VIEW.name !== 'estform' || !document.getElementById('e_name')) return;    /* he left the estimate */
      var res = err ? null : estTidyApply(before, r && r.estimate);
      if (!res) {
        TIDY.pass = !!send;
        TIDY.note = { bad: true, send: !!send,
                      text: 'The AI could not tidy it: ' + (err ? aiWhy(err) : 'its answer did not fit this estimate.') };
        estimateForm(estDraft); window.scrollTo(0, 0);
        return;
      }
      if (!res.changed.length) {
        estDraft.tidy = true;
        if (send) { estSendNow(); return; }
        TIDY.note = { text: 'The AI read it through and found nothing to change.' };
        estimateForm(estDraft); window.scrollTo(0, 0);
        return;
      }
      TIDY.undo = before;
      estDraft = res.d; estDraft.tidy = true;
      TIDY.note = { done: true, send: !!send, changed: res.changed, kept: res.kept };
      estimateForm(estDraft); window.scrollTo(0, 0);
    });
  }

  /* "Send it to him to sign": an estimate that has never been through the AI
     goes through it first. One that has, or that the customer already has in
     his hands, goes straight out. */
  function estSendGo() {
    if (!document.getElementById('e_name')) return;
    estDraft = estNormalise(estRead());
    var od = state.openDoc;
    var sent = !!(od && estDraft.id && od.id === estDraft.id && od.sent_at);
    if (TIDY.pass || estDraft.tidy || sent) { estSendNow(); return; }
    estTidy(true);
  }
  function estTidyUndo() {
    if (!TIDY.undo || !document.getElementById('e_name')) return;
    estDraft = TIDY.undo; estDraft.tidy = true; TIDY.undo = null;
    TIDY.note = { text: 'Your own words are back.' };
    estimateForm(estDraft); window.scrollTo(0, 0);
  }

  /* what the paper says about the pass, once, at the top of the screen */
  function tidyNoteHtml(n, undoAct, again) {
    if (!n) return '';
    if (n.done) {
      return '<div class="card good-note" id="e_tidy"><b>The AI tidied the wording.</b>' +
        '<div class="s" style="margin-top:4px">Changed: ' + esc(n.changed.join(', ')) + '. Prices and quantities were not touched.</div>' +
        (n.kept ? '<div class="s" style="margin-top:4px">' + (n.kept === 1 ? 'One part was' : n.kept + ' parts were') +
          ' left exactly as you wrote ' + (n.kept === 1 ? 'it' : 'them') + '.</div>' : '') +
        '<div class="s" style="margin-top:4px">' + esc(again || 'Read it through.') + '</div>' +
        '<div style="margin-top:8px"><button class="lnk" data-act="' + undoAct + '">Put my words back</button></div></div>';
    }
    return '<div class="card' + (n.bad ? ' warn-note' : ' good-note') + '" id="e_tidy"><b>' + esc(n.text) + '</b>' +
      (n.more ? '<div class="s" style="margin-top:4px">' + esc(n.more) + '</div>' : '') + '</div>';
  }
  function estTidyNote() {
    var n = TIDY.note;
    TIDY.note = null;
    if (n && n.bad && n.send) n.more = 'Press Send again to send it as it is, or try the AI once more.';
    return tidyNoteHtml(n, 'est-tidy-undo', n && n.send ? 'Read it through, then press Send again.' : 'Read it through.');
  }

  /* ---------- where a job stands, set from inside the estimate ---------- */
  var DOC_STATES = [
    { k: 'booked', label: 'Booked' },
    { k: 'closed', label: 'Job closed' },
    { k: 'lost',   label: 'Dead' }
  ];

  function docStatusRow(d) {
    var cur = d.status || '';
    var h = '<div class="hd">Where it stands</div><div class="chips">';
    DOC_STATES.forEach(function (s) {
      h += '<button class="chip' + (cur === s.k ? ' on' : '') + '" data-act="doc-st" ' +
           'data-id="' + esc(d.id) + '" data-st="' + s.k + '">' + s.label + '</button>';
    });
    return h + '</div>';
  }

  function estLink(d) {
    var page = d.kind === 'inspection' ? 'report.html' : 'sign.html';
    return location.origin + location.pathname.replace(/[^/]*$/, '') + page + '?d=' + encodeURIComponent(d.share_id);
  }

  /* An inspection is a record, not a thing to edit. He reads it back and
     sends it on. */
  var VERDICT = { defect: 'needs attention', monitor: 'keep an eye on it', ok: 'in good order' };
  var VRANK = { defect: 0, monitor: 1, ok: 2 };

  /* A report written in the old app keeps its own shape: named parts of the
     chimney, each with a status, what was seen and what to do about it. */
  function oldItems(pl) {
    var map = { defect: 'defect', monitor: 'monitor', scheduled: 'monitor', ok: 'ok' };
    return (pl.components || []).map(function (c, n) {
      return { key: 'old' + n, label: c.name || '',
               verdict: map[String(c.status || '').toLowerCase()] || 'monitor',
               note: c.condition || '', todo: c.recommended || '' };
    });
  }

  function reportView(d) {
    state.sendingDoc = { id: d.id, share_id: d.share_id, number: d.number, kind: 'inspection',
                         title: (d.payload || {}).title || (d.payload || {}).modeName || '',
                         customer: (d.payload || {}).customer || {} };
    var pl = d.payload || {}, c = pl.customer || {};
    var old = !pl.items && Array.isArray(pl.components);
    var items = (old ? oldItems(pl) : (pl.items || [])).filter(function (i) { return i.verdict; })
      .sort(function (a, b) { return (VRANK[a.verdict] != null ? VRANK[a.verdict] : 3) -
                                     (VRANK[b.verdict] != null ? VRANK[b.verdict] : 3); });
    var n = { defect: 0, monitor: 0, ok: 0 };
    items.forEach(function (i) { if (n[i.verdict] != null) n[i.verdict]++; });
    titleEl.textContent = d.number || 'Inspection';

    var h = '<div class="card">' +
      '<div class="t">' + esc(c.name || '') + '</div>' +
      '<div class="s">' + esc(c.address || c.addr || '') + '</div>' +
      '<div class="tl-meta">' + esc(pl.title || '') +
        (pl.when || pl.date ? ' \u00b7 ' + esc(String(pl.when || pl.date).slice(0, 10)) : '') + '</div>' +
      (old && Number(pl.total) ? '<div class="tl-meta">' + esc(money(pl.total)) +
        (pl.payStatus ? ' \u00b7 ' + esc(pl.payStatus) : '') + '</div>' : '') +
      '</div>' +
      '<div class="tally">' +
        '<div class="t-bad"><b>' + n.defect + '</b><small>need attention</small></div>' +
        '<div class="t-watch"><b>' + n.monitor + '</b><small>to watch</small></div>' +
        '<div class="t-ok"><b>' + n.ok + '</b><small>in good order</small></div>' +
      '</div>';

    if (old && pl.summary) {
      h += '<div class="card"><div class="hd2">Summary</div><div class="note">' + esc(pl.summary) + '</div></div>';
    }

    if (items.length) {
      h += '<div class="hd">What he found</div>';
      items.forEach(function (i) {
        h += '<div class="find ' + esc(i.verdict) + '">' +
          '<div class="flab">' + esc(VERDICT[i.verdict] || i.verdict) + '</div>' +
          '<div class="t">' + esc(i.label || i.key) + '</div>' +
          (i.stage ? '<div class="s">' + esc(i.stage) + '</div>' : '') +
          (i.note ? '<div class="fnote">' + esc(i.note) + '</div>' : '') +
          (i.todo ? '<div class="fnote"><b>Recommended:</b> ' + esc(i.todo) + '</div>' : '') +
          '</div>';
      });
      if (old && pl.conclusion) {
        h += '<div class="card"><div class="hd2">Conclusion</div><div class="note">' + esc(pl.conclusion) + '</div></div>';
      }
    } else {
      h += '<div class="empty">Nothing was recorded on this one.</div>';
    }

    state.insDoc = insPack(d);
    h += '<div class="actions">' +
      '<button class="btn primary" data-act="est-send-doc">Send it to the customer</button>' +
      '<button class="btn" data-act="ins-toest">Write an estimate from it</button>' +
      '<button class="btn" data-act="ins-toinv">Take payment for this visit</button>' +
      '<a class="btn quiet" href="' + esc(estLink(state.sendingDoc)) + '" target="_blank" rel="noopener">See what he sees</a>' +
      '<button class="btn ghost" data-act="est-list">Back</button>' +
      '</div>';
    show(h);
  }


  /* ---------- sending it, from the app ----------
     The mailer is the one that already sends his estimates from his own
     Gmail, so the customer sees the same from-address and the same signature
     she has always seen. The app builds the PDF and the letter and hands
     both over; nothing opens a mail app on his phone. */

  var MAILER = 'https://script.google.com/macros/s/AKfycbwRYDiA9ImnwXmsWpFSf8CXZAJHGkGAsOFCiOhPtQg-plxSTcYqv5h6dSfzjO-9YzOF/exec';
  var PDF_READY = null;

  function pdfReady() {
    if (PDF_READY) return PDF_READY;
    PDF_READY = new Promise(function (ok, no) {
      var b = (window.AIO_BUILD || '');
      function one(src) {
        return new Promise(function (y, n) {
          var t = document.createElement('script');
          t.src = src + (b ? '?v=' + b : '');
          t.onload = y;
          t.onerror = function () { n(new Error('could not load ' + src)); };
          document.head.appendChild(t);
        });
      }
      one('jspdf.js').then(function () { return one('pdf.js'); }).then(ok, no);
    });
    PDF_READY.catch(function () { PDF_READY = null; });
    return PDF_READY;
  }

  function blobB64(blob) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
      r.onerror = function () { no(new Error('could not read the PDF')); };
      r.readAsDataURL(blob);
    });
  }

  function firstName(n) { return String(n || '').trim().split(/\s+/)[0] || 'there'; }

  /* His letter, written the way he writes it. */
  function estEmailHtml(d, url, shots) {
    var pl = d.payload || d, c = pl.customer || d.customer || {};
    var opts = (pl.options || []).filter(function (o) {
      return (o.items || []).some(function (it) { return it && (it.name || lnum(it.price)); });
    });
    var RUST = '#b3541e';
    function money(n) { return '$' + (Number(n) || 0).toLocaleString('en-US'); }
    function head(t) {
      return '<p style="margin:18px 0 6px;font-size:13px;font-weight:bold;' +
        'letter-spacing:1px;color:' + RUST + '">' + esc(t) + '</p>';
    }
    function rowTable(label, amount, bold) {
      return '<table role="presentation" style="border-collapse:collapse;width:100%;' +
        'max-width:520px;margin:4px 0 4px"><tr>' +
        '<td style="padding:5px 0;border-bottom:1px solid #eee;' +
          (bold ? 'font-weight:bold;' : '') + '">' + esc(label) + '</td>' +
        '<td style="padding:5px 0 5px 12px;border-bottom:1px solid #eee;text-align:right;' +
          'white-space:nowrap;' + (bold ? 'font-weight:bold;color:' + RUST + ';' : '') + '">' +
          esc(amount) + '</td></tr></table>';
    }
    function bullets(list) {
      if (!list.length) return '';
      return '<ul style="margin:2px 0 12px 18px;padding:0;color:#44403c">' +
        list.map(function (b) {
          return '<li style="margin:3px 0">' + esc(b) + '</li>';
        }).join('') + '</ul>';
    }
    function lines(t) {
      t = String(t || '').trim();
      if (!t) return [];
      var parts = t.indexOf('\n') >= 0 ? t.split(/\n+/) : t.split(/;\s+|\.\s+(?=[A-Z0-9])/);
      return parts.map(function (x) {
        return x.replace(/^[\s·•\-–]+/, '').replace(/\.$/, '').trim();
      }).filter(Boolean);
    }

    var h = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;' +
      'line-height:1.5;color:#1c1917;max-width:580px">';
    h += '<p style="margin:0 0 10px">Hello ' + esc(firstName(c.name)) + ',</p>';
    h += '<p style="margin:0 0 10px">Thank you for having us out to ' +
      esc(c.address || c.addr || 'your home') +
      '. Your estimate is attached' + (shots ? ', with the photographs' : '') + '.</p>';

    if (pl.found) h += head('WHAT WE FOUND') +
      '<p style="margin:0 0 10px">' + esc(String(pl.found).trim()) + '</p>';

    h += head('THE WORK');
    var grand = 0;
    opts.forEach(function (o) {
      var t = legacyOptTotal(o, lnum(pl.tax));
      grand += t;
      if (opts.length > 1) {
        h += '<p style="margin:12px 0 2px;font-weight:bold">' +
          esc(o.name || 'Option') + '</p>';
      }
      (o.items || []).forEach(function (it) {
        if (!it || (!it.name && !lnum(it.price))) return;
        h += rowTable(it.name || 'The work',
                      lnum(it.price) > 0 ? money(legacyOptTotal({ items: [it] }, 0)) : 'Included');
        h += bullets(lines(it.desc));
      });
    });
    h += rowTable('TOTAL', money(grand), true);

    var notes = lines(pl.notes);
    if (notes.length) h += head('GOOD TO KNOW') + bullets(notes);

    h += head('TO MOVE FORWARD');
    h += '<p style="margin:0 0 10px">Tap &quot;View estimate&quot; to ' +
      (shots ? 'see all of it with the photos' : 'read all of it') +
      ', then &quot;Sign&quot; — it takes a minute on your phone. Or call or text me ' +
      'at (314) 379-2871 and we will get you on the schedule.</p>';
    h += '<p style="margin:0 0 10px">Prices are valid for 30 days. Any question at all, just call.</p>';

    h += '<div style="margin:22px 0 6px">' +
      '<a href="' + esc(url) + '" style="display:inline-block;margin:0 8px 8px 0;padding:13px 22px;' +
        'border-radius:8px;font-weight:bold;text-decoration:none;font-family:Arial,sans-serif;' +
        'font-size:15px;background:#ffffff;color:' + RUST + ';border:2px solid ' + RUST + '">View estimate</a>' +
      '<a href="' + esc(url) + '&amp;step=sign" style="display:inline-block;margin:0 8px 8px 0;' +
        'padding:13px 22px;border-radius:8px;font-weight:bold;text-decoration:none;' +
        'font-family:Arial,sans-serif;font-size:15px;background:' + RUST + ';color:#ffffff;' +
        'border:2px solid ' + RUST + '">Sign estimate</a></div>';

    h += '<p style="margin:22px 0 0;color:#57534e;font-size:13px;line-height:1.5">Respectfully,<br>' +
      '<b style="color:#1c1917;font-size:15px">Refael Maman</b><br>' +
      'Owner · AIOPRO LLC (AIO Pro Chimney)<br>' +
      '(314) 379-2871 · Aiopro1701@gmail.com · aioprochimney.com<br>' +
      '1505 North and South Rd, St. Louis, MO 63130<br>' +
      'Licensed General Contractor · Insured · CSIA Member · NCSG Member · BBB Accredited</p>';
    h += '</div>';
    return h;
  }

  function estSubject(d) {
    var pl = d.payload || d, c = pl.customer || d.customer || {};
    var t = String(pl.title || '').trim();
    var where = String(c.address || c.addr || '').split(',')[0];
    return (t ? (/estimate/i.test(t) ? t : t + ' Estimate') : 'Your Estimate') +
      (where ? ' — ' + where : '') +
      (d.number ? ' (Estimate No. ' + d.number + ')' : '');
  }

  /* The whole send, in one tap: build the file, write the letter, hand both
     to the mailer. */
  function estSendEmail(d) {
    var box = document.getElementById('e_to');
    var to = box ? (box.value || '').trim() : '';
    var note = document.getElementById('e_mailmsg');
    var btn = document.querySelector('[data-act="est-email"]');
    function fail(m) {
      if (note) note.innerHTML = '<span class="ainote bad">' + esc(m) + '</span>';
      if (btn) { btn.disabled = false; btn.textContent = 'Send the email'; }
    }
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(to)) return fail('Put one valid email address in.');
    if (d.kind === 'inspection') return repSendEmail(d, to, btn, note, fail);
    if (btn) { btn.disabled = true; btn.textContent = 'Building the PDF…'; }
    if (note) note.innerHTML = '';

    var pl = d.payload || d;
    pdfReady().then(function () {
      if (btn) btn.textContent = 'Building the PDF…';
      return API.docPhotos(d.id).catch(function () { return []; });
    }).then(function (rows) {
      var shots = (rows || []).map(function (r) { return { src: r.data, cap: r.item || '' }; });
      var e = {
        no: d.number || '', title: pl.title || '',
        customer: pl.customer || d.customer || {},
        found: pl.found || '', notes: pl.notes || '', tax: pl.tax || '',
        options: pl.options || [],
        preparedBy: pl.preparedBy || '',
        visitDate: pl.visitDate || pl.date || ''
      };
      var out = window.AIOPDF.estimate(e, shots);
      if (btn) btn.textContent = 'Sending…';
      return blobB64(out.blob).then(function (b64) { return { out: out, b64: b64, shots: shots.length }; });
    }).then(function (r) {
      var url = estLink(d);
      return fetch(MAILER, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'send',
          v2: true,
          key: API.key(),
          id: d.share_id,
          kind: 'estimate',
          base: location.origin + location.pathname.replace(/[^/]*$/, ''),
          to: to,
          subject: estSubject(d),
          message: 'Hello ' + firstName(((d.payload || {}).customer || d.customer || {}).name) +
            ',\n\nYour estimate from AIO Pro Chimney is attached. You can also read it and sign it here:\n' +
            url + '\n\nAny question at all, call or text (314) 379-2871.\n\nRefael Maman\nAIO Pro Chimney',
          html: estEmailHtml(d, url, r.shots),
          pdf: r.b64,
          pdfName: r.out.fn
        })
      }).then(function (res) { return res.json(); });
    }).then(function (j) {
      if (!j || !j.ok) throw new Error((j && j.error) || 'the mailer did not answer');
      if (btn) { btn.disabled = true; btn.textContent = 'Sent ✓'; }
      if (note) note.innerHTML = '<span class="ainote">Sent to ' + esc(to) + ', with the PDF attached.</span>';
      if (d.id) API.docSent(d.id).catch(function () {});
      WORK.rows = SIGNED.rows = null;
    }).catch(function (e2) {
      fail('Not sent: ' + ((e2 && e2.message) || e2));
    });
  }

  /* An inspection report goes as a short letter with one button. The report
     is the page behind the button, photographs and all, so nothing is
     attached and nothing has to be built on the phone. */
  function repEmailHtml(d, url) {
    var c = d.customer || {};
    var RUST = '#b3541e';
    var h = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;' +
      'line-height:1.5;color:#1c1917;max-width:580px">';
    h += '<p style="margin:0 0 10px">Hello ' + esc(firstName(c.name)) + ',</p>';
    h += '<p style="margin:0 0 10px">Thank you for having us out to ' +
      esc(c.address || c.addr || 'your home') +
      '. Your chimney inspection report is ready.</p>';
    h += '<p style="margin:0 0 10px">It shows each part of the system we checked, what we ' +
      'found, and the photographs. Tap the button to open it on your phone or computer.</p>';
    h += '<div style="margin:22px 0 6px"><a href="' + esc(url) + '" style="display:inline-block;' +
      'padding:13px 22px;border-radius:8px;font-weight:bold;text-decoration:none;' +
      'font-family:Arial,sans-serif;font-size:15px;background:' + RUST + ';color:#ffffff;' +
      'border:2px solid ' + RUST + '">View your report</a></div>';
    h += '<p style="margin:14px 0 10px">If you have any question about it, or would like any ' +
      'of the work priced or scheduled, just reply to this email or call or text ' +
      '(314) 379-2871.</p>';
    h += '<p style="margin:22px 0 0;color:#57534e;font-size:13px;line-height:1.5">Respectfully,<br>' +
      '<b style="color:#1c1917;font-size:15px">Refael Maman</b><br>' +
      'Owner · AIOPRO LLC (AIO Pro Chimney)<br>' +
      '(314) 379-2871 · Aiopro1701@gmail.com · aioprochimney.com<br>' +
      '1505 North and South Rd, St. Louis, MO 63130<br>' +
      'Insured · CSIA Member · NCSG Member · BBB Accredited</p>';
    return h + '</div>';
  }

  function repSendEmail(d, to, btn, note, fail) {
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    if (note) note.innerHTML = '';
    var url = estLink(d), c = d.customer || {};
    var street = String(c.address || c.addr || '').split(',')[0];
    fetch(MAILER, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'send',
        v2: true,
        key: API.key(),
        id: d.share_id,
        kind: 'report',
        base: location.origin + location.pathname.replace(/[^/]*$/, ''),
        to: to,
        subject: 'Your Chimney Inspection Report' + (street ? ' — ' + street : ''),
        message: 'Hello ' + firstName(c.name) + ',\n\nYour chimney inspection report is ready. ' +
          'It shows each part of the system we checked, what we found, and the photographs:\n' +
          url + '\n\nAny question about it, reply to this email or call or text (314) 379-2871.' +
          '\n\nRefael Maman\nAIO Pro Chimney',
        html: repEmailHtml(d, url),
        noPdf: true
      })
    }).then(function (res) { return res.json(); }).then(function (j) {
      if (!j || !j.ok) throw new Error((j && j.error) || 'the mailer did not answer');
      if (btn) { btn.disabled = true; btn.textContent = 'Sent ✓'; }
      if (note) note.innerHTML = '<span class="ainote">Sent to ' + esc(to) + '.</span>';
      if (d.id) API.docSent(d.id).catch(function () {});
      WORK.rows = SIGNED.rows = null;
    }).catch(function (e2) {
      fail('Not sent: ' + ((e2 && e2.message) || e2));
    });
  }

  function estSendSheet(d) {
    titleEl.textContent = 'Send it';
    var url = estLink(d);
    var c = d.customer || {};
    var isReport = d.kind === 'inspection';
    var msg = (c.name ? c.name.split(' ')[0] + ', ' : '') +
      (isReport
        ? 'here is the report from today\u2019s chimney inspection, with the photos: '
        : 'here is your estimate from AIO Pro Chimney. You can read it and sign it on your phone: ') + url;
    var where = c.address || c.addr || '';
    /* Two ways to hand it over, both right here: a text from his phone, or an
       email from the company Gmail. Whichever number or address is missing
       he types in on the spot. */
    show('<div class="card">' +
        '<div class="t">' + (isReport
          ? esc(d.number || 'Inspection') + (d.title ? ' · ' + esc(d.title) : '')
          : esc(d.number || 'Estimate') + ' · ' + estMoney(estTotalOf(d))) + '</div>' +
        '<div class="s">' + esc(c.name || '') + (where ? ' · ' + esc(where) : '') + '</div>' +
      '</div>' +
      '<div class="card">' +
        '<label class="f"><span>What he gets</span><textarea id="e_msg" rows="4">' + esc(msg) + '</textarea></label>' +
        '<label class="f"><span>His mobile number</span>' +
          '<input id="sd_phone" type="tel" inputmode="tel" autocomplete="off" value="' + esc(c.phone || '') + '"></label>' +
        '<button class="btn primary" data-act="est-text">Text it to him</button>' +
        '<div class="ainote" id="sd_textmsg">Opens your messages with this text ready. You press send.</div>' +
      '</div>' +
      '<div class="card"><label class="f"><span>Email it to</span>' +
          '<input id="e_to" type="email" inputmode="email" autocapitalize="off" ' +
            'autocorrect="off" value="' + esc(c.email || '') + '"></label>' +
          '<button class="btn primary" data-act="est-email">Send the email</button>' +
          '<div class="ainote" id="e_mailmsg">' + (isReport
            ? 'Goes out from the company Gmail with a button that opens the report and its photos. Nothing opens on your phone.'
            : 'The PDF is built here and goes out from your own Gmail, in your format. Nothing opens on your phone.') + '</div>' +
        '</div>' +
      '<div class="actions">' +
        '<button class="btn" data-act="est-copy">Copy the link</button>' +
        '<a class="btn quiet" href="' + esc(url) + '" target="_blank" rel="noopener">See what he sees</a>' +
        '<button class="btn ghost" data-act="' + (insPendingFor(d) ? 'ins-ask' : 'est-list') + '">Done</button>' +
      '</div>');
    state.sendingDoc = d;
  }

  /* Estimates written in the old builder keep their money in option.items,
     with a quantity and a price per line, a discount and a tax rate. They are
     records now, not drafts, so he reads them back rather than edits them. */

  function lnum(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function legacyOptTotal(o, tax) {
    if (!o) return 0;
    var sub;
    if (o.items && o.items.length) {
      sub = o.items.reduce(function (a, it) {
        return a + (it.opt ? 0 : (lnum(it.qty) || 1) * lnum(it.price));
      }, 0);
    } else {
      sub = lnum(o.price);          /* an option written before line items */
    }
    var taxed = Math.max(0, sub - lnum(o.disc));
    return taxed + taxed * lnum(tax) / 100;
  }

  function isLegacyEst(d) {
    var o = ((d.payload || {}).options || [])[0];
    return !!(o && o.items);
  }

  function estLegacy(d) {
    var pl = d.payload || {}, c = pl.customer || {}, tax = lnum(pl.tax);
    titleEl.textContent = d.number || pl.no || 'Estimate';

    var h = '<div class="card">' +
      '<div class="t">' + esc(c.name || '') + '</div>' +
      '<div class="s">' + esc(c.address || '') + '</div>' +
      (c.phone ? '<div class="s">' + esc(c.phone) + '</div>' : '') +
      (c.email ? '<div class="s">' + esc(c.email) + '</div>' : '') +
      '</div>';

    if (pl.found) {
      h += '<div class="hd">What we found</div><div class="card"><div class="s">' +
        esc(pl.found).replace(/\n/g, '<br>') + '</div></div>';
    }

    var grand = 0;
    (pl.options || []).forEach(function (o, i) {
      var t = legacyOptTotal(o, tax);
      grand += t;
      h += '<div class="hd">' + esc(o.name || ('Option ' + (i + 1))) + '</div><div class="card">';
      (o.items || []).forEach(function (it) {
        var line = lnum(it.qty) * lnum(it.price);
        h += '<div class="row"><div class="grow"><div class="t ellipsis">' + esc(it.name || '') + '</div>' +
          (it.desc ? '<div class="s">' + esc(String(it.desc).split('\n')[0]) + '</div>' : '') + '</div>' +
          '<div class="estright"><div class="estsum">' + estMoney(line) + '</div>' +
          (it.opt ? '<span class="pill quiet">optional</span>' : '') + '</div></div>';
      });
      if (lnum(o.disc)) {
        h += '<div class="row"><div class="grow s">Discount</div>' +
          '<div class="estsum">-' + estMoney(lnum(o.disc)) + '</div></div>';
      }
      h += '<div class="esttotal"><span>Option total</span><b>' + estMoney(t) + '</b></div></div>';
    });

    h += '<div class="esttotal"><span>' +
      ((pl.options || []).length > 1 ? 'If he takes everything' : 'Total') +
      '</span><b>' + estMoney(grand) + '</b></div>';

    h += '<div class="actions">' +
      (d.share_id ? '<a class="btn" target="_blank" rel="noopener" href="sign.html?d=' + esc(d.share_id) + '">Open the file</a>' : '') +
      '<button class="btn ghost" data-act="est-list">Back</button>' +
      '</div>';
    show(h);
  }

  function estOpen(id) {
    mark('doc', id);
    loading('it');
    API.doc(id).then(function (d) {
      if (d.kind === 'inspection' || d.kind === 'report') { reportView(d); return; }
      state.openDoc = d;
      estFresh();
      var pl = d.payload || {};
      estDraft = { id: d.id, share_id: d.share_id, number: d.number,
                   title: pl.title || '', customer: pl.customer || {},
                   found: pl.found || '', notes: pl.notes || '', tax: pl.tax || '',
                   date: pl.date || '', tidy: !!pl.tidy, options: pl.options || [] };
      if (d.signed_at) { estSigned(d); return; }
      estimateForm(estDraft);
    }).catch(gate);
  }

  /* Once he has signed it, it stops being a draft and becomes a record: the
     paper as he signed it - what was found, each piece of work with its
     price, the scope notes - and under it his name, the day, and his
     signature. Both shapes of estimate read here: the first one, where an
     option was a single priced line, and the one made of items. */
  function estSigned(d) {
    titleEl.textContent = d.number || 'Signed';
    var pl = d.payload || {}, c = pl.customer || {}, tax = lnum(pl.tax);
    var opts = estNormalise({ options: JSON.parse(JSON.stringify(pl.options || [])) }).options;
    var many = opts.length > 1;
    var picked = (d.choices || []).map(Number).filter(function (i) { return i >= 0 && i < opts.length; });
    if (!picked.length) picked = opts.map(function (o, i) { return i; });      /* nothing was chosen between: all of it was accepted */
    var day = ivrSignedOn(d), who = String(d.signer_name || '').trim() || 'the customer';
    var bullets = function (t) {
      return String(t || '').split(/\n+/).map(function (x) { return x.replace(/^[\s·•*\-–—]+/, '').trim(); }).filter(Boolean);
    };
    var list = function (bl) {
      return bl.length ? '<ul class="sbul">' + bl.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' : '';
    };
    var took = 0;
    var h = '<div class="card">' +
        '<span class="pill ok">signed</span>' +
        (String(pl.title || '').trim() ? '<div class="t" style="margin-top:8px">' + esc(pl.title) + '</div>' : '') +
        '<div class="' + (String(pl.title || '').trim() ? 's' : 't') + '" style="margin-top:' + (String(pl.title || '').trim() ? '2' : '8') + 'px">' + esc(c.name || '') + '</div>' +
        '<div class="s">' + esc(c.address || c.addr || '') + '</div>' +
        '<div class="tl-meta">Signed by ' + esc(who) + (day ? ' on ' + esc(pretty(day)) : '') + '</div>' +
      '</div>';
    if (String(pl.found || '').trim()) {
      h += '<div class="hd">What we found</div><div class="card"><div class="spara">' + esc(pl.found) + '</div></div>';
    }
    opts.forEach(function (o, i) {
      var t = legacyOptTotal(o, tax), mine = picked.indexOf(i) >= 0;
      if (mine) took += t;
      h += '<div class="hd">' + (many ? esc(o.name || ('Option ' + (i + 1))) + (mine ? ' · accepted' : ' · not taken') : 'The work') + '</div>' +
        '<div class="card spaper' + (mine ? '' : ' off') + '">';
      if (String(o.summary || '').trim()) h += '<div class="s ssum">' + esc(o.summary) + '</div>';
      (o.items || []).forEach(function (it) {
        if (!it || !(String(it.name || '').trim() || String(it.desc || '').trim() || lnum(it.price))) return;
        var qty = lnum(it.qty) || 1, line = qty * lnum(it.price);
        h += '<div class="sline"><div class="row"><div class="grow"><div class="t">' + esc(it.name || 'The work') + '</div></div>' +
          '<div class="estright"><div class="estsum">' +
            (it.opt ? (lnum(it.price) > 0 ? '+ ' + estMoney(line) : '') : (lnum(it.price) > 0 ? estMoney(line) : 'Included')) + '</div>' +
            (it.opt ? '<span class="pill quiet">optional</span>' : '') + '</div></div>' +
          list(bullets(it.desc)) +
          (qty !== 1 ? '<div class="tl-meta">' + qty + ' × ' + estMoney(lnum(it.price)) + '</div>' : '') +
          (it.opt ? '<div class="tl-meta">An add-on he could choose. It is not in the total.</div>' : '') +
          '</div>';
      });
      if (lnum(o.disc)) {
        h += '<div class="row sdisc"><div class="grow s">Discount</div><div class="estsum">−' + estMoney(lnum(o.disc)) + '</div></div>';
      }
      if (tax) h += '<div class="row sdisc"><div class="grow s">Tax ' + esc(tax) + '%</div><div class="estsum"></div></div>';
      if (many) h += '<div class="esttotal"><span>Option total</span><b>' + estMoney(t) + '</b></div>';
      h += '</div>';
    });
    h += '<div class="esttotal"><span>Accepted</span><b>' + estMoney(took) + '</b></div>';
    h += (bullets(pl.notes).length ? '<div class="hd">Scope notes</div><div class="card">' + list(bullets(pl.notes)).replace('class="sbul"', 'class="sbul first"') + '</div>' : '');
    var sig = /^data:image\/(?:png|jpe?g);base64,/i.test(String(d.signature || '')) ? String(d.signature) : '';
    h += '<div class="hd">His signature</div><div class="card">' +
      (sig ? '<img class="sigimg" src="' + esc(sig) + '" alt="signature">' : '<div class="s">It was signed by name, with no drawn signature on file.</div>') +
      '<div class="ssig"><b>' + esc(who) + '</b><span>' + esc(day ? pretty(day) : '') + '</span></div></div>';
    h += '<div class="actions">' +
        (/^(booked|closed|lost)$/.test(String(d.status || '')) ? ''
          : '<button class="btn primary" data-act="dep-doc" data-id="' + esc(d.id) + '">Take payment</button>') +
        '<a class="btn quiet" href="' + esc(estLink(d)) + '" target="_blank" rel="noopener">Open the signed page</a>' +
        '<button class="btn ghost" data-act="est-list">Back</button>' +
      '</div>';
    show(h);
    window.scrollTo(0, 0);
  }

  /* ---------- messages ----------
     One business number, and under it each man sees only his own customers.
     The office and the owner see all of it. */

  function ago(iso) {
    if (!iso) return '';
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 90) return 'just now';
    if (s < 3600) return Math.round(s / 60) + 'm';
    if (s < 86400) return Math.round(s / 3600) + 'h';
    var d = Math.round(s / 86400);
    return d < 7 ? d + 'd' : pretty(String(iso).slice(0, 10));
  }

  /* ---------- his phone ----------
     Three pages, laid out the way the phone in his pocket lays them out: the
     people, the calls, the messages.

     The people are not a list anybody keeps. A customer is on it because this
     man closed a job for him, and for no other reason - the closing puts him
     there. One person is one line, however many jobs and however many spellings
     of his name there have been: the phone number, stripped to its digits, is
     what decides that two lines are the same man. */
  var DIAL = '';
  var PH = { tab: 'msgs', q: '', cq: '', pad: false, src: null, contacts: null, busy: false,
             names: {}, threads: null, thread: null, who: '', card: null, compose: false,
             drafts: {}, sched: [], schedSrv: null, callsSrv: null, srvCalls: [] };

  function phDigits(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
    return d.length >= 7 ? d : '';
  }
  function phE164(p) {
    var d = phDigits(p);
    if (!d) return '';
    return d.length === 10 ? '+1' + d : '+' + String(p).replace(/\D/g, '');
  }
  function phPretty(p) {
    var d = phDigits(p);
    if (d.length === 10) return '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6);
    return String(p || '');
  }
  function phMe() { return window.AS_PERSON || (state.me && state.me.person_id) || ''; }
  function phName(p) { return PH.names[phDigits(p)] || ''; }
  function phKnow(p, name) {
    var d = phDigits(p);
    if (d && name && !/^[+\d\s().-]+$/.test(name)) PH.names[d] = name;
  }

  var PH_HUES = ['#0a7d4a', '#2f6fb0', '#a8761f', '#8a4fa3', '#b4553a', '#3d8a8a'];
  function phAvatar(name, phone, big) {
    var s = String(name || phone || ''), h = 0, i;
    for (i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
    var named = name && !/^[+\d\s().-]+$/.test(name);
    var m = named ? /[A-Za-z0-9֐-׿]/.exec(name) : null;
    return '<span class="av' + (big ? ' big' : '') + '" style="background:' + PH_HUES[h % PH_HUES.length] + '">' +
      (m ? esc(m[0].toUpperCase()) : '#') + '</span>';
  }

  function clock(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  function dayName(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var a = new Date(); a.setHours(0, 0, 0, 0);
    var b = new Date(d.getTime()); b.setHours(0, 0, 0, 0);
    var n = Math.round((a.getTime() - b.getTime()) / 86400000);
    if (n === 0) return 'Today';
    if (n === 1) return 'Yesterday';
    if (n === -1) return 'Tomorrow';
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  function whenFull(iso) { return dayName(iso) + ', ' + clock(iso); }

  var IC_SEND = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6 3 10l12 2-12 2z"/></svg>';
  var IC_CLOCK = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5.2l3.4 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var IC_CALL = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.3.2 2.5.57 3.6a1 1 0 0 1-.25 1z"/></svg>';
  var IC_MSG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 1-2z"/></svg>';

  function phTabs() {
    var t = [['contacts', 'Contacts'], ['calls', 'Calls'], ['msgs', 'Messages']];
    return '<div class="seg3">' + t.map(function (x) {
      return '<button data-act="ph-tab" data-k="' + x[0] + '"' + (PH.tab === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>';
    }).join('') + '</div>';
  }
  function phOn(what) {
    return state.tab === 'inbox' && PH.tab === what && !PH.thread && !PH.card && !PH.compose;
  }

  function inboxScreen() {
    if (PH.thread) { threadScreen(PH.thread, PH.who); return; }
    if (PH.card) { contactScreen(PH.card); return; }
    if (PH.compose) { composeScreen(); return; }
    titleEl.textContent = 'My phone';
    if (PH.tab === 'contacts') contactsPage();
    else if (PH.tab === 'calls') callsPage();
    else msgsPage();
  }

  /* ----- the people ----- */

  /* A customer's number is not on the closing, it is on his file. It is looked
     up once and kept on this phone, so the list opens at once the next time. */
  var CPH_STORE = 'aio2.cphone';
  function cphLoad() {
    try { return JSON.parse(localStorage.getItem(CPH_STORE) || '{}') || {}; } catch (e) { return {}; }
  }
  function cphSave(m) { try { localStorage.setItem(CPH_STORE, JSON.stringify(m)); } catch (e) {} }

  function sameWords(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9֐-׿]+/g, ' ').trim(); }

  function contactsBuild(rows, threads) {
    var me = phMe(), office = isOffice(), cache = cphLoad(), by = {}, list = [];
    (rows || []).forEach(function (c) {
      /* closed means sold: paid in full, or a deposit taken. A cancelled job
         or an estimate nobody took is not his customer. */
      if (c.status !== 'paid' && c.status !== 'deposit') return;
      /* and it has to be his own closing - never another man's customer */
      if (!office && me && c.tech_id && c.tech_id !== me) return;
      var name = String(c.customer || '').trim(), addr = String(c.address || '').trim();
      if (!name && !addr) return;
      var key = c.customer_id ? 'c:' + c.customer_id : 'n:' + sameWords(name) + '|' + sameWords(addr);
      var e = by[key];
      if (!e) {
        e = by[key] = { key: key, id: c.customer_id || '', name: name, address: addr, phone: '', last: '', jobs: 0 };
        list.push(e);
      }
      e.jobs++;
      if (String(c.day || '') >= e.last) {
        e.last = String(c.day || e.last);
        if (name) e.name = name;
        if (addr) e.address = addr;
      }
    });
    var tp = {};
    (threads || []).forEach(function (t) {
      if (t.customer_id && t.phone) tp[t.customer_id] = t.phone;
      phKnow(t.phone, t.name);
    });
    list.forEach(function (e) {
      if (!e.id) return;
      var k = cache[e.id];
      e.phone = (k && k.p) || tp[e.id] || '';
    });
    return contactsMerge(list);
  }

  function contactsMerge(list) {
    function fold(k, e) {
      k.jobs += e.jobs;
      if (e.last > k.last) { k.last = e.last; k.name = e.name || k.name; k.address = e.address || k.address; }
      if (!k.id) k.id = e.id;
      if (!k.phone) k.phone = e.phone;
      if (!k.address) k.address = e.address;
    }
    /* first by number: the same digits are the same man */
    var seen = {}, out = [];
    list.forEach(function (e) {
      var d = phDigits(e.phone);
      if (!d) { out.push(e); return; }
      if (seen[d]) { fold(seen[d], e); return; }
      seen[d] = e; out.push(e);
    });
    /* then the closings that never had a file behind them: the same name at
       the same address is the same man too */
    var named = {}, fin = [];
    out.forEach(function (e) {
      var n = sameWords(e.name);
      if (!n) { fin.push(e); return; }
      var twins = named[n] || (named[n] = []), hit = null, a = sameWords(e.address), i;
      for (i = 0; i < twins.length; i++) {
        var b = sameWords(twins[i].address);
        var bothNumbered = phDigits(e.phone) && phDigits(twins[i].phone);
        if (!bothNumbered && (!a || !b || a === b)) { hit = twins[i]; break; }
      }
      if (hit) { fold(hit, e); return; }
      twins.push(e); fin.push(e);
    });
    fin.forEach(function (e) { phKnow(e.phone, e.name); });
    fin.sort(function (x, y) {
      return sameWords(x.name || x.address).localeCompare(sameWords(y.name || y.address));
    });
    return fin;
  }

  function contactsHydrate(list, done) {
    var cache = cphLoad(), now = Date.now(), DAY = 86400000;
    var need = list.filter(function (e) {
      var k = e.id && cache[e.id];
      if (!e.id) return false;
      if (!k) return true;
      return now - k.t > (k.p ? 30 * DAY : DAY);
    });
    if (!need.length) { done(false); return; }
    var i = 0, live = 0, changed = false;
    function next() {
      if (i >= need.length) { if (!live) { cphSave(cache); done(changed); } return; }
      var e = need[i++]; live++;
      API.customerHistory(e.id).then(function (h) {
        var c = (h && h.customer) || {};
        var p = c.phone_e164 || c.phone_raw || '';
        if (!cache[e.id] || cache[e.id].p !== p) changed = true;
        cache[e.id] = { p: p, t: now };
        (h && h.calls || []).forEach(function (x) { srvCallKeep(x, e.name); });
      }).catch(function () {}).then(function () { live--; next(); });
    }
    for (var k = 0; k < 5; k++) next();
  }

  function contactsLoad(then) {
    if (PH.busy) { if (then) then(); return; }
    PH.busy = true;
    Promise.all([API.closings(addDays(today(), -1500), addDays(today(), 1)),
                 API.threads().catch(function () { return []; })]).then(function (r) {
      PH.src = { rows: r[0] || [], threads: r[1] || [] };
      PH.contacts = contactsBuild(PH.src.rows, PH.src.threads);
      if (then) then();
      contactsHydrate(PH.contacts, function (changed) {
        PH.busy = false;
        if (!changed || !PH.src) return;
        PH.contacts = contactsBuild(PH.src.rows, PH.src.threads);
        if (phOn('contacts')) contactsList();
        else if (PH.compose) composeList();
      });
    }).catch(function (e) {
      PH.busy = false;
      if (!PH.src && phOn('contacts')) gate(e);
    });
  }

  function contactsPage() {
    var first = !PH.contacts;
    if (first) show(phTabs() + '<div class="empty">Loading your customers&hellip;</div>');
    else contactsDraw();
    contactsLoad(function () {
      if (!phOn('contacts')) return;
      if (first) contactsDraw(); else contactsList();
    });
  }

  function contactsDraw() {
    show(phTabs() +
      '<div class="phsearch"><input id="ph_q" type="search" autocomplete="off" placeholder="Search your customers" value="' +
      esc(PH.q) + '"></div><div id="ph_list"></div>');
    contactsList();
  }

  function contactsFilter(q) {
    var n = sameWords(q), nd = String(q || '').replace(/\D/g, '');
    return (PH.contacts || []).filter(function (e) {
      if (!n && !nd) return true;
      if (n && sameWords(e.name + ' ' + e.address).indexOf(n) >= 0) return true;
      return nd.length >= 3 && phDigits(e.phone).indexOf(nd) >= 0;
    });
  }

  function contactsList() {
    var box = document.getElementById('ph_list');
    if (!box) return;
    var all = PH.contacts || [], rows = contactsFilter(PH.q);
    if (!all.length) {
      box.innerHTML = '<div class="empty">Nobody here yet.<div class="s" style="margin-top:8px">' +
        'A customer lands on this list by himself the moment you close a job for him.</div></div>';
      return;
    }
    if (!rows.length) { box.innerHTML = '<div class="empty">Nobody by that.</div>'; return; }
    var h = '<div class="hd">' + rows.length + (rows.length === 1 ? ' customer' : ' customers') +
      (isOffice() ? '' : ' &middot; the ones you closed') + '</div><div class="plist">', letter = '';
    rows.forEach(function (e) {
      var first = (sameWords(e.name || e.address).charAt(0) || '#').toUpperCase();
      if (first !== letter) { letter = first; h += '<div class="pletter">' + esc(letter) + '</div>'; }
      h += '<div class="prow" data-contact="' + esc(e.key) + '">' + phAvatar(e.name, e.phone) +
        '<div class="grow"><div class="pn ellipsis">' + esc(e.name || '(no name)') + '</div>' +
        '<div class="ps ellipsis">' + esc(e.phone ? phPretty(e.phone) : (e.address || 'No number on his file')) + '</div></div></div>';
    });
    box.innerHTML = h + '</div>';
  }

  function contactScreen(key) {
    PH.card = key;
    mark('contact', key);
    var e = null;
    (PH.contacts || []).forEach(function (x) { if (x.key === key) e = x; });
    if (!e) {
      if (!PH.contacts) {
        loading('this customer');
        contactsLoad(function () { if (PH.card === key) { if (PH.contacts) contactScreen(key); } });
        return;
      }
      PH.card = null; inboxScreen(); return;
    }
    titleEl.textContent = 'Contact';
    var p = phE164(e.phone);
    var h = '<div class="pcard">' + phAvatar(e.name, e.phone, true) +
      '<div class="pc-n">' + esc(e.name || '(no name)') + '</div>' +
      (p ? '<div class="pc-p">' + esc(phPretty(p)) + '</div>' : '<div class="pc-p quiet">No number on his file yet</div>') +
      (e.address ? '<div class="s">' + esc(e.address) + '</div>' : '') +
      '<div class="s" style="margin-top:6px">' + e.jobs + (e.jobs === 1 ? ' job' : ' jobs') +
        (e.last ? ' &middot; last one ' + esc(pretty(e.last)) : '') + '</div></div>';
    if (p) {
      h += '<div class="btns2">' +
        '<a class="btn good" href="tel:' + esc(p) + '" data-name="' + esc(e.name) + '">Call</a>' +
        '<button class="btn" data-act="ph-text" data-p="' + esc(p) + '" data-n="' + esc(e.name) + '">Message</button></div>';
    }
    if (e.id) h += '<div style="height:10px"></div><button class="btn ghost" data-act="ph-file" data-id="' + esc(e.id) + '">Open his file</button>';
    show(h);
  }

  /* ----- the calls ----- */

  /* What he dials from this app is written down on this phone as he dials it.
     Calls through the business number come from the office, when that number
     is on. Both land in the same list. */
  var CALL_STORE = 'aio2.calls';
  function callsLocal() {
    try { var a = JSON.parse(localStorage.getItem(CALL_STORE) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function callLog(phone, name) {
    var p = phE164(phone);
    if (!p || window.AS_PERSON) return;
    var a = callsLocal();
    a.unshift({ p: p, n: name || phName(p) || '', at: new Date().toISOString(), dir: 'outgoing' });
    try { localStorage.setItem(CALL_STORE, JSON.stringify(a.slice(0, 300))); } catch (e) {}
  }
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a[href^="tel:"]');
    if (a) callLog(a.getAttribute('href').slice(4), a.getAttribute('data-name') || '');
  }, true);

  function srvCallShape(c, name) {
    if (!c) return null;
    var dir = String(c.direction || c.dir || 'incoming').toLowerCase();
    var out = /out/.test(dir);
    var p = out ? (c.to_e164 || c.to || c.phone) : (c.from_e164 || c.from || c.phone);
    var at = c.started_at || c.at || c.created_at;
    if (!p || !at) return null;
    return { id: c.id || '', p: phE164(p) || String(p), n: c.customer_name || c.name || name || '', at: at,
             dir: out ? 'outgoing' : 'incoming',
             missed: !out && (c.answered === false || /miss|no.?answer/i.test(String(c.status || ''))),
             secs: Number(c.duration_sec || c.duration || 0) || 0, note: c.summary || '' };
  }
  function srvCallKeep(c, name) {
    var x = srvCallShape(c, name);
    if (!x) return;
    for (var i = 0; i < PH.srvCalls.length; i++) {
      if ((x.id && PH.srvCalls[i].id === x.id) || (PH.srvCalls[i].p === x.p && PH.srvCalls[i].at === x.at)) return;
    }
    PH.srvCalls.push(x);
  }
  function callsFetch() {
    if (PH.callsSrv === false) return Promise.resolve();
    /* In another man's app the list is his: his calls and nobody else's. */
    var ask = window.AS_PERSON ? API.viewAs(window.AS_PERSON, 'calls')
                               : API.rpc('calls_for', { p_key: API.key() });
    return ask.then(function (rows) {
      PH.callsSrv = true;
      (rows || []).forEach(function (c) { srvCallKeep(c); });
    }).catch(function (e) {
      /* the office has not built the call log yet - stop asking for it */
      if (/could not find the function|404/i.test(String(e && e.message))) PH.callsSrv = false;
    });
  }

  function callsAll() {
    var a = PH.srvCalls.slice();
    if (!window.AS_PERSON) a = a.concat(callsLocal());
    a.sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
    return a.slice(0, 200);
  }

  function dialPretty(d) {
    if (!d) return '';
    if (d.length <= 3) return d;
    if (d.length <= 6) return d.slice(0, 3) + ' ' + d.slice(3);
    if (d.length <= 10) return '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6);
    return d;
  }

  function dialPad() {
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
    var h = '<div class="card pad">' +
      '<div class="pad-num">' + (DIAL ? esc(dialPretty(DIAL)) : '<i>Type a number</i>') + '</div>' +
      '<div class="pad-keys">';
    keys.forEach(function (k) {
      h += '<button class="padk" data-act="dial" data-k="' + k + '">' + k + '</button>';
    });
    h += '</div><div class="pad-bot">' +
      (DIAL ? '<a class="btn good" href="tel:' + esc(DIAL) + '">Call ' + esc(dialPretty(DIAL)) + '</a>' +
              (phDigits(DIAL) ? '<button class="btn" data-act="ph-text" data-p="' + esc(phE164(DIAL)) + '">Text</button>' : '') +
              '<button class="btn ghost" data-act="dial-del">Delete</button>'
            : '<div class="s">The keypad dials straight from this phone.</div>') +
      '</div></div>';
    return h;
  }

  function callsPage() {
    callsDraw();
    callsFetch().then(function () { if (phOn('calls') && !DIAL) callsDraw(); });
    if (!PH.contacts) contactsLoad(function () { if (phOn('calls') && !DIAL) callsDraw(); });
  }

  function callsDraw() {
    var rows = callsAll();
    var h = phTabs() +
      '<button class="btn quiet" data-act="ph-pad">' + (PH.pad ? 'Hide the keypad' : 'Keypad') + '</button>' +
      (PH.pad ? dialPad() : '') +
      '<div class="hd">Recent</div>';
    if (!rows.length) {
      h += '<div class="empty">No calls yet.<div class="s" style="margin-top:8px">' +
        (window.AS_PERSON ? 'What he dials from his own phone stays on his phone.'
          : 'Every call you make from this app is kept here, and so are the calls from your customers to the business number.') +
        '</div></div>';
    } else {
      h += '<div class="plist">';
      rows.forEach(function (c) {
        var name = c.n || phName(c.p);
        h += '<div class="prow call' + (c.missed ? ' missed' : '') + '">' + phAvatar(name, c.p) +
          '<div class="grow"><div class="pn ellipsis">' + esc(name || phPretty(c.p)) + '</div>' +
          '<div class="ps ellipsis"><span class="arr">' + (c.dir === 'outgoing' ? '&#8599;' : '&#8601;') + '</span> ' +
            (c.missed ? 'Missed' : (c.dir === 'outgoing' ? 'Outgoing' : 'Incoming')) +
            (name ? ' &middot; ' + esc(phPretty(c.p)) : '') +
            (c.secs ? ' &middot; ' + Math.max(1, Math.round(c.secs / 60)) + ' min' : '') + '</div></div>' +
          '<div class="pt">' + esc(dayName(c.at) === 'Today' ? clock(c.at) : dayName(c.at)) + '</div>' +
          '<a class="rbtn" href="tel:' + esc(c.p) + '" data-name="' + esc(name) + '" aria-label="Call">' + IC_CALL + '</a>' +
          '<button class="rbtn" data-act="ph-text" data-p="' + esc(c.p) + '" data-n="' + esc(name) + '" aria-label="Message">' + IC_MSG + '</button>' +
          '</div>';
      });
      h += '</div>';
    }
    show(h);
  }

  /* ----- the messages ----- */

  /* A message for later is a row with a time on it: who, what, when. The
     office sends it when its minute comes. Until the office has its sender,
     the row waits on this phone and says so plainly - it never pretends it
     will go out by itself. */
  var SCHED_STORE = 'aio2.sched';
  function schedLocal() {
    try { var a = JSON.parse(localStorage.getItem(SCHED_STORE) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function schedLocalSave(a) { try { localStorage.setItem(SCHED_STORE, JSON.stringify(a)); } catch (e) {} }
  function noSuchFn(e) { return /could not find the function|404/i.test(String(e && e.message)); }

  function schedShape(r) {
    return { id: String(r.id), phone: phE164(r.phone || r.to || r.to_e164) || '', body: r.body || '',
             send_at: r.send_at || r.at, status: r.status || 'pending', local: !!r.local };
  }
  function schedFetch() {
    function mine() { return schedLocal().map(schedShape); }
    /* What is waiting to go out from this phone is mine. It has no place in
       another man's app. */
    if (window.AS_PERSON) { PH.sched = []; return Promise.resolve(PH.sched); }
    if (PH.schedSrv === false) { PH.sched = mine(); return Promise.resolve(PH.sched); }
    return API.rpc('msg_scheduled', { p_key: API.key() }).then(function (rows) {
      PH.schedSrv = true;
      PH.sched = (rows || []).map(schedShape)
        .filter(function (r) { return r.status === 'pending' || r.status === 'scheduled'; }).concat(mine());
      schedPush();
      return PH.sched;
    }).catch(function (e) {
      if (noSuchFn(e)) PH.schedSrv = false;
      PH.sched = mine();
      return PH.sched;
    });
  }
  /* rows that were waiting on this phone go up the moment the office can take them */
  function schedPush() {
    var a = schedLocal();
    if (!a.length || PH.schedSrv !== true) return;
    var row = a[0];
    API.rpc('msg_schedule', { p_key: API.key(), p_to: row.phone, p_body: row.body, p_at: row.send_at })
      .then(function () {
        schedLocalSave(schedLocal().filter(function (x) { return x.id !== row.id; }));
        schedPush();
      }).catch(function () {});
  }
  function schedAdd(phone, body, at) {
    function keepHere() {
      var a = schedLocal();
      a.push({ id: 'L' + Date.now(), phone: phone, body: body, send_at: at, status: 'pending', local: true });
      schedLocalSave(a);
    }
    if (PH.schedSrv === false) { keepHere(); return Promise.resolve(); }
    return API.rpc('msg_schedule', { p_key: API.key(), p_to: phone, p_body: body, p_at: at })
      .then(function () { PH.schedSrv = true; })
      .catch(function (e) {
        if (!noSuchFn(e)) throw e;
        PH.schedSrv = false; keepHere();
      });
  }
  function schedDrop(id) {
    if (/^L/.test(String(id))) {
      schedLocalSave(schedLocal().filter(function (x) { return String(x.id) !== String(id); }));
      return Promise.resolve();
    }
    return API.rpc('msg_schedule_cancel', { p_key: API.key(), p_id: id });
  }
  function schedFor(phone) {
    var d = phDigits(phone);
    return (PH.sched || []).filter(function (r) { return phDigits(r.phone) === d; })
      .sort(function (x, y) { return String(x.send_at).localeCompare(String(y.send_at)); });
  }

  function msgsPage() {
    if (PH.threads) msgsDraw();
    else show(phTabs() + '<div class="empty">Loading your messages&hellip;</div>');
    Promise.all([API.threads(), schedFetch()]).then(function (r) {
      PH.threads = r[0] || [];
      PH.threads.forEach(function (t) { phKnow(t.phone, t.name); });
      if (phOn('msgs')) msgsDraw();
    }).catch(function (e) { if (phOn('msgs')) gate(e); });
  }

  function msgsDraw() {
    var rows = PH.threads || [], waiting = (PH.sched || []).slice()
      .sort(function (x, y) { return String(x.send_at).localeCompare(String(y.send_at)); });
    var h = phTabs() +
      '<button class="btn primary" data-act="ph-new">New message</button>';
    if (waiting.length) {
      h += '<div class="hd">Scheduled</div><div class="plist">';
      waiting.forEach(function (r) {
        var nm = phName(r.phone) || phPretty(r.phone);
        h += '<div class="prow" data-thread="' + esc(r.phone) + '" data-who="' + esc(nm) + '">' +
          '<span class="av sched">' + IC_CLOCK + '</span>' +
          '<div class="grow"><div class="mtop"><b class="ellipsis">' + esc(nm) + '</b>' +
          '<span class="pt">' + esc(whenFull(r.send_at)) + '</span></div>' +
          '<div class="ps ellipsis">' + esc(r.body) + '</div></div></div>';
      });
      h += '</div>';
    }
    h += '<div class="hd">Messages</div>';
    if (!rows.length) {
      h += '<div class="empty">No messages yet.</div>';
    } else {
      h += '<div class="plist">';
      rows.forEach(function (t) {
        var nm = t.name || phPretty(t.phone);
        h += '<div class="prow' + (t.unread ? ' unread' : '') + '" data-thread="' + esc(t.phone) + '" data-who="' + esc(nm) + '">' +
          phAvatar(t.name, t.phone) +
          '<div class="grow"><div class="mtop"><b class="ellipsis">' + esc(nm) + '</b>' +
            '<span class="pt">' + esc(ago(t.at)) + '</span></div>' +
          '<div class="mbot"><span class="ps ellipsis">' + (t.dir === 'outgoing' ? 'You: ' : '') + esc(t.last || '') + '</span>' +
            (t.unread ? '<span class="dot">' + esc(t.unread) + '</span>' : '') + '</div>' +
          (isOffice() && t.owner ? '<div class="tl-meta">' + esc(t.owner) + '</div>' : '') +
          '</div></div>';
      });
      h += '</div>';
    }
    show(h);
  }

  /* A new message: pick one of his people, or type a number nobody has yet. */
  function composeScreen() {
    PH.compose = true;
    mark('compose');
    titleEl.textContent = 'New message';
    show('<div class="phsearch"><input id="ph_to" type="search" autocomplete="off" inputmode="text" ' +
      'placeholder="To: a name or a number" value="' + esc(PH.cq) + '"></div><div id="ph_to_list"></div>');
    composeList();
    if (!PH.contacts) contactsLoad(function () { if (PH.compose) composeList(); });
    var el = document.getElementById('ph_to');
    if (el) el.focus();
  }

  function composeList() {
    var box = document.getElementById('ph_to_list');
    if (!box) return;
    var q = PH.cq, h = '';
    var typed = /^[+\d\s().-]+$/.test(q) ? phE164(q) : '';
    if (typed && phDigits(typed).length >= 10) {
      h += '<div class="plist"><div class="prow" data-thread="' + esc(typed) + '" data-who="' + esc(phName(typed) || phPretty(typed)) + '">' +
        phAvatar('', typed) + '<div class="grow"><div class="pn">Text ' + esc(phPretty(typed)) + '</div></div></div></div>';
    }
    var rows = contactsFilter(q).filter(function (e) { return phDigits(e.phone); }).slice(0, 60);
    if (rows.length) {
      h += '<div class="hd">Your customers</div><div class="plist">';
      rows.forEach(function (e) {
        h += '<div class="prow" data-thread="' + esc(phE164(e.phone)) + '" data-who="' + esc(e.name || phPretty(e.phone)) + '">' +
          phAvatar(e.name, e.phone) + '<div class="grow"><div class="pn ellipsis">' + esc(e.name || '(no name)') + '</div>' +
          '<div class="ps ellipsis">' + esc(phPretty(e.phone)) + '</div></div></div>';
      });
      h += '</div>';
    } else if (!h) {
      h = '<div class="empty small">' + (PH.contacts ? 'Type a full number, or the name of a customer who has a number on his file.' : 'Loading your customers&hellip;') + '</div>';
    }
    box.innerHTML = h;
  }

  function msgMedia(m) {
    var a = m.media;
    if (!a) return '';
    if (typeof a === 'string') a = [a];
    if (!Array.isArray(a)) return '';
    return a.map(function (x) {
      var u = typeof x === 'string' ? x : (x && (x.url || x.src)) || '';
      return /^https:\/\//.test(u) ? '<a href="' + esc(u) + '" target="_blank" rel="noopener"><img class="bimg" src="' + esc(u) + '" alt="photo"></a>' : '';
    }).join('');
  }

  function threadScreen(phone, who) {
    var draftEl = document.getElementById('m_body');
    if (draftEl && PH.thread) PH.drafts[phDigits(PH.thread)] = draftEl.value;
    var prev = PH.thread;
    var fresh = prev !== phone || !document.querySelector('.thread');
    PH.thread = phone; PH.compose = false; PH.card = null;
    state.tab = 'inbox';
    state.thread = phone;
    PH.who = who || phName(phone) || (prev === phone ? PH.who : '') || '';
    state.threadWho = PH.who;
    phKnow(phone, PH.who);
    mark('thread', phone);
    var nice = PH.who && !/^[+\d\s().-]+$/.test(PH.who) ? PH.who : phPretty(phone);
    titleEl.textContent = nice || 'Messages';
    if (fresh) loading('the conversation');
    Promise.all([API.thread(phone), schedFetch()]).then(function (r) {
      if (PH.thread !== phone || state.tab !== 'inbox') return;
      var msgs = r[0] || [];
      var typedEl = document.getElementById('m_body');
      var draft = typedEl ? typedEl.value : (PH.drafts[phDigits(phone)] || '');
      var had = typedEl && document.activeElement === typedEl;
      var html = '<div class="thhead">' + phAvatar(PH.who, phone) +
        '<div class="grow"><div class="pn ellipsis">' + esc(nice) + '</div>' +
        (nice !== phPretty(phone) ? '<div class="ps">' + esc(phPretty(phone)) + '</div>' : '') + '</div>' +
        '<a class="rbtn" href="tel:' + esc(tel(phone)) + '" data-name="' + esc(PH.who) + '" aria-label="Call">' + IC_CALL + '</a></div>' +
        '<div class="thread">';
      var day = '';
      if (!msgs.length) html += '<div class="daysep">No messages with him yet</div>';
      msgs.forEach(function (m) {
        var d = dayName(m.at);
        if (d && d !== day) { day = d; html += '<div class="daysep">' + esc(d) + '</div>'; }
        var us = m.dir !== 'incoming';
        html += '<div class="bub ' + (us ? 'us' : 'them') + '">' + msgMedia(m) +
          (m.body ? '<div class="bt">' + esc(m.body) + '</div>' : '') +
          '<div class="bm">' + (us && m.who ? esc(m.who) + ' &middot; ' : '') + esc(clock(m.at)) + '</div></div>';
      });
      schedFor(phone).forEach(function (s) {
        var late = new Date(s.send_at).getTime() < Date.now();
        html += '<div class="bub us sched"><div class="bt">' + esc(s.body) + '</div>' +
          '<div class="bm">' + IC_CLOCK + ' ' + (late ? 'Was due ' : 'Scheduled for ') + esc(whenFull(s.send_at)) +
          (s.local ? '<br>Saved on this phone. The office sender is not on yet, so it will not go out by itself.' : '') + '</div>' +
          '<div class="bact">' +
            (s.local ? '<button class="lnk" data-act="sched-now" data-id="' + esc(s.id) + '">Send it now</button>' : '') +
            '<button class="lnk" data-act="sched-cancel" data-id="' + esc(s.id) + '">Cancel it</button></div></div>';
      });
      html += '</div>' +
        '<div class="composer2">' +
          '<button class="cbtn" data-act="msg-sched" aria-label="Schedule message" title="Schedule message">' + IC_CLOCK + '</button>' +
          '<textarea id="m_body" rows="1" placeholder="Text message" aria-label="Text message">' + esc(draft) + '</textarea>' +
          '<button class="cbtn send" data-act="msg-send" aria-label="Send message" title="Send message">' + IC_SEND + '</button>' +
        '</div>';
      show(html);
      var box = document.getElementById('m_body');
      if (box) { msgGrow(box); if (had) { box.focus(); box.setSelectionRange(draft.length, draft.length); } }
      window.scrollTo(0, document.body.scrollHeight);
    }).catch(function (e) { if (PH.thread === phone) gate(e); });
  }

  function msgGrow(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(140, Math.max(44, el.scrollHeight)) + 'px';
  }

  function msgSend() {
    var el = document.getElementById('m_body');
    var body = el ? el.value.trim() : '';
    if (!body) { if (el) el.focus(); return; }
    var btn = document.querySelector('[data-act="msg-send"]');
    if (btn) btn.disabled = true;
    API.sendMsg(PH.thread, body).then(function () {
      if (el) el.value = '';
      PH.drafts[phDigits(PH.thread)] = '';
      PH.threads = null;
      threadScreen(PH.thread, PH.who);
    }).catch(function (e) {
      if (btn) btn.disabled = false;
      alert(e.message);
    });
  }

  function localStamp(d) {
    function z(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes());
  }
  function schedQuick(k) {
    var d = new Date();
    if (k === 'hour') { d.setMinutes(d.getMinutes() + 60, 0, 0); return d; }
    if (k === 'eve') { d.setHours(18, 0, 0, 0); if (d.getTime() < Date.now() + 60000) d.setDate(d.getDate() + 1); return d; }
    d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
    if (k === 'mon') { while (d.getDay() !== 1) d.setDate(d.getDate() + 1); }
    return d;
  }

  function schedSheet() {
    var el = document.getElementById('m_body');
    var body = el ? el.value.trim() : '';
    if (!body) { if (el) { el.placeholder = 'Write the message first'; el.focus(); } return; }
    schedClose();
    var w = document.createElement('div');
    w.className = 'sheet'; w.id = 'schedsheet';
    w.innerHTML = '<div class="sheet-in schedin">' +
      '<div class="sheet-top"><b>Schedule message</b><button class="lnk" data-act="sched-x">Close</button></div>' +
      '<div class="s">To ' + esc(PH.who && phName(PH.thread) ? PH.who + ' · ' : '') + esc(phPretty(PH.thread)) + '</div>' +
      '<div class="schedprev">' + esc(body) + '</div>' +
      '<div class="chips">' +
        '<button class="chip" data-act="sched-chip" data-k="hour">In 1 hour</button>' +
        '<button class="chip" data-act="sched-chip" data-k="eve">6:00 PM</button>' +
        '<button class="chip" data-act="sched-chip" data-k="tom">Tomorrow 9:00 AM</button>' +
        '<button class="chip" data-act="sched-chip" data-k="mon">Monday 9:00 AM</button>' +
      '</div>' +
      '<label class="f" style="margin-top:4px"><span>Send it at</span>' +
        '<input id="sc_at" type="datetime-local" value="' + localStamp(schedQuick('tom')) + '" min="' + localStamp(new Date()) + '"></label>' +
      '<div id="sc_err" class="s" style="color:var(--red);min-height:18px;margin:6px 0"></div>' +
      '<button class="btn primary" data-act="sched-go">Schedule message</button></div>';
    document.body.appendChild(w);
  }
  function schedClose() {
    var s = document.getElementById('schedsheet');
    if (s) s.remove();
  }
  function schedGo() {
    var el = document.getElementById('m_body'), at = document.getElementById('sc_at'), err = document.getElementById('sc_err');
    var body = el ? el.value.trim() : '';
    var when = at && at.value ? new Date(at.value) : null;
    if (!body) { schedClose(); return; }
    if (!when || isNaN(when.getTime())) { if (err) err.textContent = 'Pick a day and a time.'; return; }
    if (when.getTime() < Date.now() + 60000) { if (err) err.textContent = 'That time has already passed.'; return; }
    var btn = document.querySelector('[data-act="sched-go"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    schedAdd(phE164(PH.thread) || PH.thread, body, when.toISOString()).then(function () {
      if (el) el.value = '';
      PH.drafts[phDigits(PH.thread)] = '';
      schedClose();
      threadScreen(PH.thread, PH.who);
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Schedule message'; }
      if (err) err.textContent = e.message;
    });
  }
  function schedNow(id) {
    var row = null;
    schedLocal().forEach(function (x) { if (String(x.id) === String(id)) row = x; });
    if (!row) return;
    API.sendMsg(row.phone, row.body).then(function () {
      return schedDrop(id);
    }).then(function () { PH.threads = null; threadScreen(PH.thread, PH.who); })
      .catch(function (e) { alert(e.message); });
  }

  function boardCard(j) {
    var t = String(j.window_from || '').slice(0, 5);
    return '<div class="card tap boardc" data-job="' + esc(j.id) + '">' +
      '<div class="row"><div class="grow">' +
        '<div class="t ellipsis">' + esc(j.customer_name || j.title || 'Job') + '</div>' +
        (j.address ? '<div class="s ellipsis">' + esc(j.address) + '</div>' : '') +
        '<div class="tl-meta">' + [t, j.who || j.tech_name || 'Unassigned', j.source_company]
            .filter(Boolean).map(esc).join(' \u00b7 ') + '</div>' +
      '</div>' +
      (j.needs_review ? '<span class="pill warn">new</span>' : '') +
      '</div></div>';
  }

  /* One job, opened from the board: when, who, and what - and the two ways it
     leaves the board when the customer changes his mind. He cancelled: it
     comes off the day and off the calendar, and can be put back. He does not
     know yet when he can: it goes on the call-back list with no day, and
     giving it a day there books it again. A new day or new hours is neither
     of those - that is changed right here and saved. */
  var OFF = { rows: {}, flash: '' };
  function flashHtml() {
    var f = OFF.flash; OFF.flash = '';
    return f ? '<div class="card good-note" id="flash"><div class="s">' + esc(f) + '</div></div>' : '';
  }
  function offWas(j) {
    var d = j.was_day ? pretty(String(j.was_day).slice(0, 10)) : '';
    var t = String(j.was_from || '').slice(0, 5), t2 = String(j.was_to || '').slice(0, 5);
    return [d, t ? t + (t2 ? '–' + t2 : '') : '', j.who || ''].filter(Boolean).join(' · ');
  }
  function jobOffButtons(waits) {
    return '<div class="hd">' + (waits ? 'He is not coming back?' : 'Not happening as booked?') + '</div>' +
      '<button class="btn" data-act="job-off" data-k="cancelled">The customer cancelled</button>' +
      (waits ? '' : '<button class="btn" data-act="job-off" data-k="callback" style="margin-top:10px">' +
        'He does not know when · call him back</button>');
  }

  function jobSheet(id, row, ask) {
    loading('the job');
    Promise.all([row ? Promise.resolve([row]) : API.jobs(addDays(today(), -400), addDays(today(), 400)),
                 API.crew().catch(function () { return []; })])
      .then(function (r) {
        var j = (r[0] || []).filter(function (x) { return String(x.id) === String(id); })[0];
        if (!j) { show('<div class="empty">That job is gone.</div>'); return; }
        state.job = remember(j);
        state.jobOff = null;
        titleEl.textContent = j.customer_name || 'Job';
        var waits = j.kind === 'callback';        /* it came from the call-back list: it has no day */
        var was = waits ? offWas(j) : '';
        var crew = r[1] || [];
        var opts = '<option value="">Nobody yet</option>' + crew.map(function (p) {
          return '<option value="' + esc(p.id) + '"' +
            (String(p.id) === String(j.assigned_to) ? ' selected' : '') + '>' + esc(p.name) + '</option>';
        }).join('');
        show((waits ? '<div class="card warn-note" id="jm_waits"><b>On the call-back list</b>' +
              '<div class="s" style="margin-top:4px">' + (was ? 'Was booked for ' + esc(was) + '. ' : '') +
              (j.note ? esc(j.note) + ' ' : '') + '</div>' +
              '<div class="s" style="margin-top:4px">Give it a day and press Book it.</div></div>' : '') +
          '<div class="card">' +
            '<div class="t">' + esc(j.customer_name || '') + '</div>' +
            '<div class="s">' + esc(j.address || '') + '</div>' +
            (j.customer_phone ? '<div class="tl-act">' +
              '<a class="lnk" href="tel:' + esc(tel(j.customer_phone)) + '">Call</a>' +
              '<a class="lnk" data-act="say" data-job="' + esc(j.id) + '">Text</a>' +
              (j.address ? '<a class="lnk" target="_blank" rel="noopener" href="https://maps.google.com/?q=' +
                encodeURIComponent(j.address) + '">Map</a>' : '') + '</div>' : '') +
          '</div>' +
          '<div class="card">' +
            '<label class="f"><span>What the job is</span><input id="jm_title" type="text" value="' + esc(j.title || '') + '"></label>' +
            '<label class="f"><span>Who has it</span><select id="jm_who">' + opts + '</select></label>' +
            '<label class="f"><span>Day</span><input id="jm_day" type="date" value="' + esc(j.scheduled_day || '') + '"></label>' +
            '<div class="btns2">' +
              '<label class="f" style="margin:0"><span>From</span><input id="jm_from" type="time" value="' + esc(String(j.window_from || j.was_from || '').slice(0, 5)) + '"></label>' +
              '<label class="f" style="margin:0"><span>To</span><input id="jm_to" type="time" value="' + esc(String(j.window_to || j.was_to || '').slice(0, 5)) + '"></label>' +
            '</div>' +
            (waits ? '' : '<div class="ainote" id="jm_hint">A new day or new hours? Change them here and press Save.</div>') +
            '<div class="ainote bad" id="jm_msg" hidden></div>' +
            '<label class="f"><span>Note</span><textarea id="jm_note" rows="3">' + esc(j.description || '') + '</textarea></label>' +
          '</div>' +
          '<div class="actions">' +
            '<button class="btn primary" data-act="job-save">' + (waits ? 'Book it' : 'Save') + '</button>' +
          '</div>' +
          '<div id="jm_off">' + jobOffButtons(waits) + '</div>' +
          '<div class="actions">' +
            (waits ? '<button class="btn ghost" data-act="go-calls">Back to the call-backs</button>'
                   : '<button class="btn ghost" data-act="alljobs">Back to the board</button>') +
          '</div>');
        if (ask) jobOffAsk(ask);
      }).catch(gate);
  }

  /* The question is asked once, on the screen, with what will happen written
     out - and a place for a few words. */
  function jobOffAsk(kind) {
    var box = document.getElementById('jm_off'), j = state.job;
    if (!box || !j) return;
    state.jobOff = kind;
    var who = j.who || j.tech_name || '';
    var where = who ? esc(who) + '’s day' : 'the board';
    box.innerHTML = kind === 'cancelled'
      ? '<div class="card chg-bad" id="jm_ask"><b>Cancel this job?</b>' +
          '<div class="s" style="margin-top:4px">It comes off ' + where + ' and off the calendar. ' +
          'Nothing is deleted — it can be put back from Calls to return.</div>' +
          '<label class="f"><span>Why · if he said</span><textarea id="jm_offnote" rows="2"></textarea></label>' +
          '<div class="btns2" style="margin-top:14px"><button class="btn" data-act="job-off-no">Keep the job</button>' +
          '<button class="btn primary" data-act="job-off-go">Cancel the job</button></div></div>'
      : '<div class="card warn-note" id="jm_ask"><b>Send him to the call-back list?</b>' +
          '<div class="s" style="margin-top:4px">The job comes off ' + where + ' and off the calendar, ' +
          'and waits under Calls to return until he gives a new day.</div>' +
          '<label class="f"><span>Note · when to call, what he said</span><textarea id="jm_offnote" rows="2"></textarea></label>' +
          '<div class="btns2" style="margin-top:14px"><button class="btn" data-act="job-off-no">Keep the job</button>' +
          '<button class="btn primary" data-act="job-off-go">Yes, send him</button></div></div>';
    var el = document.getElementById('jm_ask');
    if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'center' }); } catch (e) {} }
  }
  function jobOffNo() {
    var box = document.getElementById('jm_off');
    state.jobOff = null;
    if (box) box.innerHTML = jobOffButtons(!!(state.job && state.job.kind === 'callback'));
  }
  function jobOffGo() {
    var j = state.job, kind = state.jobOff, btn = document.querySelector('[data-act="job-off-go"]');
    if (!j || !kind) return;
    var note = (document.getElementById('jm_offnote') || {}).value || '';
    var label = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    API.jobOff(j.id, kind, note).then(function () {
      API.gcalJob(j.id);                          /* it comes off the calendar */
      state.jobOff = null;
      var name = j.customer_name || 'The job';
      if (kind === 'callback') { OFF.flash = name + ' is on the call-back list.'; callsScreen(); return; }
      OFF.flash = name + ' is cancelled. It can be put back from Calls to return.';
      if (j.kind === 'callback') callsScreen(); else jobsScreen();
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = label; }
      alert(e.message);
    });
  }
  /* cancelled by mistake: back where it was - on the board, on the day and the hours it had;
     or on the call-back list, if that is where it was waiting when it was cancelled */
  function offBack(id, act) {
    var j = OFF.rows[String(id)] || {};
    var label = act ? act.textContent : '';
    if (act) { act.disabled = true; act.textContent = '…'; }
    API.jobBack(id).then(function (r) {
      var name = j.customer_name || 'The job', d = (r && r.day) || j.was_day;
      if (r && r.callback) OFF.flash = name + ' is back on the call-back list.';
      else {
        API.gcalSync();
        OFF.flash = name + ' is back on the board' + (d ? ', ' + pretty(String(d).slice(0, 10)) : '') + '.';
      }
      callsScreen();
    }).catch(function (e) {
      if (act) { act.disabled = false; act.textContent = label; }
      alert(e.message);
    });
  }

  function jobSave() {
    function v(id) { var e = document.getElementById(id); return e ? e.value : ''; }
    var j = state.job || {}, waits = j.kind === 'callback', day = v('jm_day');
    if (waits && !day) {
      var msg = document.getElementById('jm_msg'), de = document.getElementById('jm_day');
      if (msg) { msg.hidden = false; msg.textContent = 'Pick the day first. Without a day he stays on the call-back list.'; }
      if (de) de.focus();
      return;
    }
    var btn = document.querySelector('[data-act="job-save"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    API.moveJob(j.id, {
      title: v('jm_title'), assigned_to: v('jm_who'), day: day,
      from: v('jm_from'), to: v('jm_to'), note: v('jm_note'), reviewed: true
    }).then(function () {
      API.gcalSync();
      if (waits) OFF.flash = (j.customer_name || 'The job') + ' is booked again, ' + pretty(day) + '.';
      jobsScreen();
    })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = waits ? 'Book it' : 'Save'; }
        alert(e.message);
      });
  }

  /* ---------- what is still waiting ----------
     Two things end up here: what somebody wrote down to chase, and an
     estimate that went out and went quiet. The second kind is worked out
     live, so it is never stale. */
  /* ---------- waiting on an answer ----------
     This list had grown to a hundred and twenty five rows and nobody could
     work it. Now it comes in order of how late it is, says how long each one
     has been sitting, can be searched, and the dead wood at the bottom can be
     cleared in one go - after he says yes to it, one by one, so nothing
     disappears quietly. */

  var CHASE = { rows: null, q: '' };

  function daysSince(d) {
    if (!d) return null;
    var p = String(d).slice(0, 10).split('-');
    var t = Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return Math.round((Date.now() - t) / 86400000);
  }

  function chaseRow(r) {
    var id = r.id, isDoc = r.kind === 'estimate';
    var age = daysSince(r.due);
    var aged = age === null ? '' : (age > 0 ? age + ' days late' : (age === 0 ? 'due today' : 'in ' + (-age) + ' days'));
    var first = firstName(r.customer);
    var what = r.address ? ' for ' + r.address : '';
    var note = 'Hi ' + first + ', AIO Pro Chimney here. Just following up on the estimate' + what +
               '. Happy to answer anything before you decide.';
    return '<div class="card chase' + (r.overdue ? ' late' : '') + '">' +
      '<div class="row"><div class="grow">' +
        '<div class="t ellipsis">' + esc(r.customer || 'No name') + '</div>' +
        (r.address ? '<div class="s ellipsis">' + esc(r.address) + '</div>' : '') +
        '<div class="tl-meta">' + esc(r.what || '') +
          (Number(r.amount) ? ' · ' + estMoney(r.amount) : '') +
          (isOffice() && r.who ? ' · ' + esc(r.who) : '') + '</div>' +
        (r.why ? '<div class="why">' + esc(r.why) + '</div>' : '') +
      '</div>' +
      '<div class="estright">' + (aged
        ? '<span class="pill ' + (r.overdue ? 'warn' : 'quiet') + '">' + esc(aged) + '</span>'
        : '') + '</div></div>' +
      '<div class="tl-act">' +
        (r.phone ? '<a class="lnk" href="tel:' + esc(tel(r.phone)) + '">Call</a>' : '') +
        (r.phone ? '<a class="lnk" href="sms:' + esc(tel(r.phone)) + '?&body=' + encodeURIComponent(note) + '">Text</a>' : '') +
        (isDoc && r.share_id ? '<a class="lnk" target="_blank" rel="noopener" href="sign.html?d=' + esc(r.share_id) + '">The estimate</a>' : '') +
        '<button class="lnk" data-act="chase-won" data-id="' + esc(id) + '" data-isdoc="' + (isDoc ? 1 : 0) + '">Got it</button>' +
        '<button class="lnk danger" data-act="chase-lost" data-id="' + esc(id) + '" data-isdoc="' + (isDoc ? 1 : 0) + '">Dead</button>' +
      '</div></div>';
  }

  function chaseDraw() {
    var rows = CHASE.rows || [];
    var q = CHASE.q.trim().toLowerCase();
    if (q) {
      rows = rows.filter(function (r) {
        return ((r.customer || '') + ' ' + (r.address || '') + ' ' + (r.what || '')).toLowerCase().indexOf(q) >= 0;
      });
    }
    rows = rows.slice().sort(function (a, b) {
      return (daysSince(b.due) || -9999) - (daysSince(a.due) || -9999);
    });

    var cold = rows.filter(function (r) { return (daysSince(r.due) || 0) > 45; });
    var late = rows.filter(function (r) { var d = daysSince(r.due) || 0; return d > 0 && d <= 45; });
    var soon = rows.filter(function (r) { return (daysSince(r.due) || 0) <= 0; });

    var html = '<div class="card"><label class="f" style="margin:0">' +
      '<span>Find a name or an address</span>' +
      '<input id="ch_q" type="search" value="' + esc(CHASE.q) + '" placeholder="Start typing"></label></div>';

    function block(title, list) {
      if (!list.length) return '';
      var h = '<div class="hd">' + title + ' (' + list.length + ')</div>';
      list.forEach(function (r) { h += chaseRow(r); });
      return h;
    }

    if (!rows.length) {
      html += '<div class="empty">' + (q ? 'Nothing by that.' : 'Nothing is waiting. Rare and good.') + '</div>';
    } else {
      html += block('Chase these', late);
      html += block('Not due yet', soon);
      if (cold.length) {
        html += '<div class="hd">Gone quiet &mdash; over six weeks (' + cold.length + ')</div>' +
          '<div class="card"><div class="s">These have been sitting more than six weeks with no answer. ' +
          'Clearing them marks each one dead; nothing is deleted and they stay on the customer.</div>' +
          '<div style="height:10px"></div>' +
          '<button class="btn ghost" data-act="chase-cold">Clear all ' + cold.length + '</button></div>';
        cold.forEach(function (r) { html += chaseRow(r); });
      }
    }
    show(html);
    var f = document.getElementById('ch_q');
    if (f && CHASE.q) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
  }

  function chaseScreen(keep) {
    titleEl.textContent = 'Waiting on an answer';
    if (!keep) CHASE.q = '';
    loading('what is open');
    API.chases().then(function (rows) {
      CHASE.rows = rows || [];
      chaseDraw();
    }).catch(gate);
  }

  /* Clearing the cold ones. One at a time, so a failure in the middle leaves
     the rest as they were and he can see how far it got. */
  function chaseCold() {
    var cold = (CHASE.rows || []).filter(function (r) { return (daysSince(r.due) || 0) > 45; });
    if (!cold.length) return;
    if (!confirm('Mark ' + cold.length + ' estimates older than six weeks as dead? They stay on the customer, they just stop asking you.')) return;
    var btn = document.querySelector('[data-act="chase-cold"]');
    var done = 0;
    function step() {
      if (!cold.length) { chaseScreen(true); return; }
      var r = cold.shift();
      if (btn) btn.textContent = 'Clearing… ' + (++done);
      var p = r.kind === 'estimate' ? API.docState(r.id, 'lost') : API.chaseState(r.id, 'lost');
      p.then(step).catch(function () { step(); });
    }
    step();
  }

  function chaseSet(act, id, isDoc) {
    var p = isDoc
      ? API.docState(id, act === 'chase-won' ? 'signed-elsewhere' : 'lost')
      : API.chaseState(id, act === 'chase-won' ? 'won' : 'lost');
    return p.then(function () { chaseScreen(true); });
  }

  /* ---------- the crew ----------
     Who works here, what they can open, and what they have done. The key
     itself is shown once and then it is gone; what is kept is only its
     fingerprint. */
  function crewScreen() {
    titleEl.textContent = 'My crew';
    loading('your crew');
    API.crewAdmin().then(function (rows) {
      var html = '';
      (rows || []).forEach(function (p) {
        var live = (p.keys || []).filter(function (k) { return k.active; });
        html += '<div class="card' + (p.active ? '' : ' off') + '">' +
          '<div class="row"><div class="grow">' +
            '<div class="t">' + esc(p.name) + '</div>' +
            '<div class="tl-meta">' + esc(p.role) +
              (Number(p.rate) ? ' \u00b7 ' + Math.round(Number(p.rate) * 100) + '%' : '') +
              ' \u00b7 ' + p.jobs + ' jobs \u00b7 ' + p.closings + ' closings</div>' +
          '</div>' +
          (p.active ? '' : '<span class="pill quiet">off</span>') +
          '</div>';

        if (live.length) {
          live.forEach(function (k) {
            html += '<div class="keyrow"><div class="grow">' +
              '<div class="s">' + esc(k.label || 'phone') + '</div>' +
              '<div class="tl-meta">added ' + esc(k.added || '') +
                (k.seen ? ' \u00b7 last used ' + esc(String(k.seen).slice(0, 10)) : ' \u00b7 never used') + '</div>' +
              '</div><button class="lnk danger" data-act="key-off" data-id="' + esc(k.id) + '">Take it back</button></div>';
          });
        } else {
          html += '<div class="keyrow"><div class="s grow">No phone set up</div></div>';
        }

        html += '<div class="tl-act">' +
          '<button class="lnk" data-act="key-new" data-id="' + esc(p.id) + '">Give a key</button>' +
          (p.role === 'tech' ? '<button class="lnk" data-act="see-as" data-id="' + esc(p.id) +
            '" data-name="' + esc(p.name) + '">Open his app</button>' : '') +
          '</div></div>';
      });
      html += '<div class="actions"><button class="btn ghost" data-act="back">Back</button></div>';
      show(html);
    }).catch(gate);
  }

  /* The key is on screen once. If he loses it, he gets a new one. */
  function keyShown(r) {
    titleEl.textContent = 'A key for ' + (r.person || '');
    show('<div class="card">' +
        '<div class="t">' + esc(r.person || '') + '</div>' +
        '<div class="s">Send him this once. It will not be shown again \u2014 ' +
          'the system keeps only a fingerprint of it, never the key.</div>' +
        '<div class="keybox" id="kb">' + esc(r.key) + '</div>' +
        '<button class="btn" data-act="key-copy">Copy it</button>' +
      '</div>' +
      '<div class="actions"><button class="btn ghost" data-act="go-crew">Done</button></div>');
  }

  /* Standing in his shoes means his app, not a summary of it: his tabs,
     his screens, his data. The bar at the top is the only difference. */
  /* Stepping into a man's app, or back out of it, starts from clean lists.
     What was loaded a moment ago belonged to somebody else, and one man's
     papers must never show up under another man's name. */
  function asFresh() {
    WORK.rows = SIGNED.rows = null; WORK.open = null; WORK.filter = 'all'; WORK.q = '';
    PAY.off = 0;
    CHASE.rows = null;
    PH.src = null; PH.contacts = null; PH.threads = null; PH.thread = null; PH.card = null;
    PH.srvCalls = []; PH.callsSrv = null; PH.sched = []; PH.compose = false; PH.busy = false;
  }

  function seeAs(id, name) {
    window.AS_PERSON = id;
    state.asName = name;
    asFresh();
    state.tab = 'today';
    render();
  }

  function stopSeeAs() {
    window.AS_PERSON = null;
    state.asName = '';
    asFresh();
    state.tab = 'today';
    render();
  }

  /* ---------- the field guide ----------
     What he would say if you called him. Searchable, offline, no guessing. */
  function guideScreen(q) {
    titleEl.textContent = 'Ask Refael';
    var all = window.GUIDE || [];
    var needle = (q || '').trim().toLowerCase();
    var secs = needle
      ? all.filter(function (s) {
          return s.h.toLowerCase().indexOf(needle) >= 0 || s.t.toLowerCase().indexOf(needle) >= 0;
        })
      : all;
    var html = '<div class="searchrow">' +
      '<input id="g_q" type="search" placeholder="Price, safety, what to say\u2026" value="' + esc(q || '') + '"></div>';
    if (!secs.length) html += '<div class="empty">Nothing on that here.</div>';
    secs.forEach(function (s, i) {
      var body = esc(s.t);
      if (needle) {
        body = body.replace(new RegExp('(' + needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>');
      }
      html += '<div class="card guide' + (needle ? ' open' : '') + '" data-g="' + i + '">' +
        '<div class="t gh">' + esc(s.h) + '</div>' +
        '<div class="gbody">' + body + '</div></div>';
    });
    html += '<div class="actions"><button class="btn ghost" data-act="back">Back</button></div>';
    show(html);
  }

  /* ---------- the business ---------- */
  function settingsScreen() {
    titleEl.textContent = 'The business';
    loading('your details');
    API.brand().then(function (b) {
      state.brand = b || {};
      show('<div class="card">' +
          '<label class="f"><span>Name customers see</span><input id="b_name" type="text" value="' + esc(b.name || '') + '"></label>' +
          '<label class="f"><span>Legal name</span><input id="b_legal" type="text" value="' + esc(b.legal_name || '') + '"></label>' +
          '<label class="f"><span>Phone</span><input id="b_phone" type="tel" value="' + esc(b.phone || '') + '"></label>' +
          '<label class="f"><span>Email</span><input id="b_email" type="email" value="' + esc(b.email || '') + '"></label>' +
          '<label class="f"><span>Website</span><input id="b_site" type="url" value="' + esc(b.website || '') + '"></label>' +
          '<label class="f"><span>Address</span><input id="b_addr" type="text" value="' + esc(b.address || '') + '"></label>' +
        '</div>' +
        '<div class="hd">What the crew earns</div>' +
        '<div class="card"><div class="btns2">' +
          '<label class="f" style="margin:0"><span>Our own lead</span><input id="b_rate" type="number" step="0.01" value="' + esc(b.rate != null ? b.rate : '') + '"></label>' +
          '<label class="f" style="margin:0"><span>A dispatcher</span><input id="b_rates" type="number" step="0.01" value="' + esc(b.rate_supplier != null ? b.rate_supplier : '') + '"></label>' +
        '</div><div class="s">0.40 means 40 percent.</div></div>' +
        '<div class="hd">Taking cards &mdash; Square</div>' +
        '<div class="card">' +
          '<div class="s" id="sq_state">Checking\u2026</div>' +
          '<label class="f" style="margin-top:10px"><span>Production access token</span>' +
            '<input id="sq_tok" type="password" autocomplete="off"></label>' +
          '<button class="btn ghost" data-act="sq-connect">Connect Square</button>' +
          '<div class="s" style="margin-top:8px">The token is kept in the office database, never on a phone and never in the app\u2019s code. ' +
          'It is what lets the crew take a card from inside a closing.</div>' +
        '</div>' +
        '<div class="actions">' +
          '<button class="btn primary" data-act="brand-save">Save</button>' +
          '<button class="btn ghost" data-act="back">Back</button></div>');
      sqSettingsState();
    }).catch(gate);
  }

  function sqSettingsState() {
    var el = document.getElementById('sq_state'); if (!el) return;
    API.squareStatus().then(function (r) {
      SQ.on = !!(r && r.connected);
      el.textContent = SQ.on ? 'Connected. The crew can take a card from a closing.'
                             : 'Not connected yet. Paste the production access token from the Square developer console.';
    }).catch(function () { el.textContent = 'Could not reach the office to check.'; });
  }

  function sqConnect() {
    var i = document.getElementById('sq_tok'), t = i ? String(i.value).trim() : '';
    if (!t) { alert('Paste the token first.'); return; }
    var btn = document.querySelector('[data-act="sq-connect"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving\u2026'; }
    API.squareConnect(t).then(function () {
      if (i) i.value = '';
      if (btn) { btn.disabled = false; btn.textContent = 'Replace the token'; }
      SQ.on = true; sqSettingsState();
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Connect Square'; }
      alert(e.message);
    });
  }

  function brandSave() {
    function v(id) { var e = document.getElementById(id); return e ? e.value : ''; }
    var btn = document.querySelector('[data-act="brand-save"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving\u2026'; }
    API.saveBrand({ name: v('b_name'), legal_name: v('b_legal'), phone: v('b_phone'),
                    email: v('b_email'), website: v('b_site'), address: v('b_addr'),
                    rate: v('b_rate'), rate_supplier: v('b_rates') })
      .then(function () { moreScreen(); })
      .catch(function (e) {
        if (btn) { btn.disabled = false; btn.textContent = 'Save'; }
        alert(e.message);
      });
  }

  /* ---------- the colours of the app ----------
     The owner chooses one look and every phone of the business wears it. It is
     kept on the brand and comes down with "who am I" when the app opens, and is
     asked again when the app comes back to the front. A phone remembers the
     last answer, so it opens in the right colours before the office has said a
     word. Until the owner has chosen, each phone keeps its own light / dark. */
  var SKINS = [
    { k: 'classic',      n: 'Classic green',   s: 'White with green, the look until now',        base: 'light', bar: '#ffffff' },
    { k: 'fresh',        n: 'Fresh green',     s: 'Soft green, full green buttons',              base: 'light', bar: '#f4faf6' },
    { k: 'sky',          n: 'Sky blue',        s: 'Light blue, full blue buttons',               base: 'light', bar: '#f3f8fe' },
    { k: 'ocean',        n: 'Ocean teal',      s: 'Light, blue-green buttons',                   base: 'light', bar: '#f1f9f9' },
    { k: 'navy',         n: 'Navy',            s: 'Clean white, deep blue buttons',              base: 'light', bar: '#f6f7fa' },
    { k: 'bluegreen',    n: 'Blue & green',    s: 'Blue for the main button, green for the rest', base: 'light', bar: '#f5f9fc' },
    { k: 'graphite',     n: 'Graphite & blue', s: 'Grey, outlined buttons, blue for the main one', base: 'light', bar: '#f2f3f5' },
    { k: 'sand',         n: 'Sand & forest',   s: 'Warm white, forest green buttons',            base: 'light', bar: '#faf6ee' },
    { k: 'midnight',     n: 'Midnight blue',   s: 'Dark, light blue buttons',                    base: 'dark',  bar: '#0b1220' },
    { k: 'classic-dark', n: 'Classic dark',    s: 'Dark with green, the dark look until now',    base: 'dark',  bar: '#0d1511' }
  ];
  var SKIN_KEY = 'aio2.skin', SKIN_AT = 0, SKIN_SAY = '', SKIN_BUSY = false;
  function skinFind(k) { for (var i = 0; i < SKINS.length; i++) { if (SKINS[i].k === k) return SKINS[i]; } return null; }
  function skinNow() { return document.documentElement.getAttribute('data-skin') || ''; }
  function skinApply(k) {
    var s = skinFind(k), el = document.documentElement, m = document.querySelector('meta[name="theme-color"]');
    if (!s) {
      /* no look chosen for the business: the phone's own light / dark, as before */
      var th = '';
      try { th = localStorage.getItem('aio2.theme') || ''; } catch (e) {}
      el.removeAttribute('data-skin');
      if (th) el.setAttribute('data-theme', th); else el.removeAttribute('data-theme');
      if (m) m.setAttribute('content', '#ffffff');
      return;
    }
    el.setAttribute('data-skin', s.k); el.setAttribute('data-theme', s.base);
    if (m) m.setAttribute('content', s.bar);
  }
  function skinKeep(k) { try { if (k) localStorage.setItem(SKIN_KEY, k); else localStorage.removeItem(SKIN_KEY); } catch (e) {} }
  function skinBoot() {
    var k = '';
    try { k = localStorage.getItem(SKIN_KEY) || ''; } catch (e) {}
    if (skinFind(k)) skinApply(k);
  }
  function skinFromMe(m) {
    var t = m && m.brand && m.brand.theme, k = (t && typeof t === 'object' && typeof t.skin === 'string') ? t.skin : '';
    if (!skinFind(k)) k = '';
    SKIN_AT = Date.now();
    if (k !== skinNow()) skinApply(k);
    skinKeep(k);
  }
  /* back at the front: has the owner changed the look meanwhile? At most once a minute. */
  function skinPoll() {
    if (!API.hasKey() || !state.me || SKIN_BUSY || Date.now() - SKIN_AT < 60000) return;
    SKIN_AT = Date.now();
    API.me().then(function (m) {
      if (state.me && m && m.brand) state.me.brand = m.brand;
      skinFromMe(m);
    }).catch(function () {});
  }
  function coloursScreen() {
    titleEl.textContent = 'Colours';
    var cur = skinNow();
    var h = '<div class="card"><div class="s">Choose one. This phone changes now, and every phone of the crew the next time the app is opened there.</div></div>' +
      (SKIN_SAY ? '<div class="card good-note" id="sk_say"><b>' + esc(SKIN_SAY) + '</b></div>' : '') +
      '<div class="skins">';
    SKINS.forEach(function (s) {
      h += '<button class="skin' + (s.k === cur ? ' on' : '') + '" data-act="skin-pick" data-k="' + s.k + '">' +
        '<span class="skinprev" data-skin="' + s.k + '">' +
          '<span class="sp-top"><b>AIO Pro</b><i></i></span>' +
          '<span class="sp-card"><b>Chimney sweep</b><em>Today &middot; 10:00</em></span>' +
          '<span class="sp-btn p">Save</span><span class="sp-btn">Open</span>' +
        '</span>' +
        '<span class="skin-n">' + esc(s.n) + (s.k === cur ? ' &#10003;' : '') + '</span>' +
        '<span class="skin-s">' + esc(s.s) + '</span></button>';
    });
    h += '</div><div class="actions"><button class="btn ghost" data-act="back">Back</button></div>';
    show(h);
  }
  function skinPick(k) {
    var s = skinFind(k), was = skinNow();
    if (!s || SKIN_BUSY) return;
    SKIN_BUSY = true; SKIN_SAY = '';
    skinApply(k);
    API.saveSkin(k).then(function () {
      SKIN_BUSY = false; SKIN_AT = Date.now();
      skinKeep(k);
      if (state.me && state.me.brand) state.me.brand.theme = { skin: k };
      SKIN_SAY = s.n + ' is on. The crew get it the next time they open the app.';
      coloursScreen();
    }).catch(function (e) {
      SKIN_BUSY = false; SKIN_SAY = '';
      skinApply(was);
      coloursScreen();
      alert('It was not saved: ' + ((e && e.message) || 'no answer') + '. Nothing changed for the crew.');
    });
  }

  /* ---------- more ---------- */
  /* Five tabs is the most a thumb should have to choose between. Everything
     that is not daily lives one tap in from here. */
  function moreScreen() {
    titleEl.textContent = 'More';
    var m = state.me || {};
    var owner = role() === 'owner';
    show('<div class="card">' +
        '<div class="t">' + esc(m.name || '') + '</div>' +
        '<div class="s">' + esc(m.role || '') + ' &middot; ' + esc((m.brand && m.brand.name) || '') + '</div>' +
      '</div>' +
      (owner ? '<button class="btn" data-act="go-pay">The money</button>' : '') +
      (owner ? '<button class="btn" data-act="go-crew">My crew</button>' : '') +
      '<div class="hd">The diary</div>' +
      '<button class="btn" data-act="book">Book a job</button>' +
      '<button class="btn" data-act="alljobs">The whole board</button>' +
      '<button class="btn" data-act="go-calls">Calls to return</button>' +
      '<button class="btn" data-act="go-chase">Waiting on an answer</button>' +
      '<button class="btn" data-act="go-wa">WhatsApp bot</button>' +
      '<div class="hd">On site</div>' +
      '<button class="btn quiet" data-act="newclosing">Close a job</button>' +
      '<button class="btn quiet" data-act="inspect">Start an inspection</button>' +
      '<div style="height:18px"></div>' +
      '<button class="btn" data-act="go-guide">Ask Refael</button>' +
      (owner ? '<button class="btn quiet" data-act="go-settings">The business</button>' : '') +
      '<div style="height:18px"></div>' +
      (owner ? '<button class="btn quiet" data-act="go-colours">Colours of the app</button>'
             : (skinNow() ? '' : '<button class="btn quiet" data-act="theme">Switch light / dark</button>')) +
      '<button class="btn ghost" data-act="unpair">Unpair this phone</button>');
  }

  /* ---------- the WhatsApp bot ----------
     Nothing the bot writes leaves until it has been through this screen.
     Each card is one thing waiting: what it is, where it would go, and the
     exact words. He can change the words, send it, or throw it away. */
  var WA = { items: [] };
  var WA_KIND = { intake: 'New jobs', ticket_out: 'Ticket', lead_out: 'From a call', closing_out: 'Closing', closing_crew: 'Closing',
                  answer: 'Answer', forward: 'Pass it on', customer: 'To the customer',
                  file_closing: 'Closed in WhatsApp', notice: 'Heads up' };
  var WA_GROUP_KIND = [['unknown', 'Not set'], ['dispatch', 'A dispatch company'], ['crew_board', 'A technician’s jobs board'],
                       ['crew_closings', 'A technician’s closings'], ['crew_open', 'A technician’s open jobs'],
                       ['owner_board', 'My own board'], ['office', 'The office'],
                       ['sub', 'A subcontractor'], ['calls_booked', 'Calls: jobs booked on the phone'],
                       ['calls_callback', 'Calls: customers to call back'], ['calls_update', 'Calls: updates and calls coming in'],
                       ['ignore', 'Leave it alone']];
  var WA_STYLE = [['full', 'The full ticket'], ['short', 'The short block'], ['bare', 'Only the task, the place and the time']];

  function waFlag(f) {
    f = String(f || '');
    if (f.indexOf('out_of_state:') === 0) return 'in ' + f.split(':')[1];
    if (f.indexOf('state_fixed:') === 0) return 'state fixed by ZIP';
    return ({ not_chimney: 'not chimney work', no_phone: 'no phone', time_unclear: 'time unclear',
              no_day: 'no date', no_time: 'no time', no_zip: 'no ZIP', no_address: 'no address',
              no_customer: 'no name' })[f] || '';
  }
  function waClock(t) {
    t = String(t || '').slice(0, 5);
    if (!t) return '';
    var h = Number(t.slice(0, 2)), m = t.slice(3, 5);
    return ((h % 12) || 12) + (m !== '00' ? ':' + m : '') + (h >= 12 ? ' PM' : ' AM');
  }
  function waWhen(t) {
    return (t.day ? pretty(String(t.day).slice(0, 10)) : 'No date') +
      (t.from ? ' · ' + waClock(t.from) + (t.to ? '–' + waClock(t.to) : '') : '');
  }

  /* The server that holds the WhatsApp link has no password. It asks, and it
     is let in from here - by the owner, looking at where it called from. */
  function waServer(st) {
    var p = st.relay_pending, owner = role() === 'owner', h = '';
    if (p) {
      h += '<div class="card wa"><div class="t">A server is asking to be the bot\u2019s link</div>' +
        '<div class="s wa-sum">It called from ' + esc(p.ip || 'an unknown address') +
        '. Let it in only if that is the address of your own server.</div>' +
        '<div class="wa-code">' + esc(p.fp || '') + '</div>' +
        (owner ? '<button class="btn primary" data-act="wa-relay-yes" data-fp="' + esc(p.fp || '') + '">It is mine \u2014 let it in</button>' +
                 '<button class="btn quiet" data-act="wa-relay-no" data-fp="' + esc(p.fp || '') + '">Not mine</button>'
               : '<div class="s">Only the owner can let it in.</div>') + '</div>';
    }
    if (!st.relay) return h + (p ? '' : '<div class="card"><div class="s">No server is linked to the bot yet.</div></div>');
    if (!st.bot_phone) {
      h += '<div class="card wa"><div class="t">The bot\u2019s WhatsApp number</div>' +
        (owner ? '<label class="f"><span>The new number the bot will live on</span>' +
                 '<input id="wa_phone" type="tel" inputmode="tel" autocomplete="off" placeholder="(314) 555-0100"></label>' +
                 '<button class="btn primary" data-act="wa-phone-save">Save the number</button>'
               : '<div class="s">Waiting for the owner to set it.</div>') + '</div>';
    }
    return h;
  }

  function waLink(st) {
    st = st || {};
    var l = st.link || null;
    var top = waServer(st);
    if (!st.relay || !st.bot_phone) return top;
    if (!l) return top + '<div class="card"><div class="s">The server is linked. Waiting for it to reach WhatsApp.</div></div>';
    if (l.state === 'pairing' && l.code) {
      return '<div class="card"><div class="t">Link the bot’s phone</div>' +
        '<div class="s" style="margin-top:6px">On the phone that holds the bot’s number: WhatsApp &rsaquo; Linked devices &rsaquo; ' +
        'Link a device &rsaquo; Link with phone number instead, and type this code.</div>' +
        '<div class="wa-code">' + esc(String(l.code).replace(/^(.{4})(.{4})$/, '$1-$2')) + '</div></div>';
    }
    if (l.state === 'open') return '<div class="wa-on">Connected' + (l.me ? ' · ' + esc(l.me) : '') + '</div>';
    if (l.state === 'logged_out') return '<div class="card"><div class="err">WhatsApp unlinked the bot. It has to be linked again.</div></div>';
    return '<div class="wa-on off">Not connected right now — trying again</div>';
  }

  function waCard(q) {
    var k = q.kind, p = q.payload || {}, failed = q.status === 'failed';
    var sends = k !== 'file_closing' && k !== 'notice' && k !== 'intake';
    var id = esc(q.id);
    var to = q.channel === 'sms' ? 'Text to ' + esc(q.to_phone || '') : (q.group ? 'To: ' + esc(q.group) : '');
    var h = '<div class="card wa" data-wa="' + id + '">' +
      '<div class="row"><div class="grow"><div class="t" dir="auto">' + esc(q.title) + '</div>' +
      (sends && to ? '<div class="s">' + to + '</div>' : (k === 'intake' && q.group ? '<div class="s">' + esc(q.group) + '</div>' : '')) +
      '</div><span class="pill ' + (failed ? 'bad' : 'warn') + '">' + (failed ? 'not sent' : esc(WA_KIND[k] || k)) + '</span></div>';
    if (q.summary) h += '<div class="s wa-sum" dir="auto">' + esc(q.summary) + '</div>';
    if (failed && q.error) h += '<div class="err">' + esc(q.error) + '</div>';

    if (k === 'intake') {
      var ts = q.tickets || [];
      if (p.claimed != null && Number(p.claimed) !== ts.length) {
        h += '<div class="s" style="margin-top:8px"><span class="pill warn">They said ' + esc(p.claimed) + ' · ' + ts.length + ' here</span></div>';
      }
      ts.forEach(function (t) {
        var fl = (t.flags || []).map(waFlag).filter(Boolean).map(function (x) { return '<span class="pill bad">' + esc(x) + '</span>'; }).join(' ');
        h += '<label class="wa-t"><input type="checkbox" class="wa-pick" value="' + esc(t.id) + '" checked>' +
          '<span class="grow"><b>' + esc(t.customer || 'No name') + '</b> · ' + esc(waWhen(t)) + '<br>' +
          esc(t.address || '') + '<br><span class="s">' + esc(t.description || '') + '</span><br>' +
          '<span class="s">' + esc(t.company || '') + ' ' + esc(t.ticket_id || '') + '</span>' + (fl ? '<br>' + fl : '') + '</span></label>';
      });
      if (p.owner_answered) {
        h += '<div class="s wa-sum">You already answered in the group' + (p.owner_said ? ' (“' + esc(p.owner_said) + '”)' : '') + '. Taking them only books the jobs.</div>';
      } else if (!q.can_speak) {
        h += '<div class="s wa-sum">The bot is not switched on to write in this group. Taking them books the jobs; the answer in the group is yours to type.</div>';
      } else {
        h += '<label class="f"><span>Your answer in the group</span><input type="text" class="wa-body" dir="auto" value="' + esc(q.body || '') + '"></label>';
      }
      h += '<button class="btn primary" data-act="wa-yes" data-id="' + id + '">Take these jobs</button>' +
           '<button class="btn quiet" data-act="wa-no" data-id="' + id + '">Not taking them</button>';
    } else if (sends) {
      if (k === 'answer' && p.needs_owner) {
        h += '<div class="s wa-sum" dir="auto">This one is yours to answer' + (p.why ? ' — ' + esc(p.why) : '') + '</div>';
      }
      if (q.channel === 'wa_group' && !q.can_speak) {
        h += '<div class="s wa-sum">The bot is not switched on to write in ' + esc(q.group || 'that group') + ' yet.</div>';
      }
      var n = Math.min(18, Math.max(3, String(q.body || '').split('\n').length + 1));
      h += '<textarea class="wa-body" dir="auto" rows="' + n + '">' + esc(q.body || '') + '</textarea>' +
           '<button class="btn primary" data-act="wa-yes" data-id="' + id + '">' + (failed ? 'Try again' : 'Send') + '</button>' +
           '<button class="btn quiet" data-act="wa-no" data-id="' + id + '">Don’t send</button>';
    } else {
      h += '<button class="btn quiet" data-act="wa-yes" data-id="' + id + '">Got it</button>';
    }
    return h + '</div>';
  }

  function waScreen(quiet) {
    mark('wa');
    titleEl.textContent = 'WhatsApp';
    if (!quiet) loading('what is waiting');
    Promise.all([API.waQueue('pending'), API.waStatus().catch(function () { return null; })]).then(function (r) {
      if (VIEW.name !== 'wa') return;
      WA.items = r[0] || [];
      var html = waLink(r[1]) + waCalls(r[1]);
      html += '<div class="hd">Waiting for your OK' + (WA.items.length ? ' · ' + WA.items.length : '') + '</div>';
      if (!WA.items.length) html += '<div class="empty">Nothing is waiting for you.</div>';
      WA.items.forEach(function (q) { html += waCard(q); });
      html += '<div class="actions">' +
        '<button class="btn" data-act="wa-tix">Get tomorrow’s tickets ready</button>' +
        (role() === 'owner' ? '<button class="btn quiet" data-act="wa-groups">Groups the bot reads and writes</button>' : '') +
        '</div>';
      show(html);
      /* the whole of what would be sent is on the screen - never a box he has to scroll inside */
      [].forEach.call(view.querySelectorAll('textarea.wa-body'), function (t) {
        t.style.height = 'auto'; t.style.height = (t.scrollHeight + 6) + 'px';
      });
    }).catch(gate);
  }

  function waDecide(act, ok) {
    var id = act.getAttribute('data-id');
    var card = act.closest('.wa');
    var bodyEl = card && card.querySelector('.wa-body');
    var picks = card ? [].map.call(card.querySelectorAll('.wa-pick'), function (c) { return c; }) : [];
    var pick = null;
    if (ok && picks.length) {
      pick = picks.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
      if (!pick.length) { alert('Tick the jobs you are taking, or say you are not taking them.'); return; }
    }
    if (ok && bodyEl && bodyEl.tagName === 'TEXTAREA' && !bodyEl.value.trim()) { alert('There is nothing written to send.'); return; }
    var was = act.textContent;
    [].forEach.call(card.querySelectorAll('button'), function (b) { b.disabled = true; });
    act.textContent = '…';
    API.waDecide(id, ok, ok && bodyEl ? bodyEl.value : null, pick).then(function () { waScreen(true); })
      .catch(function (e) {
        [].forEach.call(card.querySelectorAll('button'), function (b) { b.disabled = false; });
        act.textContent = was; alert(e.message);
      });
  }

  function waRelay(act, ok) {
    var card = act.closest('.wa');
    [].forEach.call(card.querySelectorAll('button'), function (b) { b.disabled = true; });
    API.waRelayDecide(act.getAttribute('data-fp'), ok).then(function () { waScreen(true); })
      .catch(function (e) { [].forEach.call(card.querySelectorAll('button'), function (b) { b.disabled = false; }); alert(e.message); });
  }

  function waPhoneSave(act) {
    var el = document.getElementById('wa_phone'), v = el ? el.value.trim() : '';
    if (!v) { alert('Type the number first.'); return; }
    act.disabled = true;
    API.waBotPhone(v).then(function () { waScreen(true); })
      .catch(function (e) { act.disabled = false; alert(e.message); });
  }

  /* What comes from phone calls is the one thing that goes out without him.
     It can only go to the three groups he marked for it, and he can make it
     wait again from here. */
  function waCalls(st) {
    if (!st || !st.relay) return '';
    var cg = st.call_groups || {}, on = !!st.auto_calls;
    var line = function (label, kind) {
      var g = (cg[kind] || [])[0];
      return '<div class="s wa-sum">' + esc(label) + ' \u2192 ' +
        (g ? esc(g.name || 'a group with no name') + (g.speak ? '' : ' (writing is switched off there)') : 'no group chosen yet') + '</div>';
    };
    return '<div class="card wa wa-calls"><div class="t">From phone calls</div>' +
      '<div class="s">' + (on ? 'These go out on their own, without waiting for you.' : 'These wait for your OK, like everything else.') + '</div>' +
      line('A job booked on a call', 'calls_booked') + line('A customer to call back', 'calls_callback') +
      line('A call update, and a call coming in', 'calls_update') +
      (role() === 'owner' ? '<button class="btn quiet" data-act="wa-auto-calls" data-on="' + (on ? '0' : '1') + '">' +
        (on ? 'Make them wait for my OK' : 'Let them go out on their own') + '</button>' : '') + '</div>';
  }

  function waAutoCalls(act) {
    act.disabled = true;
    API.waAutoCalls(act.getAttribute('data-on') === '1').then(function () { waScreen(true); })
      .catch(function (e) { act.disabled = false; alert(e.message); });
  }

  function waGroupsScreen() {
    mark('wagroups');
    titleEl.textContent = 'The bot’s groups';
    loading('the groups');
    Promise.all([API.waGroups(), API.crew().catch(function () { return []; })]).then(function (r) {
      var groups = r[0] || [], crew = (r[1] || []).filter(function (p) { return p.role !== 'office'; });
      var html = '<div class="card"><div class="s">The bot reads a group only if you switch reading on, and writes in it only ' +
        'if you switch writing on. In the three calls groups it then posts what comes from phone calls on its own; ' +
        'everywhere else it posts what you approved, and what you told it to send on its own. Every other chat is left alone.</div></div>';
      if (!groups.length) html += '<div class="empty">No groups yet. They show up here once the bot’s number is added to them.</div>';
      groups.forEach(function (g) {
        html += '<div class="card wag" data-g="' + esc(g.id) + '"><div class="t">' + esc(g.name || 'A group with no name') + '</div>' +
          '<label class="f"><span>What it is</span><select class="wag-kind">' + WA_GROUP_KIND.map(function (k) {
            return '<option value="' + k[0] + '"' + (g.kind === k[0] ? ' selected' : '') + '>' + esc(k[1]) + '</option>'; }).join('') + '</select></label>' +
          '<label class="f"><span>Company (for a dispatch group)</span><input type="text" class="wag-co" value="' + esc(g.company || '') + '" placeholder="GENESIS"></label>' +
          '<label class="f"><span>Whose it is (for a technician’s group)</span><select class="wag-who"><option value="">—</option>' + crew.map(function (p) {
            return '<option value="' + esc(p.id) + '"' + (g.person_id === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></label>' +
          '<label class="f"><span>How his tickets are written</span><select class="wag-style">' + WA_STYLE.map(function (k) {
            return '<option value="' + k[0] + '"' + ((g.ticket_style || 'full') === k[0] ? ' selected' : '') + '>' + esc(k[1]) + '</option>'; }).join('') + '</select></label>' +
          '<label class="wa-t"><input type="checkbox" class="wag-listen"' + (g.listen ? ' checked' : '') + '><span>The bot reads this group</span></label>' +
          '<label class="wa-t"><input type="checkbox" class="wag-speak"' + (g.speak ? ' checked' : '') + '><span>The bot may write here</span></label>' +
          '<button class="btn" data-act="wa-g-save">Save</button></div>';
      });
      show(html);
    }).catch(gate);
  }

  function waGroupSave(act) {
    var c = act.closest('.wag');
    var v = function (s) { return c.querySelector(s); };
    act.disabled = true; act.textContent = '…';
    API.waGroupPut(c.getAttribute('data-g'), {
      kind: v('.wag-kind').value, company: v('.wag-co').value.trim(), person_id: v('.wag-who').value,
      ticket_style: v('.wag-style').value,
      listen: v('.wag-listen').checked, speak: v('.wag-speak').checked
    }).then(function () { act.disabled = false; act.textContent = 'Saved'; setTimeout(function () { act.textContent = 'Save'; }, 1500); })
      .catch(function (e) { act.disabled = false; act.textContent = 'Save'; alert(e.message); });
  }

  function waTickets(act) {
    var day = addDays(today(), 1);
    act.disabled = true; act.textContent = '…';
    API.waTicketsFor(day).then(function (n) {
      act.textContent = Number(n) ? 'Writing ' + n + (Number(n) === 1 ? ' ticket' : ' tickets') + '…' : 'Nobody has a job tomorrow yet';
      setTimeout(function () { if (VIEW.name === 'wa') waScreen(true); }, 3500);
    }).catch(function (e) { act.disabled = false; act.textContent = 'Get tomorrow’s tickets ready'; alert(e.message); });
  }

  /* ---------- plumbing ---------- */
  function role() { return (state.me && state.me.role) || 'tech'; }
  /* While standing in a technician's shoes, the office parts of the screen
     have to disappear too — otherwise it is not his app, it is yours with
     his jobs in it. */
  function isOffice() {
    if (window.AS_PERSON) return false;
    var r = role();
    return r === 'owner' || r === 'office';
  }

  /* Who sees what. The crew get two tabs, because every extra one is a thing to
     get lost in. The office runs the day but money stays with the owner. */
  var TABS = {
    owner:  { today: 1, inbox: 1, estimates: 1, people: 1, more: 1 },
    office: { today: 1, inbox: 1, estimates: 1, people: 1, more: 1 },
    tech:   { today: 1, inbox: 1, estimates: 1, pay: 1 }
  };
  function allowed() { return window.AS_PERSON ? TABS.tech : (TABS[role()] || TABS.tech); }

  function gate(e) {
    if (e && e.needsPairing) { pairScreen(); return; }
    failed(e);
  }

  /* which tabs this person has, and which one he is on - painted without drawing a screen */
  function tabsPaint() {
    var ok = allowed();
    [].forEach.call(document.querySelectorAll('nav.tabs button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-tab') === state.tab);
      b.style.display = ok[b.getAttribute('data-tab')] ? '' : 'none';
    });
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
    else if (state.tab === 'inbox') inboxScreen();
    else if (state.tab === 'estimates') estimatesScreen();
    else if (state.tab === 'calls') callsScreen();
    else if (state.tab === 'jobs') jobsScreen();
    else if (state.tab === 'people') peopleScreen();
    else if (state.tab === 'pay') payScreen();
    else moreScreen();
  }

  document.addEventListener('focusin', function (ev) {
    var el = ev.target;
    if (!INV || !el || !el.closest) return;
    if (/\biv_what\b/.test(el.className || '')) {
      INV.sugFor = Number(el.getAttribute('data-i'));
      invSug(INV.sugFor);
    } else if (INV.sugFor != null && !el.closest('.iv_sug')) {
      INV.sugFor = null;
      invSug(-1);
    }
  });

  document.addEventListener('input', function (ev) {
    if (ev.target && ev.target.id === 'ph_q') { PH.q = ev.target.value; contactsList(); return; }
    if (ev.target && ev.target.id === 'ph_to') { PH.cq = ev.target.value; composeList(); return; }
    if (ev.target && ev.target.id === 'm_body') {
      msgGrow(ev.target);
      if (PH.thread) PH.drafts[phDigits(PH.thread)] = ev.target.value;
      return;
    }
    if (ev.target && /iv_price|iv_what|iv_desc/.test(ev.target.className)) {
      invRead();
      if (/\biv_what\b/.test(ev.target.className)) {
        var sgi = Number(ev.target.getAttribute('data-i'));
        if (INV.items[sgi]) INV.items[sgi].cat = false;   /* he is writing his own now */
        INV.sugFor = sgi;
        invSug(sgi);
      }
      var tt = document.getElementById('iv_total');
      if (tt) tt.textContent = money(invTotal());
      keepSave();
      return;
    }
    /* every other field he types into is remembered too, so a phone call in
       the middle of an invoice does not cost him the invoice */
    if (ev.target && /^iv_(name|addr|phone|email)$/.test(ev.target.id || '')) {
      invRead(); keepSave(); return;
    }
    if (CHG && ev.target && /^g_/.test(ev.target.id || '')) { chgLive(); return; }
    if (ev.target && (/il_(qty|price)|e_o_disc/.test(ev.target.className || '') || ev.target.id === 'e_tax')) {
      estTotalsLive();
      keepSave(); return;
    }
    /* e_q is the search box on My Work, not a field on the estimate form. */
    if (ev.target && ev.target.id !== 'e_q' &&
        (/^e_/.test(ev.target.id || '') || /e_o_|il_/.test(ev.target.className || ''))) {
      try { estDraft = estNormalise(estRead()); } catch (e) {}
      keepSave(); return;
    }
    if (ev.target && ev.target.id === 'pk_q') {
      CAT.q = ev.target.value;
      clearTimeout(window.__pt);
      var pv = ev.target.value;
      window.__pt = setTimeout(function () {
        drawPick();
        var el = document.getElementById('pk_q');
        if (el) { el.focus(); el.setSelectionRange(pv.length, pv.length); }
      }, 180);
      return;
    }
    if (ev.target && ev.target.id === 'e_q') {
      WORK.q = ev.target.value;
      clearTimeout(window.__wt);
      var wv = ev.target.value;
      window.__wt = setTimeout(function () {
        workDraw();
        var el = document.getElementById('e_q');
        if (el) { el.focus(); el.setSelectionRange(wv.length, wv.length); }
      }, 200);
      return;
    }
    if (ev.target && ev.target.id === 'ch_q') {
      CHASE.q = ev.target.value;
      clearTimeout(window.__ct);
      window.__ct = setTimeout(chaseDraw, 180);
      return;
    }
    if (ev.target && ev.target.id === 'g_q') {
      clearTimeout(window.__gt);
      var v = ev.target.value;
      window.__gt = setTimeout(function () {
        guideScreen(v);
        var el = document.getElementById('g_q');
        if (el) { el.focus(); el.setSelectionRange(v.length, v.length); }
      }, 260);
    }
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target, id = t && t.id;
    if (CHG && id === 'g_fee') { chgRead(); chgShow(); return; }
    if (CHG && id === 'g_asktip') { chgRead(); keepSave(); return; }
    if (t && (/il_optional|e_o_disc|il_qty|il_price/.test(t.className || '') || id === 'e_tax')) estTotalsLive();
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && ev.target && ev.target.id === 'e_q') {
      ev.preventDefault();
      ev.target.blur();
    }
  });

  document.addEventListener('click', function (ev) {
    if (ev.target.closest && ev.target.closest('#back')) { keepCatch(); if (!chgStepBack()) goBack(); return; }

    var tab = ev.target.closest && ev.target.closest('nav.tabs button');
    if (tab) {
      keepCatch();
      PH.thread = null; PH.card = null; PH.compose = false;
      state.tab = tab.getAttribute('data-tab'); state.tomorrow = false; PAY.off = 0;
      if (insLeaving()) { tabsPaint(); insAskScreen(); return; }
      mark('tab'); render(); return;
    }

    var cust = ev.target.closest && ev.target.closest('[data-cust]');
    if (cust) { customerScreen(cust.getAttribute('data-cust')); return; }

    var gc = ev.target.closest && ev.target.closest('.card.guide');
    if (gc) { gc.classList.toggle('open'); return; }

    var sw = ev.target.closest && ev.target.closest('.jcard[data-job]');
    if (sw) { jobOpen(sw.getAttribute('data-job')); return; }

    var jb = ev.target.closest && ev.target.closest('.boardc[data-job]');
    if (jb && isOffice()) { jobSheet(jb.getAttribute('data-job')); return; }

    var oj = ev.target.closest && ev.target.closest('[data-oj]');
    if (oj && !ev.target.closest('[data-act]') && !ev.target.closest('a[href]')) {
      openJobScreen(oj.getAttribute('data-oj')); return;
    }

    var doc = ev.target.closest && ev.target.closest('[data-doc]');
    if (doc && !ev.target.closest('[data-act]') && !ev.target.closest('a[href]')) {
      estOpen(doc.getAttribute('data-doc')); return;
    }

    var th = ev.target.closest && ev.target.closest('[data-thread]');
    if (th) { threadScreen(th.getAttribute('data-thread'), th.getAttribute('data-who')); return; }

    var pc = ev.target.closest && ev.target.closest('[data-contact]');
    if (pc) { contactScreen(pc.getAttribute('data-contact')); return; }

    var act = ev.target.closest && ev.target.closest('[data-act]');
    if (!act) return;
    var a = act.getAttribute('data-act');
    if (a === 'retry') render();
    else if (a === 'back') render();
    else if (a === 'alljobs') jobsScreen();
    else if (a === 'day-flip') { state.tomorrow = !state.tomorrow; todayScreen(); }
    else if (a === 'inspect') { window.INSPECT_META = {}; titleEl.textContent = 'Inspection'; Inspect.picker(); }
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
    else if (a === 'dial') {
      if (DIAL.length < 15) DIAL += act.getAttribute('data-k');
      var pd = document.querySelector('.pad');
      if (pd) { var w = document.createElement('div'); w.innerHTML = dialPad(); pd.replaceWith(w.firstChild); }
    }
    else if (a === 'dial-del') {
      DIAL = DIAL.slice(0, -1);
      var pd2 = document.querySelector('.pad');
      if (pd2) { var w2 = document.createElement('div'); w2.innerHTML = dialPad(); pd2.replaceWith(w2.firstChild); }
    }
    else if (a === 'newwork') newWork();
    else if (a === 'pay-new') { var pnc = jobCustomer(); payForm({ cust: pnc.name, addr: pnc.address, phone: pnc.phone }); }
    else if (a === 'iv-add') { invRead(); INV.items.push({ what: '', desc: '', price: '' }); invScreen(); }
    else if (a === 'iv-del') { invRead(); INV.items.splice(Number(act.getAttribute('data-i')), 1); invScreen(); }
    else if (a === 'iv-charge') invCharge();
    else if (a === 'iv-receipt') invReceipt();
    else if (a === 'iv-how') {
      invRead();
      INV.method = act.getAttribute('data-m');
      INV.rcptId = ''; INV.rcptShare = '';   /* the receipt has to say the right thing */
      invScreen();
    }
    else if (a === 'iv-paid-other') {
      invRead();
      var t = invTotal();
      if (!(t > 0)) { alert('Put a price on it first.'); return; }
      if (!INV.name) { alert('Whose payment is it?'); return; }
      invLearn();
      INV.paid = t;
      INV.method = INV.method || 'Cash';
      invScreen();
    }
    else if (a === 'iv-sent') { INV.sent = true; setTimeout(invScreen, 600); }
    else if (a === 'iv-needphone') alert('Put his number in first and the receipt can go to him.');
    else if (a === 'iv-close') {
      var iv = INV, ivw = payWay(iv.method || 'Cash');
      closePaid({ cust: iv.name, addr: iv.address || '', phone: iv.phone || '', email: iv.email || '',
                  amount: iv.paid, way: ivw === 'card' ? 'here' : (ivw || 'cash'),
                  note: ivw === 'card' ? 'Paid ' + money(iv.paid) + ' on the card through Square.' : '' });
    }
    else if (a === 'job-ins') {
      window.INSPECT_META = jobCustomer();
      titleEl.textContent = 'Inspection';
      Inspect.picker();
    }
    else if (a === 'job-est') {
      estFresh();
      estDraft = estBlank();
      estDraft.customer = jobCustomer();
      estimateForm(estDraft);
    }
    else if (a === 'job-close') {
      /* A stop on a job he already took a deposit on is that same job. Closing
         it carries on from the open job - what was sold, what is in, what is
         left - and does not start a second closing beside it. */
      var jc = jobCustomer(), jcJob = state.onJob;
      loading('this job');
      jobOpenJob(jcJob).then(function (row) {
        if (state.onJob !== jcJob) return;              /* he has moved on meanwhile */
        if (row) openClose(row, { phone: jc.phone, viaStop: true });
        else closingForm({ cust: jc.name, addr: jc.address, phone: jc.phone });
      });
    }
    else if (a === 'job-close-new') {
      var jn = jobCustomer();
      closingForm({ cust: jn.name, addr: jn.address, phone: jn.phone });
    }
    else if (a === 'chase-cold') chaseCold();
    else if (a === 'say') { sayClose(); saySheet(act.getAttribute('data-job')); }
    else if (a === 'say-close') sayClose();
    else if (a === 'sq-close') {
      SQ.open = false; sqSheet();
      if (SQ.from !== 'invoice' && CHG && CHG.step === 'review') chgShow();
    }
    else if (a === 'sq-done') { if (SQ.from === 'chg') sqAsk(); else sqDone(); }
    else if (a === 'sq-hand') sqHand();
    else if (a === 'sq-fail') sqFail();
    else if (a === 'sq-connect') sqConnect();
    else if (a === 'go-pay') payScreen();
    else if (a === 'pay-week') {
      var pwd = Number(act.getAttribute('data-d'));
      PAY.off = pwd === 0 ? 0 : Math.max(0, PAY.off + pwd);
      payScreen();
    }
    else if (a === 'go-chase') chaseScreen();
    else if (a === 'job-save') jobSave();
    else if (a === 'job-off') jobOffAsk(act.getAttribute('data-k'));
    else if (a === 'job-off-no') jobOffNo();
    else if (a === 'job-off-go') jobOffGo();
    else if (a === 'off-book') jobSheet(act.getAttribute('data-id'), OFF.rows[String(act.getAttribute('data-id'))]);
    else if (a === 'off-cancel') jobSheet(act.getAttribute('data-id'), OFF.rows[String(act.getAttribute('data-id'))], 'cancelled');
    else if (a === 'off-back') offBack(act.getAttribute('data-id'), act);
    else if (a === 'go-guide') guideScreen();
    else if (a === 'go-wa') waScreen();
    else if (a === 'wa-yes') waDecide(act, true);
    else if (a === 'wa-no') waDecide(act, false);
    else if (a === 'wa-groups') waGroupsScreen();
    else if (a === 'wa-g-save') waGroupSave(act);
    else if (a === 'wa-tix') waTickets(act);
    else if (a === 'wa-relay-yes') waRelay(act, true);
    else if (a === 'wa-relay-no') waRelay(act, false);
    else if (a === 'wa-phone-save') waPhoneSave(act);
    else if (a === 'wa-auto-calls') waAutoCalls(act);
    else if (a === 'go-settings') settingsScreen();
    else if (a === 'ph-view') photosScreen(act.getAttribute('data-id'));
    else if (a === 'go-colours') { SKIN_SAY = ''; coloursScreen(); }
    else if (a === 'skin-pick') skinPick(act.getAttribute('data-k'));
    else if (a === 'brand-save') brandSave();
    else if (a === 'go-crew') { state.asPerson = null; crewScreen(); }
    else if (a === 'key-new') {
      act.disabled = true; act.textContent = '\u2026';
      API.issueKey(act.getAttribute('data-id')).then(keyShown)
        .catch(function (e) { act.disabled = false; act.textContent = 'Give a key'; alert(e.message); });
    }
    else if (a === 'key-off') {
      if (!confirm('Take this key back? That phone stops working straight away.')) return;
      act.disabled = true;
      API.revokeKey(act.getAttribute('data-id')).then(crewScreen)
        .catch(function (e) { act.disabled = false; alert(e.message); });
    }
    else if (a === 'key-copy') {
      var kb = document.getElementById('kb'), v = kb ? kb.textContent : '';
      var ok = function () { act.textContent = 'Copied'; };
      if (navigator.clipboard) navigator.clipboard.writeText(v).then(ok, function () { prompt('Copy this:', v); });
      else prompt('Copy this:', v);
    }
    else if (a === 'see-as') seeAs(act.getAttribute('data-id'), act.getAttribute('data-name'));
    else if (a === 'as-off') stopSeeAs();
    else if (a === 'chase-won' || a === 'chase-lost') {
      act.disabled = true; act.textContent = '\u2026';
      chaseSet(a, act.getAttribute('data-id'), act.getAttribute('data-isdoc') === '1')
        .catch(function (e) { act.disabled = false; alert(e.message); });
    }
    else if (a === 'go-calls') callsScreen();
    else if (a === 'msg-send') msgSend();
    else if (a === 'msg-back') { PH.thread = null; state.tab = 'inbox'; render(); }
    else if (a === 'msg-sched') schedSheet();
    else if (a === 'sched-x') schedClose();
    else if (a === 'sched-go') schedGo();
    else if (a === 'sched-chip') {
      var sat = document.getElementById('sc_at');
      if (sat) sat.value = localStamp(schedQuick(act.getAttribute('data-k')));
    }
    else if (a === 'sched-now') schedNow(act.getAttribute('data-id'));
    else if (a === 'sched-cancel') {
      act.disabled = true;
      schedDrop(act.getAttribute('data-id')).then(function () { threadScreen(PH.thread, PH.who); })
        .catch(function (e) { act.disabled = false; alert(e.message); });
    }
    else if (a === 'ph-tab') {
      PH.tab = act.getAttribute('data-k');
      PH.thread = null; PH.card = null; PH.compose = false;
      keepSave(); inboxScreen();
    }
    else if (a === 'ph-pad') { PH.pad = !PH.pad; callsDraw(); }
    else if (a === 'ph-new') { PH.cq = ''; composeScreen(); }
    else if (a === 'ph-text') threadScreen(act.getAttribute('data-p'), act.getAttribute('data-n') || '');
    else if (a === 'ph-file') customerScreen(act.getAttribute('data-id'));
    else if (a === 'est-list') { state.tab = 'estimates'; render(); }
    else if (a === 'wk-filter') { WORK.filter = act.getAttribute('data-k'); workDraw(); }
    else if (a === 'go-signed') { WORK.filter = 'open'; WORK.q = ''; state.tab = 'estimates'; render(); }
    else if (a === 'wk-reload') { WORK.rows = SIGNED.rows = null; estimatesScreen(); }
    else if (a === 'est-new') { estFresh(); estDraft = estBlank(); estimateForm(estDraft); }
    else if (a === 'est-add-opt') {
      estDraft = estNormalise(estRead());
      estDraft.options.push(optBlank(estDraft.options.length + 1));
      estimateForm(estDraft);
    }
    else if (a === 'it-pick') { pickSheet(Number(act.getAttribute('data-o')) || 0, 'est'); }
    else if (a === 'iv-pick') { pickSheet(0, 'inv'); }
    else if (a === 'iv-sug') {
      invRead();
      var sgn = Number(act.getAttribute('data-i'));
      var sgr = (INV.sugList || [])[Number(act.getAttribute('data-n'))];
      if (sgr && INV.items[sgn]) {
        INV.items[sgn] = { what: sgr.name, desc: sgr.descr || '', price: sgr.price, cat: true };
        API.catalogPut(sgr.name, '', 0).catch(function () {});   /* counts the use, changes nothing */
      }
      INV.sugFor = null;
      invScreen();
    }
    else if (a === 'iv-keep') {
      invRead();
      INV.sugFor = null;
      invScreen();
      var kpe = document.querySelector('.iv_price[data-i="' + Number(act.getAttribute('data-i')) + '"]');
      if (kpe && !kpe.value) kpe.focus();
    }
    else if (a === 'iv-ai') { invAi(Number(act.getAttribute('data-i'))); }
    else if (a === 'iv-ai-undo') {
      invRead();
      var uit = INV.items[Number(act.getAttribute('data-i'))];
      if (uit && uit.raw) { uit.what = uit.raw.what; uit.desc = uit.raw.desc; uit.raw = null; }
      invScreen();
    }
    else if (a === 'pick-close') { pickClose(); }
    else if (a === 'pick-ai') { aiItemSheet(); }
    else if (a === 'ai-item-close') {
      var ai0 = document.getElementById('aiitem');
      if (ai0) ai0.parentNode.removeChild(ai0);
    }
    else if (a === 'ai-item-go') { aiItemGo(); }
    else if (a === 'ai-item-add') { aiItemAdd(); }
    else if (a === 'ai-found') { aiFoundGo(); }
    else if (a === 'ai-found-undo') {
      estDraft = estNormalise(estRead());
      estDraft.found = AI_UNDO || estDraft.found;
      estimateForm(estDraft);
    }
    else if (a === 'pick-one') {
      var pr = (CAT.shown || [])[Number(act.getAttribute('data-i'))];
      if (pr) pickAdd({ name: pr.name, desc: pr.descr || '', qty: 1, price: pr.price, opt: false });
    }
    else if (a === 'pick-blank') {
      pickAdd({ name: CAT.q || '', desc: '', qty: 1, price: '', opt: false });
    }
    else if (a === 'it-del') {
      estDraft = estNormalise(estRead());
      var oo = estDraft.options[Number(act.getAttribute('data-o'))];
      if (oo) oo.items.splice(Number(act.getAttribute('data-i')), 1);
      estimateForm(estDraft);
    }
    else if (a === 'doc-st') {
      var did = act.getAttribute('data-id'), dst = act.getAttribute('data-st');
      act.disabled = true;
      API.docState(did, dst).then(function () {
        WORK.rows = SIGNED.rows = null;
        if (estDraft && estDraft.id === did) estDraft.status = dst;
        if (state.openDoc && state.openDoc.id === did) state.openDoc.status = dst;
        estOpen(did);
      }).catch(function (e) { act.disabled = false; alert(e.message); });
    }
    else if (a === 'est-del-opt') {
      var di = Number(act.getAttribute('data-i'));
      estDraft = estRead();
      estDraft.options.splice(di, 1);
      if (!estDraft.options.length) estDraft.options.push({ title: '', detail: '', price: '' });
      estimateForm(estDraft);
    }
    else if (a === 'est-save') estSave();
    else if (a === 'est-send') estSendGo();
    else if (a === 'est-tidy') estTidy(false);
    else if (a === 'est-tidy-undo') estTidyUndo();
    else if (a === 'tidy-stop') tidyStop();
    else if (a === 'ins-ask') insAskScreen();
    else if (a === 'ins-pay') { var ipj = state.insJust; insAnswered(); insPay(ipj && ipj.doc); }
    else if (a === 'ins-nopay') { insAnswered(); chgHome(); }
    else if (a === 'est-send-doc') estSendSheet(state.sendingDoc);
    else if (a === 'est-email') estSendEmail(state.sendingDoc);
    else if (a === 'iv-remail') { invRead(); invRcptMail(INV); invScreen(); }
    else if (a === 'iv-fee') { invRead(); FEE.on = !FEE.on; invScreen(); }
    else if (a === 'est-copy') {
      var link = estLink(state.sendingDoc || estDraft);
      var done = function () { act.textContent = 'Copied'; setTimeout(function () { act.textContent = 'Copy the link'; }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, function () { prompt('Copy this:', link); });
      else prompt('Copy this:', link);
    }
    else if (a === 'est-text') {
      /* The text is built now, from what is in the boxes now - so a number he
         just typed and a message he just changed are what go out. */
      var sdt = state.sendingDoc || estDraft;
      var sph = tel((document.getElementById('sd_phone') || {}).value || '');
      var stm = document.getElementById('sd_textmsg');
      if (sph.replace(/[^0-9]/g, '').length < 10) {
        if (stm) stm.innerHTML = '<span class="ainote bad">Put his mobile number in first.</span>';
        var spe = document.getElementById('sd_phone'); if (spe) spe.focus();
        return;
      }
      var sbody = (document.getElementById('e_msg') || {}).value || '';
      if (sdt && sdt.id) API.docSent(sdt.id).catch(function () {});
      WORK.rows = SIGNED.rows = null;
      if (stm) stm.textContent = 'Your messages are opening with the text ready. Press send there.';
      location.href = 'sms:' + sph + '?&body=' + encodeURIComponent(sbody);
    }
    else if (a === 'est-mark') {
      /* He is handing it over now, so the estimate stops being a draft. */
      var sd = state.sendingDoc || estDraft;
      if (sd && sd.id) API.docSent(sd.id).catch(function () {});
    }
    else if (a === 'newclosing') closingForm();
    else if (a === 'dep-doc') {
      var dpid = act.getAttribute('data-id');
      var dpGo = function (d) {
        depositFrom({ id: d.id, customer: (d.customer || {}).name || '',
                      address: (d.customer || {}).address || '',
                      phone: (d.customer || {}).phone || '', email: (d.customer || {}).email || '',
                      total: estTotalOf(d), number: d.number || '' });
      };
      if (estDraft && estDraft.id === dpid && document.getElementById('e_name')) {
        /* the estimate is open and may have been changed: save it, then go */
        estSave(dpGo);
      } else {
        var dpr = (WORK.rows || []).filter(function (x) { return x.id === dpid; })[0];
        var dod = state.openDoc && state.openDoc.id === dpid ? state.openDoc : null;
        if (dpr) depositFrom(dpr);
        else if (dod) {
          var dpl = dod.payload || {};
          depositFrom({ id: dpid, customer: (dpl.customer || {}).name || '',
                        address: (dpl.customer || {}).address || '',
                        phone: (dpl.customer || {}).phone || '', email: (dpl.customer || {}).email || '',
                        total: dod.total || 0, number: dod.number || '' });
        }
        else depositFrom({ id: dpid });
      }
    }
    else if (a === 'oj-doc') estOpen(act.getAttribute('data-id'));
    else if (a === 'oj-again') { OJ.papers = null; openJobScreen(VIEW.arg); }
    else if (a === 'oj-back' || a === 'ph-back') goBack();
    else if (a === 'open-close') {
      var ocid = act.getAttribute('data-id');
      var ocr = (WORK.open || []).filter(function (x) { return x.id === ocid; })[0];
      if (ocr) openClose(ocr);
    }
    else if (a === 'open-cancel') {
      var xcid = act.getAttribute('data-id');
      var xcr = (WORK.open || []).filter(function (x) { return x.id === xcid; })[0];
      if (xcr) openClose(xcr, { mode: 'cancelled' });
    }
    else if (a === 'doc-cancel') { WORK.ask = act.getAttribute('data-id'); workDraw(); }
    else if (a === 'doc-cancel-no') { WORK.ask = ''; workDraw(); }
    else if (a === 'doc-cancel-yes') {
      var dcid = act.getAttribute('data-id');
      act.disabled = true;
      API.docState(dcid, 'lost').then(function () {
        WORK.ask = '';
        (WORK.rows || []).forEach(function (d) { if (d.id === dcid) d.status = 'lost'; });
        workDraw();
      }).catch(function (e) { act.disabled = false; alert(e.message); });
    }
    else if (a === 'ins-toest' || a === 'ins-toinv') {
      if (state.insDoc) window.afterInspection(a === 'ins-toest' ? 'toest' : 'toinv', state.insDoc);
    }
    else if (a === 'ins-row') {
      var irk = act.getAttribute('data-k');
      API.doc(act.getAttribute('data-id')).then(function (d) { window.afterInspection(irk, insPack(d)); }).catch(gate);
    }
    else if (a.indexOf('chg-') === 0) {
      if (a === 'chg-pend') {
        var pid = act.getAttribute('data-id');
        var pp = (WORK.links || []).filter(function (x) { return x.link_id === pid; })[0];
        if (pp) pendOpen(pp);
        return;
      }
      if (!CHG) return;
      if (a.indexOf('chg-it-') === 0 || a === 'chg-bare') { chgItemsAct(a, act); return; }
      if (a === 'chg-mode') { chgRead(); CHG.mode = act.getAttribute('data-m'); CHG.msg = ''; chgShow(); }
      else if (a === 'chg-cdep') { chgRead(); CHG.cdep = act.getAttribute('data-v'); CHG.msg = ''; chgShow(); }
      else if (a === 'chg-unit') { chgRead(); CHG.unit = act.getAttribute('data-u'); chgShow(); }
      else if (a === 'chg-pct') { chgRead(); CHG.pct = Number(act.getAttribute('data-p')); chgShow(); }
      else if (a === 'chg-tip') { CHG.tipOther = false; CHG.tip = Number(act.getAttribute('data-a')) || 0; chgNext(); }
      else if (a === 'chg-tipother') {
        CHG.tipOther = true; chgShow();
        var gt = document.getElementById('g_tipother'); if (gt) gt.focus();
      }
      else if (a === 'chg-way') { chgRead(); CHG.way = act.getAttribute('data-w'); CHG.msg = ''; chgShow(); }
      else if (a === 'chg-next') chgNext();
      else if (a === 'chg-back') chgBack();
      else if (a === 'chg-goto') { chgRead(); CHG.msg = ''; CHG.step = act.getAttribute('data-s'); chgShow(); window.scrollTo(0, 0); }
      else if (a === 'chg-go') chgGo();
      else if (a === 'chg-fresh') chgFresh();
      else if (a === 'chg-draft') chgDraftPick(act.getAttribute('data-id'));
      else if (a === 'chg-tapask') {
        chgRead(); CHG.tapAsk = true; CHG.msg = ''; chgShow();
        var tae = document.getElementById('g_tapamt'); if (tae) { try { tae.focus(); } catch (e) {} }
      }
      else if (a === 'chg-tapno') { CHG.tapAsk = false; CHG.msg = ''; chgShow(); }
      else if (a === 'chg-tapok') {
        /* Nothing came back from Square to say so. His word is taken only when the phone did go
           over to the Square app, and only with the amount Square shows typed in - and the
           closing is marked for the office. */
        if (!CHG.tapRef || !CHG.tapLeft || !CHG.tapAsk) return;
        var tpe = document.getElementById('g_tapamt');
        var tpw = r2(CHG.tapAmt || chgCharge()), tpv = tpe ? r2(tpe.value) : 0;
        if (!(tpv > 0) || Math.abs(tpv - tpw) > 0.004) {
          CHG.msg = 'That is not the amount of this payment. Record it only if the Square app shows ' + money(tpw) + ' as paid.';
          chgShow(); return;
        }
        CHG.way = 'tap'; CHG.byHand = true; CHG.tapAsk = false;
        chgPaid({});
      }
      else if (a === 'chg-resave') { chgRead(); chgSave(); chgShow(); }
      else if (a === 'chg-finish') {
        chgRead();
        if (CHG.saveErr) { alert('It is not written down yet. Press Try again first.'); return; }
        /* the last save: with it the closing goes to the group - a deposit's too */
        act.disabled = true; act.textContent = 'Saving\u2026'; chgSave(chgFinish, true);
      }
      else if (a === 'chg-rest') chgRest();
      else if (a === 'chg-ph-del') chgPhotoDel(act.getAttribute('data-id'));
      else if (a === 'chg-rcpt') chgRcpt();
      else if (a === 'chg-text') {
        chgRead();
        if (!tel(CHG.phone)) { alert('Put his mobile number in first.'); return; }
        keepSave();
        location.href = 'sms:' + tel(CHG.phone) + '?&body=' + encodeURIComponent(chgLinkText());
      }
      else if (a === 'chg-share') { chgRead(); try { navigator.share({ text: chgLinkText() }).catch(function () {}); } catch (e) {} }
      else if (a === 'chg-mail') chgLinkMail();
      else if (a === 'chg-copy') {
        var cu = (CHG.link || {}).url || '';
        if (navigator.clipboard) navigator.clipboard.writeText(cu).then(function () { act.textContent = 'Copied'; }, function () { prompt('Copy this:', cu); });
        else prompt('Copy this:', cu);
      }
      else if (a === 'chg-check') { CHG.msg = ''; chgPoll(true); }
      else if (a === 'chg-paidlink') {
        /* Square has not said so yet: his word is taken, and marked */
        if (confirm('Record ' + money((CHG.link || {}).amount) + ' as paid? Square has not confirmed it yet, so it goes to the office marked “recorded by hand”.')) {
          CHG.byHand = true; chgLinkPaid(null);
        }
      }
      else if (a === 'chg-leave') { CHG = null; WORK.rows = SIGNED.rows = null; WORK.links = null; WORK.filter = 'open'; state.tab = 'estimates'; chgHome(); }
      else if (a === 'chg-drop') chgDrop();
    }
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

  /* ---------- after an inspection: was the visit charged for? ----------
     He finishes the inspection and sends the report. Before the app lets go
     of the visit it asks one thing: did you charge for it? Yes opens the
     payment - the items, the amount, the tip, the card fee - with the
     customer and the inspection already on it. No, and he is done. It is
     asked once for an inspection he has just finished, never for an old one
     opened from My Work. */
  function insJustSet(doc) {
    if (!doc || !doc.id) return;
    if (state.insJust && state.insJust.doc && state.insJust.doc.id === doc.id) return;
    state.insJust = { doc: doc, at: Date.now(), asked: false };
  }
  function insPendingFor(d) {
    var j = state.insJust;
    if (!j || !j.doc || j.asked || Date.now() - j.at > 3 * 3600 * 1000) return false;
    if (!d) return true;
    if (d.id && d.id === j.doc.id) return true;
    /* an estimate written for the same house on the same visit: the address first, the name failing that */
    function n(s) { return String(s || '').split(',')[0].toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
    var a = j.doc.customer || {}, b = d.customer || {};
    var a1 = n(a.address || a.addr), b1 = n(b.address || b.addr);
    if (a1 && b1) return a1 === b1;
    return !!n(a.name) && n(a.name) === n(b.name);
  }
  function insAnswered() { if (state.insJust) state.insJust.asked = true; }
  /* He is walking away from an inspection he has just finished - from the
     screen that says it is saved, or from the one that sends it - by a tab or
     by the arrow, without having been asked. */
  function insLeaving() {
    if (view.querySelector('[data-ins="done"]')) {
      var d = window.LAST_INSPECTION;
      if (d && d.fresh) insJustSet(d);
      return insPendingFor(d);
    }
    if (document.getElementById('sd_phone')) return insPendingFor(state.sendingDoc);
    return false;
  }

  function insAskScreen() {
    var j = state.insJust;
    if (!j || !j.doc) { render(); return; }
    var d = j.doc, c = d.customer || {};
    mark('insask');
    titleEl.textContent = 'Inspection';
    var l1 = [d.number, d.title].filter(Boolean).join(' · ');
    var l2 = [c.name, c.address || c.addr].filter(Boolean).join(' · ');
    show('<div class="chg-ask"><div class="q">Did you charge for this visit?</div>' +
      (l1 ? '<div class="s">' + esc(l1) + '</div>' : '') +
      (l2 ? '<div class="s">' + esc(l2) + '</div>' : '') + '</div>' +
      '<div class="actions">' +
        '<button class="btn primary" data-act="ins-pay">Yes — take the payment</button>' +
        '<button class="btn" data-act="ins-nopay">No, nothing was charged</button>' +
      '</div>');
    window.scrollTo(0, 0);
  }

  /* What an inspection usually costs. It is only where the line starts: he
     or the technician changes the figure on the line whenever the visit was
     charged differently. */
  var INS_PRICE = { 1: 69, 2: 99 };

  /* The first line of the payment is the inspection itself, named the way the
     price list names it, at its usual price. An inspection with no level has
     no usual price: that one is his to put in. */
  function insItem(doc) {
    var title = String(doc.title || '');
    var lvl = Number(doc.level) || Number((/\blevel\s*([12])\b/i.exec(title) || [])[1]) || 0;
    var kind = title.split(' · ')[0].trim();
    if (/^(?:inspection\s*[—–-]\s*)?level\s*[12](?:\s+inspection)?$/i.test(kind)) kind = '';     /* the title was only the level */
    var bits = [];
    if (lvl && kind) bits.push(kind);
    if (doc.number) bits.push('Report ' + doc.number);
    var what = lvl ? 'Inspection — Level ' + lvl
      : (kind ? (/inspect/i.test(kind) ? kind : kind + ' inspection') : 'Inspection');
    return { what: what, desc: bits.join('\n'), price: INS_PRICE[lvl] || '', cat: false, auto: true, ok: true };
  }
  function insPay(doc) {
    var c = (doc && doc.customer) || {};
    payForm({ cust: c.name || '', addr: c.address || c.addr || '', phone: c.phone || '', email: c.email || '',
              items: [insItem(doc || {})],
              ins: { id: (doc && doc.id) || '', number: (doc && doc.number) || '', title: (doc && doc.title) || '' } });
  }

  /* What the inspection screen hands back to the app when he is finished. */
  window.afterInspection = function (what, doc) {
    if (!doc) return;
    if (doc.fresh) insJustSet(doc);
    if (what === 'send') {
      state.sendingDoc = doc;
      estSendSheet(doc);
      return;
    }
    if (what === 'done') {
      if (insPendingFor(doc)) insAskScreen(); else render();
      return;
    }
    if (what === 'toest') {
      estFresh();
      estDraft = {
        id: '',
        customer: doc.customer || {},
        found: doc.found || '',
        options: [{ title: '', detail: '', price: '' }]
      };
      estimateForm(estDraft);
    }
    if (what === 'toinv') {
      if (state.insJust && state.insJust.doc && state.insJust.doc.id === doc.id) insAnswered();
      insPay(doc);
    }
  };

  /* ---------- every total follows what he types ----------
     The option totals and the grand total used to wait for a save. A price
     changed and the old figure stayed on the screen, which is how a man ends
     up quoting the wrong number out loud. */
  function estTotalsLive() {
    try {
      estDraft = estNormalise(estRead());
      var tax = lnum(estDraft.tax);
      [].forEach.call(document.querySelectorAll('[data-ot]'), function (b) {
        var o = estDraft.options[Number(b.getAttribute('data-ot'))];
        if (o) b.textContent = estMoney(legacyOptTotal(o, tax));
      });
      var et = document.getElementById('e_total');
      if (et) et.textContent = estMoney(estTotalOf(estDraft));
    } catch (e) {}
  }

  /* ---------- when the screen may refresh itself ----------
     Coming back from the camera, a call or the Square app used to repaint
     the tab he was on, and whatever he was in the middle of - an inspection,
     an estimate, a payment - was gone from the screen. A list may refresh
     itself. Anything he opened and is working in is left exactly as it is. */
  var ROOT_TITLES = { 'Today': 1, 'My day': 1, 'Tomorrow': 1, 'My phone': 1, 'My Work': 1, 'Calls': 1,
                      'Jobs': 1, 'Customers': 1, 'Weekly report': 1, 'More': 1 };
  function calm() {
    if (document.querySelector('.sheet')) return false;
    if (view.querySelector('[data-ins]')) return false;
    if (state.tab === 'inbox' && (PH.thread || PH.card)) return VIEW.name === 'thread' || VIEW.name === 'contact';
    return VIEW.name === 'tab' && !!ROOT_TITLES[titleEl.textContent];
  }

  /* ---------- the keyboard ----------
     In a conversation the box sits at the bottom of the screen with the
     messages above it, and when the keyboard comes up the whole thing rides
     up with it, the way the phone's own messages do. The tab bar steps out
     of the way while he types, so it never sits on top of the keyboard. */
  var COARSE = false;
  try { COARSE = window.matchMedia('(pointer: coarse)').matches; } catch (e) {}
  function kbField(el) {
    if (!el || !el.tagName) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName !== 'INPUT') return false;
    return !/^(checkbox|radio|button|submit|file|range|color|date|time|datetime-local|month|week)$/i.test(el.type || 'text');
  }
  function threadFit() {
    var b = document.body, vv = window.visualViewport, root = document.documentElement.style;
    var on = !!view.querySelector('.composer2');
    b.classList.toggle('in-thread', on);
    b.classList.toggle('kb', COARSE && kbField(document.activeElement));
    /* where the browser does not shrink the page for the keyboard, this is how tall the keyboard is */
    var inset = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    root.setProperty('--vvh', window.innerHeight + 'px');
    root.setProperty('--kb', (inset > 80 ? Math.round(inset) : 0) + 'px');
  }
  function kbTick() {
    threadFit();
    var a = document.activeElement;
    if (a && a.id === 'm_body' && document.body.classList.contains('in-thread')) {
      window.scrollTo(0, document.body.scrollHeight);
    }
  }
  document.addEventListener('focusin', function () { setTimeout(kbTick, 60); setTimeout(kbTick, 380); });
  document.addEventListener('focusout', function () { setTimeout(threadFit, 140); });
  window.addEventListener('resize', kbTick);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', kbTick);
    window.visualViewport.addEventListener('scroll', threadFit);
  }
  /* Pressing send must not put the keyboard away: the box keeps the cursor,
     the way it does in any messaging app. */
  ['pointerdown', 'mousedown'].forEach(function (evn) {
    document.addEventListener(evn, function (ev) {
      var b = ev.target && ev.target.closest && ev.target.closest('.cbtn.send');
      if (b && document.activeElement && document.activeElement.id === 'm_body') ev.preventDefault();
    });
  });

  /* ---------- jobs that are won but not paid ----------
     A signed estimate is a job won. It sits with the open jobs until money
     is taken on it, and from there it is one tap to take it. A payment link
     that has gone out and not come back yet waits there too. */
  /* The rule starts on the day it went in. Estimates signed before that came
     across from the old app, and many of those jobs were finished and paid
     long ago without the paper ever being marked - they are not put on
     anybody's open list until each one has been checked. */
  var OPEN_FROM = '2026-12-03T06:00:00';
  function openDocs(rows) {
    return (rows || []).filter(function (d) {
      return d.kind === 'estimate' && d.signed_at && String(d.signed_at).slice(0, 19) >= OPEN_FROM &&
             !/^(booked|closed|lost|dead|cancelled|signed-elsewhere)$/.test(String(d.status || ''));
    });
  }
  /* The same list for his day screen. My Work keeps its own copy fresh; when it has none this reads the papers
     once and keeps them a few seconds, so a screen drawn twice does not ask twice. Anything that changes a
     paper on this phone, or a word from the office that something happened, throws the copy away. */
  var SIGNED = { rows: null, at: 0, who: '' };
  /* whose papers a copy is: one man's papers never show up under another man's name */
  function signedWho() { return String(window.AS_PERSON || ''); }
  function signedKept() {
    return SIGNED.rows && SIGNED.who === signedWho() && Date.now() - SIGNED.at < 20000 ? SIGNED.rows : null;
  }
  function signedMine() {
    if (WORK.rows) return Promise.resolve(openDocs(WORK.rows));
    var kept = signedKept(), who = signedWho();
    if (kept) return Promise.resolve(openDocs(kept));
    return API.work().then(function (rows) {
      if (signedWho() !== who) return [];           /* he stepped into somebody else's side while it was on its way */
      SIGNED.rows = rows || []; SIGNED.at = Date.now(); SIGNED.who = who;
      return openDocs(SIGNED.rows);
    }).catch(function () { return []; });
  }
  function signedCard(won) {
    var one = won.length === 1, d = won[0];
    var names = won.slice(0, 3).map(function (x) { return x.customer || x.number || 'A customer'; }).join(', ') +
                (won.length > 3 ? ' and ' + (won.length - 3) + ' more' : '');
    return '<div class="card tap sg-go" data-act="go-signed"><div class="row"><div class="grow">' +
      '<div class="t">' + (one ? esc(d.customer || 'A customer') + ' signed' : won.length + ' customers signed') + '</div>' +
      '<div class="s">' + (one
        ? esc([d.number, Number(d.total) > 0 ? estMoney(d.total) : '', 'signed ' + workDate(d.signed_at)].filter(Boolean).join(' \u00b7 ')) +
          '. Nothing is paid on it yet. Tap to take the deposit.'
        : esc(names) + '. Nothing is paid on them yet. Tap to see them.') + '</div></div>' +
      '<span class="pill ok">signed</span></div></div>';
  }
  function openDocRow(d) {
    return '<div class="card wrow" data-doc="' + esc(d.id) + '">' +
      '<div class="row"><div class="grow">' +
        '<div class="t ellipsis">' + esc(d.customer || d.number || 'Estimate') + '</div>' +
        '<div class="s ellipsis">' + esc(d.address || '') + '</div>' +
        '<div class="tl-meta">Signed ' + esc(workDate(d.signed_at)) +
          (d.number ? ' · ' + esc(d.number) : '') + (d.by ? ' · ' + esc(d.by) : '') + '</div>' +
      '</div><div class="estright">' +
        (Number(d.total) > 0 ? '<div class="estsum">' + estMoney(d.total) + '</div>' : '') +
        '<span class="pill ok">signed</span></div></div>' +
      '<div class="s" style="margin-top:8px">Nothing is paid on it yet.</div>' +
      (WORK.ask === d.id
        ? '<div class="wfoot wrap2" id="w_ask"><span class="s">Cancelled for good? It leaves Open jobs.</span>' +
            '<button class="lnk danger" data-act="doc-cancel-yes" data-id="' + esc(d.id) + '">Yes, it is cancelled</button>' +
            '<button class="lnk" data-act="doc-cancel-no">No</button></div></div>'
        : '<div class="wfoot wrap2">' + workFile(d) +
            '<button class="lnk" data-act="dep-doc" data-id="' + esc(d.id) + '">Take payment</button>' +
            '<button class="lnk danger" data-act="doc-cancel" data-id="' + esc(d.id) + '">The job was cancelled</button></div></div>');
  }
  function linkRow(p) {
    var m = p.meta || {};
    return '<div class="card wrow"><div class="row"><div class="grow">' +
      '<div class="t ellipsis">' + esc(m.cust || '(no name)') + '</div>' +
      '<div class="s ellipsis">' + esc(m.addr || '') + '</div>' +
      '<div class="tl-meta">Payment link sent ' + esc(workDate(p.created_at)) +
        (isOffice() && WORK.names[p.person_id] ? ' · ' + esc(WORK.names[p.person_id]) : '') + '</div></div>' +
      '<div class="estright"><div class="estsum">' + estMoney(p.amount) + '</div><span class="pill warn">waiting</span></div></div>' +
      '<div class="wfoot"><button class="lnk" data-act="chg-pend" data-id="' + esc(p.link_id) + '">Open it</button></div></div>';
  }

  /* An inspection that is on file can be priced or billed from where it
     sits - the customer and what was found go across with it. */
  function insPack(d) {
    var pl = d.payload || {}, c = pl.customer || {};
    var items = pl.items || (Array.isArray(pl.components) ? oldItems(pl) : []);
    return { id: d.id || '', number: d.number || '', title: pl.title || pl.modeName || '', level: pl.level || null,
             customer: { name: c.name || '', address: c.address || c.addr || '', phone: c.phone || '', email: c.email || '' },
             found: items.filter(function (i) { return i.verdict === 'defect'; })
               .map(function (i) { return '• ' + (i.label || i.key) + (i.note ? ' - ' + i.note : ''); }).join('\n') };
  }

  /* ---------- the app remembers where he was ----------
     A man puts the phone in his pocket, takes a call, comes back. The browser
     may have thrown the page away while it was backgrounded. Nothing he was in
     the middle of is allowed to disappear with it, so every screen writes down
     where it is and what is half-typed, and the app opens there again. */

  var KEEP = 'aio2.where';
  var VIEW = { name: 'tab', arg: null };
  var keepOn = false;
  var BACK = [], backing = false;

  function snap() {
    return { tab: state.tab, view: VIEW, job: state.onJob || null, ph: PH.tab, who: PH.who,
             inv: INV, est: estDraft, work: { q: WORK.q, filter: WORK.filter },
             chg: CHG ? JSON.parse(JSON.stringify(CHG)) : null };
  }

  /* Every screen says where it is. Anything he opened on top of something
     else can be stepped out of again, from the arrow in the corner. */
  function mark(name, arg) {
    var next = { name: name, arg: arg == null ? null : arg };
    if (VIEW && VIEW.name === 'charge' && next.name !== 'charge') chgLetGo();
    if (!backing && VIEW && (VIEW.name !== next.name || VIEW.arg !== next.arg)) {
      BACK.push(snap());
      if (BACK.length > 30) BACK.shift();
    }
    if (VIEW && VIEW.name === 'charge' && next.name !== 'charge') chgDraftKeep();
    VIEW = next;
    paintBack();
  }

  function paintBack() {
    var b = document.getElementById('back');
    if (!b) return;
    var on = BACK.length > 0;
    b.hidden = !on;
    if (whoEl) whoEl.style.display = on ? 'none' : '';
  }

  function goBack() {
    if (!backing && insLeaving()) { insAskScreen(); return; }
    var s = BACK.pop();
    if (!s) { state.tab = 'today'; VIEW = { name: 'tab', arg: null }; paintBack(); render(); return; }
    backing = true;
    try {
      if (!reopen(s)) {
        state.tab = s.tab || 'today';
        VIEW = s.view || { name: 'tab', arg: null };
        render();
      }
    } finally { backing = false; }
    paintBack();
  }

  function keepSave() {
    if (!keepOn) return;
    try {
      localStorage.setItem(KEEP, JSON.stringify({
        at: Date.now(),
        tab: state.tab,
        view: VIEW,
        job: state.onJob || null,
        ph: PH.tab,
        who: PH.who,
        inv: INV,
        est: estDraft,
        chg: CHG,
        insq: state.insJust || null,
        ins: !!view.querySelector('[data-ins="next"],[data-ins="v"],[data-ins="save"]'),
        work: { q: WORK.q, filter: WORK.filter }
      }));
    } catch (e) {}
  }

  function keepLoad() {
    try {
      var raw = localStorage.getItem(KEEP);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.at || Date.now() - s.at > 12 * 3600 * 1000) return null;
      return s;
    } catch (e) { return null; }
  }

  /* Read whatever is on screen back into the model before the page can die. */
  function keepCatch() {
    try {
      if (document.getElementById('iv_name') && INV) invRead();
      if (document.getElementById('e_name')) estDraft = estRead();
      if (CHG && VIEW.name === 'charge') chgRead();
    } catch (e) {}
    keepSave();
  }

  function reopen(s) {
    var v = s.view || {};
    if (s.inv) INV = s.inv;
    if (s.est) estDraft = s.est;
    if (s.job) state.onJob = s.job;
    if (s.work) { WORK.q = s.work.q || ''; WORK.filter = s.work.filter || 'all'; }
    if (s.insq) state.insJust = s.insq;
    state.tab = s.tab || 'today';
    if (s.ph) PH.tab = s.ph;
    PH.thread = null; PH.card = null; PH.compose = false;
    try {
      if (v.name === 'charge' && s.chg) {
        CHG = s.chg; CHG.busy = false; CHG.rcptBusy = false; CHG.phBusy = 0;
        chgDayJobs();
        if (CHG.rcpt) CHG.rcpt.sending = false;
        /* the page died between the money and the writing down: write it down now */
        if (CHG.step === 'done' && CHG.paid && !CHG.saved) chgSave(); else CHG.saving = false;
        chgShow();
        if (CHG.step === 'wait') chgPoll();
        if (CHG.step === 'done') chgRcptAuto();
        return true;
      }
      if (v.name === 'thread' && v.arg) { state.tab = 'inbox'; threadScreen(v.arg, s.who || ''); return true; }
      if (v.name === 'contact' && v.arg) { state.tab = 'inbox'; contactScreen(v.arg); return true; }
      if (v.name === 'compose') { state.tab = 'inbox'; composeScreen(); return true; }
      if (v.name === 'job' && state.onJob && state.onJob.id) {
        SAYS[String(state.onJob.id)] = state.onJob;
        jobOpen(state.onJob.id); return true;
      }
      if (v.name === 'insask' && state.insJust) { insAskScreen(); return true; }
      if (v.name === 'inv' && INV) { invScreen(); return true; }
      if (v.name === 'estform' && estDraft) { estimateForm(estDraft); return true; }
      if (v.name === 'newwork') { newWork(); return true; }
      if (v.name === 'doc' && v.arg) { estOpen(v.arg); return true; }
      if (v.name === 'openjob' && v.arg) { state.tab = 'estimates'; openJobScreen(v.arg); return true; }
      if (v.name === 'book') { bookForm(); return true; }
      if (v.name === 'wa') { state.tab = 'more'; waScreen(); return true; }
      if (v.name === 'wagroups') { state.tab = 'more'; waGroupsScreen(); return true; }
    } catch (e) {}
    return false;
  }

  /* a photo chosen for a closing: from the camera or out of the gallery */
  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t && t.getAttribute && t.getAttribute('data-ph') && CHG && VIEW.name === 'charge') chgPhotoPick(t);
  });

  /* The moment the phone backgrounds the page, write everything down. This is
     the last chance - the browser may never run our code again. */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && CHG && CHG.tapRef && !CHG.tapLeft) CHG.tapLeft = true;
    if (!document.hidden) skinPoll();
    if (document.hidden) keepCatch();
    else if (CHG && CHG.tapRef && CHG.step === 'review' && VIEW.name === 'charge' && !CHG.tapAsk && !CHG.busy) chgShow();
  });
  window.addEventListener('pagehide', keepCatch);
  window.addEventListener('blur', keepCatch);

  function boot() {
    try {
      var th = localStorage.getItem('aio2.theme');
      if (th) document.documentElement.setAttribute('data-theme', th);
    } catch (e) {}
    skinBoot();
    titleEl.textContent = (window.CONFIG && window.CONFIG.name) || 'AIO Pro';
    if (!API.hasKey()) { pairScreen(); return; }
    API.me().then(function (m) {
      state.me = m;
      skinFromMe(m);
      whoEl.textContent = (m && m.name) || '';
      var where = keepLoad();
      keepOn = true;
      /* back from the Square app with a card tapped */
      if (/[?&]nosquare=1(&|$)/.test(location.search || '')) {
        try { history.replaceState(null, '', location.pathname); } catch (e) {}
        tapOff(true);
        if (where && where.chg && where.chg.tapRef) { where.chg.tapLeft = false; where.chg.tapAt = 0; where.chg.tapAsk = false; }
      }
      var tapBack = sqReadReturn(location.search);
      if (tapBack) {
        try { history.replaceState(null, '', location.pathname); } catch (e) {}
        if (where && where.chg && where.chg.tapRef) {
          CHG = where.chg; state.tab = where.tab || 'estimates';
          chgTapBack(tapBack);
          tabsPaint();
          return;
        }
      }
      /* the phone threw the page away while the camera was open: straight back into the inspection */
      if (where && where.ins && window.Inspect && Inspect.goOn && Inspect.goOn()) {
        titleEl.textContent = 'Inspection';
        tabsPaint();
        return;
      }
      if (where && reopen(where)) tabsPaint(); else render();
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
    if (!document.hidden && API.hasKey() && state.tab !== 'people' && calm()) render();
  });


  /* ---------- it keeps itself up to date ----------
     He should never have to refresh. Every few seconds the app asks the
     office for one number - the stamp of the last thing that happened
     anywhere in the business. If it moved, the screen he is on reloads
     itself. It never does that while he is typing, and never over a form
     he has started filling in. */

  var PULSE = { last: null, busy: false };

  function typing() {
    var a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    var f = view.querySelectorAll('input, textarea');
    for (var i = 0; i < f.length; i++) {
      if (f[i].type !== 'checkbox' && f[i].type !== 'radio' && String(f[i].value || '').trim()) return true;
    }
    return false;
  }

  function livePoll() {
    if (document.hidden || PULSE.busy || !API.hasKey()) return;
    if (document.getElementById('sqsheet') || document.getElementById('saysheet')) return;
    PULSE.busy = true;
    API.pulse().then(function (p) {
      PULSE.busy = false;
      p = String(p || '');
      if (!PULSE.last) { PULSE.last = p; return; }
      if (p === PULSE.last) { workStale(); return; }
      PULSE.last = p; SIGNED.rows = null;
      if (typing()) return;          /* his hands are on it - leave it alone */
      if (VIEW.name === 'wa') { waScreen(true); return; }
      if (VIEW.name === 'wagroups') return;
      if (!calm()) return;           /* he is in the middle of something */
      render();
    }).catch(function () { PULSE.busy = false; });
  }

  setInterval(livePoll, 15 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) livePoll(); });
  window.addEventListener('online', livePoll);


  /* ---------- the live wire ----------
     The office pushes a single word down a socket the moment anything
     happens - a job booked, a closing filed, a message in. The app hears it
     and checks the stamp straight away, so the screen moves within a second
     instead of waiting for the next look. If the socket drops, the fifteen
     second check above still carries it. */

  function liveWire() {
    var cfg = window.CONFIG, ws = null, hb = null, tries = 0;
    var mark = window.AIO_LIVE = { connected: false, pushes: 0 };

    function retry() { tries++; setTimeout(open, Math.min(30000, 2000 * tries)); }

    function open() {
      if (!window.WebSocket || !cfg || !cfg.url) return;
      try {
        ws = new WebSocket(cfg.url.replace(/^http/, 'ws') +
          '/realtime/v1/websocket?apikey=' + encodeURIComponent(cfg.key) + '&vsn=1.0.0');
      } catch (e) { return retry(); }

      ws.onopen = function () {
        tries = 0;
        mark.connected = true;
        try {
          ws.send(JSON.stringify({ topic: 'realtime:aio', event: 'phx_join',
            payload: { config: { broadcast: { self: false }, private: false } }, ref: '1' }));
        } catch (e) {}
        hb = setInterval(function () {
          try { ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(Date.now()) })); }
          catch (e) {}
        }, 25000);
      };

      ws.onmessage = function (m) {
        var d = null;
        try { d = JSON.parse(m.data); } catch (e) { return; }
        if (!d || d.event !== 'broadcast') return;
        mark.pushes++;
        /* a card for the WhatsApp screen does not move the day's stamp, so it is redrawn here */
        var wk = d.payload && d.payload.payload && String(d.payload.payload.kind || '');
        if (wk && wk.indexOf('wa.') === 0 && VIEW.name === 'wa' && !typing() && !document.hidden) { waScreen(true); return; }
        livePoll();
      };

      ws.onclose = function () { mark.connected = false; clearInterval(hb); retry(); };
      ws.onerror = function () { try { ws.close(); } catch (e) {} };
    }

    open();
  }

  liveWire();

  boot();
})();
