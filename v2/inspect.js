/* The guided inspection: one checkpoint on the screen at a time, a verdict, a
   note in the technician's own words, and a photo. Nothing else competing for
   his attention while he is up a ladder.

   It opens by asking who the customer is and which inspection it is, Level 1
   or Level 2, and then walks only the checkpoints that level has. */
(function (global) {
  'use strict';

  var S = null;   // the run in progress

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* Level 1 is what he can see and reach. Level 2 adds the camera and the
     roof. A checkpoint marked lvl 2 is simply not asked on a Level 1. */
  function flatten(tpl, level) {
    var out = [];
    tpl.stages.forEach(function (st, si) {
      st.items.forEach(function (it) {
        if (tpl.levels && it.lvl && it.lvl > (level || 1)) return;
        out.push({
          stage: (level === 2 && st.name2) ? st.name2 : st.name,
          stageKey: st.key, si: si, item: it,
          help: (level === 2 && it.help2) ? it.help2 : it.help
        });
      });
    });
    return out;
  }

  /* Whoever starts it - from a job, or from nothing - the customer ends up
     in the same four fields. */
  function meta4(m) {
    m = m || {};
    var c = (m.customer && typeof m.customer === 'object') ? m.customer : {};
    return {
      name: String(m.name || c.name || (typeof m.customer === 'string' ? m.customer : '') || ''),
      address: String(m.address || c.address || ''),
      phone: String(m.phone || c.phone || ''),
      email: String(m.email || c.email || '')
    };
  }

  function begin(templateKey, meta) {
    var tpl = global.CHECKLISTS[templateKey];
    if (!tpl) return;
    S = {
      templateKey: templateKey, tpl: tpl, meta: meta4(meta),
      level: null, steps: [], at: 0, answers: {}, photos: {},
      started: false, kept: null
    };
    S.kept = peek();
    paintStart();
  }

  /* A dropped phone, a locked screen, a tab the browser threw away: none of
     those should cost him an inspection he has already walked. */
  function cacheKey() { return 'aio2.inspect2.' + S.templateKey; }
  function save() {
    if (!S.started) return;
    try {
      localStorage.setItem('aio2.inspecting', S.templateKey);
      localStorage.setItem(cacheKey(), JSON.stringify({
        at: S.at, answers: S.answers, photos: S.photos, meta: S.meta,
        level: S.level, started: true, t: Date.now()
      }));
    } catch (e) {}
  }
  /* Is there one he walked part of and never saved? It is offered back to
     him by name, never slipped under the next customer's inspection. */
  function peek() {
    try {
      var raw = localStorage.getItem(cacheKey());
      if (!raw) return null;
      var d = JSON.parse(raw);
      if (!d || !d.started || (Date.now() - (d.t || 0)) > 36e5 * 18) return null;   // stale after ~18h
      var n = 0;
      Object.keys(d.answers || {}).forEach(function (k) { if ((d.answers[k] || {}).v) n++; });
      if (!n && !(d.at > 0)) return null;
      d.answered = n;
      return d;
    } catch (e) { return null; }
  }
  function resume() {
    var d = S.kept;
    if (!d) return;
    S.level = d.level || null;
    S.steps = flatten(S.tpl, S.level);
    S.answers = d.answers || {}; S.photos = d.photos || {};
    /* photos used to be one per checkpoint; they are a list now */
    Object.keys(S.photos).forEach(function (k) {
      if (typeof S.photos[k] === 'string') S.photos[k] = [S.photos[k]];
      if (!S.photos[k]) delete S.photos[k];
    });
    S.meta = meta4(d.meta);
    S.at = Math.min(d.at || 0, S.steps.length);
    S.started = true; S.kept = null;
    paint();
  }
  function clearCache() { try { localStorage.removeItem(cacheKey()); localStorage.removeItem('aio2.inspecting'); } catch (e) {} }
  /* The phone threw the page away - the camera does that on a small phone.
     Go straight back to the checkpoint he was on, with nothing to press. */
  function goOn() {
    var k = null;
    try { k = localStorage.getItem('aio2.inspecting'); } catch (e) {}
    var tpl = k && global.CHECKLISTS[k];
    if (!tpl) return false;
    S = { templateKey: k, tpl: tpl, meta: meta4({}), level: null, steps: [], at: 0, answers: {}, photos: {},
          started: false, kept: null };
    S.kept = peek();
    if (!S.kept) { S = null; return false; }
    resume();
    return true;
  }

  function count(tpl, level) { return flatten(tpl, level).length; }

  /* Before the first checkpoint: who it is for, and which inspection. */
  function paintStart() {
    var host = document.getElementById('view');
    var tpl = S.tpl, k = S.kept;

    if (k) {
      var km = meta4(k.meta);
      host.innerHTML =
        '<div class="hd">' + esc(tpl.name) + '</div>' +
        '<div class="card"><div class="t">You started one and did not finish it</div>' +
          '<div class="s" style="margin-top:6px">' + esc(km.name || 'No name on it') +
            (km.address ? ' &middot; ' + esc(km.address) : '') + '</div>' +
          '<div class="s">' + (k.level ? 'Level ' + k.level + ' &middot; ' : '') +
            k.answered + ' of ' + count(tpl, k.level || null) + ' answered</div></div>' +
        '<div class="actions">' +
          '<button class="btn primary" data-ins="resume">Carry on with it</button>' +
          '<button class="btn" data-ins="fresh">Start a new one</button>' +
          '<button class="btn ghost" data-ins="leave">Leave</button>' +
        '</div>';
      return;
    }

    var m = S.meta;
    var h = '<div class="hd">' + esc(tpl.name) + '</div>' +
      '<div class="card">' +
        '<div class="s">Who it is for. This goes on the report, and it is how the report gets to him.</div>' +
        '<label class="f"><span>Customer</span><input id="in_name" type="text" autocomplete="off" value="' + esc(m.name) + '"></label>' +
        '<label class="f"><span>Address</span><input id="in_addr" type="text" autocomplete="off" value="' + esc(m.address) + '"></label>' +
        '<div class="btns2">' +
          '<label class="f" style="margin:0"><span>Phone</span><input id="in_phone" type="tel" inputmode="tel" autocomplete="off" value="' + esc(m.phone) + '"></label>' +
          '<label class="f" style="margin:0"><span>Email</span><input id="in_email" type="email" inputmode="email" autocapitalize="off" autocorrect="off" autocomplete="off" value="' + esc(m.email) + '"></label>' +
        '</div>' +
        '<div class="ainote bad" id="in_err" hidden></div>' +
      '</div>';

    if (tpl.levels) {
      h += '<div class="hd">Which inspection are you doing</div>';
      [1, 2].forEach(function (lv) {
        h += '<div class="card tap" data-ins="level" data-l="' + lv + '">' +
          '<div class="row"><div class="grow">' +
            '<div class="t">Level ' + lv + '</div>' +
            '<div class="s" style="margin-top:4px">' + esc(tpl['level' + lv] || '') + '</div>' +
            '<div class="s">' + count(tpl, lv) + ' checkpoints</div>' +
          '</div>' + (S.started && S.level === lv ? '<span class="pill ok">Chosen</span>' : '') +
          '</div></div>';
      });
    } else {
      h += '<div style="height:10px"></div>' +
        '<button class="btn primary" data-ins="level" data-l="0">Start &middot; ' + count(tpl, null) + ' checkpoints</button>';
    }
    h += '<button class="btn ghost" data-ins="leave">Leave</button>';
    host.innerHTML = h;
  }

  function grabMeta() {
    function v(id) { var e = document.getElementById(id); return e ? String(e.value || '').trim() : null; }
    var n = v('in_name');
    if (n === null) return;
    S.meta = { name: n, address: v('in_addr') || '', phone: v('in_phone') || '', email: v('in_email') || '' };
  }

  function start(level) {
    grabMeta();
    var err = document.getElementById('in_err');
    function say(t, id) {
      if (err) { err.hidden = false; err.textContent = t; }
      var e = document.getElementById(id); if (e) e.focus();
    }
    if (!S.meta.name) return say('Put the customer\u2019s name in first.', 'in_name');
    if (S.meta.email && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(S.meta.email)) {
      return say('That email address does not look right. Fix it or leave it empty.', 'in_email');
    }
    S.level = S.tpl.levels ? (level === 2 ? 2 : 1) : null;
    S.steps = flatten(S.tpl, S.level);
    S.at = 0; S.started = true;
    save(); paint();
  }

  function spine() {
    var seen = {}, html = '<div class="spine">';
    S.tpl.stages.forEach(function (st, i) {
      if (seen[st.key]) return; seen[st.key] = 1;
      var mine = S.steps.filter(function (s) { return s.si === i; });
      if (!mine.length) return;
      var cur = S.steps[S.at] && S.steps[S.at].si === i;
      var done = mine.every(function (s) { return S.answers[s.item.key]; });
      html += '<div class="seg' + (cur ? ' cur' : '') + (done ? ' done' : '') + '">' +
              '<i></i><span>' + esc(mine[0].stage) + '</span></div>';
    });
    return html + '</div>';
  }

  function paint() {
    var host = document.getElementById('view');
    if (S.at >= S.steps.length) return paintSummary();

    var step = S.steps[S.at], it = step.item;
    var a = S.answers[it.key] || {};
    var shots = S.photos[it.key] || [];

    host.innerHTML =
      '<div class="insp">' + spine() +
      '<div class="ibody">' +
        '<div class="s">' + esc(step.stage) + ' &middot; ' + (S.at + 1) + ' of ' + S.steps.length + '</div>' +
        '<div class="ilabel">' + esc(it.label) + '</div>' +
        (step.help ? '<div class="ihelp">' + esc(step.help) + '</div>' : '') +

        '<div class="verdicts">' +
          vbtn('ok',      'Good',    a.v) +
          vbtn('monitor', 'Watch',   a.v) +
          vbtn('defect',  'Problem', a.v) +
        '</div>' +
        /* Some checkpoints cannot be answered - no access, nothing fitted,
           not this appliance. Marked here, and the report never mentions it. */
        '<button class="btn quiet na' + (a.v === 'na' ? ' on' : '') + '" data-ins="v" data-v="na">' +
          (a.v === 'na' ? 'Left out of the report' : 'No answer') + '</button>' +

        ((it.photo || a.v === 'defect' || a.v === 'monitor') && a.v !== 'na'
          ? photoBlock(shots) : '') +

        '<label class="f"><span>What you saw</span>' +
        '<textarea id="note" placeholder="In your own words">' + esc(a.note || '') + '</textarea></label>' +

        '<div class="btns2" style="margin-top:16px">' +
          '<button class="btn ghost" data-ins="back">' + 'Back' + '</button>' +
          '<button class="btn primary" data-ins="next">' +
            (S.at === S.steps.length - 1 ? 'Finish' : 'Next') + '</button>' +
        '</div>' +
      '</div></div>';

    var cam = document.getElementById('cam');
    if (cam) cam.addEventListener('change', onPhoto);
    var gal = document.getElementById('gal');
    if (gal) gal.addEventListener('change', onPhoto);
  }

  /* As many photos as the checkpoint needs, off the camera or out of the
     gallery - half the time the photo he wants was taken an hour ago. */
  function photoBlock(shots) {
    var h = '<div class="shot">';
    if (shots.length) {
      h += '<div class="shots">';
      shots.forEach(function (p, i) {
        h += '<div class="shot1"><img src="' + p + '" alt="">' +
             '<button class="shotx" data-ins="unphoto" data-i="' + i + '">&times;</button></div>';
      });
      h += '</div>';
    } else {
      h += '<div class="noshot">No photo yet</div>';
    }
    return h +
      '<div class="btns2">' +
        '<label class="btn">Take photo' +
          '<input type="file" accept="image/*" capture="environment" id="cam" hidden></label>' +
        '<label class="btn">From gallery' +
          '<input type="file" accept="image/*" multiple id="gal" hidden></label>' +
      '</div></div>';
  }

  function vbtn(v, label, cur) {
    return '<button class="v v-' + v + (cur === v ? ' on' : '') + '" data-ins="v" data-v="' + v + '">' +
           esc(label) + '</button>';
  }

  /* Full-size photos off a modern phone are several megabytes each. Twenty of
     those would make a report nobody can open and a bill nobody wants. */
  function onPhoto(ev) {
    var files = [].slice.call((ev.target && ev.target.files) || []);
    if (!files.length) return;
    grabNote();                       /* what he had typed stays typed */
    var key = S.steps[S.at].item.key;
    S.photos[key] = S.photos[key] || [];
    var left = files.length;

    files.forEach(function (f) {
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var max = 1100, w = img.width, h = img.height;
        if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
        else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        S.photos[key].push(c.toDataURL('image/jpeg', 0.68));
        if (!--left) { save(); paint(); }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        if (!--left) { save(); paint(); }
      };
      img.src = url;
    });
    ev.target.value = '';
  }

  function grabNote() {
    var n = document.getElementById('note');
    if (!n) return;
    var it = S.steps[S.at].item;
    S.answers[it.key] = S.answers[it.key] || {};
    S.answers[it.key].note = n.value;
  }

  function paintSummary() {
    var host = document.getElementById('view');
    var bad = [], watch = [], ok = [];
    S.steps.forEach(function (s) {
      var a = S.answers[s.item.key] || {};
      var row = { s: s, a: a };
      if (a.v === 'defect') bad.push(row);
      else if (a.v === 'monitor') watch.push(row);
      else if (a.v === 'ok') ok.push(row);
    });
    var left = S.steps.filter(function (s) { return (S.answers[s.item.key] || {}).v === 'na'; }).length;
    var missing = S.steps.length - (bad.length + watch.length + ok.length) - left;

    function block(title, rows, cls) {
      if (!rows.length) return '';
      var h = '<div class="hd">' + title + ' (' + rows.length + ')</div>';
      rows.forEach(function (r) {
        h += '<div class="card"><div class="row"><div class="grow">' +
             '<div class="t">' + esc(r.s.item.label) + '</div>' +
             '<div class="s">' + esc(r.s.stage) + '</div>' +
             (r.a.note ? '<div class="s" style="margin-top:6px">' + esc(r.a.note) + '</div>' : '') +
             '</div><span class="pill ' + cls + '">' + title.split(' ')[0] + '</span></div>' +
             ((S.photos[r.s.item.key] || [])[0] ? '<img class="thumb" src="' + S.photos[r.s.item.key][0] + '">' : '') +
             '</div>';
      });
      return h;
    }

    host.innerHTML =
      '<div class="hd">' + esc(S.tpl.name) + (S.level ? ' &middot; Level ' + S.level : '') + '</div>' +
      '<div class="card"><div class="t">' + esc(S.meta.name || '') + '</div>' +
        '<div class="s">' + esc([S.meta.address, S.meta.phone, S.meta.email].filter(Boolean).join(' \u00b7 ')) + '</div></div>' +
      '<div class="card"><div class="sum">' +
        '<div><span>Problems</span><span class="money">' + bad.length + '</span></div>' +
        '<div><span>To watch</span><span class="money">' + watch.length + '</span></div>' +
        '<div><span>Good</span><span class="money">' + ok.length + '</span></div>' +
        (missing ? '<div><span>Not answered</span><span class="money">' + missing + '</span></div>' : '') +
        (left ? '<div><span>Left out of the report</span><span class="money">' + left + '</span></div>' : '') +
      '</div></div>' +
      block('Problems', bad, 'bad') +
      block('Watch', watch, 'warn') +
      block('Good', ok, 'ok') +
      '<div style="height:10px"></div>' +
      '<button class="btn primary" data-ins="save">Save this inspection</button>' +
      '<button class="btn ghost" data-ins="reopen">Go back and change something</button>';
  }

  function saveAll() {
    var btn = document.querySelector('[data-ins="save"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving\u2026'; }

    var items = S.steps.filter(function (s) {
      return (S.answers[s.item.key] || {}).v !== 'na';
    }).map(function (s) {
      var a = S.answers[s.item.key] || {};
      return { key: s.item.key, label: s.item.label, stage: s.stage,
               verdict: a.v || null, note: a.note || '' };
    });
    var photos = [], live = {};
    items.forEach(function (i) { live[i.key] = 1; });
    Object.keys(S.photos).forEach(function (k) {
      if (!live[k]) return;
      (S.photos[k] || []).forEach(function (data) {
        photos.push({ item: k, idx: photos.length, data: data });
      });
    });

    API.rpc('inspection_put', {
      p_key: API.deviceKey(),
      p_payload: {
        title: S.tpl.name + (S.level ? ' \u00b7 Level ' + S.level : ''),
        template: S.templateKey,
        level: S.level || null,
        status: 'done',
        when: new Date().toISOString(),
        items: items,
        customer: { name: S.meta.name || '', address: S.meta.address || '',
                    phone: S.meta.phone || '', email: S.meta.email || '' }
      },
      p_photos: photos
    }).then(function (r) {
      /* What he does next is nearly always one of two things: hand it to the
         customer, or price the work it found. Both are one tap from here. */
      var problems = S.steps.filter(function (s) {
        return (S.answers[s.item.key] || {}).v === 'defect';
      }).map(function (s) {
        var a = S.answers[s.item.key] || {};
        return '\u2022 ' + s.item.label + (a.note ? ' - ' + a.note : '');
      }).join('\n');

      global.LAST_INSPECTION = {
        id: (r && r.id) || '',
        share_id: (r && r.share_id) || '',
        number: (global.docNo ? global.docNo('inspection', r && r.number) : (r && r.number)) || '',
        kind: 'inspection',
        fresh: true,           /* finished a moment ago: the app asks once whether the visit was charged for */
        title: S.tpl.name + (S.level ? ' \u00b7 Level ' + S.level : ''),
        level: S.level || null,
        customer: { name: S.meta.name || '', address: S.meta.address || '',
                    phone: S.meta.phone || '', email: S.meta.email || '' },
        found: problems
      };

      clearCache();
      S = null;
      document.getElementById('view').innerHTML =
        '<div class="card good-note"><b>Inspection saved.</b>' +
          '<div class="s">It is on file under My Work.</div></div>' +
        '<div class="actions">' +
          '<button class="btn primary" data-ins="send">Send it to the customer</button>' +
          '<button class="btn" data-ins="toest">Write an estimate for him</button>' +
          '<button class="btn ghost" data-ins="done">Done</button>' +
        '</div>';
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Save this inspection'; }
      alert(e.message);
    });
  }

  function picker() {
    var html = '<div class="hd">What are you inspecting</div>';
    Object.keys(global.CHECKLISTS).forEach(function (k) {
      var t = global.CHECKLISTS[k];
      html += '<div class="card tap" data-ins="pick" data-k="' + k + '">' +
        '<div class="t">' + esc(t.name) + '</div>' +
        '<div class="s">' + (t.levels
          ? 'Level 1 &middot; ' + count(t, 1) + ' checkpoints &nbsp; Level 2 &middot; ' + count(t, 2)
          : count(t, null) + ' checkpoints &middot; ' + t.stages.length + ' stages') + '</div>' +
        '</div>';
    });
    document.getElementById('view').innerHTML = html;
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-ins]');
    if (!t) return;
    var a = t.getAttribute('data-ins');
    if (a === 'pick') { begin(t.getAttribute('data-k'), global.INSPECT_META || {}); return; }
    if (a === 'send' || a === 'toest' || a === 'toinv' || a === 'done') {
      if (global.afterInspection) global.afterInspection(a, global.LAST_INSPECTION || {});
      return;
    }
    if (!S) return;
    if (a === 'leave') {
      S = null;
      try { localStorage.removeItem('aio2.inspecting'); } catch (e) {}
      if (global.renderApp) global.renderApp();
      return;
    }
    if (a === 'resume') { resume(); return; }
    if (a === 'fresh') { clearCache(); S.kept = null; paintStart(); return; }
    if (a === 'level') { start(Number(t.getAttribute('data-l')) || 0); return; }
    if (a === 'unphoto') {
      var pk = S.steps[S.at].item.key;
      (S.photos[pk] || []).splice(Number(t.getAttribute('data-i')), 1);
      if (S.photos[pk] && !S.photos[pk].length) delete S.photos[pk];
      save(); paint(); return;
    }
    if (a === 'v') {
      var it = S.steps[S.at].item;
      S.answers[it.key] = S.answers[it.key] || {};
      S.answers[it.key].v = t.getAttribute('data-v');
      grabNote(); save(); paint();
    } else if (a === 'next') {
      grabNote(); S.at++; save(); paint();
    } else if (a === 'back') {
      grabNote();
      /* from the first checkpoint, Back is the name-and-level screen */
      if (S.at === 0) { save(); paintStart(); return; }
      S.at--; save(); paint();
    } else if (a === 'reopen') {
      S.at = 0; paint();
    } else if (a === 'save') {
      saveAll();
    }
  });

  global.Inspect = { picker: picker, begin: begin, goOn: goOn };
})(window);
