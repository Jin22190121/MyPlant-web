/* =========================================================
   tab-performance.js — 성능분석 탭 (현재 펌프만)
   ---------------------------------------------------------
   * 시험성적서(기준) · 설계성적서(참고) 곡선 위에 현재 운전점과 최근 3개월 운전점을 겹쳐 표시
     - 양정-유량(H-Q), 축동력-유량(P-Q), 효율-유량(η-Q)
   * 같은 유량에서 기준곡선 대비: 양정비, 동력비, 효율차·효율비, 운전점(Q/Q_BEP)
   * 양정비 × 동력비 진단 지도로 추정 원인 설명 (js/core/judge.js)
   * '현재 운전점 vs 기준값' 표의 행 클릭 → 최근 3개월 운전점 시계열 팝업
   * 성능 분석 메뉴(#/performance)도 이 탭을 그대로 사용
   ========================================================= */
(function (MP) {
  const { card, svgChart, statusBadge } = MP.components;
  let lastPerf = null; // 팝업용 (행 클릭 시 사용)
  const { esc, fmt, fmtDate, classKind } = MP.core.utils;
  const { judge } = MP.core;

  /** 기준곡선(시험성적서)과 비교한 지표 계산 */
  function indicators(perf) {
    const at = MP.mock.pumpPerformanceInterp || ((pts, Q, k) => pts.reduce((a, b) => (Math.abs(b.flow - Q) < Math.abs(a.flow - Q) ? b : a))[k]);
    const c = perf.current;
    const Href = at(perf.test, c.flow, 'head');
    const Pref = at(perf.test, c.flow, 'power');
    const Eref = at(perf.test, c.flow, 'eta');
    return {
      Href, Pref, Eref,
      headRatio: c.head / Href,
      powerRatio: c.power / Pref,
      effDiff: c.eta - Eref,
      effRatio: c.eta / Eref,
      opPoint: c.flow / perf.bep.flow,
    };
  }

  function analyze(perf) {
    const k = indicators(perf);
    const st = {
      headRatio: judge.perfIndicator('headRatio', k.headRatio),
      powerRatio: judge.perfIndicator('powerRatio', k.powerRatio),
      effDiff: judge.perfIndicator('effDiff', k.effDiff),
      opPoint: judge.perfIndicator('opPoint', k.opPoint),
    };
    const worst = ['alarm', 'caution', 'normal'].find((s) => Object.values(st).includes(s));
    return { k, st, worst, d: judge.diagnose(k.headRatio, k.powerRatio) };
  }

  const PERF_ITEMS = { flow: ['유량 Q', 'm³/h', 0], head: ['양정 H', 'm', 1], power: ['축동력 P', 'kW', 0], eta: ['효율 η', '%', 1] };

  /** 운전점 이력 시계열 팝업 */
  function openPerfTrend(key) {
    const { eq, perf } = lastPerf;
    const mk = (kk) => ({
      label: `${PERF_ITEMS[kk][0]} (운전점, 환산)`, unit: PERF_ITEMS[kk][1], digits: PERF_ITEMS[kk][2],
      load: async (f, t) => perf.history.map((h) => [Date.parse(h.time), h[kk]]).filter((p) => p[0] >= f && p[0] <= t),
    });
    MP.components.trendModal.open({
      title: `${eq.name} — 운전점 이력`, subtitle: eq.id,
      sources: [mk(key)], candidates: Object.keys(PERF_ITEMS).filter((x) => x !== key).map(mk),
      days: 90, now: MP.mock.NOW || Date.now(),
    });
  }

  function curveChart(perf, key, label, unit, opts = {}) {
    const line = (pts) => pts.map((p) => [p.flow, p[key]]);
    const series = [
      { type: 'line', data: line(perf.design), color: 'var(--chart-2)', dash: true, label: '설계성적서' },
      { type: 'line', data: line(perf.test), color: 'var(--chart-1)', label: '시험성적서 (기준)' },
      { type: 'vline', data: [perf.bep.flow], texts: ['BEP'], color: 'var(--color-text-muted)' },
    ];
    if (perf.history.length) series.push({ type: 'points', data: perf.history.map((h) => [h.flow, h[key], `${fmtDate(h.time)} ${fmt(h[key], 1)}`]), color: 'var(--chart-history)', r: 3, label: '최근 3개월 운전점' });
    if (perf.current) series.push({ type: 'points', data: [[perf.current.flow, perf.current[key], `현재 ${fmt(perf.current[key], 1)} ${unit}`]], color: 'var(--chart-current)', r: 7, stroke: true, label: '현재 운전점' });
    return svgChart({ width: opts.w || 420, height: opts.h || 230, legend: opts.legend ?? false, x: { label: '유량 Q (m³/h)', min: 0 }, y: { label: `${label} (${unit})`, min: 0 }, series });
  }

  function diagMap(d) {
    const rows = ['high', 'normal', 'low'], cols = ['low', 'normal', 'high'];
    const rl = { high: '양정비 높음', normal: '양정비 정상', low: '양정비 낮음' };
    const cl = { low: '동력비 낮음', normal: '동력비 정상', high: '동력비 높음' };
    return `<table class="diag-map">
      <thead><tr><th></th>${cols.map((c) => `<th>${cl[c]}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr><th>${rl[r]}</th>${cols.map((c) => {
        const cell = judge.DIAG_MAP[`${r}-${c}`];
        const on = d && d.row === r && d.col === c;
        return `<td class="${on ? 'is-current' : ''} ${r === 'normal' && c === 'normal' ? 'is-ok' : ''}" title="${esc(cell.cause)}">${esc(cell.title)}${on ? '<div class="diag-map__here">● 현재</div>' : ''}</td>`;
      }).join('')}</tr>`).join('')}</tbody>
    </table>`;
  }

  MP.statusTabs.performance = {
    id: 'performance',
    label: '성능분석',
    icon: 'tab-perf',
    available: (eq) => (classKind(eq.classCode) === 'pump' ? true : '성능분석은 현재 펌프만 제공합니다. (전동기 등은 추후 추가)'),

    async render(eq) {
      const perf = await MP.core.api.getPumpPerformance(eq.id);
      if (!perf) return `<div data-tab-root="performance">${card({ body: '<p class="text-muted">성능곡선 데이터가 없습니다.</p>' })}</div>`;
      if (!perf.current) {
        return `<div data-tab-root="performance">
          ${card({ body: '<p class="text-muted">대기 기기라 현재 운전점이 없습니다. 정기시험 데이터가 연동되면 분석합니다.</p>' })}
          <div class="grid grid--3">
            ${card({ body: curveChart(perf, 'head', '양정 H', 'm') })}
            ${card({ body: curveChart(perf, 'power', '축동력 P', 'kW') })}
            ${card({ body: curveChart(perf, 'eta', '효율 η', '%') })}
          </div></div>`;
      }

      const { k, st, worst, d } = analyze(perf);
      const c = MP.config.perfCriteria;
      const cur = perf.current;
      lastPerf = { eq, perf };
      const ind = (label, v, digits, s, crit, unit = '') => `<div class="mini-kpi mini-kpi--inline is-${s}"><span>${esc(label)}</span><b>${v >= 0 && unit === '%p' ? '+' : ''}${fmt(v, digits)}<small> ${esc(unit)}</small> ${statusBadge(s)}</b><em>${esc(crit)}</em></div>`;

      return `<div data-tab-root="performance" class="fit fit--perf">
        <div class="perf-summary perf-summary--${worst} fit__cell--full">
          <div class="perf-summary__head">${statusBadge(worst)} <b>성능 판정</b> <span class="text-muted cell-sub">${fmtDate(cur.time)} · ${fmt(perf.speedRpm)} rpm 환산 · 기준: 시험성적서</span>
            <span class="chart-legend perf-legend"><span><i class="chart-legend__mark is-dash" style="--c:var(--chart-2)"></i>설계성적서</span><span><i class="chart-legend__mark" style="--c:var(--chart-1)"></i>시험성적서(기준)</span><span><i class="chart-legend__mark chart-legend__mark--points" style="--c:var(--chart-history)"></i>최근 3개월</span><span><i class="chart-legend__mark chart-legend__mark--points" style="--c:var(--chart-current)"></i>현재 운전점</span></span></div>
          <p>유량 <b>${fmt(cur.flow)} m³/h</b>(BEP의 ${fmt(k.opPoint * 100)}%)에서 기준 대비 양정 <b>${fmt(k.headRatio * 100, 1)}%</b>, 축동력 <b>${fmt(k.powerRatio * 100, 1)}%</b>, 효율 <b>${k.effDiff >= 0 ? '+' : ''}${fmt(k.effDiff, 1)}%p</b>
          → <b>추정 원인:</b> ${esc(d.cause)} <span class="text-muted">/ 권고: ${esc(d.action)}</span></p>
        </div>
        ${card({ title: '양정-유량 (H-Q)', className: 'fit__cell', body: curveChart(perf, 'head', '양정 H', 'm') })}
        ${card({ title: '축동력-유량 (P-Q)', className: 'fit__cell', body: curveChart(perf, 'power', '축동력 P', 'kW') })}
        ${card({ title: '효율-유량 (η-Q)', className: 'fit__cell', body: curveChart(perf, 'eta', '효율 η', '%') })}
        ${card({ title: '성능지표', className: 'fit__cell', body: `<div class="mini-kpis">
            ${ind('양정비 H/Href', k.headRatio, 3, st.headRatio, `주의 ≤${c.headRatio.caution} · 조치 ≤${c.headRatio.alarm}`)}
            ${ind('동력비 P/Pref', k.powerRatio, 3, st.powerRatio, `주의 ≥${c.powerRatio.caution} · 조치 ≥${c.powerRatio.alarm}`)}
            ${ind(`효율차 (효율비 ${fmt(k.effRatio, 3)})`, k.effDiff, 1, st.effDiff, `주의 ≤${c.effDiff.caution} · 조치 ≤${c.effDiff.alarm}`, '%p')}
            ${ind('운전점 Q/Q_BEP', k.opPoint, 2, st.opPoint, `권장 ${c.opPoint.min}~${c.opPoint.max}`)}
          </div><p class="text-muted cell-sub">※ 판정 기준은 예시 (config.js perfCriteria)</p>` })}
        ${card({ title: '진단 지도 (양정비 × 동력비)', className: 'fit__cell', body: diagMap(d) })}
        ${card({
          title: '현재 vs 기준 (행 클릭 = 추이)',
          className: 'fit__cell',
          body: `<table class="table table--compact">
            <thead><tr><th>항목</th><th class="num">현재</th><th class="num">기준</th><th class="num">비·차</th></tr></thead>
            <tbody>
              <tr class="is-clickable" data-perf-key="flow"><td>유량 Q</td><td class="num">${fmt(cur.flow)}</td><td class="num">BEP ${fmt(perf.bep.flow)}</td><td class="num">${fmt(k.opPoint, 2)}</td></tr>
              <tr class="is-clickable" data-perf-key="head"><td>양정 H (m)</td><td class="num">${fmt(cur.head, 1)}</td><td class="num">${fmt(k.Href, 1)}</td><td class="num">${fmt(k.headRatio, 3)}</td></tr>
              <tr class="is-clickable" data-perf-key="power"><td>축동력 P (kW)</td><td class="num">${fmt(cur.power)}</td><td class="num">${fmt(k.Pref)}</td><td class="num">${fmt(k.powerRatio, 3)}</td></tr>
              <tr class="is-clickable" data-perf-key="eta"><td>효율 η (%)</td><td class="num">${fmt(cur.eta, 1)}</td><td class="num">${fmt(k.Eref, 1)}</td><td class="num">${k.effDiff >= 0 ? '+' : ''}${fmt(k.effDiff, 1)}%p</td></tr>
            </tbody></table>`,
        })}
      </div>`;
    },

    mount(el) {
      el.addEventListener('click', (e) => {
        const tr = e.target.closest('[data-perf-key]');
        if (tr && lastPerf) openPerfTrend(tr.dataset.perfKey);
      });
    },

    async summary(eq) {
      if (MP.core.utils.classKind(eq.classCode) !== 'pump') return '<p class="text-muted">성능분석은 현재 펌프만 제공합니다.</p>';
      const perf = await MP.core.api.getPumpPerformance(eq.id);
      if (!perf || !perf.current) return '<p class="text-muted">대기 기기 — 현재 운전점 없음</p>';
      const { k, worst, d } = analyze(perf);
      return `<div class="perf-summary perf-summary--${worst}">
          <div class="perf-summary__head">${statusBadge(worst)} 양정 <b>${fmt(k.headRatio * 100, 1)}%</b> · 동력 <b>${fmt(k.powerRatio * 100, 1)}%</b> · 효율 <b>${k.effDiff >= 0 ? '+' : ''}${fmt(k.effDiff, 1)}%p</b></div>
          <p class="cell-sub"><b>추정 원인:</b> ${esc(d.cause)}</p></div>
        ${curveChart(perf, 'head', '양정 H', 'm', { w: 640, h: 210 })}`;
    },
  };
})(window.MyPlant);