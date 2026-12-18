/* =========================================================
   case-report.js — 이력관리 보고서 (인쇄·PDF 저장용, 공기업 문서 양식으로 단순하게)
   ---------------------------------------------------------
   ① 이력 건 보고서  #/cases/:id/report
   ② 기간 요약 보고서 #/cases-summary?q=2026-Q4&scope=team
   * 오른쪽 위 결재란(담당 · 파트장), 번호 붙은 항목, 검은 실선 표
   * [인쇄 / PDF 저장] = 브라우저 인쇄 (A4 세로). 메뉴·버튼은 인쇄되지 않음 (assets/css/pages.css @media print)
   ========================================================= */
(function (MP) {
  const { caseUi: ui, svgChart } = MP.components;
  const { esc, fmt, classLabel, statusLabel } = MP.core.utils;
  const C = () => MP.config.cases;

  const v = (x) => (x === null || x === undefined || x === '' ? '-' : esc(x));
  const tr = (cells) => `<tr>${cells.map(([k, val, span]) => `<th>${esc(k)}</th><td${span ? ` colspan="${span}"` : ''}>${val}</td>`).join('')}</tr>`;

  /** 결재란: [[직위, 이름, 일자], ...] */
  const signBox = (cols) => `<table class="rpt-sign">
    <tr><th rowspan="3" class="rpt-sign__label">결<br>재</th>${cols.map(([r]) => `<th>${esc(r)}</th>`).join('')}</tr>
    <tr>${cols.map(([, n]) => `<td class="rpt-sign__name">${n ? esc(n) : ''}</td>`).join('')}</tr>
    <tr>${cols.map(([, , d]) => `<td class="rpt-sign__date">${d ? esc(d) : ''}</td>`).join('')}</tr>
  </table>`;

  const toolbar = (back, title) => `<div class="rpt-toolbar no-print">
    <a class="btn" href="${back}">← 돌아가기</a>
    <span class="text-muted cell-sub">${esc(title)} · A4 세로 · 인쇄 창에서 'PDF로 저장'을 고르면 파일로 저장됩니다</span>
    <button class="btn btn--primary" data-action="print">🖨 인쇄 / PDF 저장</button>
  </div>`;

  /* ---------- ① 이력 건 보고서 ---------- */
  MP.core.router.register({
    id: 'case-report',
    path: '/cases/:id/report',
    title: '이력 건 보고서',

    async render(ctx) {
      const api = MP.core.api;
      const c = await api.getCase(ctx.params.id);
      if (!c) return '<div class="card"><h1>이력 건을 찾을 수 없습니다</h1></div>';
      const eq = await api.getEquipment(c.equipmentId);
      const [plants, trend] = await Promise.all([api.getPlants(), api.getTagTrend(eq.id, c.tagKey, 90)]);
      const plant = (plants.find((p) => p.id === eq.plantId) || {}).name;
      const owner = ui.user(c.owner), approver = ui.approverOf(c.owner);
      const okClose = (c.approvals || []).filter((a) => a.step === 'close' && a.status === 'approved').pop();
      const okPlan = (c.approvals || []).filter((a) => a.step === 'plan' && a.status === 'approved').pop();
      const s = c.snapshot || {};
      const d = s.digits ?? 1;
      const sg = (x) => (x >= 0 ? '+' : '');
      const chart = trend.length ? svgChart({
        width: 680, height: 200,
        x: { format: (t) => ui.day(t).slice(5).replace('-', '/') }, y: { label: s.unit },
        series: [
          { type: 'band', data: trend.map(([t]) => [t, s.alarmMin, s.alarmMax]), label: `경보범위 μ±${MP.config.tagAlarm.sigma}σ` },
          { type: 'line', data: trend, color: '#1f2937', label: c.tagItem },
        ],
      }) : '';
      const dec = (C().decisions[c.decision] || {}).label;
      const plan = c.plan, res = c.result;
      let no = 0;
      const h = (t) => `<h2>${++no}. ${esc(t)}</h2>`;

      return `${toolbar(`#/cases/${encodeURIComponent(c.id)}`, '이력 건 보고서')}
      <article class="rpt">
        <header class="rpt-head">
          <div>
            <div class="rpt-org">${esc(plant)} · ${esc(owner ? owner.team : '')}</div>
            <h1 class="rpt-title">설비 이상 이력관리 보고서</h1>
          </div>
          ${signBox([['담당', owner && owner.name, ui.day(c.closeRequest ? c.closeRequest.at : c.createdAt).slice(2).replace(/-/g, '.')],
            ['파트장', okClose || okPlan ? approver && approver.name : '', okClose ? ui.day(okClose.at).slice(2).replace(/-/g, '.') : okPlan ? ui.day(okPlan.at).slice(2).replace(/-/g, '.') : '']])}
        </header>
        <table class="rpt-meta">${tr([['문서번호', esc(c.id)], ['작성일', ui.day(MP.mock.clock())], ['처리 상태', esc(C().statuses[c.status].label)]])}</table>

        ${h('개요')}
        <table class="rpt-table">
          ${tr([['호기', v(plant)], ['계통', `${v(eq.systemCode)} ${v(eq.system)}`]])}
          ${tr([['기능위치', v(eq.id)], ['기기명', v(eq.name)]])}
          ${tr([['설비유형', v(classLabel(eq.classCode))], ['모델', v(MP.mock.modelOf(eq))]])}
          ${tr([['PI Tag', v(c.tagId)], ['측정 항목', `${v(c.tagItem)} (${v(c.tagPart)})`]])}
        </table>

        ${h('발생 현황')}
        <table class="rpt-table">
          ${tr([['감시 구분', c.sources.map((x) => (x === 'daily' ? '상시감시' : '분기감시')).join(' · ')], ['등급', esc(statusLabel(c.level))]])}
          ${tr([['최초 발생', ui.dt(c.firstAt)], ['최근 발생', `${ui.dt(c.lastAt)} (총 ${c.occurrences.length}회)`]])}
          ${tr([['상시감시 근거', s.value != null ? `값 ${fmt(s.value, d)} ${esc(s.unit)}, 경보범위 ${fmt(s.alarmMin, d + 1)}~${fmt(s.alarmMax, d + 1)}${s.z != null ? `, ${sg(s.z)}${fmt(s.z, 1)}σ` : ''} → ${esc(statusLabel(s.dailyLevel || 'normal'))}` : '-', 3]])}
          ${tr([['분기감시 근거', s.alarmDays != null ? `경보 일수 ${s.alarmDays}/${s.period || 90}일, R² ${fmt(s.r2, 2)} → ${esc(statusLabel(s.quarterlyLevel || 'normal'))}` : '-', 3]])}
          ${c.reopenedFrom ? tr([['재발', `${esc(c.reopenedFrom)} 종결 후 다시 발생`, 3]]) : ''}
        </table>
        ${chart ? `<figure class="rpt-fig">${chart}<figcaption>[그림 1] ${esc(c.tagItem)} 최근 90일 추이 (음영 = 경보범위)</figcaption></figure>` : ''}

        ${h('분석 및 판단')}
        <table class="rpt-table">
          ${tr([['분석 내용', v(c.analysis && c.analysis.text), 3]])}
          ${tr([['추정 원인', v(c.analysis && ui.modeLabel(c.analysis.failureMode))], ['판단', v(dec)]])}
          ${c.monitor ? tr([['지속 모니터링', `${ui.day(c.monitor.startAt)} 시작 · ${v(c.monitor.note)}${c.status === 'monitor' ? ` · 현재 ${ui.noAlarmDays(c)}일째 무경보` : ''}`, 3]]) : ''}
        </table>

        ${plan ? `${h('조치 계획')}
        <table class="rpt-table">
          ${tr([['조치 유형', v(plan.type)], ['수행 시기', v(plan.outage)]])}
          ${tr([['조치 내용', v(plan.detail), 3]])}
          ${tr([['조치 담당', v(ui.userName(plan.owner))], ['목표일', ui.day(plan.due)]])}
          ${tr([['CMTAS 통지', v(plan.cmtasNotice)], ['계획 승인', okPlan ? `${esc(ui.userName(okPlan.by))} ${ui.day(okPlan.at)}` : '승인 전']])}
        </table>` : ''}

        ${h('조치 결과 및 효과')}
        <table class="rpt-table">
          ${res ? `${tr([['완료일', ui.day(res.doneAt)], ['작업오더', v(res.workOrder)]])}
          ${tr([['발견 사항', v(res.findings), 3]])}
          ${tr([['수행 작업', v(res.work), 3]])}
          ${tr([['교체 부품', v(res.parts)], ['확정 원인', v(ui.modeLabel(res.causeConfirmed))]])}` : tr([['조치 결과', plan ? '조치 진행 중' : '해당 없음', 3]])}
          ${tr([['효과', v(c.effect), 3]])}
          ${tr([['종결 의견', v(c.closeRequest && c.closeRequest.reason), 3]])}
        </table>

        ${h('처리 경과')}
        <table class="rpt-table rpt-table--list">
          <thead><tr><th>일시</th><th>처리자</th><th>내용</th></tr></thead>
          <tbody>${c.events.map((e) => `<tr><td>${ui.dt(e.at)}</td><td>${esc(ui.userName(e.by))}</td><td>${esc(e.text)}</td></tr>`).join('')}</tbody>
        </table>
        <p class="rpt-end">— 끝 —</p>
      </article>`;
    },
    mount(root) {
      root.querySelector('[data-action="print"]')?.addEventListener('click', () => window.print());
    },
  });

  /* ---------- ② 기간 요약 보고서 ---------- */
  const quarters = () => {
    const out = [];
    for (let y = 2026; y >= 2025; y -= 1) for (let q = 4; q >= 1; q -= 1) out.push(`${y}-Q${q}`);
    return out;
  };
  const range = (key) => {
    const [y, q] = key.split('-Q').map(Number);
    const from = Date.parse(`${y}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01T00:00:00+09:00`);
    const to = q === 4 ? Date.parse(`${y + 1}-01-01T00:00:00+09:00`) : Date.parse(`${y}-${String(q * 3 + 1).padStart(2, '0')}-01T00:00:00+09:00`);
    return [from, to];
  };

  MP.core.router.register({
    id: 'case-summary',
    path: '/cases-summary',
    title: '기간 보고서',

    async render(ctx) {
      const api = MP.core.api;
      const qk = ctx.query.q || '2026-Q4';
      const scope = ctx.query.scope || 'team';
      const [from, to] = range(qk);
      const [user, all, equipment, modes] = await Promise.all([api.getCurrentUser(), api.getCases(), api.getEquipmentList(), api.getFailureModes()]);
      const teamOf = (uid) => (ui.user(uid) || {}).team;
      const eqName = Object.fromEntries(equipment.map((e) => [e.id, e.name]));
      const inScope = all.filter((c) => scope === 'all' || teamOf(c.owner) === user.team);
      const occurred = inScope.filter((c) => Date.parse(c.firstAt) >= from && Date.parse(c.firstAt) < to);
      const openNow = inScope.filter((c) => C().open.includes(c.status));
      const closedIn = inScope.filter((c) => c.closedAt && Date.parse(c.closedAt) >= from && Date.parse(c.closedAt) < to);
      const lead = MP.mock.users.find((u) => u.lead && u.team === user.team);
      const S = C().statuses;

      const cnt = (list, f) => list.filter(f).length;
      const srcRow = (label, f) => `<tr><th>${label}</th>${['caution', 'alarm'].map((lv) => `<td>${cnt(occurred, (c) => f(c) && c.level === lv)}</td>`).join('')}<td><b>${cnt(occurred, f)}</b></td></tr>`;
      const modeCount = {};
      [...occurred, ...closedIn].forEach((c) => {
        const m = (c.result && c.result.causeConfirmed) || (c.analysis && c.analysis.failureMode);
        if (m) modeCount[m] = (modeCount[m] || 0) + 1;
      });
      const repeat = Object.entries(occurred.reduce((a, c) => ({ ...a, [c.equipmentId]: (a[c.equipmentId] || 0) + 1 }), {}))
        .filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
      let no = 0;
      const h = (t) => `<h2>${++no}. ${esc(t)}</h2>`;

      return `<div class="section-head no-print"><h1>이력관리</h1>${ui.sectionNav('report')}</div>
      <div class="rpt-toolbar no-print">
          <a class="btn" href="#/cases">← 처리할 일</a>
          <select class="select" data-q>${quarters().map((k) => `<option ${k === qk ? 'selected' : ''}>${k}</option>`).join('')}</select>
          <div class="segmented"><a class="btn ${scope === 'team' ? 'is-active' : ''}" href="#/cases-summary?q=${qk}&scope=team">${esc(user.team)}</a><a class="btn ${scope === 'all' ? 'is-active' : ''}" href="#/cases-summary?q=${qk}&scope=all">전체</a></div>
          <span class="text-muted cell-sub" style="margin-left:auto">A4 세로</span>
          <button class="btn btn--primary" data-action="print">🖨 인쇄 / PDF 저장</button>
        </div>
        <article class="rpt">
          <header class="rpt-head">
            <div><div class="rpt-org">${esc(scope === 'all' ? '전체 부서' : user.team)}</div>
              <h1 class="rpt-title">${qk.replace('-Q', '년 ')}분기 설비 이상 이력관리 현황</h1></div>
            ${signBox([['담당', user.lead ? '' : user.name, ''], ['파트장', lead ? lead.name : '', '']])}
          </header>
          <table class="rpt-meta">${tr([['대상 기간', `${ui.day(from)} ~ ${ui.day(to - 1)}`], ['작성일', ui.day(MP.mock.clock())], ['작성', esc(user.name)]])}</table>

          ${h('요약')}
          <ul class="rpt-bullets">
            <li>기간 중 새로 발생한 이력 건 <b>${occurred.length}건</b> (조치 ${cnt(occurred, (c) => c.level === 'alarm')}건, 주의 ${cnt(occurred, (c) => c.level === 'caution')}건)</li>
            <li>기간 중 종결 <b>${closedIn.length}건</b>, 현재 처리 중 <b>${openNow.length}건</b> (승인 대기 ${cnt(openNow, (c) => S[c.status].tone === 'approve')}건)</li>
            <li>2건 이상 발생한 기기 <b>${repeat.length}대</b></li>
          </ul>

          ${h('발생 현황 (감시 구분 · 등급별)')}
          <table class="rpt-table rpt-table--grid">
            <thead><tr><th>구분</th><th>주의</th><th>조치</th><th>계</th></tr></thead>
            <tbody>
              ${srcRow('상시감시만', (c) => c.sources.length === 1 && c.sources[0] === 'daily')}
              ${srcRow('분기감시만', (c) => c.sources.length === 1 && c.sources[0] === 'quarterly')}
              ${srcRow('상시·분기 모두', (c) => c.sources.length === 2)}
              ${srcRow('계', () => true)}
            </tbody>
          </table>

          ${h('처리 현황 (현재)')}
          <table class="rpt-table rpt-table--grid">
            <thead><tr>${Object.keys(S).map((k) => `<th>${esc(S[k].label)}</th>`).join('')}</tr></thead>
            <tbody><tr>${Object.keys(S).map((k) => `<td>${cnt(inScope, (c) => c.status === k)}</td>`).join('')}</tr></tbody>
          </table>

          ${h('원인(고장모드)별 건수')}
          <table class="rpt-table rpt-table--grid">
            <thead><tr><th>코드</th><th>고장모드</th><th>건수</th></tr></thead>
            <tbody>${Object.entries(modeCount).sort((a, b) => b[1] - a[1]).map(([m, n]) => `<tr><td>${esc(m)}</td><td class="tl">${esc((modes.find((x) => x.code === m) || {}).label || '')}</td><td>${n}</td></tr>`).join('') || '<tr><td colspan="3">-</td></tr>'}</tbody>
          </table>

          ${h('반복 발생 기기 (2건 이상)')}
          <table class="rpt-table rpt-table--grid">
            <thead><tr><th>기능위치</th><th>기기명</th><th>건수</th></tr></thead>
            <tbody>${repeat.map(([id, n]) => `<tr><td>${esc(id)}</td><td class="tl">${esc(eqName[id])}</td><td>${n}</td></tr>`).join('') || '<tr><td colspan="3">-</td></tr>'}</tbody>
          </table>

          ${h('처리 중인 건')}
          <table class="rpt-table rpt-table--list">
            <thead><tr><th>건번호</th><th>기기</th><th>측정 항목</th><th>등급</th><th>상태</th><th>경과</th></tr></thead>
            <tbody>${openNow.map((c) => `<tr><td>${esc(c.id)}</td><td>${esc(eqName[c.equipmentId])}<br><small>${esc(c.equipmentId)}</small></td><td>${esc(c.tagItem)}</td><td>${esc(statusLabel(c.level))}</td><td>${esc(S[c.status].label)}${c.status === 'monitor' ? ` (${ui.noAlarmDays(c)}일째 무경보)` : ''}</td><td>${Math.max(0, ui.daysBetween(c.firstAt, new Date(MP.mock.clock()).toISOString()))}일</td></tr>`).join('') || '<tr><td colspan="6">-</td></tr>'}</tbody>
          </table>

          ${h('기간 중 종결 건')}
          <table class="rpt-table rpt-table--list">
            <thead><tr><th>건번호</th><th>기기</th><th>원인</th><th>조치</th><th>종결일</th></tr></thead>
            <tbody>${closedIn.map((c) => { const sm = ui.summaryOf(c); return `<tr><td>${esc(c.id)}</td><td>${esc(eqName[c.equipmentId])}</td><td>${esc(sm.cause.split(' — ')[0])}</td><td>${esc(sm.action)}</td><td>${ui.day(c.closedAt)}</td></tr>`; }).join('') || '<tr><td colspan="5">-</td></tr>'}</tbody>
          </table>
          <p class="rpt-end">— 끝 —</p>
        </article>`;
    },
    mount(root, ctx) {
      root.querySelector('[data-action="print"]')?.addEventListener('click', () => window.print());
      root.querySelector('[data-q]')?.addEventListener('change', (e) => { location.hash = `/cases-summary?q=${e.target.value}&scope=${ctx.query.scope || 'team'}`; });
    },
  });
})(window.MyPlant);
