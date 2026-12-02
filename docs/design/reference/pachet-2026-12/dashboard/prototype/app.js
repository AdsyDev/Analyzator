/* Analyzator dashboard prototype: small rendering engine.
   Screens are declared in screens.js (window.SCREENS). Each block may carry a `dev` note
   that is shown when "Note pentru dezvoltator" is on. No external libraries. */
(function () {
  'use strict';
  var C = ['#A63F18', '#1F3A36', '#5B8278', '#C9B08A', '#8A938F', '#C58B2A'];
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function fmt(n, unit) {
    if (n == null) return 'Fără date';
    var s = (Math.round(n * 10) / 10).toLocaleString('ro-RO');
    return unit === '%' ? s + ' %' : unit ? s + ' ' + unit : s;
  }
  function devNote(d) {
    if (!d) return '';
    var p = [];
    if (d.src) p.push('<b>Sursă:</b> ' + esc(d.src));
    if (d.calc) p.push('<b>Calcul:</b> ' + esc(d.calc));
    if (d.ref) p.push('<b>Actualizare:</b> ' + esc(d.ref));
    if (d.note) p.push('<b>Notă:</b> ' + esc(d.note));
    return '<div class="dev">' + (d.nou ? '<b>FUNCȚIONALITATE NOUĂ.</b> ' : '') + p.join(' · ') + '</div>';
  }
  function covPill(c, pct) {
    if (!c) return '';
    var k = c === 'Complet' ? 'ok' : c === 'Parțial' ? 'warn' : 'off';
    return '<span class="cov ' + k + '">' + esc(c) + (pct ? ' ' + pct + '%' : '') + '</span>';
  }
  function niceMax(m) { if (m <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(m))); var f = m / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }

  /* ---------- charts ---------- */
  function spark(data, color) {
    var W = 200, H = 34, vals = data.filter(function (v) { return v != null; });
    if (!vals.length) return '';
    var mx = Math.max.apply(null, vals), mn = Math.min.apply(null, vals), r = mx - mn || 1, d = '', pen = false;
    data.forEach(function (v, i) {
      if (v == null) { pen = false; return; }
      var x = i / (data.length - 1) * W, y = H - 4 - (v - mn) / r * (H - 8);
      d += (pen ? ' L' : ' M') + x.toFixed(1) + ' ' + y.toFixed(1); pen = true;
    });
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + '" fill="none" stroke="' + (color || C[0]) + '" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>';
  }
  function line(cfg) {
    var W = cfg.W || 720, H = cfg.h || 250, L = 44, R = 14, T = 14, B = 28, iw = W - L - R, ih = H - T - B;
    var all = []; cfg.series.forEach(function (s) { s.data.forEach(function (v) { if (v != null) all.push(v); }); });
    var mx = cfg.max || niceMax(Math.max.apply(null, all.concat([0]))), n = cfg.labels.length;
    function X(i) { return L + (n === 1 ? iw / 2 : i / (n - 1) * iw); }
    function Y(v) { return T + ih - v / mx * ih; }
    var o = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || 'Grafic de evoluție') + '">';
    for (var t = 0; t <= 4; t++) {
      var v = mx * t / 4, y = Y(v);
      o += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#CFC7B8" stroke-width="1"' + (t ? ' stroke-dasharray="3 4"' : '') + '/>';
      o += '<text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end">' + esc(fmt(v, cfg.unit === '%' ? '%' : '')) + '</text>';
    }
    var step = Math.ceil(n / 7);
    cfg.labels.forEach(function (lb, i) { if (i % step === 0 || i === n - 1) o += '<text x="' + X(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(lb) + '</text>'; });
    (cfg.gaps || []).forEach(function (g) {
      o += '<rect x="' + (X(g) - iw / (n - 1) / 2) + '" y="' + T + '" width="' + (iw / (n - 1)) + '" height="' + ih + '" fill="#ECE5D8"/><text x="' + X(g) + '" y="' + (T + 14) + '" text-anchor="middle">Fără colectare</text>';
    });
    (cfg.notes || []).forEach(function (a) {
      o += '<line x1="' + X(a.i) + '" x2="' + X(a.i) + '" y1="' + T + '" y2="' + (T + ih) + '" stroke="#A63F18" stroke-width="1.5" stroke-dasharray="4 4"/>';
      o += '<circle cx="' + X(a.i) + '" cy="' + T + '" r="4" fill="#A63F18"/><text class="lbl" x="' + (X(a.i) + 8) + '" y="' + (T + 5) + '">' + esc(a.label) + '</text>';
    });
    cfg.series.forEach(function (s, k) {
      var col = s.color || C[k % C.length], d = '', pen = false, last = null;
      s.data.forEach(function (v, i) {
        if (v == null) { pen = false; return; }
        d += (pen ? ' L' : ' M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true; last = [X(i), Y(v)];
      });
      if (cfg.area && k === 0 && last) {
        var first = s.data.findIndex(function (v) { return v != null; });
        o += '<path d="' + d + ' L' + last[0].toFixed(1) + ' ' + (T + ih) + ' L' + X(first).toFixed(1) + ' ' + (T + ih) + ' Z" fill="' + col + '" fill-opacity="0.08"/>';
      }
      o += '<path class="draw" pathLength="1" d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (k === 0 ? 3 : 2) + '"' + (s.dash ? ' stroke-dasharray="6 5"' : '') + ' stroke-linejoin="round"/>';
      if (last) o += '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="' + (k === 0 ? 5 : 4) + '" fill="' + col + '"/>';
    });
    o += '</svg>';
    var lg = '<div class="legend">' + cfg.series.map(function (s, k) { return '<span><i style="background:' + (s.color || C[k % C.length]) + '"></i>' + esc(s.name) + '</span>'; }).join('') + '</div>';
    return lg + '<div class="chart">' + o + '</div>';
  }
  function stack(cfg) {
    var W = cfg.W || 720, H = cfg.h || 240, L = 44, R = 14, T = 14, B = 28, iw = W - L - R, ih = H - T - B, n = cfg.labels.length;
    var tot = cfg.labels.map(function (_, i) { return cfg.series.reduce(function (a, s) { return a + (s.data[i] || 0); }, 0); });
    var mx = cfg.max || niceMax(Math.max.apply(null, tot)), bw = iw / n * 0.62;
    var o = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || 'Grafic cu bare') + '">';
    for (var t = 0; t <= 4; t++) { var y = T + ih - ih * t / 4; o += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="#CFC7B8"' + (t ? ' stroke-dasharray="3 4"' : '') + '/><text x="' + (L - 8) + '" y="' + (y + 4) + '" text-anchor="end">' + esc(fmt(mx * t / 4, cfg.unit === '%' ? '%' : '')) + '</text>'; }
    var step = Math.ceil(n / 8);
    cfg.labels.forEach(function (lb, i) {
      var x = L + iw / n * i + (iw / n - bw) / 2, y0 = T + ih;
      cfg.series.forEach(function (s, k) {
        var h = (s.data[i] || 0) / mx * ih; y0 -= h;
        o += '<rect class="growy" style="animation-delay:' + (i * 25) + 'ms" x="' + x.toFixed(1) + '" y="' + y0.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, h - 1).toFixed(1) + '" fill="' + (s.color || C[k % C.length]) + '" rx="2"/>';
      });
      if (i % step === 0 || i === n - 1) o += '<text x="' + (x + bw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(lb) + '</text>';
    });
    o += '</svg>';
    return '<div class="legend">' + cfg.series.map(function (s, k) { return '<span><i style="background:' + (s.color || C[k % C.length]) + '"></i>' + esc(s.name) + '</span>'; }).join('') + '</div><div class="chart">' + o + '</div>';
  }
  function hbars(cfg) {
    var W = cfg.W || 720, rh = 34, L = Math.min(cfg.labelW || 190, Math.round(W * 0.4)), R = 86, n = cfg.items.length, H = n * rh + 6, iw = W - L - R;
    var mx = cfg.max || Math.max.apply(null, cfg.items.map(function (i) { return i.value || 0; })) || 1;
    var o = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cfg.aria || 'Grafic cu bare orizontale') + '">';
    cfg.items.forEach(function (it, i) {
      var y = i * rh + 6, w = (it.value || 0) / mx * iw, col = it.color || (it.you ? C[0] : C[2]);
      o += '<text class="lbl" x="0" y="' + (y + 15) + '"' + (it.you ? ' font-weight="700"' : '') + '>' + esc(it.label) + '</text>';
      o += '<rect x="' + L + '" y="' + (y + 4) + '" width="' + iw + '" height="14" rx="7" fill="#ECE5D8"/>';
      if (it.value != null) o += '<rect class="grow" style="animation-delay:' + (i * 60) + 'ms" x="' + L + '" y="' + (y + 4) + '" width="' + Math.max(2, w).toFixed(1) + '" height="14" rx="7" fill="' + col + '"/>';
      o += '<text class="val" x="' + W + '" y="' + (y + 15) + '" text-anchor="end">' + esc(it.value == null ? 'Fără date' : fmt(it.value, cfg.unit)) + '</text>';
    });
    return '<div class="chart">' + o + '</svg></div>';
  }
  function donut(cfg) {
    var tot = cfg.items.reduce(function (a, i) { return a + i.value; }, 0), r = 62, c = 2 * Math.PI * r, off = 0;
    var o = '<svg viewBox="0 0 180 180" style="max-width:200px" role="img" aria-label="' + esc(cfg.aria || 'Distribuție') + '"><circle cx="90" cy="90" r="' + r + '" fill="none" stroke="#ECE5D8" stroke-width="22"/>';
    cfg.items.forEach(function (it, k) {
      var len = tot ? it.value / tot * c : 0;
      o += '<circle cx="90" cy="90" r="' + r + '" fill="none" stroke="' + (it.color || C[k % C.length]) + '" stroke-width="22" stroke-dasharray="' + Math.max(0, len - 2).toFixed(1) + ' ' + (c - len + 2).toFixed(1) + '" stroke-dashoffset="' + (-off).toFixed(1) + '" transform="rotate(-90 90 90)"/>';
      off += len;
    });
    o += '<text x="90" y="88" text-anchor="middle" style="font-family:var(--display);font-size:30px;fill:#1D2B2A">' + esc(cfg.center || '') + '</text><text x="90" y="108" text-anchor="middle">' + esc(cfg.centerLabel || '') + '</text></svg>';
    var lg = '<div class="legend" style="flex-direction:column;gap:8px">' + cfg.items.map(function (it, k) { return '<span><i style="background:' + (it.color || C[k % C.length]) + '"></i>' + esc(it.label) + ' <b>' + esc(tot ? fmt(it.value / tot * 100, '%') : '') + '</b></span>'; }).join('') + '</div>';
    return '<div class="chart" style="display:flex;gap:24px;align-items:center;flex-wrap:wrap">' + o + lg + '</div>';
  }
  function funnel(cfg) {
    var mx = cfg.steps[0].value, o = '<div class="checks">';
    cfg.steps.forEach(function (s, i) {
      var w = s.value / mx * 100, prev = i ? fmt(s.value / cfg.steps[i - 1].value * 100, '%') + ' din pasul anterior' : 'baza de calcul';
      o += '<div><div style="display:flex;justify-content:space-between;font-size:13.5px"><b>' + esc(s.label) + '</b><span><b>' + esc(s.value.toLocaleString('ro-RO')) + '</b> · ' + prev + '</span></div><div style="height:16px;border-radius:999px;background:#ECE5D8;margin-top:6px"><div class="grow" style="height:16px;border-radius:999px;width:' + w.toFixed(1) + '%;background:' + C[i === cfg.steps.length - 1 ? 0 : 2] + ';animation-delay:' + (i * 90) + 'ms"></div></div></div>';
    });
    return o + '</div>';
  }
  function heat(cfg) {
    var mx = 0; cfg.values.forEach(function (r) { r.forEach(function (v) { if (v != null && v > mx) mx = v; }); });
    var o = '<div class="tbl-wrap"><table class="heat"><thead><tr><th>' + esc(cfg.corner || '') + '</th>' + cfg.cols.map(function (c) { return '<th class="num">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>';
    cfg.rows.forEach(function (r, i) {
      o += '<tr><td><b>' + esc(r.label) + '</b>' + (r.sub ? '<small>' + esc(r.sub) + '</small>' : '') + '</td>';
      cfg.values[i].forEach(function (v, j) {
        if (v == null) { o += '<td class="h" style="background:#ECE5D8;color:#6B7572;font-weight:400">Fără date</td>'; return; }
        var a = 0.12 + 0.78 * (v / mx), base = j === 0 ? '166,63,24' : '31,58,54';
        o += '<td class="h" style="background:rgba(' + base + ',' + a.toFixed(2) + ');color:' + (a > 0.5 ? '#F6F2EA' : '#1D2B2A') + '">' + esc(fmt(v, cfg.unit)) + '</td>';
      });
      o += '</tr>';
    });
    return o + '</tbody></table></div>';
  }

  /* ---------- cells ---------- */
  function cell(c) {
    if (c == null) return '<td><span style="color:#6B7572">Fără date</span></td>';
    if (typeof c !== 'object') return '<td' + (/^[\d+\-−.,% ]+(EUR|p\.p\.)?$/.test(String(c)) ? ' class="num"' : '') + '>' + esc(c) + '</td>';
    if (c.t === 'main') return '<td><b>' + esc(c.v) + '</b>' + (c.s ? '<small>' + esc(c.s) + '</small>' : '') + '</td>';
    if (c.t === 'delta') return '<td class="num"><span class="delta ' + (c.d || 'flat') + '">' + esc(c.v) + '</span></td>';
    if (c.t === 'pill') return '<td><span class="pill ' + (c.k || 'off') + '">' + esc(c.v) + '</span></td>';
    if (c.t === 'bar') return '<td><div class="cellbar' + (c.you ? ' you' : '') + '"><i style="width:' + Math.max(3, Math.round(c.w * 0.64)) + 'px"></i><span>' + esc(c.v) + '</span></div></td>';
    if (c.t === 'spark') return '<td style="width:120px">' + spark(c.d, c.c) + '</td>';
    return '<td>' + esc(c.v) + '</td>';
  }

  /* ---------- blocks ---------- */
  var R = {};
  R.kpis = function (b) {
    var n = b.items.length, colsN = n <= 6 ? n : Math.ceil(n / 2);
    return '<div class="kpis" style="--cols:' + colsN + '">' + b.items.map(function (k, i) {
      var body;
      if (k.empty) body = '<div class="kpi-empty"><b>' + esc(k.empty) + '</b>' + esc(k.why || '') + '</div>';
      else body = '<div class="kpi-val">' + esc(k.value) + '</div><div class="kpi-row">' + (k.delta ? '<span class="delta ' + (k.dir || 'flat') + '">' + esc(k.delta) + '</span><span>față de perioada anterioară</span>' : '') + '</div>' + (k.spark ? spark(k.spark, k.dir === 'bad' ? '#A63F18' : '#1F3A36') : '');
      return '<article class="kpi" style="--d:' + (i * 60) + 'ms"><div class="kpi-top"><div><div class="kpi-label">' + esc(k.label) + '</div><div class="kpi-tech">' + esc(k.tech || '') + '</div></div><button class="help" type="button" title="' + esc(k.help || '') + '" aria-label="Ce înseamnă indicatorul: ' + esc(k.help || '') + '">?</button></div>' + body + '<div class="kpi-row">' + covPill(k.cov, k.covPct) + (k.until ? '<span class="kpi-src">date până la ' + esc(k.until) + '</span>' : '') + '</div>' + (k.link ? '<a class="b-link" href="#' + k.link[0] + '">' + esc(k.link[1]) + '</a>' : '') + devNote(k.dev) + '</article>';
    }).join('') + '</div>';
  };
  R.line = function (b) { return line(b.cfg); };
  R.stack = function (b) { return stack(b.cfg); };
  R.hbars = function (b) { return hbars(b.cfg); };
  R.donut = function (b) { return donut(b.cfg); };
  R.funnel = function (b) { return funnel(b.cfg); };
  R.heat = function (b) { return heat(b.cfg); };
  R.table = function (b) {
    var o = '<div class="tbl-wrap"><table><thead><tr>' + b.cols.map(function (c) { var num = c.charAt(0) === '#'; return '<th' + (num ? ' class="num"' : '') + ' scope="col">' + esc(num ? c.slice(1) : c) + '</th>'; }).join('') + '</tr></thead><tbody>';
    b.rows.forEach(function (r) { o += '<tr>' + r.map(function (c, j) { var h = cell(c); return b.cols[j] && b.cols[j].charAt(0) === '#' && h.indexOf('class="num"') < 0 && typeof c !== 'object' ? h.replace('<td', '<td class="num"') : h; }).join('') + '</tr>'; });
    o += '</tbody></table></div>';
    if (b.foot !== false) o += '<div class="tbl-foot"><span>' + esc(b.count || '') + '</span><span>' + (b.csv === false ? '' : '<button class="linkbtn" type="button">Exportă CSV</button>') + '</span></div>';
    return o;
  };
  R.cards = function (b) {
    return '<div class="cards">' + b.items.map(function (c) {
      return '<div class="card">' + (c.kicker ? '<div class="kicker">' + esc(c.kicker) + '</div>' : '') + (c.title ? '<h3>' + esc(c.title) + '</h3>' : '') + (c.meta ? '<div class="meta">' + esc(c.meta) + '</div>' : '') + (c.text ? '<div class="txt">' + esc(c.text) + '</div>' : '') + (c.stats ? '<div class="stats">' + c.stats.map(function (s) { return '<span>' + esc(s[0]) + ' <b>' + esc(s[1]) + '</b></span>'; }).join('') + '</div>' : '') + (c.pills ? '<div class="stats">' + c.pills.map(function (p) { return '<span class="pill ' + p[1] + '">' + esc(p[0]) + '</span>'; }).join('') + '</div>' : '') + (c.action ? '<button class="linkbtn" type="button" style="align-self:flex-start">' + esc(c.action) + '</button>' : '') + '</div>';
    }).join('') + '</div>';
  };
  R.signal = function (b) { return '<div class="signal">' + b.items.map(function (c) { return '<div class="card"><div class="kicker">' + esc(c.kicker) + '</div><h3>' + esc(c.title) + '</h3><div class="txt">' + esc(c.text) + '</div></div>'; }).join('') + '</div>'; };
  R.layers = function (b) {
    return '<div class="layers" style="--cols:' + b.items.length + '">' + b.items.map(function (l) { return '<a class="layer" href="#' + l.to + '"><span class="kicker">' + esc(l.kicker) + '</span><b>' + esc(l.title) + '</b><span class="big">' + esc(l.value) + '</span><span class="kpi-src">' + esc(l.label) + '</span><span class="delta ' + l.dir + '">' + esc(l.delta) + '</span></a>'; }).join('') + '</div>';
  };
  R.checks = function (b) { return '<div class="checks">' + b.items.map(function (c) { return '<div class="check"><div><b>' + esc(c.title) + '</b><p>' + esc(c.text) + '</p></div><span class="pill ' + c.k + '">' + esc(c.state) + '</span></div>'; }).join('') + '</div>'; };
  R.kv = function (b) { return '<dl class="kv">' + b.items.map(function (i) { return '<div><dt>' + esc(i[0]) + '</dt><dd>' + esc(i[1]) + '</dd></div>'; }).join('') + '</dl>'; };
  R.empty = function (b) { return '<div class="empty"><b>' + esc(b.head) + '</b>' + esc(b.text) + '</div>'; };
  R.text = function (b) { return b.paras.map(function (p) { return '<p style="font-size:15px;color:var(--ink-soft);max-width:78ch">' + esc(p) + '</p>'; }).join(''); };
  R.board = function (b) {
    return '<div class="board">' + b.cols.map(function (c) { return '<div class="col"><h3>' + esc(c.title) + '<span>' + c.items.length + '</span></h3>' + c.items.map(function (a) { return '<div class="card"><div class="kicker">' + esc(a.kicker) + '</div><b>' + esc(a.title) + '</b><div class="meta">' + esc(a.meta) + '</div><div class="stats"><span class="pill ' + a.pk + '">' + esc(a.prio) + '</span></div></div>'; }).join('') + '</div>'; }).join('') + '</div>';
  };
  R.chat = function (b) {
    return '<div class="chat">' + b.msgs.map(function (m) { return '<div class="bubble ' + m.r + '">' + esc(m.t) + (m.ev ? '<div class="evidence">Dovezi: ' + esc(m.ev) + '</div>' : '') + '</div>'; }).join('') + '</div><div class="chat-input"><input id="chat-q" type="text" placeholder="Întreabă despre datele brandului" aria-label="Întrebare pentru AdSy AI"><button class="btn" type="button">Întreabă</button></div><p class="chart-foot">Fiecare răspuns este o ipoteză până o validează echipa. Răspunsurile citează indicatorul și perioada din care provin.</p>';
  };
  R.switches = function (b) { return b.items.map(function (s) { return '<div class="switch-row"><span><b>' + esc(s[0]) + '</b><br><span class="kpi-src">' + esc(s[1]) + '</span></span><span class="sw' + (s[2] ? ' on' : '') + '" role="img" aria-label="' + (s[2] ? 'Pornit' : 'Oprit') + '"></span></div>'; }).join(''); };

  var WIDTHS = { 12: 1040, 8: 700, 7: 610, 6: 520, 5: 420, 4: 330 };
  function block(b, i) {
    if (b.cfg) b.cfg.W = WIDTHS[b.span || 12] || 720;
    var inner = (R[b.type] || function () { return ''; })(b);
    if (b.type === 'kpis') return '<section class="block plain">' + inner + '</section>';
    var head = b.title ? '<div class="b-head"><div><h2 class="b-title">' + esc(b.title) + '</h2>' + (b.desc ? '<p class="b-desc">' + esc(b.desc) + '</p>' : '') + '</div><div style="display:flex;gap:10px;align-items:center">' + (b.dev && b.dev.nou ? '<span class="tag-new">Nou</span>' : '') + (b.link ? '<a class="b-link" href="#' + b.link[0] + '">' + esc(b.link[1]) + '</a>' : '') + '</div></div>' : '';
    return '<section class="block' + (b.span ? ' s' + b.span : '') + (b.dark ? ' dark' : '') + '" style="--d:' + (Math.min(i, 6) * 70) + 'ms">' + head + inner + (b.foot2 ? '<p class="chart-foot">' + esc(b.foot2) + '</p>' : '') + devNote(b.dev) + '</section>';
  }

  /* ---------- shell ---------- */
  window.AZ = { block: block, esc: esc };
  if (!document.getElementById('main')) return;
  var S = window.SCREENS, byId = {};
  S.forEach(function (s) { byId[s.id] = s; });
  function nav(cur) {
    var o = '', g = null;
    S.forEach(function (s) {
      if (s.group !== g) { g = s.group; o += '<div class="nav-group">' + esc(g) + '</div>'; }
      o += '<a href="#' + s.id + '"' + (s.id === cur ? ' class="on" aria-current="page"' : '') + '><span>' + esc(s.nav) + '</span>' + (s.isNew ? '<span class="new">Nou</span>' : '') + '</a>';
    });
    return o;
  }
  function render() {
    var id = (location.hash || '#overview').slice(1), s = byId[id] || byId.overview;
    document.title = s.nav + ' · Brand Demo · Analyzator';
    document.getElementById('nav').innerHTML = nav(s.id);
    var f = (s.filters || []).map(function (x) { return '<button class="filter" type="button"><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></button>'; }).join('');
    var acts = (s.actions || []).map(function (a, i) { return '<a class="btn' + (i ? ' ghost' : '') + '" href="#' + (a[1] || s.id) + '">' + esc(a[0]) + '</a>'; }).join('');
    document.getElementById('main').innerHTML =
      '<div class="crumb">' + esc(s.group) + ' / ' + esc(s.nav) + '</div>' +
      '<div class="page-head"><div><h1>' + esc(s.title) + '</h1><p class="page-lead">' + esc(s.lead) + '</p></div><div class="head-actions">' + acts + '</div></div>' +
      '<div class="filters">' + (s.noPeriod ? '' : '<button class="filter" type="button"><b>Ultimele 28 de zile</b><span>2 nov. - 29 nov. 2026</span></button><button class="filter" type="button"><b>Comparat cu</b><span>perioada anterioară, 5 oct. - 1 nov. 2026</span></button>') + f + '<span class="demo-note">Machetă cu date ilustrative</span></div>' +
      devNote(s.dev) + '<div class="grid" style="margin-top:' + (s.dev ? '16px' : '0') + '">' + s.blocks.map(block).join('') + '</div>';
    window.scrollTo(0, 0); onScroll();
  }
  function waveY(t) { return 6 + 3.5 * Math.sin(t * Math.PI * 2 * 9); }
  function onScroll() {
    var max = document.documentElement.scrollHeight - window.innerHeight, t = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0, d = document.getElementById('wave-dot');
    d.style.left = (t * 100) + '%'; d.style.top = waveY(t) + 'px';
  }
  var wd = '';
  for (var i = 0; i <= 200; i++) { var t = i / 200; wd += (i ? ' L' : 'M') + (t * 1000).toFixed(1) + ' ' + waveY(t).toFixed(2); }
  document.getElementById('wave-path').setAttribute('d', wd);
  var tg = document.getElementById('dev-toggle');
  tg.addEventListener('click', function () { var on = document.body.classList.toggle('show-dev'); tg.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  window.addEventListener('hashchange', render);
  window.addEventListener('scroll', onScroll, { passive: true });
  render();
})();
