/* =========================================================
   trendModal.js — 시계열 조회 팝업 (감시 화면에서 표의 행을 누르면 열림)
   ---------------------------------------------------------
   기능
     · 기간: 빠른 선택(1일~1년) + 시작/종료 직접 입력
     · 드래그 = 구간 확대, 마우스 휠 = 확대/축소, Shift+드래그 = 좌우 이동,
       더블클릭 = 2배 축소, '이전' = 직전 범위로, '전체' = 처음 범위로
     · 마우스 위치 십자선 + 모든 태그 값 툴팁
     · 경보범위(μ±2σ) 띠, 설계 정상범위 선, 경보 이탈점 강조, 이동평균선,
       선형 추세선(결정계수 R²), 고장·정비 이벤트선 켜고 끄기
     · 다른 태그 겹쳐보기 (태그마다 패널, 시간축 공유)
     · 화면 구간 통계(최소·최대·평균·최종·경보 이탈 수, 추세선을 켜면 R²), CSV 내보내기
   사용:
     MyPlant.components.trendModal.open({
       title: '기기명', subtitle: '2135-431-M-PP02',
       sources: [{ id, label, unit, digits, alarmMin, alarmMax, mean, normalMin, normalMax,
                   load: async (from, to) => [[t, v], ...] }],   // alarm* = 경보범위, normal* = 설계 정상범위
       candidates: [...같은 모양의 다른 태그 목록 (겹쳐보기용)],
       events: [{ t: 시각ms, label: '고장정비' }],
       days: 30,           // 처음 기간
       now: 기준 시각(ms),
       opt: { reg: true },  // 처음 켤 표시 항목 (band, design, out, ma, reg, events)
     })
   * 차트 그리기는 SVG 직접 작성 (외부 라이브러리 없음)
   ========================================================= */
(function (MP) {
  const { esc, fmt } = MP.core.utils;
  const H = 3600000, D = 86400000;
  const PRESETS = [['1일', D], ['1주', 7 * D], ['1개월', 30 * D], ['3개월', 90 * D], ['6개월', 180 * D], ['1년', 365 * D]];
  const PAD = { l: 64, r: 16, t: 10, b: 24 };

  let st = null; // 열린 팝업 상태

  /* ---------- 도우미 ---------- */
  const p2 = (n) => String(n).padStart(2, '0');
  const toInput = (t) => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  function fmtTime(t, span) {
    const d = new Date(t);
    if (span <= 2 * D) return `${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    if (span <= 400 * D) return `${p2(d.getMonth() + 1)}/${p2(d.getDate())}`;
    return `${String(d.getFullYear()).slice(2)}/${p2(d.getMonth() + 1)}`;
  }
  function timeTicks(x0, x1, n = 7) {
    const steps = [H, 3 * H, 6 * H, 12 * H, D, 2 * D, 7 * D, 14 * D, 30 * D, 61 * D, 91 * D];
    const step = steps.find((s) => (x1 - x0) / s <= n) || steps[steps.length - 1];
    const tz = new Date().getTimezoneOffset() * 60000;
    const out = [];
    for (let t = Math.ceil((x0 - tz) / step) * step + tz; t <= x1; t += step) out.push(t);
    return out;
  }
  function niceTicks(min, max, n = 4) {
    const span = max - min || 1, s0 = span / n, mag = 10 ** Math.floor(Math.log10(s0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= s0);
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function movingAvg(data, k) {
    const out = []; let sum = 0;
    data.forEach((d, i) => { sum += d[1]; if (i >= k) sum -= data[i - k][1]; if (i >= k - 1) out.push([data[i - Math.floor(k / 2)][0], sum / k]); });
    return out;
  }

  /* ---------- 그리기 ---------- */
  function panelSvg(src, data, w, h) {
    const { x0, x1, opt } = st;
    const vis = data.filter((d) => d[0] >= x0 && d[0] <= x1);
    let ys = vis.map((d) => d[1]);
    if (opt.band && src.alarmMin != null) ys = ys.concat([src.alarmMin, src.alarmMax]);
    if (opt.band && src.sigma) ys = ys.concat([src.mean - src.ka * src.sigma, src.mean + src.ka * src.sigma]);
    if (opt.design && src.normalMin != null) ys = ys.concat([src.normalMin, src.normalMax]);
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (!ys.length) { y0 = 0; y1 = 1; }
    const padY = (y1 - y0) * 0.08 || 1; y0 -= padY; y1 += padY;
    const pw = w - PAD.l - PAD.r, ph = h - PAD.t - PAD.b;
    const sx = (t) => PAD.l + ((t - x0) / (x1 - x0)) * pw;
    const sy = (v) => PAD.t + (1 - (v - y0) / (y1 - y0)) * ph;
    src._sy = sy; src._y = [y0, y1];

    const yt = niceTicks(y0, y1).map((v) => `<line x1="${PAD.l}" x2="${w - PAD.r}" y1="${sy(v)}" y2="${sy(v)}" class="tm-grid"/><text x="${PAD.l - 6}" y="${sy(v) + 4}" text-anchor="end">${esc(fmt(v, src.digits ?? 1))}</text>`).join('');
    const xt = timeTicks(x0, x1, Math.max(3, Math.floor(pw / 110))).map((t) => `<line x1="${sx(t)}" x2="${sx(t)}" y1="${PAD.t}" y2="${PAD.t + ph}" class="tm-grid"/><text x="${sx(t)}" y="${h - 6}" text-anchor="${sx(t) > w - PAD.r - 40 ? 'end' : 'middle'}">${esc(fmtTime(t, x1 - x0))}</text>`).join('');
    const hl = (v, cls, label) => `<line x1="${PAD.l}" x2="${w - PAD.r}" y1="${sy(v)}" y2="${sy(v)}" class="${cls}"/>${label ? `<text x="${w - PAD.r - 4}" y="${sy(v) - 3}" text-anchor="end" class="${cls}-text">${esc(label)}</text>` : ''}`;
    const band = (opt.band && src.alarmMin != null
      ? `<rect x="${PAD.l}" width="${pw}" y="${sy(src.alarmMax)}" height="${Math.max(0, sy(src.alarmMin) - sy(src.alarmMax))}" class="tm-band"/>
         ${hl(src.alarmMax, 'tm-limit', `+${src.k || 2}σ`)}${hl(src.alarmMin, 'tm-limit', `−${src.k || 2}σ`)}${src.mean != null ? hl(src.mean, 'tm-mean', 'μ') : ''}${src.mean != null && src.sigma ? `${hl(src.mean + src.ka * src.sigma, 'tm-action', `+${src.ka}σ 조치`)}${hl(src.mean - src.ka * src.sigma, 'tm-action', `−${src.ka}σ 조치`)}` : ''}` : '')
      + (opt.design && src.normalMin != null ? `${hl(src.normalMax, 'tm-design', '설계 상한')}${hl(src.normalMin, 'tm-design', '설계 하한')}` : '');
    const rg = opt.reg && vis.length > 2 ? MP.core.judge.linearRegression(vis) : null;
    const regLine = rg ? (() => {
      const a = vis[0][0], b = vis[vis.length - 1][0], f = (t) => rg.intercept + rg.slope * (t - rg.x0) / D;
      return `<line x1="${sx(a)}" x2="${sx(b)}" y1="${sy(f(a))}" y2="${sy(f(b))}" class="tm-reg"/>`;
    })() : '';
    src._reg = rg;
    const line = vis.length ? `<polyline class="tm-line" style="stroke:${src.color}" points="${vis.map((d) => `${sx(d[0]).toFixed(1)},${sy(d[1]).toFixed(1)}`).join(' ')}"/>` : `<text x="${PAD.l + pw / 2}" y="${PAD.t + ph / 2}" text-anchor="middle">데이터 없음</text>`;
    const ma = opt.ma && vis.length > 10 ? `<polyline class="tm-ma" points="${movingAvg(vis, Math.max(3, Math.round(vis.length / 20))).map((d) => `${sx(d[0]).toFixed(1)},${sy(d[1]).toFixed(1)}`).join(' ')}"/>` : '';
    const outPts = opt.out && src.alarmMin != null ? vis.filter((d) => d[1] > src.alarmMax || d[1] < src.alarmMin).map((d) => `<circle cx="${sx(d[0]).toFixed(1)}" cy="${sy(d[1]).toFixed(1)}" r="2.6" class="tm-out"/>`).join('') : '';
    const ev = opt.events ? (st.events || []).filter((e) => e.t >= x0 && e.t <= x1).map((e) => `<line x1="${sx(e.t)}" x2="${sx(e.t)}" y1="${PAD.t}" y2="${PAD.t + ph}" class="tm-event"/><text x="${sx(e.t) + 3}" y="${PAD.t + 11}" class="tm-event-text">${esc(e.label)}</text>`).join('') : '';

    return `<svg width="${w}" height="${h}" class="tm-svg">
      <rect x="${PAD.l}" y="${PAD.t}" width="${pw}" height="${ph}" class="tm-plot"/>
      ${band}<g class="tm-axis">${yt}${xt}</g>${ev}${ma}${line}${regLine}${outPts}
      <line class="tm-cross" x1="0" x2="0" y1="${PAD.t}" y2="${PAD.t + ph}" visibility="hidden"/>
      <rect class="tm-sel" x="0" y="${PAD.t}" width="0" height="${ph}" visibility="hidden"/>
    </svg>`;
  }

  function statsOf(src, data) {
    const vis = data.filter((d) => d[0] >= st.x0 && d[0] <= st.x1).map((d) => d[1]);
    if (!vis.length) return '데이터 없음';
    const out = src.alarmMin != null ? vis.filter((v) => v > src.alarmMax || v < src.alarmMin).length : 0;
    const dg = src.digits ?? 1;
    const rg = src._reg;
    const lv = rg ? MP.core.judge.r2Band(rg.r2).level : 'normal';
    const chg = rg ? rg.slope * ((st.x1 - st.x0) / D) : 0; // 화면 구간 동안 회귀선 변화량
    const chgS = rg && src.sigma ? ` = ${chg >= 0 ? '+' : ''}${fmt(chg / src.sigma, 1)}σ` : '';
    const r2 = rg ? ` · 추세 R² <b class="${lv !== 'normal' ? `dev--${lv}` : ''}">${rg.r2.toFixed(2)}</b> (${esc(MP.core.judge.r2Label(rg.r2))}, 구간 변화 ${chg >= 0 ? '+' : ''}${fmt(chg, dg + 1)}${esc(src.unit || '')}${chgS})` : '';
    return `최소 <b>${fmt(Math.min(...vis), dg)}</b> · 최대 <b>${fmt(Math.max(...vis), dg)}</b> · 평균 <b>${fmt(vis.reduce((a, b) => a + b, 0) / vis.length, dg)}</b> · 최종 <b>${fmt(vis[vis.length - 1], dg)}</b> · 경보 이탈 <b class="${out ? 'dev--alarm' : ''}">${out}</b>/${vis.length}점${r2}`;
  }

  function render() {
    const wrap = st.el.querySelector('[data-role="panels"]');
    const w = Math.max(400, wrap.clientWidth);
    const n = st.sources.length;
    const h = Math.max(160, Math.min(380, Math.floor((wrap.clientHeight || 420) / n) - 34));
    const svgs = st.sources.map((src, i) => panelSvg(src, st.data[i] || [], w, h)); // 먼저 그려야 추세선(R²) 통계가 준비됨
    wrap.innerHTML = st.sources.map((src, i) => `<div class="tm-panel" data-i="${i}">
      <div class="tm-panel__head"><span class="tm-swatch" style="background:${src.color}"></span><b>${esc(src.label)}</b>
        <span class="text-muted">(${esc(src.unit || '')}${src.alarmMin != null ? ` · 경보범위 ${fmt(src.alarmMin, (src.digits ?? 1) + 1)}~${fmt(src.alarmMax, (src.digits ?? 1) + 1)}` : ''}${src.normalMin != null ? ` · 설계 ${fmt(src.normalMin, src.digits)}~${fmt(src.normalMax, src.digits)}` : ''})</span>
        <span class="tm-stats">${statsOf(src, st.data[i] || [])}</span>
        ${i > 0 ? `<button class="btn btn--icon" data-remove="${i}" title="이 태그 빼기">✕</button>` : ''}</div>
      ${svgs[i]}
    </div>`).join('');
    st.el.querySelector('[name="from"]').value = toInput(st.x0);
    st.el.querySelector('[name="to"]').value = toInput(st.x1);
    st.el.querySelector('[data-act="back"]').disabled = !st.history.length;
    st.el.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('is-active', Math.abs((st.x1 - st.x0) - Number(b.dataset.preset)) < H && st.x1 >= st.now - H));
    const steps = (st.data[0] || []).length > 1 ? st.data[0][1][0] - st.data[0][0][0] : 0;
    st.el.querySelector('[data-role="res"]').textContent = steps ? `데이터 간격 ${steps >= D ? `${Math.round(steps / D)}일` : `${Math.round(steps / H)}시간`}` : '';
  }

  async function load() {
    const span = st.x1 - st.x0;
    const req = ++st.req;
    st.el.querySelector('.tm').classList.add('is-loading');
    const res = await Promise.all(st.sources.map((s) => s.load(st.x0 - span * 0.02, st.x1 + span * 0.02)));
    if (!st || req !== st.req) return;
    st.data = res;
    st.el.querySelector('.tm').classList.remove('is-loading');
    render();
  }

  function setRange(x0, x1, push = true) {
    const min = 2 * H;
    if (x1 - x0 < min) { const c = (x0 + x1) / 2; x0 = c - min / 2; x1 = c + min / 2; }
    if (push) st.history.push([st.x0, st.x1]);
    st.x0 = x0; st.x1 = Math.min(x1, st.now + (x1 - x0) * 0.02);
    load();
  }

  /* ---------- 마우스 ---------- */
  function bind() {
    const wrap = st.el.querySelector('[data-role="panels"]');
    const tip = st.el.querySelector('[data-role="tip"]');
    const tAt = (svg, cx) => { const r = svg.getBoundingClientRect(); const pw = r.width - PAD.l - PAD.r; return st.x0 + ((cx - r.left - PAD.l) / pw) * (st.x1 - st.x0); };
    const xAt = (svg, t) => { const r = svg.getBoundingClientRect(); return PAD.l + ((t - st.x0) / (st.x1 - st.x0)) * (r.width - PAD.l - PAD.r); };
    let drag = null;

    wrap.addEventListener('mousemove', (e) => {
      const svg = e.target.closest('.tm-svg'); if (!svg) return;
      const t = tAt(svg, e.clientX);
      if (drag) {
        if (drag.pan) {
          const dt = drag.t0 - t; drag.dt = dt;
          wrap.querySelectorAll('.tm-svg').forEach((s) => { s.style.transform = `translateX(${xAt(s, drag.t0 + 0) - xAt(s, drag.t0 + dt)}px)`; });
        } else {
          const a = xAt(svg, drag.t0), b = xAt(svg, t);
          wrap.querySelectorAll('.tm-sel').forEach((r) => { r.setAttribute('x', Math.min(a, b)); r.setAttribute('width', Math.abs(b - a)); r.setAttribute('visibility', 'visible'); });
          drag.t1 = t;
        }
      }
      // 십자선 + 툴팁
      const x = xAt(svg, t);
      wrap.querySelectorAll('.tm-cross').forEach((l) => { l.setAttribute('x1', x); l.setAttribute('x2', x); l.setAttribute('visibility', 'visible'); });
      const rows = st.sources.map((s, i) => {
        const d = st.data[i] || []; if (!d.length) return '';
        let best = d[0]; for (const p of d) if (Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
        const bad = s.alarmMin != null && (best[1] > s.alarmMax || best[1] < s.alarmMin);
        return `<div><span class="tm-swatch" style="background:${s.color}"></span>${esc(s.label)}: <b class="${bad ? 'dev--alarm' : ''}">${fmt(best[1], s.digits ?? 1)}</b> ${esc(s.unit || '')}</div>`;
      }).join('');
      const d = new Date(t);
      tip.innerHTML = `<div class="text-muted">${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}</div>${rows}`;
      const wr = wrap.getBoundingClientRect();
      tip.style.left = `${Math.min(e.clientX - wr.left + 14, wr.width - 240)}px`;
      tip.style.top = `${e.clientY - wr.top + 14}px`;
      tip.hidden = false;
    });
    wrap.addEventListener('mouseleave', () => {
      tip.hidden = true;
      wrap.querySelectorAll('.tm-cross').forEach((l) => l.setAttribute('visibility', 'hidden'));
    });
    wrap.addEventListener('mousedown', (e) => {
      const svg = e.target.closest('.tm-svg'); if (!svg || e.button !== 0) return;
      e.preventDefault();
      drag = { t0: tAt(svg, e.clientX), pan: e.shiftKey, dt: 0 };
      wrap.classList.toggle('is-panning', e.shiftKey);
    });
    const up = () => {
      if (!drag) return;
      const d = drag; drag = null;
      wrap.classList.remove('is-panning');
      if (d.pan) { if (Math.abs(d.dt) > 0) setRange(st.x0 + d.dt, st.x1 + d.dt); else render(); return; }
      wrap.querySelectorAll('.tm-sel').forEach((r) => r.setAttribute('visibility', 'hidden'));
      if (d.t1 && Math.abs(d.t1 - d.t0) > (st.x1 - st.x0) / 200) setRange(Math.min(d.t0, d.t1), Math.max(d.t0, d.t1));
    };
    window.addEventListener('mouseup', up);
    st.off.push(() => window.removeEventListener('mouseup', up));

    wrap.addEventListener('dblclick', (e) => {
      const svg = e.target.closest('.tm-svg'); if (!svg) return;
      const c = tAt(svg, e.clientX), half = st.x1 - st.x0;
      setRange(c - half, c + half);
    });
    let wheelTimer = null;
    wrap.addEventListener('wheel', (e) => {
      const svg = e.target.closest('.tm-svg'); if (!svg) return;
      e.preventDefault();
      const c = tAt(svg, e.clientX), k = e.deltaY > 0 ? 1.25 : 0.8;
      const prev = [st.x0, st.x1];
      st.x0 = c - (c - st.x0) * k; st.x1 = c + (st.x1 - c) * k;
      render();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => { st.history.push(prev); setRange(st.x0, st.x1, false); }, 250);
    }, { passive: false });
  }

  function csv() {
    const base = st.data[0] || [];
    const maps = st.data.map((d) => new Map(d.map((p) => [p[0], p[1]])));
    const head = ['시각', ...st.sources.map((s) => `${s.label} (${s.unit || ''})`)];
    const lines = base.filter((d) => d[0] >= st.x0 && d[0] <= st.x1).map(([t]) => {
      const d = new Date(t);
      return [`${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`, ...maps.map((m) => m.get(t) ?? '')].join(',');
    });
    const blob = new Blob(['\ufeff' + [head.join(','), ...lines].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(st.subtitle || 'trend').replace(/[^\w.-]+/g, '_')}_${toInput(st.x0).slice(0, 10)}_${toInput(st.x1).slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', '#ea580c'];

  function open(cfg) {
    close();
    const now = cfg.now || Date.now();
    const opt = { band: true, design: false, out: true, ma: false, reg: false, events: true, ...(cfg.opt || {}) };
    const days = cfg.days || 30;
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.innerHTML = `<div class="modal tm" role="dialog" aria-modal="true" aria-label="시계열 조회">
      <div class="modal__head">
        <div><b>${esc(cfg.title || '시계열 조회')}</b> <span class="text-muted">${esc(cfg.subtitle || '')}</span></div>
        <button class="btn btn--icon" data-act="close" title="닫기 (Esc)">✕</button>
      </div>
      <div class="tm-toolbar">
        <div class="segmented">${PRESETS.map(([l, ms]) => `<button class="btn" data-preset="${ms}">${l}</button>`).join('')}</div>
        <label>시작 <input class="input" type="datetime-local" name="from"></label>
        <label>종료 <input class="input" type="datetime-local" name="to"></label>
        <button class="btn btn--primary" data-act="apply">조회</button>
        <span class="tm-sep"></span>
        <button class="btn" data-act="back" title="직전 범위로">↶ 이전</button>
        <button class="btn" data-act="left" title="왼쪽으로 이동">◀</button>
        <button class="btn" data-act="zin" title="확대">＋</button>
        <button class="btn" data-act="zout" title="축소">－</button>
        <button class="btn" data-act="right" title="오른쪽으로 이동">▶</button>
        <button class="btn" data-act="reset" title="처음 범위">전체</button>
      </div>
      <div class="tm-toolbar tm-toolbar--sub">
        ${[['band', '경보범위(2σ 주의·3σ 조치)'], ['design', '설계 정상범위'], ['out', '경보 이탈점'], ['ma', '이동평균'], ['reg', '추세선(R²)'], ['events', '고장·정비 이력']]
          .map(([k, l]) => `<label><input type="checkbox" data-opt="${k}" ${opt[k] ? 'checked' : ''}> ${l}</label>`).join('')}
        ${cfg.candidates && cfg.candidates.length ? `<select class="select" data-act="add"><option value="">＋ 태그 겹쳐보기</option>${cfg.candidates.map((c, i) => `<option value="${i}">${esc(c.label)}</option>`).join('')}</select>` : ''}
        <span class="tm-sep"></span>
        <span class="text-muted tm-hint">드래그: 구간 확대 · 휠: 확대/축소 · Shift+드래그: 이동 · 더블클릭: 축소</span>
        <span class="text-muted" data-role="res"></span>
        <button class="btn" data-act="csv">CSV 내보내기</button>
      </div>
      <div class="tm-body"><div data-role="panels" class="tm-panels"></div><div class="tm-tip" data-role="tip" hidden></div></div>
    </div>`;
    document.body.appendChild(el);
    st = {
      el, now, title: cfg.title, subtitle: cfg.subtitle, events: cfg.events || [], req: 0, off: [],
      sources: cfg.sources.map((s, i) => ({ ...s, color: s.color || COLORS[i % COLORS.length] })),
      candidates: cfg.candidates || [], data: [], history: [],
      x0: now - days * D, x1: now, init: [now - days * D, now],
      opt,
    };

    el.addEventListener('click', (e) => {
      if (e.target === el) return close();
      const b = e.target.closest('button'); if (!b) return;
      const span = st.x1 - st.x0;
      if (b.dataset.preset) setRange(st.now - Number(b.dataset.preset), st.now);
      if (b.dataset.remove) { const i = Number(b.dataset.remove); st.sources.splice(i, 1); st.data.splice(i, 1); render(); }
      switch (b.dataset.act) {
        case 'close': close(); break;
        case 'apply': {
          const f = Date.parse(el.querySelector('[name="from"]').value), t = Date.parse(el.querySelector('[name="to"]').value);
          if (f && t && t > f) setRange(f, t); else MP.components.toast('시작·종료 시각을 확인하세요.');
          break;
        }
        case 'back': if (st.history.length) { const [a, z] = st.history.pop(); setRange(a, z, false); } break;
        case 'reset': setRange(st.init[0], st.init[1]); break;
        case 'left': setRange(st.x0 - span / 2, st.x1 - span / 2); break;
        case 'right': setRange(st.x0 + span / 2, st.x1 + span / 2); break;
        case 'zin': setRange(st.x0 + span / 4, st.x1 - span / 4); break;
        case 'zout': setRange(st.x0 - span / 2, st.x1 + span / 2); break;
        case 'csv': csv(); break;
        default:
      }
    });
    el.addEventListener('change', (e) => {
      if (e.target.dataset.opt) { st.opt[e.target.dataset.opt] = e.target.checked; render(); }
      if (e.target.dataset.act === 'add' && e.target.value !== '') {
        const c = st.candidates[Number(e.target.value)];
        if (!st.sources.some((s) => s.label === c.label)) { st.sources.push({ ...c, color: COLORS[st.sources.length % COLORS.length] }); load(); }
        e.target.value = '';
      }
    });
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const onResize = () => render();
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    st.off.push(() => document.removeEventListener('keydown', onKey), () => window.removeEventListener('resize', onResize));
    bind();
    load();
  }

  function close() {
    if (!st) return;
    st.off.forEach((f) => f());
    st.el.remove();
    st = null;
  }

  MP.components.trendModal = { open, close };
})(window.MyPlant);
