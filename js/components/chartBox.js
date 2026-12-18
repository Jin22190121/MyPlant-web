/* =========================================================
   chartBox.js — 차트 자리
   * 지금은 "여기에 어떤 차트가 들어갈지" 안내만 표시하는 자리표시자
   * 차트 라이브러리를 정하면(vendor/ 참고) 이 파일 안에서만 구현을 바꿈
     → 화면 코드는 chartBox({...}) 호출을 그대로 유지
   사용: chartBox({ id: 'hq-curve', title: '양정-유량 곡선', note: '기준곡선 + 현재 운전점' })
   ========================================================= */
(function (MP) {
  const { esc } = MP.core.utils;
  MP.components.chartBox = function ({ id = '', title = '차트', note = '', height = 240 }) {
    return `<div class="chart-box" id="${esc(id)}" style="min-height:${Number(height)}px">
      <strong>📊 ${esc(title)}</strong>
      <span>${esc(note)}</span>
      <span>(차트 라이브러리 결정 후 구현)</span>
    </div>`;
  };
})(window.MyPlant);
