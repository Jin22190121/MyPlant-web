/* =========================================================
   cases.js — 이력관리 > 처리할 일 / 전체 이력 (#/cases)
   ---------------------------------------------------------
   * 이력 건 = 주의·조치가 난 '기기 + 태그' 하나 (자동 생성, 같은 기기·태그는 한 건)
   * 위: 처리 상태별 건수 (누르면 그 상태만) · 파트장이면 '승인 대기' 안내
   * 범위: 내 담당 / 팀 전체 / 전체 (파트장: 내 승인 대기 / 팀 전체 / 전체)
   * 표: 건번호·등급·기기·태그·감시 구분·발생·상태·다음 할 일·담당자 → 행 클릭 = 상세
   주소 예: #/cases?scope=team&status=monitor&eq=2135-431-M-PP02
   ========================================================= */
(function (MP) {
  const { dataTable, statusBadge, caseUi: ui } = MP.components;
  const { esc } = MP.core.utils;

  const link = (q) => `#/cases?${new URLSearchParams(Object.fromEntries(Object.entries(q).filter(([, v]) => v)))}`;

  MP.core.router.register({
    id: 'cases',
    path: '/cases',
    title: '이력관리',

    async render(ctx) {
      const api = MP.core.api;
      const [user, equipment, plants] = await Promise.all([api.getCurrentUser(), api.getEquipmentList(), api.getPlants()]);
      const lead = !!(MP.mock.users.find((u) => u.id === user.id) || {}).lead;
      const q = ctx.query;
      const scope = q.scope || (lead ? 'approve' : 'mine');
      const all = await api.getCases();
      const teamOf = (uid) => (ui.user(uid) || {}).team;
      const inScope = all.filter((c) =>
        scope === 'mine' ? c.owner === user.id
          : scope === 'team' ? teamOf(c.owner) === user.team
            : scope === 'approve' ? ['planApproval', 'closeApproval'].includes(c.status) && ui.canApprove(c, user.id)
              : true);
      const eqMap = Object.fromEntries(equipment.map((e) => [e.id, e]));
      const status = q.status || 'open';
      const kw = (q.kw || '').trim().toLowerCase();
      const rows = inScope.filter((c) =>
        (status === 'all' || (status === 'open' ? MP.config.cases.open.includes(c.status) : c.status === status)) &&
        (!q.eq || c.equipmentId === q.eq) &&
        (!q.plant || c.plantId === q.plant) &&
        (!q.src || c.sources.includes(q.src)) &&
        (!kw || `${c.id} ${c.equipmentId} ${(eqMap[c.equipmentId] || {}).name} ${c.tagItem} ${c.tagId}`.toLowerCase().includes(kw)));

      const S = MP.config.cases.statuses;
      const n = (st) => inScope.filter((c) => c.status === st).length;
      const nOpen = inScope.filter((c) => MP.config.cases.open.includes(c.status)).length;
      const board = [['open', '처리 중 전체', nOpen], ...Object.keys(S).map((k) => [k, S[k].label, n(k)])]
        .map(([k, label, cnt]) => `<a class="case-count case-count--${k === 'open' ? 'all' : S[k].tone} ${status === k ? 'is-active' : ''} ${cnt ? '' : 'is-zero'}"
          href="${link({ ...q, status: k })}" title="${esc(k === 'open' ? '종결 전 모든 건' : S[k].desc)}"><span>${esc(label)}</span><b>${cnt}</b></a>`).join('');

      const myApprovals = all.filter((c) => ['planApproval', 'closeApproval'].includes(c.status) && ui.canApprove(c, user.id)).length;
      const scopes = lead ? [['approve', `내 승인 대기 (${myApprovals})`], ['team', '팀 전체'], ['all', '전체']] : [['mine', '내 담당'], ['team', '팀 전체'], ['all', '전체']];
      const eqName = q.eq && eqMap[q.eq] ? `${eqMap[q.eq].name} (${q.eq})` : '';

      return `
        <div class="section-head">
          <h1>이력관리</h1>
          ${ui.sectionNav(scope === 'all' && status === 'all' ? 'all' : 'todo')}
          <div class="toolbar toolbar--end">
            <span class="text-muted cell-sub">${esc(user.name)} · ${esc(user.team)}${lead ? ' · 파트장' : ''}</span>
            <button class="btn" data-action="reset" title="화면 확인용 예시 데이터를 처음 상태로">↺ 예시 초기화</button>
          </div>
        </div>
        ${lead && myApprovals ? `<div class="notice">🔏 <b>파트장 승인 대기 ${myApprovals}건</b> — 조치 계획·종결 요청을 확인하고 승인 또는 반려하세요.</div>` : ''}
        ${!lead ? '<p class="text-muted cell-sub">주의·조치가 뜨면 이력 건이 자동으로 생깁니다. 같은 기기·같은 태그의 경보는 한 건에 모입니다. 조치 계획과 종결은 파트장 승인이 필요합니다.</p>' : ''}
        <div class="case-board">${board}</div>
        <div class="card">
          <div class="toolbar">
            <div class="segmented" role="group" aria-label="범위">
              ${scopes.map(([k, label]) => `<a class="btn ${scope === k ? 'is-active' : ''}" href="${link({ ...q, scope: k })}">${esc(label)}</a>`).join('')}
            </div>
            <select class="select" data-filter="plant" aria-label="호기">
              <option value="">전체 호기</option>
              ${plants.map((p) => `<option value="${esc(p.id)}" ${q.plant === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
            <select class="select" data-filter="src" aria-label="감시 구분">
              <option value="">상시·분기 모두</option>
              <option value="daily" ${q.src === 'daily' ? 'selected' : ''}>상시감시</option>
              <option value="quarterly" ${q.src === 'quarterly' ? 'selected' : ''}>분기감시</option>
            </select>
            <input class="input" data-filter="kw" placeholder="건번호·기기·태그 검색" value="${esc(q.kw || '')}">
            ${eqName ? `<span class="filter-chip">기기: ${esc(eqName)} <a href="${link({ ...q, eq: '' })}" title="해제">✕</a></span>` : ''}
            <span class="text-muted cell-sub" style="margin-left:auto">${rows.length}건</span>
          </div>
          ${dataTable({
            columns: [
              { key: 'id', label: '건번호', html: (c) => `<b class="nowrap">${esc(c.id)}</b>${c.reopenedFrom ? `<div class="cell-sub"><span class="reopen-chip" title="이전 건 ${esc(c.reopenedFrom)} 종결 후 같은 기기·태그에서 다시 발생">재발</span></div>` : ''}` },
              { key: 'level', label: '등급', html: (c) => statusBadge(c.level) },
              { key: 'eq', label: '기기', html: (c) => `<span class="nowrap">${esc((eqMap[c.equipmentId] || {}).name || '')}</span><div class="cell-sub text-muted nowrap">${esc(c.equipmentId)}</div>` },
              { key: 'tag', label: '측정 항목 / PI Tag', html: (c) => `<span class="nowrap">${esc(c.tagItem)} <span class="text-muted cell-sub">${esc(c.tagPart)}</span></span><div class="nowrap"><code class="cell-sub">${esc(c.tagId)}</code></div>` },
              { key: 'src', label: '감시', html: (c) => `<span class="nowrap">${ui.sourceChips(c.sources)}</span>` },
              { key: 'occ', label: '발생 (최초 / 최근)', html: (c) => `<span class="nowrap">${ui.dt(c.firstAt)}</span><div class="cell-sub text-muted nowrap">최근 ${ui.dt(c.lastAt)} · ${c.occurrences.length}회</div>` },
              { key: 'status', label: '처리 상태', html: (c) => ui.statusPill(c.status) },
              { key: 'next', label: '다음 할 일', html: (c) => ui.nextStep(c) },
              { key: 'owner', label: '담당자', html: (c) => `<span class="nowrap">${esc(ui.userName(c.owner))}</span>` },
            ],
            rows,
            rowLink: (c) => `#/cases/${encodeURIComponent(c.id)}`,
            rowClass: (c) => (c.status === 'new' ? 'row--new' : ''),
            empty: scope === 'approve' ? '승인 대기 중인 건이 없습니다' : '해당하는 이력 건이 없습니다',
          })}
        </div>`;
    },

    mount(root, ctx) {
      const set = (k, v) => { location.hash = link({ ...ctx.query, [k]: v }).slice(1); };
      root.querySelectorAll('select[data-filter]').forEach((el) => el.addEventListener('change', () => set(el.dataset.filter, el.value)));
      root.querySelector('input[data-filter="kw"]')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') set('kw', e.target.value); });
      root.querySelector('[data-action="reset"]')?.addEventListener('click', async () => {
        await MP.core.api.resetCases();
        MP.components.toast('예시 데이터를 처음 상태로 되돌렸습니다.');
        MP.core.router.refresh();
      });
      return MP.components.dataTable.bindRowLinks(root);
    },
  });
})(window.MyPlant);
