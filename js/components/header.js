/* =========================================================
   header.js — 상단 바 (2026-12-18 2차 개편)
   [로고 My 발전소 · 호기]  [주 메뉴 알약: Dashboard · 상태감시 · 경보기록 · 이력관리 · AI검색]  …  [검색 /] [내 기기 캡슐 ▾] [테마] [담당자 ▾]
   * 로고는 표시만 (홈 = Dashboard 메뉴 하나로 통일)
   * '내 기기' 캡슐 = 내 기기 수 + 조치·주의·정상 대수. 누르면 오른쪽에서 내 기기 목록(js/components/sidebar.js)이 열림 (단축키 [)
   * 주 메뉴는 js/config.js 의 menu, 담당자 메뉴 항목은 userMenu
   * 숫자(이상 대수, 진행 중 경보, 처리할 이력)는 화면을 옮길 때마다 다시 셈
   * 담당자 선택은 mock 화면 확인용. 백엔드 연동 시 로그인 사용자 표시로 바꾸면 됨
   ========================================================= */
(function (MP) {
  const { esc } = MP.core.utils;
  const store = () => MP.core.store;
  const api = () => MP.core.api;

  const ic = (n, z) => MP.components.icon(n, z);

  /** 지금 주소가 속한 주 메뉴 */
  function activeMenu() {
    const path = '/' + (location.hash.replace(/^#\/?/, '').split('?')[0] || '');
    return MP.config.menu.find((m) => (m.match || [m.path]).some((p) => path === p || path.startsWith(p + '/')));
  }

  function highlight(el) {
    const cur = activeMenu();
    el.querySelectorAll('[data-menu]').forEach((a) => {
      const on = !!cur && a.dataset.menu === cur.path;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    // 선택된 메뉴 뒤로 미끄러지는 밝은 바탕 (글라이더)
    const nav = el.querySelector('.hdr-nav');
    const on = nav && nav.querySelector('.is-active');
    if (nav) {
      nav.classList.toggle('has-active', !!on);
      if (on) { nav.style.setProperty('--gx', `${on.offsetLeft}px`); nav.style.setProperty('--gw', `${on.offsetWidth}px`); }
    }
  }

  /** 숫자 배지 다시 세기 */
  async function refreshCounts(el) {
    if (!el || !el.querySelector('.hdr')) return;
    const [user, mine, cases] = await Promise.all([api().getCurrentUser(), api().getMyEquipment(), api().getCases()]);
    const n = (st) => mine.filter((e) => e.status === st).length;
    el.querySelector('[data-count="mine"]').textContent = mine.length;
    const caps = el.querySelector('[data-role="mine-dots"]');
    caps.innerHTML = ['alarm', 'caution', 'normal'].map((st) => `<span class="hdr-cap__n hdr-cap__n--${st}" title="${MP.core.utils.statusLabel(st)} ${n(st)}대">${n(st)}</span>`).join('');
    const set = (sel, cnt, title) => {
      const b = el.querySelector(sel);
      if (!b) return;
      b.textContent = cnt;
      b.hidden = !cnt;
      b.title = title;
    };
    const todo = user ? MP.components.caseUi.todo(cases, user.id) : { actionable: 0 };
    set('[data-badge="todo"]', todo.actionable, `지금 처리할 이력 건 ${todo.actionable}건`);
    const live = await api().getActiveAlarmCount(mine.map((e) => e.id));
    set('[data-badge="alarms"]', live, `내 기기에서 지금 진행 중인 경보 ${live}건`);
  }

  const themeIcon = () => ic(store().get('theme') === 'dark' ? 'sun' : 'moon', 17);

  MP.components.header = {
    async render(el) {
      const [users, cur, all] = await Promise.all([api().getUsers(), api().getCurrentUser(), api().getEquipmentList()]);
      const isLead = !!(MP.mock.users || []).find((u) => u.id === cur.id && u.lead);
      const options = users.map((u) =>
        `<option value="${esc(u.id)}" ${u.id === cur.id ? 'selected' : ''}>${esc(u.name)} · ${esc(u.team)} (${esc(u.role)})</option>`).join('');
      const nav = MP.config.menu.map((m) => `<a class="hdr-nav__link ${m.accent ? 'hdr-nav__link--accent' : ''}" data-menu="${esc(m.path)}" href="#${esc(m.path)}">
          <span class="hdr-nav__ic">${ic(m.icon, 17)}</span><span>${esc(m.label)}</span>${m.badge ? `<span class="hdr-badge hdr-badge--${esc(m.badge)}" data-badge="${esc(m.badge)}" hidden></span>` : ''}</a>`).join('');
      const userLinks = MP.config.userMenu.filter((m) => !m.dev || MP.config.devMode)
        .map((m) => `<a class="hdr-menu__link ${m.group ? 'hdr-menu__link--sub' : ''}" href="#${esc(m.path)}">${ic(m.icon, 16)}${esc(m.label)}${m.dev ? ' <small class="text-muted">개발용</small>' : ''}</a>`).join('');
      const eqOptions = all.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');
      const plants = await api().getPlants();
      const minePlants = [...new Set((await api().getMyEquipment()).map((e) => e.plantId))];
      const sub = plants.filter((p) => minePlants.includes(p.id)).map((p) => p.name).join(' · ') || plants.map((p) => p.name).join(' · ');

      el.innerHTML = `<div class="hdr">
        <div class="hdr-brand" aria-label="${esc(MP.config.appName)}">
          <img src="assets/img/logo.svg" alt="" width="34" height="34">
          <span class="hdr-brand__txt"><b>${esc(MP.config.appName)}</b><small>${esc(sub)}</small></span>
        </div>
        <nav class="hdr-nav" aria-label="주 메뉴">${nav}<span class="hdr-nav__glider" aria-hidden="true"></span></nav>
        <div class="hdr-spacer"></div>
        <form class="hdr-search" data-role="search" role="search">
          ${ic('search', 16)}
          <input list="hdr-eq-list" name="q" placeholder="기기 검색" aria-label="기기 검색 (기능위치·기기명)" autocomplete="off">
          <kbd title="단축키">/</kbd>
          <datalist id="hdr-eq-list">${eqOptions}</datalist>
        </form>
        <button class="hdr-cap" data-action="drawer" aria-controls="sidebar" aria-expanded="false" title="내 기기 목록 (단축키 [)">
          <span class="hdr-cap__ic">${ic('layers', 16)}</span>
          <span class="hdr-cap__lbl">내 기기 <b data-count="mine"></b></span>
          <span class="hdr-cap__dots" data-role="mine-dots"></span>
          <span class="hdr-cap__chev">${ic('chevronDown', 14)}</span>
        </button>
        <button class="hdr-icon" data-action="theme" title="밝게/어둡게" aria-label="테마 바꾸기">${themeIcon()}</button>
        <details class="hdr-user">
          <summary title="담당자·개인 설정">
            <span class="hdr-user__avatar" aria-hidden="true">${esc((cur.name || '?').slice(0, 1))}</span>
            <span class="hdr-user__who"><b>${esc(cur.name)}</b><small>${esc(cur.team)}${isLead ? ' · 파트장' : ''}</small></span>${ic('chevronDown', 14)}
          </summary>
          <div class="hdr-menu">
            <label class="hdr-menu__field"><span class="text-muted cell-sub">담당자 바꾸기 (화면 확인용)</span>
              <select class="select" data-action="user" aria-label="담당자 선택">${options}</select></label>
            ${userLinks}
          </div>
        </details>
      </div>`;

      el.querySelector('[data-action="drawer"]').onclick = () => MP.components.sidebar.toggle();
      el.querySelector('[data-action="theme"]').onclick = (e) => {
        store().set('theme', store().get('theme') === 'dark' ? 'light' : 'dark');
        e.currentTarget.innerHTML = themeIcon();
      };
      el.querySelector('[data-action="user"]').onchange = (e) => store().set('userId', e.target.value);
      const details = el.querySelector('.hdr-user');
      details.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => { details.open = false; }));

      // 검색: 기능위치를 고르면 그 기기의 상태감시, 여러 개면 전체 기기 찾기로
      const form = el.querySelector('[data-role="search"]');
      const input = form.querySelector('input');
      const go = () => {
        const v = input.value.trim();
        if (!v) return;
        const exact = all.find((e) => e.id === v);
        const hits = exact ? [exact] : all.filter((e) => e.id.includes(v) || e.name.toLowerCase().includes(v.toLowerCase()));
        input.value = '';
        input.blur();
        location.hash = hits.length === 1 ? `/status/${encodeURIComponent(hits[0].id)}` : `/equipment?q=${encodeURIComponent(v)}`;
      };
      form.addEventListener('submit', (e) => { e.preventDefault(); go(); });
      input.addEventListener('change', () => { if (all.some((e) => e.id === input.value)) go(); });

      // 한 번만 거는 것들: 단축키(/ 검색, [ 내 기기 목록), 바깥 클릭으로 담당자 메뉴 닫기, 화면 이동 시 메뉴 강조·숫자 갱신
      if (!this.bound) {
        this.bound = true;
        document.addEventListener('keydown', (e) => {
          if (e.target.closest('input, textarea, select, [contenteditable]')) return;
          if (e.key === '/') { e.preventDefault(); document.querySelector('.hdr-search input')?.focus(); }
          if (e.key === 'Escape') document.querySelector('.hdr-user')?.removeAttribute('open');
          if (e.key === '[') MP.components.sidebar.toggle();
        });
        document.addEventListener('click', (e) => {
          const d = document.querySelector('.hdr-user');
          if (d && d.open && !d.contains(e.target)) d.open = false;
        });
        window.addEventListener('myplant:routechange', () => {
          const h = document.getElementById('header');
          highlight(h);
          refreshCounts(h);
        });
      }
      highlight(el);
      await refreshCounts(el);
    },
    refreshCounts: () => refreshCounts(document.getElementById('header')),
  };
})(window.MyPlant);
