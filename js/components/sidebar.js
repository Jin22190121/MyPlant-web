/* =========================================================
   sidebar.js — 내 기기 목록 (오른쪽 서랍, 2026-12-18)
   * 기본은 숨김. 상단 '내 기기' 캡슐 버튼이나 단축키 [ 로 열고 닫음 (Esc·바깥 클릭으로도 닫힘)
   * 기기를 고르면 지금 보던 상태감시 탭을 그대로 유지한 채 기기만 바뀌고, 목록은 닫힘
   * 고정(핀): 목록을 오른쪽에 계속 띄워 둠 (본문이 그만큼 좁아짐, 브라우저에 기억)
   * 묶음 = 설비유형, 정렬 = 위험도순(조치 → 주의 → 정상), 오른쪽 숫자 = 처리 중 이력 건 수, 이름 아래 = 운전 상태
   ========================================================= */
(function (MP) {
  const { esc, classLabel } = MP.core.utils;
  const store = () => MP.core.store;
  let filter = 'all'; // all | bad | cases

  const appEl = () => document.getElementById('app');
  const el = () => document.getElementById('sidebar');
  const isOpen = () => appEl().classList.contains('is-drawer-open');
  const curId = () => { const m = location.hash.match(/^#\/status\/([^/?]+)/); return m ? decodeURIComponent(m[1]) : null; };
  const curTab = () => { const m = location.hash.match(/[?&]tab=([\w-]+)/); return m ? m[1] : ''; };

  function setOpen(open) {
    appEl().classList.toggle('is-drawer-open', open);
    const btn = document.querySelector('[data-action="drawer"]');
    if (btn) btn.setAttribute('aria-expanded', String(open || !!store().get('drawerPinned')));
    if (open) el().querySelector('.drawer__search')?.focus({ preventScroll: true });
  }

  async function paint() {
    const host = el();
    if (!host) return;
    const [mine, open] = await Promise.all([MP.core.api.getMyEquipment(), MP.core.api.getOpenCaseCounts()]);
    const pinned = !!store().get('drawerPinned');
    const kw = (host.querySelector('.drawer__search')?.value || '').trim().toLowerCase();
    const rank = (s) => MP.config.statusOrder.indexOf(s);
    const nBad = mine.filter((e) => e.status === 'alarm' || e.status === 'caution').length;
    const nCases = mine.filter((e) => open[e.id]).length;
    const shown = mine.filter((e) =>
      (filter === 'all' || (filter === 'bad' ? (e.status === 'alarm' || e.status === 'caution') : open[e.id])) &&
      (!kw || `${e.id} ${e.name}`.toLowerCase().includes(kw)));
    const cur = curId();
    const tab = curTab();
    const groups = Object.keys(MP.config.equipmentClasses).map((cls) => {
      const items = shown.filter((e) => e.classCode === cls).sort((a, b) => rank(a.status) - rank(b.status) || a.id.localeCompare(b.id));
      if (!items.length) return '';
      return `<div class="drawer__group">${esc(classLabel(cls))}</div>${items.map((e) => `
        <a class="drawer__item ${e.id === cur ? 'is-current' : ''}" href="#/status/${encodeURIComponent(e.id)}${tab ? `?tab=${tab}` : ''}" ${e.id === cur ? 'aria-current="page"' : ''}>
          <span class="drawer__dot drawer__dot--${esc(e.status)}" title="${esc(MP.config.status[e.status]?.label || '')}">${MP.components.statusIcon(e.status, 15)}</span>
          <span class="drawer__name"><span>${esc(e.name)}</span><code>${esc(e.id)} ${MP.components.opChip(e.opState, true)}</code></span>
          ${open[e.id] ? `<span class="drawer__cases" title="처리 중 이력 ${open[e.id]}건">${MP.components.icon('cases', 12)}${open[e.id]}</span>` : ''}
        </a>`).join('')}`;
    }).join('');
    const chip = (k, label) => `<button class="drawer__chip ${filter === k ? 'is-active' : ''}" data-filter="${k}">${label}</button>`;
    const keepKw = host.querySelector('.drawer__search')?.value || '';
    const hadFocus = document.activeElement && document.activeElement.classList.contains('drawer__search');

    host.innerHTML = `<div class="drawer" role="region" aria-label="내 기기 목록">
      <div class="drawer__head">
        <b>내 기기 <span class="text-muted">${mine.length}</span></b>
        <span class="drawer__tools">
          <a class="cell-sub" href="#/my-equipment">편집</a>
          <button class="drawer__btn ${pinned ? 'is-active' : ''}" data-action="pin" aria-pressed="${pinned}" title="${pinned ? '고정 풀기 (위로 덮어 열기)' : '오른쪽에 계속 띄워 두기'}">${MP.components.icon('pin', 13)}${pinned ? '고정됨' : '고정'}</button>
          <button class="drawer__btn drawer__btn--x" data-action="close" title="닫기 (Esc)" aria-label="목록 닫기">${MP.components.icon('x', 14)}</button>
        </span>
      </div>
      <div class="drawer__filters">${chip('all', '전체')}${chip('bad', `이상만 ${nBad}`)}${chip('cases', `이력 있음 ${nCases}`)}</div>
      <input class="input drawer__search" placeholder="목록에서 찾기" aria-label="내 기기 목록에서 찾기" value="${esc(keepKw)}">
      <div class="drawer__list">${groups || '<p class="text-muted cell-sub drawer__empty">해당하는 기기가 없습니다</p>'}</div>
      <div class="drawer__foot text-muted cell-sub">기기를 고르면 보던 탭 그대로 바뀝니다 · 단축키 [</div>
    </div>`;
    if (hadFocus) { const s = host.querySelector('.drawer__search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  }

  MP.components.sidebar = {
    async render(host) {
      host.addEventListener('click', (e) => {
        const f = e.target.closest('[data-filter]');
        if (f) { filter = f.dataset.filter; paint(); return; }
        if (e.target.closest('[data-action="close"]')) { setOpen(false); if (store().get('drawerPinned')) store().set('drawerPinned', false); return; }
        if (e.target.closest('[data-action="pin"]')) { store().set('drawerPinned', !store().get('drawerPinned')); setOpen(false); paint(); return; }
        if (e.target.closest('.drawer__item') && !store().get('drawerPinned')) setOpen(false);
      });
      host.addEventListener('input', (e) => { if (e.target.classList.contains('drawer__search')) paint(); });
      document.getElementById('drawer-scrim')?.addEventListener('click', () => setOpen(false));
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) setOpen(false); });
      window.addEventListener('myplant:routechange', () => { if (!store().get('drawerPinned')) setOpen(false); paint(); });
      await paint();
    },
    repaint: paint,
    toggle() {
      if (store().get('drawerPinned')) { store().set('drawerPinned', false); setOpen(false); paint(); return; }
      setOpen(!isOpen());
    },
    close: () => setOpen(false),
  };
})(window.MyPlant);
