/* kpiCard.js — 큰 숫자 하나를 보여주는 요약 카드
   사용: kpiCard({ label: '경보 기기', value: 3, unit: '대', status: 'alarm' }) */
(function (MP) {
  const { esc, fmt } = MP.core.utils;
  MP.components.kpiCard = function ({ label, value, unit = '', digits = 0, status = '' }) {
    const mod = status ? `kpi--${status}` : '';
    return `<section class="card kpi ${mod}">
      <div class="kpi__label">${esc(label)}</div>
      <div class="kpi__value">${fmt(value, digits)}<span class="kpi__unit">${esc(unit)}</span></div>
    </section>`;
  };
})(window.MyPlant);
