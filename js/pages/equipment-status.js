/* =========================================================
   equipment-status.js — 상태감시 (#/status/:id, 상단 메뉴 '상태감시')
   ---------------------------------------------------------
   화면 구성
     ① 머리 카드: 경로·이름·상태, 탭, ‹ › 이전·다음 내 기기, 내 기기 ☆
        (다른 기기는 상단 '☰ 내 기기' 목록이나 검색으로)
     ② 탭: 모두보기 / 기기정보 / 상시감시 / 분기감시 / 성능분석 / 이력
          탭 하나 = 파일 하나 (js/pages/equipment-status/*.js)
          탭 순서·처음 탭: js/config.js 의 statusTabs, statusDefaultTab
   * 한 화면에 들어오도록 각 탭은 화면 높이에 맞춘 격자(.fit) 안에서 표만 스크롤
   * data-trend-key 가 붙은 요소(표 행, 도면 번호)를 누르면 시계열 팝업이 열림
   주소 예: #/status/2135-431-M-PP02?tab=quarterly&period=180
   ========================================================= */
(function (MP) {
  const { statusBadge } = MP.components;
  const { esc, classLabel } = MP.core.utils;

  const tabsOf = () => MP.config.statusTabs.map((id) => MP.statusTabs[id]).filter(Boolean);
  const isAvailable = (tab, eq) => !tab.available || tab.available(eq) === true;

  /** 계측 태그 시계열 팝업 열기 (모든 탭에서 공용) */
  MP.statusTabs.openTagTrend = async function (eqId, key, days = 30) {
    const api = MP.core.api;
    const [eq, ov, hist] = await Promise.all([api.getEquipment(eqId), api.getEquipmentOverview(eqId), api.getFailureHistory(eqId)]);
    const mk = (p) => ({
      label: `${p.no}. ${p.item} (${p.part})`, unit: p.unit, digits: p.digits,
      alarmMin: p.alarmMin, alarmMax: p.alarmMax, mean: p.mean, sigma: p.sigma, k: MP.config.tagAlarm.sigma, ka: MP.config.tagAlarm.actionSigma,
      normalMin: p.normalMin, normalMax: p.normalMax,
      load: (f, t) => api.getTagSeries(eqId, p.key, f, t),
    });
    const p = ov.points.find((x) => x.key === key);
    if (!p) return;
    MP.components.trendModal.open({
      title: `${eq.name} — ${p.item} (${p.part})`,
      subtitle: `${eq.id} · ${p.tagId}`,
      sources: [mk(p)],
      candidates: ov.points.filter((x) => x !== p).map(mk),
      events: hist.map((h) => ({ t: Date.parse(h.date), label: `${h.type} ${h.woNo}` })),
      days,
      now: MP.mock.NOW || Date.now(),
      opt: { reg: days >= 90 }, // 분기·반기 조회는 추세선(R²)을 켜서 엶
    });
  };

  MP.core.router.register({
    id: 'equipment-status',
    path: '/status/:id',
    title: '상태감시',

    async render(ctx) {
      const eq = await MP.core.api.getEquipment(ctx.params.id);
      if (!eq) return `<div class="card"><h1>기기를 찾을 수 없습니다</h1><a href="#/dashboard">Dashboard로</a></div>`;
      MP.core.store.set('lastStatusId', eq.id);

      const [mine, plants, cases] = await Promise.all([MP.core.api.getMyEquipment(), MP.core.api.getPlants(), MP.core.api.getCases({ equipmentId: eq.id, open: true })]);
      const isMine = mine.some((e) => e.id === eq.id);
      // 이전·다음 내 기기 (내 기기 목록과 같은 순서: 설비유형 → 위험도 → 기능위치)
      const rank = (st) => MP.config.statusOrder.indexOf(st);
      const clsOrder = Object.keys(MP.config.equipmentClasses);
      const order = [...mine].sort((a, b) => clsOrder.indexOf(a.classCode) - clsOrder.indexOf(b.classCode) || rank(a.status) - rank(b.status) || a.id.localeCompare(b.id));
      const pos = order.findIndex((e) => e.id === eq.id);
      const tabQ = ctx.query.tab ? `?tab=${encodeURIComponent(ctx.query.tab)}` : '';
      const navLink = (e, label, sym) => e
        ? `<a class="btn" href="#/status/${encodeURIComponent(e.id)}${tabQ}" title="${label}: ${esc(e.name)} (${esc(e.id)})" aria-label="${label}">${sym}</a>`
        : `<span class="btn" aria-disabled="true" aria-label="${label} 없음">${sym}</span>`;
      const prev = pos > 0 ? order[pos - 1] : (pos === -1 ? order[0] : null);
      const next = pos >= 0 && pos < order.length - 1 ? order[pos + 1] : null;
      const plantName = (plants.find((p) => p.id === eq.plantId) || {}).name || eq.plantId;

      const tabs = tabsOf();
      let active = ctx.query.tab || MP.config.statusDefaultTab;
      const cur = tabs.find((t) => t.id === active && isAvailable(t, eq)) || tabs.find((t) => isAvailable(t, eq));
      active = cur.id;

      const qs = (tab) => `#/status/${encodeURIComponent(eq.id)}?tab=${tab}`;
      const tabBar = tabs.map((t) => isAvailable(t, eq)
        ? `<a class="seg-tab ${t.id === active ? 'is-active' : ''}" data-tab="${esc(t.id)}" href="${qs(t.id)}">${MP.components.icon(t.icon, 16)}${esc(t.label)}${t.id === 'cases' && cases.length ? ` <span class="tab-count" title="처리 중 이력 ${cases.length}건">${cases.length}</span>` : ''}</a>`
        : `<span class="seg-tab is-disabled" data-tab="${esc(t.id)}" title="${esc(t.available(eq))}">${MP.components.icon(t.icon, 16)}${esc(t.label)}</span>`).join('');

      return `
        <div class="status-head status-head--${esc(eq.status)}">
          <div class="status-head__title">
            <div class="status-head__path text-muted">${esc(plantName)} (${esc(eq.plantId)}) › ${esc(classLabel(eq.classCode))} › ${esc(eq.systemCode)} ${esc(eq.system)}
              ${cases.length ? ` · <a class="status-cases" href="#/cases?scope=all&eq=${encodeURIComponent(eq.id)}" title="이 기기의 처리 중 이력 건">${MP.components.icon('cases', 12)} 처리 중 이력 ${cases.length}건</a>` : ''}</div>
            <h1><span class="status-head__mark" title="기기 상태: ${esc(MP.core.utils.statusLabel(eq.status))}">${MP.components.statusIcon(eq.status, 18)}<span>${esc(MP.core.utils.statusLabel(eq.status))}</span></span>${esc(eq.name)} <span class="text-muted status-head__id">${esc(eq.id)}</span>${MP.components.opChip(eq.opState)}</h1>
          </div>
          <nav class="seg-tabs" aria-label="감시 구분">${tabBar}</nav>
          <div class="toolbar toolbar--end">
            <span class="eq-nav" aria-label="내 기기 넘겨 보기">
              ${navLink(prev, '이전 내 기기', MP.components.icon('chevronLeft', 16))}
              <span class="eq-nav__pos">내 기기<br><b>${pos >= 0 ? `${pos + 1} / ${order.length}` : `- / ${order.length}`}</b></span>
              ${navLink(next, '다음 내 기기', MP.components.icon('chevronRight', 16))}
            </span>
            <button class="btn eq-star ${isMine ? 'btn--primary' : ''}" data-action="toggle-mine" title="${isMine ? '내 기기에서 빼기' : '내 기기에 추가'}" aria-label="${isMine ? '내 기기에서 빼기' : '내 기기에 추가'}" aria-pressed="${isMine}">${MP.components.icon('star', 17, isMine ? 'ic--fill' : '')}</button>
          </div>
        </div>
        <div class="tab-body">${await cur.render(eq, ctx)}</div>
      `;
    },

    mount(root, ctx) {
      const cleanups = [];
      const eqId = ctx.params.id;
      root.querySelector('[data-action="toggle-mine"]')?.addEventListener('click', async () => {
        const ids = new Set((await MP.core.api.getMyEquipmentIds()) || []);
        const had = ids.has(eqId);
        had ? ids.delete(eqId) : ids.add(eqId);
        await MP.core.api.saveMyEquipmentIds([...ids].sort());
        MP.components.toast(had ? '내 기기에서 뺐습니다.' : '내 기기에 추가했습니다.');
        MP.core.router.refresh();
      });
      // 표 행·도면 번호 클릭 → 시계열 팝업
      const onClick = (e) => {
        if (e.target.closest('a')) return; // 이력 건 링크 등은 그대로 이동
        const el = e.target.closest('[data-trend-key]');
        if (el) MP.statusTabs.openTagTrend(eqId, el.dataset.trendKey, Number(el.closest('[data-trend-days]')?.dataset.trendDays) || 30);
      };
      root.addEventListener('click', onClick);
      cleanups.push(() => root.removeEventListener('click', onClick));
      cleanups.push(MP.components.equipmentDiagram.bindHighlight(root));
      root.querySelectorAll('[data-tab-root]').forEach((el) => {
        const tab = MP.statusTabs[el.dataset.tabRoot];
        if (tab && tab.mount) cleanups.push(tab.mount(el, eqId, ctx));
      });
      return () => { cleanups.forEach((fn) => typeof fn === 'function' && fn()); MP.components.trendModal.close(); };
    },
  });

  // #/status (기기 지정 없음) → 마지막으로 본 기기, 없으면 내 기기 첫 번째
  MP.core.router.register({
    id: 'equipment-status-entry',
    path: '/status',
    title: '상태감시',
    async render() {
      const last = MP.core.store.get('lastStatusId');
      const mine = await MP.core.api.getMyEquipment();
      const target = last || (mine[0] && mine[0].id);
      if (target) { location.replace(`#/status/${encodeURIComponent(target)}`); return ''; }
      return `<div class="card empty-state"><h2>표시할 기기가 없습니다</h2>
        <p class="text-muted">Dashboard에서 기기를 누르거나, 내 기기를 먼저 설정하세요.</p>
        <a class="btn btn--primary" href="#/my-equipment">내 기기 설정</a></div>`;
    },
  });
})(window.MyPlant);
