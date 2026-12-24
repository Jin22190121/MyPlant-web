/* =========================================================
   dashboard.js — Dashboard (첫 화면, 상단 메뉴 'Dashboard')
   * 맨 위: 오늘 할 일(이력 건: 검토·승인·목표일 임박·지속 모니터링) + 내 기기 상태 비율(도넛)
   * '내 기기 설정'에서 저장한 기기를 설비유형별로 묶어 상태 타일(바둑판)로 표시
   * 정렬: 기능위치순 / 위험도순 (store.dashboardSort, 브라우저에 기억)
   * 상태별 대수는 오른쪽 위 '내 기기 현황'(도넛)에서만. 제목 옆 시각 없음, '내 기기 상태' 옆 설명 없음 (2026-12-24)
   * (위쪽 큰 상태 칩은 2026-12-24 색 단순화로 뺌)
   * 타일 오른쪽 아래 '통지 N건' → CMTAS 통지조회 팝업 (statusTile.bindNotices)
   * 색 단순화 (2026-12-24 사용자 요청): 오늘 할 일 점 = 한 가지 색, 설비유형별 상태 칩 = 테두리만
   ========================================================= */
(function (MP) {
  const { card, dataTable, statusBadge, statusTile } = MP.components;
  const { esc, fmtDate, classLabel, statusLabel, statusRank } = MP.core.utils;

  function sortItems(items, mode) {
    return [...items].sort((a, b) =>
      mode === 'risk' ? statusRank(a.status) - statusRank(b.status) || a.id.localeCompare(b.id) : a.id.localeCompare(b.id));
  }

  function countChips(items, big) {
    return MP.config.statusOrder.map((s) => {
      const n = items.filter((e) => e.status === s).length;
      if (s === 'unknown' && !n) return ''; // 데이터 없음은 있을 때만 표시
      return `<span class="count-chip count-chip--${s} ${big ? 'count-chip--lg' : ''} ${n ? '' : 'is-zero'}" title="${esc(MP.config.status[s].desc || '')}">
        <span aria-hidden="true">${statusTile.icon(s)}</span> ${statusLabel(s)} <b>${n}</b></span>`;
    }).join('');
  }

  /** 오늘 할 일 카드 4개 (이력 건 기준, js/components/caseUi.js 의 todo)
   *  색은 아래 기기 타일과 같은 토큰 (2026-12-24 사용자 요청): 검토 대기 = 조치(빨강), 승인 대기·목표일 임박 = 주의(주황),
   *  지속 모니터링·0건 = 정상(초록) */
  function todoCards(t, user, lead) {
    const ui = MP.components.caseUi;
    const md = (x) => ui.dt(x).slice(0, 5);
    const eqShort = (c) => c.equipmentId.split('-').slice(1).join('-');
    const oldest = [...t.review].sort((a, b) => (a.firstAt < b.firstAt ? -1 : 1))[0];
    const appr = lead ? t.toApprove : t.waiting;
    const nPlan = appr.filter((c) => c.status === 'planApproval').length;
    const approver = !lead && ui.approverOf(user.id);
    const cards = [
      { label: '검토 대기·검토 중', n: t.review.length, tone: 'alarm', href: '#/cases?scope=mine',
        sub: oldest ? `자동 생성 · 가장 오래된 건 ${md(oldest.firstAt)}` : '새로 생긴 건이 없습니다' },
      { label: lead ? '내가 승인할 건' : '파트장 승인 대기', n: appr.length, tone: 'caution', href: lead ? '#/cases?scope=approve' : '#/cases?scope=mine',
        sub: appr.length ? `계획 ${nPlan} · 종결 ${appr.length - nPlan}${approver ? ` — ${approver.name} 파트장` : ''}` : '대기 중인 요청 없음' },
      { label: '조치 목표일 임박 (7일)', n: t.dueSoon.length, tone: 'caution', href: '#/cases?scope=mine&status=inProgress',
        sub: t.dueSoon.length ? t.dueSoon.slice(0, 2).map((c) => `${c.plan.type} ${ui.day(c.plan.due).slice(5).replace('-', '/')}`).join(' · ') : '임박한 조치 없음' },
      { label: '지속 모니터링', n: t.monitor.length, tone: 'normal', href: '#/cases?scope=mine&status=monitor',
        sub: t.monitor.length ? t.monitor.slice(0, 1).map((c) => `${eqShort(c)} ${c.tagItem} — ${ui.noAlarmDays(c)}일째 무경보`).join('') : '모니터링 중인 건 없음' },
    ];
    return cards.map((c) => `<a class="todo-card todo-card--${c.n ? c.tone : 'normal'}" href="${c.href}">
      <span class="todo-card__label"><i></i>${esc(c.label)}</span>
      <b class="todo-card__n">${c.n}</b>
      <span class="todo-card__sub">${esc(c.sub)}</span></a>`).join('');
  }

  /** 내 기기 상태 비율 도넛 */
  function donut(items) {
    const order = ['alarm', 'caution', 'normal', 'unknown'];
    const color = { alarm: '#e11d48', caution: '#f97316', normal: '#10b981', unknown: '#94a3b8' };
    const n = Object.fromEntries(order.map((s) => [s, items.filter((e) => e.status === s).length]));
    const total = items.length || 1;
    let off = 25;
    const arcs = order.filter((s) => n[s]).map((s) => {
      const len = (n[s] / total) * 100;
      const arc = `<circle cx="21" cy="21" r="15.9" fill="none" stroke="${color[s]}" stroke-width="5" stroke-dasharray="${len.toFixed(2)} ${(100 - len).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"/>`;
      off -= len;
      return arc;
    }).join('');
    const legend = order.filter((s) => s !== 'unknown' || n[s]).map((s) => `<li><span style="color:${color[s]}">${statusTile.icon(s)}</span> ${statusLabel(s)}<b>${n[s]}</b></li>`).join('');
    return `<svg class="donut" viewBox="0 0 42 42" role="img" aria-label="내 기기 ${items.length}대: ${order.map((s) => `${statusLabel(s)} ${n[s]}`).join(', ')}">
      <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--color-surface-alt)" stroke-width="5"/>${arcs}
      <text x="21" y="21" text-anchor="middle" class="donut__n">${items.length}</text><text x="21" y="27" text-anchor="middle" class="donut__u">대</text></svg>
      <ul class="donut__legend">${legend}</ul>`;
  }

  MP.core.router.register({
    id: 'dashboard',
    path: '/dashboard',
    title: 'Dashboard',

    async render() {
      const [mine, plants, user] = await Promise.all([MP.core.api.getMyEquipment(), MP.core.api.getPlants(), MP.core.api.getCurrentUser()]);
      const who = user ? `<span class="text-muted page-header__who">${esc(user.name)} · ${esc(user.team)}</span>` : '';

      if (!mine.length) {
        return `
          <div class="page-header"><h1>Dashboard ${who}</h1></div>
          <div class="card empty-state">
            <h2>등록된 내 기기가 없습니다</h2>
            <p class="text-muted">발전소 기기 목록에서 감시·관리할 기기를 선택해 저장하면 이곳에 상태가 표시됩니다.</p>
            <a class="btn btn--primary" href="#/my-equipment">내 기기 설정하기</a>
          </div>`;
      }

      const sort = MP.core.store.get('dashboardSort') || 'code';
      const plantName = Object.fromEntries(plants.map((p) => [p.id, p.name]));
      const plantShort = Object.fromEntries(plants.map((p) => [p.id, p.short || p.name]));
      const multiPlant = new Set(mine.map((e) => e.plantId)).size > 1;
      const ids = mine.map((e) => e.id);
      const alarms = (await MP.core.api.getAlarms()).filter((a) => ids.includes(a.equipmentId));
      const openCases = await MP.core.api.getOpenCaseCounts();
      const notices = await MP.core.api.getNoticeCounts(ids); // CMTAS 통지 건수 (타일 '통지 N건')
      const allCases = await MP.core.api.getCases();
      const lead = !!(MP.mock.users || []).find((u) => u.id === user.id && u.lead);
      const todo = MP.components.caseUi.todo(allCases, user.id);
      const todoTotal = todo.review.length + (lead ? todo.toApprove.length : todo.waiting.length) + todo.dueSoon.length + todo.monitor.length;
      const nCases = Object.entries(openCases).filter(([id]) => ids.includes(id)).reduce((a, [, n]) => a + n, 0);
      const plantNames = [...new Set(mine.map((e) => plantName[e.plantId]).filter(Boolean))];

      const sections = Object.keys(MP.config.equipmentClasses).map((cls) => {
        const items = sortItems(mine.filter((e) => e.classCode === cls), sort);
        if (!items.length) return '';
        return card({
          title: `${classLabel(cls)} (${items.length})`,
          actions: `<span class="count-chips count-chips--quiet">${countChips(items)}</span>`,
          body: `<div class="tile-grid">${items.map((e) => statusTile({
            id: e.id, name: e.name, status: e.status, opState: e.opState, plantName: multiPlant ? plantName[e.plantId] : '', plantShort: plantShort[e.plantId], notices: notices[e.id] || 0,
          })).join('')}</div>`,
        });
      }).join('');

      return `
        <div class="page-header dash-head">
          <div>
            <span class="eyebrow">MY PLANT · ${esc(plantNames.join(' · '))}</span>
            <h1>Dashboard</h1>
          </div>
        </div>

        <div class="dash-top">
          <section class="hero" aria-label="오늘 할 일">
            <div class="hero__head"><b>오늘 할 일 <span class="hero__total">${todoTotal}</span> 건</b><a href="#/cases">이력관리에서 모두 보기 →</a></div>
            <div class="hero__grid">${todoCards(todo, user, lead)}</div>
          </section>
          <section class="card donut-card" aria-label="내 기기 현황">
            <h2 class="donut-card__title">내 기기 현황</h2>
            ${donut(mine)}
            <div class="donut-card__foot">
              <span class="op-summary">${Object.keys(MP.config.opStates).map((k) => `${MP.components.opChip(k)} <b>${mine.filter((e) => (e.opState || 'run') === k).length}</b>`).join('')}</span>
              <span class="text-muted cell-sub">처리 중 이력 <b class="case-num">${nCases}</b>건 · <a href="#/cases?scope=mine">보기</a></span>
            </div>
          </section>
        </div>

        <div class="toolbar dash-tools">
          <b>내 기기 상태</b>
          <span style="margin-left:auto"></span>
          <div class="segmented" role="group" aria-label="정렬">
            <button class="btn ${sort === 'code' ? 'is-active' : ''}" data-sort="code">기능위치순</button>
            <button class="btn ${sort === 'risk' ? 'is-active' : ''}" data-sort="risk">위험도순</button>
          </div>
          <a class="btn" href="#/my-equipment">⭐ 내 기기 설정</a>
        </div>

        ${sections}

        ${card({
          title: '내 기기 최근 경보·이벤트',
          actions: '<a href="#/alarms">전체 보기</a>',
          body: dataTable({
            columns: [
              { key: 'time', label: '시각', format: fmtDate },
              { key: 'level', label: '등급', html: (r) => statusBadge(r.level) },
              { key: 'equipmentId', label: '기능위치' },
              { key: 'message', label: '내용' },
            ],
            rows: alarms.slice(0, 5),
            rowLink: (r) => `#/status/${r.equipmentId}`,
            empty: '경보가 없습니다',
          }),
        })}
      `;
    },

    mount(root) {
      root.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
        MP.core.store.set('dashboardSort', b.dataset.sort);
        MP.core.router.refresh();
      }));
      const offRows = MP.components.dataTable.bindRowLinks(root);
      const offNotices = MP.components.statusTile.bindNotices(root);
      return () => { if (typeof offRows === 'function') offRows(); offNotices(); };
    },
  });
})(window.MyPlant);
