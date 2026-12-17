/* The only place that talks to the backend. Every screen goes through here, so
   there is one answer to "where did this number come from". */
(function (global) {
  'use strict';

  var KEY_STORE = 'aio2.key';

  function deviceKey() {
    try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; }
  }
  function setDeviceKey(k) {
    try { localStorage.setItem(KEY_STORE, k || ''); } catch (e) {}
  }
  function hasKey() { return deviceKey().length >= 16; }

  function rpc(fn, args) {
    var cfg = global.CONFIG;
    return fetch(cfg.url + '/rest/v1/rpc/v2_' + fn, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': cfg.key,
        'Authorization': 'Bearer ' + cfg.key
      },
      body: JSON.stringify(args || {})
    }).then(function (r) {
      return r.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : null; } catch (e) { data = t; }
        if (!r.ok) {
          var msg = (data && (data.message || data.hint)) || ('the server said ' + r.status);
          /* A bad key is the one error worth naming plainly: it means this
             phone was never paired, or its pairing was revoked. */
          if (/bad key|no key/i.test(String(msg))) {
            var err = new Error('This phone is not set up yet.');
            err.needsPairing = true;
            throw err;
          }
          throw new Error(msg);
        }
        return data;
      });
    });
  }

  /* When the owner is standing in a technician's shoes, every read goes
     through that man instead. The screens never have to know. */
  function asPerson() { return global.AS_PERSON || null; }
  function viewAs(what, from, to) {
    return rpc('view_as', { p_key: deviceKey(), p_person: asPerson(), p_what: what,
                            p_from: from || null, p_to: to || null });
  }

  /* Put the right prefix on a paper's number the moment it arrives, so no
     screen ever shows an inspection or a receipt as EST-. */
  function fixNo(d, kind) {
    if (d && typeof d === 'object' && d.number && global.docNo) {
      d.number = global.docNo(kind || d.kind, d.number);
    }
    return d;
  }
  function fixRows(rows) {
    if (Array.isArray(rows)) rows.forEach(function (d) { fixNo(d); });
    return rows;
  }

  var API = {
    deviceKey: deviceKey,
    asPerson: asPerson,
    setDeviceKey: setDeviceKey,
    hasKey: hasKey,
    rpc: rpc,

    me: function () { return rpc('me', { p_key: deviceKey() }); },
    /* This phone's own key, for the one call that does not go through rpc(): the
       mailer, which lives outside Supabase. */
    key: deviceKey,

    closings: function (from, to) {
      return rpc('closings_for', { p_key: deviceKey(), p_from: from || null, p_to: to || null });
    },

    jobs: function (from, to) {
      if (asPerson()) return viewAs('day', from, to);
      return rpc('jobs_for', { p_key: deviceKey(), p_from: from || null, p_to: to || null });
    },

    saveClosing: function (payload) {
      return rpc('closing_put', { p_key: deviceKey(), p_payload: payload });
    },

    payLines: function (person, from, to) {
      return rpc('pay_lines', { p_key: deviceKey(), p_person: person || asPerson() || null, p_from: from, p_to: to });
    },

    paySummary: function (person, from, to) {
      return rpc('pay_summary', { p_key: deviceKey(), p_person: person || null, p_from: from, p_to: to });
    },

    saveJob: function (payload) { return rpc('job_put', { p_key: deviceKey(), p_payload: payload }); },

    threads: function () {
      if (asPerson()) return viewAs('threads');
      return rpc('threads', { p_key: deviceKey() });
    },
    thread: function (phone) { return rpc('thread', { p_key: deviceKey(), p_phone: phone }); },
    sendMsg: function (to, body) { return rpc('msg_out', { p_key: deviceKey(), p_to: to, p_body: body }); },

    brand: function () { return rpc('brand_get', { p_key: deviceKey() }); },
    saveBrand: function (b) { return rpc('brand_put', { p_key: deviceKey(), p_b: b }); },
    /* photos of a job, before and after, kept on its closing */
    closingPhotoPut: function (id, kind, data) { return rpc('closing_photo_put', { p_key: deviceKey(), p_closing: id, p_kind: kind, p_data: data }); },
    closingPhotoDel: function (id) { return rpc('closing_photo_del', { p_key: deviceKey(), p_id: id }); },
    closingPhotos: function (id) { return rpc('closing_photos', { p_key: deviceKey(), p_closing: id }); },
    /* an open job's papers: what was signed, by whom and when, the receipt of the deposit, the work, the phone */
    closingPapers: function (id) { return rpc('closing_papers_for', { p_key: deviceKey(), p_closing: id }); },
    closingPhotoCounts: function (ids) { return rpc('closing_photo_counts', { p_key: deviceKey(), p_ids: ids || [] }); },
    /* the look the owner chose for every phone of the business */
    saveSkin: function (k) { return rpc('theme_put', { p_key: deviceKey(), p_skin: k }); },

    crewAdmin: function () { return rpc('crew_admin', { p_key: deviceKey() }); },
    issueKey: function (person, label) { return rpc('key_issue', { p_key: deviceKey(), p_person: person, p_label: label || null }); },
    revokeKey: function (id) { return rpc('key_revoke', { p_key: deviceKey(), p_id: id }); },
    savePerson: function (p) { return rpc('person_put', { p_key: deviceKey(), p_p: p }); },
    viewAs: function (person, what, from, to) {
      return rpc('view_as', { p_key: deviceKey(), p_person: person, p_what: what, p_from: from || null, p_to: to || null });
    },

    moveJob: function (id, m) { return rpc('job_move', { p_key: deviceKey(), p_job: id, p_m: m }); },
    /* a job leaves the board: the customer cancelled, or he has to be called back for a new day */
    jobOff: function (id, kind, note) { return rpc('job_off_put', { p_key: deviceKey(), p_job: id, p_kind: kind, p_note: note || null }); },
    jobBack: function (id) { return rpc('job_back', { p_key: deviceKey(), p_job: id }); },
    jobsOff: function () { return asPerson() ? Promise.resolve(null) : rpc('jobs_off', { p_key: deviceKey() }); },
    crew: function () { return rpc('crew_list', { p_key: deviceKey() }); },

    chases: function () {
      if (asPerson()) return viewAs('chase');
      return rpc('followups_for', { p_key: deviceKey() });
    },
    chaseState: function (id, st, due) {
      return rpc('followup_state', { p_key: deviceKey(), p_id: id, p_state: st, p_due: due || null });
    },
    docState: function (id, st) { return rpc('doc_state', { p_key: deviceKey(), p_id: id, p_status: st }); },

    docs: function (q) {
      if (asPerson()) return viewAs('docs').then(function (rows) {
        fixRows(rows);
        if (!q) return rows;
        var n = String(q).toLowerCase();
        return (rows || []).filter(function (d) {
          return [d.customer, d.address, d.number].join(' ').toLowerCase().indexOf(n) >= 0;
        });
      });
      return rpc('docs_for', { p_key: deviceKey(), p_q: q || null }).then(fixRows);
    },
    work: function (q) {
      if (asPerson()) return viewAs('docs').then(fixRows);
      return rpc('work', { p_key: deviceKey(), p_q: q || null, p_limit: 600 }).then(fixRows);
    },
    catalog: function (q) {
      return rpc('catalog', { p_key: deviceKey(), p_q: q || null, p_limit: 300 });
    },
    /* The writing help. The key lives on the server, never in his phone. */
    ai: function (task, text, extra) {
      var cfg = global.CONFIG;
      var body = { key: deviceKey(), task: task, text: text || '' };
      Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
      return fetch(cfg.url + '/functions/v1/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.key,
                   Authorization: 'Bearer ' + cfg.key },
        body: JSON.stringify(body)
      }).then(function (r) {
        return r.json().then(function (d) {
          if (!r.ok || (d && d.error)) throw new Error((d && d.error) || ('server said ' + r.status));
          return d;
        });
      });
    },
    catalogPut: function (name, descr, price) {
      return rpc('catalog_put', { p_key: deviceKey(), p_name: name,
                                  p_descr: descr || '', p_price: Number(price) || 0 });
    },
    docPhotos: function (id) { return rpc('doc_photos', { p_key: deviceKey(), p_doc: id }); },
    saveDocPhotos: function (id, photos) {
      return rpc('doc_photos_put', { p_key: deviceKey(), p_doc: id, p_photos: photos || [] });
    },
    doc: function (id) {
      return rpc('doc_get', { p_key: deviceKey(), p_id: id }).then(function (d) { return fixNo(d); });
    },
    saveDoc: function (doc) {
      return rpc('doc_put', { p_key: deviceKey(), p_doc: doc })
        .then(function (r) { return fixNo(r, (r && r.kind) || (doc && doc.kind)); });
    },
    docSent: function (id) { return rpc('doc_sent', { p_key: deviceKey(), p_id: id }); },

    reviewQueue: function () { return rpc('review_queue', { p_key: deviceKey() }); },
    /* the WhatsApp bot: what is waiting for a yes, and the yes itself */
    waQueue: function (status) { return rpc('wa_queue', { p_key: deviceKey(), p_status: status || 'pending' }); },
    waDecide: function (id, ok, body, pick) {
      return rpc('wa_decide', { p_key: deviceKey(), p_id: id, p_ok: !!ok,
                                p_body: body == null ? null : body, p_pick: pick && pick.length ? pick : null });
    },
    waGroups: function () { return rpc('wa_groups', { p_key: deviceKey() }); },
    waGroupPut: function (id, patch) { return rpc('wa_group_put', { p_key: deviceKey(), p_id: id, p_patch: patch }); },
    waStatus: function () { return rpc('wa_status', { p_key: deviceKey() }); },
    waTicketsFor: function (day) { return rpc('wa_tickets_for', { p_key: deviceKey(), p_day: day }); },
    waRelayDecide: function (fp, ok) { return rpc('wa_relay_decide', { p_key: deviceKey(), p_fp: fp, p_ok: !!ok }); },
    waBotPhone: function (phone) { return rpc('wa_bot_phone', { p_key: deviceKey(), p_phone: phone }); },
    waAutoCalls: function (on) { return rpc('wa_auto_calls', { p_key: deviceKey(), p_on: !!on }); },

    jobReviewed: function (id) { return rpc('job_reviewed', { p_key: deviceKey(), p_job: id }); },

    callQueue: function () { return rpc('call_queue', { p_key: deviceKey(), p_limit: 60 }); },

    callHandle: function (id, note) {
      return rpc('call_handle', { p_key: deviceKey(), p_call: id, p_note: note || null });
    },

    /* ---- Square: taking the card on the spot ----------------------------
       The account token never comes near this file. It lives in the office
       database, and the phone only asks for a link to a page the customer
       pays on. */
    /* A single number that changes whenever anything in the business does.
       The app asks for it every few seconds and refreshes itself - no pulling
       down, no refresh button. */
    pulse: function () { return rpc('pulse', { p_key: deviceKey() }); },

    squareStatus: function () { return rpc('square_status', { p_key: deviceKey() }); },
    squareConnect: function (token) {
      return rpc('square_token_set', { p_key: deviceKey(), p_token: token });
    },
    gcalJob: function (id) {
      /* One job, right now: a cancelled job, or one with no day any more,
         leaves the calendar. Nothing waits on it. */
      var cfg = global.CONFIG;
      return fetch(cfg.url + '/functions/v1/gcal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': cfg.key,
                   'Authorization': 'Bearer ' + cfg.key },
        body: JSON.stringify({ op: 'sync', job: id })
      }).catch(function () { /* never let the calendar hold up the app */ });
    },
    gcalSync: function () {
      /* The calendar keeps up with the board. Nothing waits on it - if Google
         is slow or down, the job is already saved and the next save catches up. */
      var cfg = global.CONFIG;
      return fetch(cfg.url + '/functions/v1/gcal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': cfg.key,
                   'Authorization': 'Bearer ' + cfg.key },
        body: JSON.stringify({ op: 'all' })
      }).catch(function () { /* never let the calendar hold up the app */ });
    },

    squareLink: function (amount, what, job, buyer, more) {
      /* The link has to be made by talking to Square, which the database
         cannot do and wait for an answer. The office function does it, with
         the token that never leaves the server. */
      var cfg = global.CONFIG;
      return fetch(cfg.url + '/functions/v1/pay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': cfg.key,
                   'Authorization': 'Bearer ' + cfg.key },
        body: JSON.stringify({ op: 'link', key: deviceKey(), amount: amount,
                               what: what || 'Chimney work', job: job || null,
                               buyer: buyer || null,
                               lines: (more && more.lines) || null,
                               tipping: !!(more && more.tipping),
                               meta: (more && more.meta) || null })
      }).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (d) {
          if (!r.ok || !d || d.error) throw new Error((d && d.error) || 'Square did not answer.');
          return d;
        });
      });
    },
    /* Has a link that went out been paid, and with how much of a tip. */
    squareCheck: function (order, link) { return payCall({ op: 'check', order: order || '', link: link || '' }); },
    squareVoid: function (link) { return payCall({ op: 'void', link: link || '' }); },
    payLinks: function () { return rpc('pay_links_open', { p_key: deviceKey() }); },
    payLinkDone: function (link, paid) {
      return rpc('pay_link_done', { p_key: deviceKey(), p_link: link, p_paid: paid !== false });
    },

    customerSearch: function (q) {
      return rpc('customer_search', { p_key: deviceKey(), p_q: q });
    },

    customerHistory: function (id) {
      return rpc('customer_history', { p_key: deviceKey(), p_customer: id });
    }
  };

  function payCall(body) {
    var cfg = global.CONFIG;
    body.key = deviceKey();
    return fetch(cfg.url + '/functions/v1/pay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': cfg.key, 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (d) {
        if (!r.ok || !d || d.error) throw new Error((d && d.error) || 'Square did not answer.');
        return d;
      });
    });
  }

  global.API = API;
})(window);
