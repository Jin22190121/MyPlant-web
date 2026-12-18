/* =========================================================
   my-equipment.js — 내 기기 설정 (#/my-equipment)
   ---------------------------------------------------------
   * 발전소 전체 기기 계층(호기 > 설비유형 > 계통 > 기능위치)에서
     내가 감시·관리할 기기를 체크해 저장 → 대시보드에 표시됨
   * 상위 항목을 체크하면 하위 기기 전체가 선택됨 (일부만 선택 시 '−' 표시)
   * 검색 중에는 검색 결과에 보이는 기기만 일괄 선택됨
   * 첫 접속(아직 저장 안 함)이면 app.js 가 이 화면으로 보냄 (?first=1)
   ========================================================= */
(function (MP) {
  const { card, statusBadge } = MP.components;
  const { esc, classLabel } = MP.core.utils;

  let tree = [];          // 전체 계층
  let nameById = {};      // id → { name, plantName, classCode }
  let saved = new Set();  // 저장된 선택
  let selected = new Set(); // 현재 화면의 선택 (저장 전)

  /* ---------- 트리 HTML ---------- */
  function leafHtml(item) {
    return `<li class="tree__leaf" data-search="${esc((item.id + ' ' + item.name).toLowerCase())}">
      <label class="tree__row">
        <input type="checkbox" class="tree__check" data-leaf value="${esc(item.id)}" ${selected.has(item.id) ? 'checked' : ''}>
        <code class="tree__code">${esc(item.id)}</code>
        <span class="tree__name">${esc(item.name)}</span>
        ${statusBadge(item.status)} ${MP.components.opChip(item.opState)}
      </label>
    </li>`;
  }

  function groupHtml({ level, label, code, children, open }) {
    return `<li class="tree__group tree__group--${level}">
      <details ${open ? 'open' : ''}>
        <summary class="tree__row">
          <input type="checkbox" class="tree__check" data-group aria-label="${esc(label)} 전체 선택">
          <span class="tree__label">${esc(label)}</span>
          ${code ? `<span class="tree__code">${esc(code)}</span>` : ''}
          <span class="tree__count" data-role="count"></span>
        </summary>
        <ul class="tree__list">${children}</ul>
      </details>
    </li>`;
  }

  function treeHtml() {
    return `<ul class="tree">${tree.map((plant, pi) => groupHtml({
      level: 'plant', label: plant.name, code: plant.code, open: pi === 0,
      children: plant.classes.map((cls) => groupHtml({
        level: 'class', label: cls.code, code: cls.label, open: false,
        children: cls.systems.map((sys) => groupHtml({
          level: 'system', label: `${sys.code} ${sys.name}`, code: '', open: true,
          children: sys.items.map(leafHtml).join(''),
        })).join(''),
      })).join(''),
    })).join('')}</ul>`;
  }

  /* ---------- 선택 요약 (오른쪽) ---------- */
  function summaryHtml() {
    if (!selected.size) return '<p class="text-muted">선택한 기기가 없습니다. 왼쪽 목록에서 체크하세요.</p>';
    const byClass = {};
    [...selected].sort().forEach((id) => {
      const info = nameById[id];
      if (!info) return;
      (byClass[info.classCode] = byClass[info.classCode] || []).push({ id, ...info });
    });
    return Object.keys(MP.config.equipmentClasses).filter((c) => byClass[c]).map((c) => `
      <div class="pick-group">
        <div class="pick-group__title">${esc(classLabel(c))} <span class="text-muted">${byClass[c].length}</span></div>
        <ul class="pick-list">${byClass[c].map((x) => `
          <li><span><code>${esc(x.id)}</code> ${esc(x.name)}</span>
          <button class="btn btn--icon" data-remove="${esc(x.id)}" title="선택 해제">✕</button></li>`).join('')}
        </ul>
      </div>`).join('');
  }

  /* ---------- 체크 상태 동기화 ---------- */
  function sync(root) {
    // 하위 그룹부터 계산해야 상위 그룹이 정확하므로 역순
    [...root.querySelectorAll('.tree__group')].reverse().forEach((li) => {
      const leaves = [...li.querySelectorAll('input[data-leaf]')];
      const on = leaves.filter((c) => c.checked).length;
      const box = li.querySelector(':scope > details > summary input[data-group]');
      box.checked = on > 0 && on === leaves.length;
      box.indeterminate = on > 0 && on < leaves.length;
      li.querySelector(':scope > details > summary [data-role="count"]').textContent = `${on} / ${leaves.length}`;
    });
    root.querySelector('[data-role="summary"]').innerHTML = summaryHtml();
    root.querySelector('[data-role="selected-count"]').textContent = selected.size;
    const dirty = selected.size !== saved.size || [...selected].some((id) => !saved.has(id));
    root.querySelector('[data-role="dirty"]').hidden = !dirty;
    root.querySelector('[data-action="save"]').disabled = !dirty && saved.size > 0;
  }

  function applySearch(root, keyword) {
    const kw = keyword.trim().toLowerCase();
    root.querySelectorAll('.tree__leaf').forEach((li) => { li.hidden = !!kw && !li.dataset.search.includes(kw); });
    [...root.querySelectorAll('.tree__group')].reverse().forEach((li) => {
      li.hidden = !li.querySelector('.tree__leaf:not([hidden])');
      if (kw) li.querySelector(':scope > details').open = true;
    });
  }

  MP.core.router.register({
    id: 'my-equipment',
    path: '/my-equipment',
    title: '내 기기 설정',

    async render(ctx) {
      const [t, ids] = await Promise.all([MP.core.api.getEquipmentTree(), MP.core.api.getMyEquipmentIds()]);
      tree = t;
      nameById = {};
      tree.forEach((p) => p.classes.forEach((c) => c.systems.forEach((s) => s.items.forEach((i) => {
        nameById[i.id] = { name: i.name, plantName: p.name, classCode: c.code };
      }))));
      saved = new Set(ids || []);
      selected = new Set(saved);

      const welcome = ctx.query.first ? `<div class="notice">
        <strong>처음 오셨군요.</strong> 먼저 감시·관리할 기기를 선택하고 저장하세요. 저장한 기기가 첫 화면(Dashboard)과 위쪽 '☰ 내 기기' 목록에 표시됩니다.
      </div>` : '';

      return `
        <div class="page-header">
          <h1>내 기기 설정</h1>
          <div class="toolbar toolbar--end">
            <span class="dirty-mark" data-role="dirty" hidden>저장하지 않은 변경 있음</span>
            <button class="btn" data-action="revert">되돌리기</button>
            <button class="btn btn--primary" data-action="save">저장 (<span data-role="selected-count">0</span>대)</button>
          </div>
        </div>
        ${welcome}
        <div class="my-eq-layout">
          ${card({
            title: '발전소 기기 목록',
            body: `
              <div class="toolbar">
                <input class="input" data-role="search" placeholder="기능위치·명칭 검색 (예: 431, Cooling)" style="flex:1;min-width:220px">
                <button class="btn" data-action="expand">모두 펼치기</button>
                <button class="btn" data-action="collapse">모두 접기</button>
                <button class="btn" data-action="clear">선택 전체 해제</button>
              </div>
              <p class="text-muted tree-hint">호기 › 설비유형 › 계통 › 기능위치 / 명칭 — 상위 항목을 체크하면 하위 기기가 모두 선택됩니다.</p>
              ${treeHtml()}`,
          })}
          ${card({ title: '선택한 기기', className: 'my-eq-summary', body: '<div data-role="summary"></div>' })}
        </div>
      `;
    },

    mount(root, ctx) {
      sync(root);

      root.addEventListener('change', (e) => {
        const box = e.target;
        if (box.matches('input[data-leaf]')) {
          box.checked ? selected.add(box.value) : selected.delete(box.value);
        } else if (box.matches('input[data-group]')) {
          // 화면에 보이는(검색 결과) 하위 기기만 일괄 변경
          box.closest('.tree__group').querySelectorAll('.tree__leaf:not([hidden]) input[data-leaf]').forEach((c) => {
            c.checked = box.checked;
            box.checked ? selected.add(c.value) : selected.delete(c.value);
          });
        } else return;
        sync(root);
      });

      root.addEventListener('click', async (e) => {
        const rm = e.target.closest('[data-remove]');
        if (rm) {
          selected.delete(rm.dataset.remove);
          const c = root.querySelector(`input[data-leaf][value="${CSS.escape(rm.dataset.remove)}"]`);
          if (c) c.checked = false;
          sync(root);
          return;
        }
        const action = e.target.closest('[data-action]')?.dataset.action;
        if (!action) return;
        if (action === 'expand' || action === 'collapse') {
          root.querySelectorAll('.tree details').forEach((d) => { d.open = action === 'expand'; });
        }
        if (action === 'clear' || action === 'revert') {
          selected = action === 'clear' ? new Set() : new Set(saved);
          root.querySelectorAll('input[data-leaf]').forEach((c) => { c.checked = selected.has(c.value); });
          sync(root);
        }
        if (action === 'save') {
          if (!selected.size && !confirm('선택한 기기가 없습니다. 빈 목록으로 저장할까요?')) return;
          await MP.core.api.saveMyEquipmentIds([...selected].sort());
          saved = new Set(selected);
          sync(root);
          MP.components.toast(`내 기기 ${saved.size}대를 저장했습니다.`);
          if (ctx.query.first) location.hash = '/dashboard';
        }
      });

      const search = root.querySelector('[data-role="search"]');
      search.addEventListener('input', () => applySearch(root, search.value));
    },
  });
})(window.MyPlant);
