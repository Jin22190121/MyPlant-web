/* =========================================================
   performance.js — 성능 분석 메뉴 (#/performance?id=...)
   * 펌프를 골라 성능분석을 바로 보는 화면. 내용은 상태감시의 '성능분석' 탭과 같음
     (js/pages/equipment-status/tab-performance.js 를 재사용)
   ========================================================= */
(function (MP) {
  const { esc } = MP.core.utils;

  MP.core.router.register({
    id: 'performance',
    path: '/performance',
    title: '성능 분석',

    async render(ctx) {
      const mineIds = (await MP.core.api.getMyEquipmentIds()) || [];
      const pumps = await MP.core.api.getEquipmentList({ kind: 'pump' });
      pumps.sort((a, b) => (mineIds.includes(b.id) - mineIds.includes(a.id)) || a.id.localeCompare(b.id));
      const selectedId = ctx.query.id || (pumps[0] && pumps[0].id);
      const eq = pumps.find((p) => p.id === selectedId);
      const opts = pumps.map((p) => `<option value="${esc(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${mineIds.includes(p.id) ? '★ ' : ''}${esc(p.id)} · ${esc(p.name)}</option>`).join('');

      return `
        <div class="page-header">
          <h1>성능 분석 <span class="text-muted">펌프</span></h1>
          <div class="toolbar toolbar--end">
            <select class="select" data-role="pump" aria-label="펌프 선택">${opts}</select>
            ${eq ? `<a class="btn" href="#/status/${encodeURIComponent(eq.id)}?tab=performance">상태감시에서 보기 →</a>` : ''}
          </div>
        </div>
        ${eq ? await MP.statusTabs.performance.render(eq, ctx) : '<p class="text-muted">펌프가 없습니다.</p>'}
      `;
    },

    mount(root) {
      const tab = root.querySelector('[data-tab-root="performance"]');
      if (tab) MP.statusTabs.performance.mount(tab);
      root.querySelector('[data-role="pump"]')?.addEventListener('change', (e) => {
        location.hash = '/performance?id=' + encodeURIComponent(e.target.value);
      });
    },
  });
})(window.MyPlant);
