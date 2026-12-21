/* =========================================================
   equipmentDiagram.js — 기기 도면 + 계측 위치 번호
   ---------------------------------------------------------
   * 도면 파일: assets/img/diagrams/ (설비유형별, js/config.js equipmentClasses.diagram)
     실제 도면(svg/png)으로 바꾸면 번호 위치(mock/measurements.js DIAGRAM_POS)만 다시 맞추면 됨
   * 번호 색 = 그 계측값의 현재 상태 (정상·주의·경보·데이터 없음)
   * 번호를 누르면 시계열 팝업(data-trend-key), 마우스를 올리면 같은 번호의 표 행이 강조(data-point)
   사용: equipmentDiagram({ classCode, points, statusByNo: { 1: 'alarm', ... }, height })
   ========================================================= */
(function (MP) {
  const { esc } = MP.core.utils;

  MP.components.equipmentDiagram = function ({ classCode, points = [], statusByNo = {}, maxHeight = '' }) {
    const file = (MP.config.equipmentClasses[classCode] || {}).diagram;
    if (!file) return '<p class="text-muted">도면 없음</p>';
    const marks = points.filter((p) => p.pos).map((p) => {
      const s = statusByNo[p.no] || 'normal';
      return `<button class="dg-mark dg-mark--${s}" style="left:${p.pos[0]}%;top:${p.pos[1]}%"
        data-point="${p.no}" data-trend-key="${esc(p.key)}" title="${p.no}. ${esc(p.part)} — ${esc(p.item)} (클릭: 시계열)">${p.no}</button>`;
    }).join('');
    return `<figure class="dg" ${maxHeight ? `style="max-width:calc(${maxHeight} * 1.667)"` : ''}>
      <div class="dg__canvas"><img src="${esc(MP.core.utils.asset(`assets/img/diagrams/${file}`))}" alt="${esc(classCode)} 도면">${marks}</div>
    </figure>`;
  };

  /** 도면 번호 ↔ 표 행(data-point) 상호 강조 */
  MP.components.equipmentDiagram.bindHighlight = function (root) {
    const set = (no, on) => root.querySelectorAll(`[data-point="${no}"]`).forEach((el) => el.classList.toggle('is-hot', on));
    const over = (e) => { const t = e.target.closest('[data-point]'); if (t) set(t.dataset.point, true); };
    const out = (e) => { const t = e.target.closest('[data-point]'); if (t) set(t.dataset.point, false); };
    root.addEventListener('mouseover', over);
    root.addEventListener('mouseout', out);
    return () => { root.removeEventListener('mouseover', over); root.removeEventListener('mouseout', out); };
  };
})(window.MyPlant);
