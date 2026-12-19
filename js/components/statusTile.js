/* =========================================================
   statusTile.js — Dashboard 의 기기 상태 타일
   * 상태에 따라 색이 바뀜 (색은 tokens.css 의 --tile-* 토큰)
   * 색만으로 구분하지 않도록 상태 아이콘(✓원·!삼각·!팔각)과 글자를 함께 표시
   * 오른쪽 위 = 운전 상태(운전중·정지·정비중), 아래 = 처리 중 이력 건 수
   * 누르면 상태감시 화면으로 이동
   * predict = 예측감시 참고 판정 { level, z, item } — 타일 색은 그대로, 오른쪽 아래 보라 '예측' 표시만 (2026-12-19 결정)
   사용: statusTile({ id, name, status, opState, plantName, openCases, predict })
   ========================================================= */
(function (MP) {
  const { esc, statusLabel } = MP.core.utils;
  const KNOWN = ['alarm', 'caution', 'normal'];

  MP.components.statusTile = function ({ id, name, status, opState = 'run', plantName = '', openCases = 0, predict = null }) {
    const code = KNOWN.includes(status) ? status : 'unknown';
    return `<a class="tile tile--${code} tile--op-${esc(opState)}" href="#/status/${encodeURIComponent(id)}" title="${esc(id)} ${esc(name)}">
      <span class="tile__top"><span class="tile__status"><span class="tile__ic">${MP.components.statusIcon(code, 13)}</span>${statusLabel(code)}</span>${MP.components.opChip(opState)}</span>
      <span class="tile__name">${esc(name)}</span>
      <span class="tile__foot"><span class="tile__code">${esc(id)}</span>${plantName ? `<span class="tile__plant">${esc(plantName)}</span>` : ''}
      ${predict ? `<span class="tile__pred tile__pred--${esc(predict.level)}" title="예측감시 참고 판정: ${statusLabel(predict.level)} · ${esc(predict.item)} ${predict.z >= 0 ? '+' : '−'}${Math.abs(predict.z).toFixed(1)}σ (기기 상태 미반영)"><i></i>예측</span>` : ''}
      ${openCases ? `<span class="tile__cases" title="처리 중인 이력 건 ${openCases}건">${MP.components.icon('cases', 12)}${openCases}</span>` : ''}</span>
    </a>`;
  };

  MP.components.statusTile.icon = (status) => MP.components.statusIcon(status, 14);
})(window.MyPlant);
