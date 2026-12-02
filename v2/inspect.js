/* The guided inspection: one checkpoint on the screen at a time, a verdict, a
   note in the technician's own words, and a photo. Nothing else competing for
   his attention while he is up a ladder. */
(function (global) {
  'use strict';

  var S = null;   // the run in progress

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function flatten(tpl) {
    var out = [];
    tpl.stages.forEach(function (st, si) {
      st.items.forEach(function (it) {
        out.push({ stage: st.name, stageKey: st.key, si: si, item: it });
      });
    });
    return out;
  }

  function begin(templateKey, meta) {
    var tpl = global.CHECKLISTS[templateKey];
    if (!tpl) return;
    S = {
      templateKey: templateKey, tpl: tpl, meta: meta || {},
      steps: flatten(tpl), at: 0, answers: {}, photos: {}
    };
    restore();
    paint();
  }

  /* A dropped phone, a locked screen, a tab the browser threw away: none of
     those should cost him an inspection he has already walked. */
  function cacheKey() { return 'aio2.inspect.' + S.templateKey; }
  function save() {
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({
        at: S.at, answers: S.answers, photos: S.photos, meta: S.meta, t: Date.now()
      }));
    } catch (e) {}
  }
  function restore() {
    try {
      var raw = localStorage.getItem(cacheKey());
      if (!raw) return;
      var d = JSON.parse(raw);
      if (!d || (Date.now() - (d.t || 0)) > 36e5 * 18) return;   // stale after ~18h
      S.at = d.at || 0; S.answers = d.answers || {}; S.photos = d.photos || {};
      /* photos used to be one per checkpoint; they are a list now */
      Object.keys(S.photos).forEach(function (k) {
        if (typeof S.photos[k] === 'string') S.photos[k] = [S.photos[k]];
        if (!S.photos[k]) delete S.photos[k];
      });
      S.meta = d.meta || S.meta;
    } catch (e) {}
  }
  function clearCache() { try { localStorage.removeItem(cacheKey()); } catch (e) {} }

  function spine() {
    var seen = {}, html = '<div class="spine">';
    S.tpl.stages.forEach(function (st, i) {
      if (seen[st.key]) return; seen[st.key] = 1;
      var cur = S.steps[S.at] && S.steps[S.at].si === i;
      var done = S.steps.filter(function (s) { return s.si === i; })
                        .every(function (s) { return S.answers[s.item.key]; });
      html += '<div class="seg' + (cur ? ' cur' : '') + (done ? ' done' : '') + '">' +
              '<i></i><span>' + esc(st.name) + '</span></div>';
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
        (it.help ? '<div class="ihelp">' + esc(it.help) + '</div>' : '') +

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
          '<button class="btn ghost" data-ins="back">' + (S.at ? 'Back' : 'Leave') + '</button>' +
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
    var missing = S.steps.length - (bad.length + watch.length + ok.length);

    function block(title, rows, cls) {
      if (!rows.length) return '';
      var h = '<div class="hd">' + title + ' (' + rows.length + ')</div>';
      rows.forEach(function (r) {
        h += '<div class="card"><div class="row"><div class="grow">' +
             '<div class="t">' + esc(r.s.item.label) + '</div>' +
             '<div class="s">' + esc(r.s.stage) + '</div>' +
             (r.a.note ? '<div class="s" style="margin-top:6px">' + esc(r.a.note) + '</div>' : '') +
             '</div><span class="pill ' + cls + '">' + title.split(' ')[0] + '</span></div>' +
             (S.photos[r.s.item.key] ? '<img class="thumb" src="' + S.photos[r.s.item.key] + '">' : '') +
             '</div>';
      });
      return h;
    }

    host.innerHTML =
      '<div class="hd">' + esc(S.tpl.name) + '</div>' +
      '<div class="card"><div class="sum">' +
        '<div><span>Problems</span><span class="money">' + bad.length + '</span></div>' +
        '<div><span>To watch</span><span class="money">' + watch.length + '</span></div>' +
        '<div><span>Good</span><span class="money">' + ok.length + '</span></div>' +
        (missing ? '<div><span>Not answered</span><span class="money">' + missing + '</span></div>' : '') +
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
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }

    var items = S.steps.filter(function (s) {
      return (S.answers[s.item.key] || {}).v !== 'na';
    }).map(function (s) {
      var a = S.answers[s.item.key] || {};
      return { key: s.item.key, label: s.item.label, stage: s.stage,
               verdict: a.v || null, note: a.note || '' };
    });
    var photos = [];
    Object.keys(S.photos).forEach(function (k) {
      (S.photos[k] || []).forEach(function (data) {
        photos.push({ item: k, idx: photos.length, data: data });
      });
    });

    API.rpc('inspection_put', {
      p_key: API.deviceKey(),
      p_payload: {
        title: S.tpl.name,
        template: S.templateKey,
        status: 'done',
        when: new Date().toISOString(),
        items: items,
        customer: S.meta.customer || null,
        address: S.meta.address || null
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
        customer: {
          name: (S.meta.customer && S.meta.customer.name) || S.meta.name || '',
          address: S.meta.address || (S.meta.customer && S.meta.customer.address) || '',
          phone: (S.meta.customer && S.meta.customer.phone) || S.meta.phone || '',
          email: (S.meta.customer && S.meta.customer.email) || S.meta.email || ''
        },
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
          '<button class="btn ghost" data-act="back">Done</button>' +
        '</div>';
    }).catch(function (e) {
      if (btn) { btn.disabled = false; btn.textContent = 'Save this inspection'; }
      alert(e.message);
    });
  }

  function picker() {
    var html = '<div class="hd">What are you inspecting</div>';
    Object.keys(global.CHECKLISTS).forEach(function (k) {
      var t = global.CHECKLISTS[k], n = 0;
      t.stages.forEach(function (s) { n += s.items.length; });
      html += '<div class="card tap" data-ins="pick" data-k="' + k + '">' +
        '<div class="t">' + esc(t.name) + '</div>' +
        '<div class="s">' + n + ' checkpoints &middot; ' + t.stages.length + ' stages</div>' +
        '</div>';
    });
    document.getElementById('view').innerHTML = html;
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-ins]');
    if (!t || !S && t.getAttribute('data-ins') !== 'pick') {
      if (!t) return;
    }
    var a = t.getAttribute('data-ins');
    if (a === 'pick') { begin(t.getAttribute('data-k'), global.INSPECT_META || {}); return; }
    if (a === 'send' || a === 'toest') {
      if (global.afterInspection) global.afterInspection(a, global.LAST_INSPECTION || {});
      return;
    }
    if (!S) return;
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
      if (S.at === 0) { S = null; if (global.renderApp) global.renderApp(); return; }
      S.at--; save(); paint();
    } else if (a === 'reopen') {
      S.at = 0; paint();
    } else if (a === 'save') {
      saveAll();
    }
  });

  global.Inspect = { picker: picker, begin: begin };
})(window);
