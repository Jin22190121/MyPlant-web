/* =========================================================
   overview.js — 기기정보 탭 (EPRI PMBD 처럼 기기 기본 정보를 한 곳에)
   * 왼쪽: 설비유형별 도면 + 계측 위치 번호(현재 상태 색)
   * 오른쪽: 기본 정보(PMBD 분류) + 계측 포인트 표(부위·항목·단위·PI Tag ID·명칭·설계 정상범위·경보범위·중요도)
   * 경보범위 = 정상운전 기준기간 평균 μ ± 2σ (config.tagAlarm)
   * 표 행 / 도면 번호 클릭 → 시계열 팝업
   * 모두보기 요약(summary) = 도면 + 기본 정보 (2026-12-21)
   ========================================================= */
(function (MP) {
  const { dataTable, equipmentDiagram } = MP.components;
  const { esc, fmt, classLabel, classKind } = MP.core.utils;
  const impClass = { 상: 'imp imp--high', 중: 'imp imp--mid', 하: 'imp imp--low' };

  const statusMap = (points) => Object.fromEntries(points.map((p) => [p.no, MP.core.judge.tag(p).status]));

  function specHtml(eq, pf, cls = 'kv kv--2col') {
    const r = eq.rated || {};
    const pump = classKind(eq.classCode) === 'pump';
    return `<dl class="${cls}">
      <dt>설비유형</dt><dd>${esc(classLabel(eq.classCode))}</dd>
      <dt>계통</dt><dd>${esc(eq.systemCode)} ${esc(eq.system)}</dd>
      <dt>제작사/모델</dt><dd>${esc(pf.maker)} / ${esc(pf.model)}</dd>
      <dt>설치 연도</dt><dd>${esc(pf.installYear)}</dd>
      ${pump ? `<dt>정격 유량</dt><dd>${fmt(r.flow)} m³/h</dd><dt>정격 양정</dt><dd>${fmt(r.head)} m</dd>` : ''}
      <dt>정격 동력</dt><dd>${fmt(r.power)} kW</dd>
      <dt>정격 회전수</dt><dd>${fmt(r.speed)} rpm</dd>
      <dt>중요도</dt><dd>${esc(pf.criticality)}</dd>
      <dt>운전 빈도</dt><dd>${esc(pf.dutyCycle)}</dd>
      <dt>운전 환경</dt><dd>${esc(pf.serviceCondition)}</dd>
      <dt>안전 등급</dt><dd>${esc(pf.safetyClass)}</dd>
    </dl>`;
  }

  MP.statusTabs.overview = {
    id: 'overview',
    label: '기기정보',
    icon: 'tab-info',

    async render(eq) {
      const ov = await MP.core.api.getEquipmentOverview(eq.id);
      const { sigma: k, baselineFromDaysAgo: bf, baselineToDaysAgo: bt } = MP.config.tagAlarm;
      const table = dataTable({
        columns: [
          { key: 'no', label: 'No', html: (p) => `<span class="pt-no">${p.no}</span>` },
          { key: 'part', label: '계측 부위' },
          { key: 'item', label: '측정 항목' },
          { key: 'unit', label: '단위' },
          { key: 'tagId', label: 'PI Tag ID', html: (p) => `<code>${esc(p.tagId)}</code>` },
          { key: 'tagName', label: 'PI Tag 명칭' },
          { key: 'range', label: '설계 정상범위', align: 'num', format: (_, p) => `${fmt(p.normalMin, p.digits)} ~ ${fmt(p.normalMax, p.digits)}` },
          { key: 'alarm', label: `경보범위 (μ±${k}σ)`, align: 'num', html: (p) => `<b>${fmt(p.alarmMin, p.digits + 1)} ~ ${fmt(p.alarmMax, p.digits + 1)}</b>` },
          { key: 'importance', label: '중요도', html: (p) => `<span class="${impClass[p.importance]}">${esc(p.importance)}</span>` },
        ],
        rows: ov.points,
        rowClass: () => 'is-clickable',
        rowAttrs: (p) => ({ 'data-point': p.no, 'data-trend-key': p.key }),
      });

      return `<div data-tab-root="overview" data-trend-days="30" class="fit fit--overview">
        <section class="card fit__cell">
          <div class="card__title"><span>도면 · 계측 위치</span><span class="text-muted cell-sub">번호 색 = 현재 상태 · 번호 클릭 = 시계열</span></div>
          ${equipmentDiagram({ classCode: eq.classCode, points: ov.points, statusByNo: statusMap(ov.points) })}
        </section>
        <section class="card fit__cell">
          <div class="card__title"><span>기본 정보 <span class="text-muted cell-sub">(PMBD 분류 · 가상)</span></span></div>
          ${specHtml(eq, ov.profile)}
        </section>
        <section class="card fit__cell fit__cell--wide fit__scroll">
          <div class="card__title"><span>주요 계측 포인트 (${ov.points.length})</span><span class="text-muted cell-sub">행 클릭 = 시계열 차트</span></div>
          ${table}
          <p class="text-muted cell-sub">경보범위 = 정상운전 기준기간(${bf}~${bt}일 전) 1시간 값의 평균 μ ± ${k}σ. 설계 정상범위는 제작사·설계 기준 (참고)</p>
        </section>
      </div>`;
    },

    /** 모두보기용 요약: 도면 + 그 아래 기본 정보 (2열 4칸, 2026-12-21 사용자 요청) */
    async summary(eq) {
      const ov = await MP.core.api.getEquipmentOverview(eq.id);
      return `${equipmentDiagram({ classCode: eq.classCode, points: ov.points, statusByNo: statusMap(ov.points) })}
        <div class="ov-sum">
          <div class="ov-sum__ttl">기본 정보 <span class="text-muted cell-sub">(PMBD 분류 · 가상)</span></div>
          ${specHtml(eq, ov.profile, 'kv kv--sum')}
        </div>`;
    },
  };
})(window.MyPlant);
