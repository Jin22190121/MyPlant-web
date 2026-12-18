/* =========================================================
   styleguide.js — 스타일 가이드 (#/styleguide)
   * 색상 토큰과 공통 컴포넌트를 한 화면에 모아 보여줌
   * UX 회의 때 이 화면을 띄워 놓고 색·모양을 함께 정하는 용도
   * 컴포넌트를 추가하면 여기에도 예시를 한 줄 추가
   ========================================================= */
(function (MP) {
  const { card, kpiCard, statusBadge, statusTile, dataTable, chartBox } = MP.components;

  const tokens = [
    '--color-primary', '--color-bg', '--color-surface', '--color-border', '--color-text', '--color-text-muted',
    '--status-normal', '--status-caution', '--status-alarm', '--status-unknown',
    '--tile-alarm-bg', '--tile-caution-bg', '--tile-normal-bg', '--tile-unknown-bg',
  ];

  MP.core.router.register({
    id: 'styleguide',
    path: '/styleguide',
    title: '스타일 가이드',

    async render() {
      const swatches = tokens.map((t) => `<span class="swatch"><i style="background:var(${t})"></i><code>${t}</code></span>`).join('');
      return `
        <div class="page-header"><h1>스타일 가이드</h1></div>
        ${card({ title: '색상 토큰 (assets/css/tokens.css)', body: swatches })}
        ${card({ title: '상태 타일 (statusTile) — 대시보드 바둑판', body: `<div class="tile-grid">${['alarm', 'caution', 'normal', 'unknown'].map((s) => statusTile({ id: '2135-431-M-PP01', name: 'Component Cooling Water Pump 1A', status: s, plantName: '새울 1호기' })).join('')}</div>` })}
        ${card({ title: '상태 배지 (statusBadge)', body: ['normal', 'caution', 'alarm', 'unknown'].map(statusBadge).join(' ') })}
        <div class="grid grid--4">
          ${kpiCard({ label: 'KPI 기본', value: 1234.5, digits: 1, unit: 'kW' })}
          ${kpiCard({ label: 'KPI 정상', value: 12, unit: '대', status: 'normal' })}
          ${kpiCard({ label: 'KPI 주의', value: 2, unit: '대', status: 'caution' })}
          ${kpiCard({ label: 'KPI 경보', value: 1, unit: '대', status: 'alarm' })}
        </div>
        ${card({ title: '버튼', body: '<button class="btn">기본</button> <button class="btn btn--primary">주요</button>' })}
        ${card({ title: '표 (dataTable)', body: dataTable({ columns: [{ key: 'a', label: '항목' }, { key: 'b', label: '값', align: 'num' }], rows: [{ a: '예시', b: '1.00' }] }) })}
        ${card({ title: '차트 자리 (chartBox)', body: chartBox({ title: '예시 차트', note: '설명 문구' }) })}
      `;
    },
  });
})(window.MyPlant);
