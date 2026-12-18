/* =========================================================
   tab-quarterly.js — 분기감시 탭 (분기·반기 추세 감시)
   * 기간: 3개월(기본) / 6개월 — 주소 ?period=90|180
   * 판정 3단계 정상·주의·조치 (judge.quarterly, 기준값 config.quarterly) — 태그별로 ①② 중 높은 단계
       ① 다빈도·지속 경보: 일별 값이 경보범위(μ±2σ) 밖인 날이 분기 90일 중 30일 초과 (반기 180일 중 60일) → 조치
       ② 추세: 기간 일별 값의 선형회귀 결정계수 R²
          0~0.09 상관 거의 없음(정상) · 0.09~0.49 약한 상관(주의) · 0.49~1.0 강한 상관(조치)
   * 왼쪽: 태그별 경보 일수·R²·추이(작은 그래프)·판정
   * 오른쪽: 요약 수치 + 고장·정비 이력(통지데이터, CMTAS 연동)
   * 행 클릭 → 시계열 팝업 (선택 기간, 추세선 R², 고장·정비 시점 표시)
   ========================================================= */
(function (MP) {
  const { dataTable, sparkline, statusBadge } = MP.components;
  const { esc, fmt, fmtDate } = MP.core.utils;
  const { judge } = MP.core;

  const arrow = (s) => (s.r2 < MP.config.quarterly.r2Threshold ? '→' : s.slope > 0 ? '↗' : '↘');
  const r2Cell = (s) => `<b class="${s.trendLevel !== 'normal' ? `dev dev--${s.trendLevel}` : ''}">${fmt(s.r2, 2)}</b><div class="text-muted cell-sub nowrap">${esc(s.r2Label)}</div>`;
  const sg = (v) => (v >= 0 ? '+' : '');
  /**
   * 추세 변화: 회귀선 기준 기간 동안 변한 양 → σ 배수(태그끼리 비교 가능)와 실제 단위(현장 감각) 함께 표시.
   * 추세가 의미 있을 때(R² ≥ 0.09)만 "설계한계 도달 예상"을 덧붙임 (같은 속도로 계속 변한다고 가정)
   */
  const trendCell = (s) => {
    if (s.changeSigma == null) return '-';
    const strong = s.r2 >= MP.config.quarterly.r2Threshold;
    const cls = strong ? `dev dev--${s.trendLevel}` : 'text-muted';
    let eta = '';
    if (strong && s.daysToLimit != null) {
      eta = s.daysToLimit === 0 ? '<div class="cell-sub dev--alarm nowrap">설계한계 초과</div>'
        : s.daysToLimit <= 365 ? `<div class="cell-sub nowrap" title="같은 속도로 계속 변할 때 설계${s.limitSide === 'max' ? '상한' : '하한'} 도달 예상">설계${s.limitSide === 'max' ? '상한' : '하한'}까지 ~<b>${Math.round(s.daysToLimit)}일</b></div>` : '';
    }
    return `<span class="nowrap ${cls}">${arrow(s)} <b>${sg(s.changeSigma)}${fmt(s.changeSigma, 1)}σ</b></span>
      <div class="cell-sub text-muted nowrap">${sg(s.change)}${fmt(s.change, s.point.digits + 1)} ${esc(s.point.unit)}</div>${eta}`;
  };
  /** 마지막 경보일: "오늘 / N일 전" (날짜는 표시하지 않음) */
  const lastAlarmCell = (s) => {
    if (!s.recent) return '<span class="text-muted">없음</span>';
    const ago = Math.round(((MP.mock.NOW || Date.now()) - s.recent) / 86400000);
    return `<span class="nowrap"><b>${ago <= 0 ? '오늘' : `${ago}일 전`}</b></span>`;
  };
  // 경보 일수: 기간 전체 일수 대비 (분기 90일, 반기 180일). 한도 초과면 조치 색
  const daysCell = (s) => `<span class="nowrap" title="한도 ${s.limitDays}일 초과 시 조치"><b class="${s.byFreq ? `dev dev--${s.freqLevel}` : ''}">${s.alarmDays}</b><span class="text-muted cell-sub"> / ${s.period}일</span></span>`;
  const verdict = (s) => `<span class="nowrap">${statusBadge(s.level)}${s.abnormal ? `<div class="cell-sub text-muted" title="${esc(s.reason)}">근거 ${[s.freqLevel !== 'normal' && '①', s.trendLevel !== 'normal' && '②'].filter(Boolean).join('')}</div>` : ''}</span>`;
  const count = (stats, level) => stats.filter((x) => x.level === level).length;

  async function data(eq, period) {
    const ov = await MP.core.api.getEquipmentOverview(eq.id);
    const [series, allHistory] = await Promise.all([
      Promise.all(ov.points.map((p) => MP.core.api.getTagTrend(eq.id, p.key, period))),
      MP.core.api.getFailureHistory(eq.id),
    ]);
    const from = (MP.mock.NOW || Date.now()) - period * 86400000;
    const stats = ov.points.map((p, i) => ({ point: p, series: series[i], ...judge.quarterly(p, series[i], period), period }));
    return { stats, allHistory, inPeriod: allHistory.filter((h) => Date.parse(h.date) >= from), from };
  }

  const kpi = (label, value, unit, cls = '') => `<div class="mini-kpi ${cls}"><span>${esc(label)}</span><b>${fmt(value)}</b><small>${esc(unit)}</small></div>`;

  MP.statusTabs.quarterly = {
    id: 'quarterly',
    label: '분기감시',
    icon: 'tab-quarterly',

    async render(eq, ctx) {
      const period = ctx.query.period === '180' ? 180 : 90;
      const { stats, allHistory, inPeriod, from } = await data(eq, period);
      const caseOf = MP.components.caseUi.byTag(await MP.core.api.getCases({ equipmentId: eq.id, open: true }));
      const noData = !stats.length || !stats[0].series.length;
      const c = MP.config.quarterly;
      const limit = Math.round(c.alarmDaysPerQuarter * (period / 90));
      const nAlarm = count(stats, 'alarm'), nCaution = count(stats, 'caution');
      const freq = stats.filter((x) => x.byFreq).length;
      const trend = stats.filter((x) => x.trendLevel !== 'normal').length;
      const link = (p) => `#/status/${encodeURIComponent(eq.id)}?tab=quarterly&period=${p}`;

      return `<div data-tab-root="quarterly" data-trend-days="${period}" class="fit fit--quarterly">
        <section class="card fit__cell fit__scroll fit__cell--tall">
          <div class="card__title">
            <span>태그별 판정 <span class="text-muted cell-sub">행 클릭 = 시계열 (${period}일)</span></span>
            <div class="segmented">
              <a class="btn ${period === 90 ? 'is-active' : ''}" href="${link(90)}">3개월 (분기)</a>
              <a class="btn ${period === 180 ? 'is-active' : ''}" href="${link(180)}">6개월 (반기)</a>
            </div>
          </div>
          ${noData ? '<p class="text-muted">대기 기기라 기간 추이 데이터가 없습니다. (정기시험 데이터 연동 예정)</p>' : dataTable({
            columns: [
              { key: 'no', label: 'No', html: (s) => `<span class="pt-no">${s.point.no}</span>` },
              { key: 'item', label: '측정 항목', html: (s) => `<span class="nowrap">${esc(s.point.item)}</span><div class="text-muted cell-sub nowrap">${esc(s.point.part)}</div>` },
              { key: 'alarmDays', label: `① 경보 일수 (/${period}일)`, align: 'num', html: daysCell },
              { key: 'recent', label: '마지막 경보일', html: lastAlarmCell },
              { key: 'spark', label: `추이 (${period}일)`, html: (s) => sparkline(s.series, { lo: s.point.alarmMin, hi: s.point.alarmMax, width: 84 }) },
              { key: 'r2', label: '② 결정계수 R²', align: 'num', html: r2Cell },
              { key: 'slope', label: `추세 변화 (${period}일)`, html: trendCell },
              { key: 'abnormal', label: '판정', html: (s) => verdict(s) + (s.abnormal && caseOf[s.point.key] ? `<div>${MP.components.caseUi.caseLink(caseOf[s.point.key])}</div>` : '') },
            ],
            rows: stats,
            rowClass: (s) => `is-clickable row--${s.level}`,
            rowAttrs: (s) => ({ 'data-point': s.point.no, 'data-trend-key': s.point.key }),
          })}
          <p class="text-muted cell-sub">판정 = ①② 중 높은 단계. ① 일별 값이 경보범위(μ±${MP.config.tagAlarm.sigma}σ) 밖인 날이 ${period}일 중 ${limit}일 초과 → <b>조치</b>
            · ② 선형회귀 R² ${c.r2Bands[1].min}~${c.r2Bands[2].min} 약한 상관 → <b>주의</b>, ${c.r2Bands[2].min} 이상 강한 상관 → <b>조치</b> (${c.r2Bands[1].min} 미만 상관 거의 없음 = 정상).
            추세 변화 = 회귀선 기준 ${period}일 동안 변한 양을 σ 배수와 실제 단위로 표시, 설계한계 도달 일수는 같은 속도가 계속된다는 가정의 예상치</p>
        </section>
        <section class="card fit__cell">
          <div class="card__title"><span>기간 요약 (${period}일)</span></div>
          <div class="mini-kpis">
            ${kpi('조치 태그', nAlarm, `/ ${stats.length}개`, nAlarm ? 'is-alarm' : '')}
            ${kpi('주의 태그', nCaution, `/ ${stats.length}개`, nCaution ? 'is-caution' : '')}
            ${kpi(`① 다빈도 경보 (>${limit}일)`, freq, '개', freq ? 'is-alarm' : '')}
            ${kpi(`② 추세 (R² ≥ ${c.r2Threshold})`, trend, '개', trend ? 'is-caution' : '')}
            ${kpi('기간 내 고장·정비', inPeriod.length, '건')}
            ${kpi('전체 이력', allHistory.length, '건')}
          </div>
        </section>
        <section class="card fit__cell fit__scroll">
          <div class="card__title"><span>고장·정비 이력 (통지데이터)</span><span class="text-muted cell-sub">CMTAS 연동</span></div>
          ${dataTable({
            columns: [
              { key: 'date', label: '일자' },
              { key: 'type', label: '구분' },
              { key: 'mode', label: '고장 모드' },
              { key: 'action', label: '조치', html: (h) => `${esc(h.action)}<div class="text-muted cell-sub">${esc(h.woNo)} · 정지 ${fmt(h.downtimeH)}h</div>` },
            ],
            rows: allHistory,
            rowClass: (h) => (Date.parse(h.date) >= from ? 'row--in-period' : ''),
            empty: '이력이 없습니다',
          })}
        </section>
      </div>`;
    },

    async summary(eq) {
      const { stats, allHistory } = await data(eq, 90);
      const abn = stats.filter((s) => s.abnormal).sort((a, b) => (a.level === b.level ? 0 : a.level === 'alarm' ? -1 : 1));
      const last = allHistory[0];
      return `<div class="mini-kpis mini-kpis--row mini-kpis--4">
          ${kpi('조치 태그', count(stats, 'alarm'), `/ ${stats.length}개`, count(stats, 'alarm') ? 'is-alarm' : '')}
          ${kpi('주의 태그', count(stats, 'caution'), `/ ${stats.length}개`, count(stats, 'caution') ? 'is-caution' : '')}
          ${kpi('① 다빈도 경보', abn.filter((s) => s.byFreq).length, '개')}
          ${kpi('고장·정비 이력', allHistory.length, '건')}
        </div>
        ${abn.length ? dataTable({
          columns: [
            { key: 'no', label: 'No', html: (s) => `<span class="pt-no">${s.point.no}</span>` },
            { key: 'item', label: '주의·조치 태그', html: (s) => `${esc(s.point.item)} <span class="text-muted cell-sub">${esc(s.point.part)}</span>` },
            { key: 'alarmDays', label: '경보 일수', align: 'num', html: daysCell },
            { key: 'r2', label: 'R²', align: 'num', html: r2Cell },
            { key: 'level', label: '판정', html: verdict },
          ],
          rows: abn,
          rowClass: (s) => `is-clickable row--${s.level}`,
          rowAttrs: (s) => ({ 'data-point': s.point.no, 'data-trend-key': s.point.key }),
        }) : '<p class="text-muted">최근 3개월 주의·조치 태그 없음</p>'}
        <p class="cell-sub">${last ? `최근 이력: <b>${esc(last.date)}</b> ${esc(last.type)} — ${esc(last.mode)} (${esc(last.action)})` : '<span class="text-muted">고장·정비 이력 없음</span>'}</p>`;
    },
  };
})(window.MyPlant);
