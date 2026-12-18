/* =========================================================
   tab-daily.js — 상시감시 탭 (Daily 감시)
   * 왼쪽: 계측 현재값 표 (경보범위 μ±2σ, 범위 내 위치, 상태, 이탈 정도 σ). '이상 태그만' 필터
   * 오른쪽: 도면(번호 색 = 현재 상태) + 발생 중 경보
   * 행 클릭 → 시계열 팝업 (기본 7일)
   * 판정 규칙: js/core/judge.js 의 judge.tag
   ========================================================= */
(function (MP) {
  const { dataTable, statusBadge, equipmentDiagram } = MP.components;
  const { esc, fmt, fmtDate, statusLabel } = MP.core.utils;
  const { judge } = MP.core;

  function rangeBar(p, st) {
    const pos = judge.rangePosition(p);
    if (pos === null) return '<span class="text-muted">-</span>';
    const z = st.z == null ? '' : `${st.z >= 0 ? '+' : ''}${st.z.toFixed(1)}σ`;
    return `<span class="rangebar" title="막대: μ−4σ ~ μ+4σ · 초록 ±2σ 정상 · 주황 2~3σ 주의 · 빨강 3σ 밖 조치 · 현재 ${z}"><span class="rangebar__dot rangebar__dot--${st.status}" style="left:${pos * 100}%"></span></span>`;
  }

  const H = 3600000, D = 86400000;

  /** 상시감시 경보 발생 이력: 모든 태그, 최근 eventDays 일(오늘 포함), 최신 발생 순 (계산: api.getTagEvents → judge.tagEvents) */
  async function eventLog(eq) {
    if (eq.status === 'unknown') return [];
    const now = MP.mock.NOW || Date.now();
    const today0 = new Date(now); today0.setHours(0, 0, 0, 0);
    const winFrom = today0.getTime() - (MP.config.tagAlarm.eventDays - 1) * D;
    const events = await MP.core.api.getTagEvents(eq.id, winFrom, now);
    return events.map((e) => ({
      ...e,
      message: `${e.item} (${e.part}) ${e.peakZ >= 0 ? '상한' : '하한'} ${MP.config.tagAlarm.sigma}σ 초과 — 최대 ${e.peakZ >= 0 ? '+' : ''}${e.peakZ.toFixed(1)}σ${e.ongoing ? `, 현재 ${fmt(e.value, e.digits)} ${e.unit}` : ''}`,
    }));
  }

  /** 날짜·시각 표기 통일: 12/17 11:00 */
  const dt = (t) => fmtDate(t).slice(5, 16).replace('-', '/');
  const whenCell = (e) => `<span class="nowrap"><b>${dt(e.time)}</b></span>`;
  const stateCell = (e) => (e.ongoing ? '<b class="dev dev--alarm nowrap">진행 중</b>'
    : `<span class="text-muted nowrap">해제 ${dt(e.end)}</span>`);

  async function data(eq) {
    const [ov, alarms] = await Promise.all([MP.core.api.getEquipmentOverview(eq.id), MP.core.api.getAlarms({ equipmentId: eq.id })]);
    const rows = ov.points.map((p) => ({ ...p, judge: judge.tag(p) }));
    return { ov, alarms, rows };
  }

  const chips = (rows) => ['alarm', 'caution', 'normal', 'unknown'].map((s) => {
    const n = rows.filter((r) => r.judge.status === s).length;
    if (s === 'unknown' && !n) return '';
    return `<span class="count-chip count-chip--${s} ${n ? '' : 'is-zero'}">${statusLabel(s)} <b>${n}</b></span>`;
  }).join('');

  /** 이탈 정도: 주의·조치면 ▲/▼ σ배수 + 넘어선 경보한계 대비 % (+ 설계범위 초과 표시) */
  function devCell(p) {
    const j = p.judge;
    if (j.status !== 'alarm' && j.status !== 'caution') return `<span class="text-muted nowrap">${esc(j.text)}</span>`;
    const sg = (v) => (v >= 0 ? '+' : '');
    return `<b class="dev dev--${j.status} nowrap">${j.z >= 0 ? '▲' : '▼'} ${sg(j.z)}${j.z.toFixed(1)}σ</b>
      <span class="cell-sub nowrap">(한계 대비 ${sg(j.deviationPct)}${j.deviationPct.toFixed(1)}%)</span>
      ${j.beyondDesign ? '<div class="cell-sub dev--alarm">설계범위 초과</div>' : ''}`;
  }

  const columns = [
    { key: 'no', label: 'No', html: (p) => `<span class="pt-no">${p.no}</span>` },
    { key: 'item', label: '측정 항목 / PI Tag', html: (p) => `<span class="nowrap">${esc(p.item)} <span class="text-muted cell-sub">${esc(p.part)}</span></span><div class="nowrap"><code class="cell-sub">${esc(p.tagId)}</code></div>` },
    { key: 'value', label: '현재값', align: 'num', html: (p) => `<span class="nowrap"><b>${fmt(p.value, p.digits)}</b> <span class="text-muted cell-sub">${esc(p.unit)}</span></span>` },
    { key: 'range', label: `경보범위 (μ±${MP.config.tagAlarm.sigma}σ)`, align: 'num', html: (p) => `<span class="nowrap">${fmt(p.alarmMin, p.digits + 1)} ~ ${fmt(p.alarmMax, p.digits + 1)}</span>` },
    { key: 'bar', label: '위치', html: (p) => rangeBar(p, p.judge) },
    { key: 'status', label: '상태', html: (p) => statusBadge(p.judge.status) },
    { key: 'dev', label: '이탈 정도 (σ)', html: devCell },
    { key: 'importance', label: '중요도' },
  ];

  MP.statusTabs.daily = {
    id: 'daily',
    label: '상시감시',
    icon: 'tab-daily',

    async render(eq, ctx) {
      const { ov, alarms, rows } = await data(eq);
      const events = await eventLog(eq);
      const caseOf = MP.components.caseUi.byTag(await MP.core.api.getCases({ equipmentId: eq.id, open: true }));
      const onlyAbn = ctx.query.abn === '1';
      const shown = onlyAbn ? rows.filter((r) => r.judge.status === 'alarm' || r.judge.status === 'caution') : rows;
      return `<div data-tab-root="daily" data-trend-days="7" class="fit fit--daily">
        <section class="card fit__cell fit__scroll fit__cell--tall">
          <div class="card__title">
            <span>계측 현재값 <span class="text-muted cell-sub">기준 ${fmtDate(eq.updatedAt)} · 행 클릭 = 시계열</span></span>
            <span class="count-chips">${chips(rows)}
              <label class="cell-sub"><input type="checkbox" data-role="abn" ${onlyAbn ? 'checked' : ''}> 이상만</label></span>
          </div>
          ${dataTable({
            columns, rows: shown,
            rowClass: (p) => `row--${p.judge.status} is-clickable`,
            rowAttrs: (p) => ({ 'data-point': p.no, 'data-trend-key': p.key }),
            empty: '이상 태그가 없습니다',
          })}
          <p class="text-muted cell-sub">판정: ±${MP.config.tagAlarm.sigma}σ 이내 정상 · ${MP.config.tagAlarm.sigma}σ 초과 <b>주의</b> · ${MP.config.tagAlarm.actionSigma}σ 초과 또는 설계범위 초과 <b>조치</b>
            (μ·σ = 정상운전 기준기간 ${MP.config.tagAlarm.baselineFromDaysAgo}~${MP.config.tagAlarm.baselineToDaysAgo}일 전). 위치 막대 = μ−4σ~μ+4σ</p>
        </section>
        <section class="card fit__cell">
          <div class="card__title"><span>계측 위치 상태</span></div>
          ${equipmentDiagram({ classCode: eq.classCode, points: ov.points, statusByNo: Object.fromEntries(rows.map((r) => [r.no, r.judge.status])) })}
        </section>
        <section class="card fit__cell fit__scroll">
          <div class="card__title"><span>경보 발생 이력 <span class="text-muted cell-sub">최근 ${MP.config.tagAlarm.eventDays}일 · 최신순 · ${events.filter((e) => e.ongoing).length}건 진행 중</span></span><span class="text-muted cell-sub">행 클릭 = 시계열</span></div>
          ${dataTable({
            columns: [
              { key: 'time', label: '발생', html: whenCell },
              { key: 'level', label: '등급', html: (r) => `${statusBadge(r.level)}<div class="cell-sub">${stateCell(r)}</div>${r.ongoing ? `<div>${MP.components.caseUi.caseLink(caseOf[r.key])}</div>` : ''}` },
              { key: 'message', label: '내용', html: (r) => (r.no ? `<span class="pt-no">${r.no}</span> ` : '') + esc(r.message) },
            ],
            rows: events,
            rowClass: (r) => `${r.ongoing ? `row--${r.level}` : 'row--cleared'} is-clickable`,
            rowAttrs: (r) => (r.key ? { 'data-trend-key': r.key } : {}),
            empty: `최근 ${MP.config.tagAlarm.eventDays}일 동안 발생한 경보가 없습니다`,
          })}
        </section>
      </div>`;
    },

    mount(el, eqId, ctx) {
      el.querySelector('[data-role="abn"]')?.addEventListener('change', (e) => {
        const q = new URLSearchParams({ ...ctx.query, tab: 'daily' });
        e.target.checked ? q.set('abn', '1') : q.delete('abn');
        location.hash = `/status/${encodeURIComponent(eqId)}?${q}`;
      });
    },

    /** 모두보기용 요약: 이상 태그 위주 */
    async summary(eq) {
      const { rows } = await data(eq);
      const abn = rows.filter((r) => r.judge.status === 'alarm' || r.judge.status === 'caution');
      const list = (abn.length ? abn : rows.slice(0, 4)).sort((a, b) => Math.abs(b.judge.z || 0) - Math.abs(a.judge.z || 0));
      return `<div class="count-chips">${chips(rows)}</div>
        ${dataTable({
          columns: columns.filter((c) => ['no', 'item', 'value', 'status', 'dev'].includes(c.key)),
          rows: list,
          rowClass: (p) => `row--${p.judge.status} is-clickable`,
          rowAttrs: (p) => ({ 'data-point': p.no, 'data-trend-key': p.key }),
        })}
        <p class="text-muted cell-sub">${abn.length ? `이상 태그 ${abn.length}개` : '이상 태그 없음 — 주요 태그 일부 표시'}</p>`;
    },
  };
})(window.MyPlant);
