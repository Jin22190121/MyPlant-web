/* equipment-list.js — 전체 기기 찾기: 설비유형·상태·검색어로 걸러 보고, 행을 누르면 기기 상태로 이동 */
(function (MP) {
  const { card, dataTable, statusBadge } = MP.components;
  const { esc, fmt, classLabel } = MP.core.utils;

  const columns = [
    { key: 'id', label: '기능위치' },
    { key: 'name', label: '명칭' },
    { key: 'classCode', label: '설비유형', format: classLabel },
    { key: 'system', label: '계통' },
    { key: 'status', label: '상태', html: (r) => statusBadge(r.status) },
    { key: 'opState', label: '운전', html: (r) => MP.components.opChip(r.opState) },
    { key: 'headRatio', label: '양정비', align: 'num', format: (_, r) => fmt(r.indicators?.headRatio, 2) },
    { key: 'effDiff', label: '효율차(%p)', align: 'num', format: (_, r) => fmt(r.indicators?.effDiff, 1) },
    { key: 'powerRatio', label: '동력비', align: 'num', format: (_, r) => fmt(r.indicators?.powerRatio, 2) },
  ];

  const options = (obj, selected) => Object.entries(obj)
    .map(([v, l]) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(l)}</option>`).join('');

  MP.core.router.register({
    id: 'equipment-list',
    path: '/equipment',
    title: '전체 기기 찾기',

    async render(ctx) {
      const q = ctx.query;
      const myIds = q.mine ? (await MP.core.api.getMyEquipmentIds()) || [] : null;
      const rows = await MP.core.api.getEquipmentList({
        plantId: q.plant, classCode: q.cls, status: q.status, keyword: q.q, ids: myIds,
      });
      const plants = await MP.core.api.getPlants();
      const plantOpts = Object.fromEntries(plants.map((p) => [p.id, `${p.name} (${p.code})`]));
      const classOpts = Object.fromEntries(Object.keys(MP.config.equipmentClasses).map((c) => [c, classLabel(c)]));
      const statusOpts = Object.fromEntries(Object.entries(MP.config.status).filter(([k]) => k !== 'unknown').map(([k, v]) => [k, v.label]));

      return `
        <div class="page-header"><h1>전체 기기 찾기</h1></div>
        ${card({
          body: `
            <form class="toolbar" data-role="filter">
              <select class="select" name="plant"><option value="">전체 호기</option>${options(plantOpts, q.plant)}</select>
              <select class="select" name="cls"><option value="">전체 설비유형</option>${options(classOpts, q.cls)}</select>
              <select class="select" name="status"><option value="">전체 상태</option>${options(statusOpts, q.status)}</select>
              <input class="input" name="q" placeholder="기능위치·명칭 검색" value="${esc(q.q || '')}">
              <label><input type="checkbox" name="mine" value="1" ${q.mine ? 'checked' : ''}> 내 기기만</label>
              <button class="btn btn--primary" type="submit">조회</button>
              <span class="text-muted">${rows.length}건</span>
            </form>
            ${dataTable({ columns, rows, rowLink: (r) => `#/status/${r.id}` })}
          `,
        })}
      `;
    },

    mount(root) {
      // 필터 값을 주소(?type=pump&status=alarm)에 담아 새로고침·링크 공유 시에도 유지
      const form = root.querySelector('[data-role="filter"]');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const params = new URLSearchParams();
        new FormData(form).forEach((v, k) => { if (v) params.set(k, v); });
        location.hash = '/equipment' + (params.toString() ? '?' + params : '');
      });
      return MP.components.dataTable.bindRowLinks(root);
    },
  });
})(window.MyPlant);
