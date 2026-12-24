/* =========================================================
   statusTile.js — Dashboard 의 기기 상태 타일
   * 상태에 따라 색이 바뀜 (색은 tokens.css 의 --tile-* 토큰). 정상은 차분한 기본색, 주의·조치만 색 강조 (2026-12-24)
   * 왼쪽 위 = 상태 글자(정상·주의·조치), 오른쪽 위 = 운전 상태(운전중·정지·정비중)
   * 오른쪽 아래 = '통지 N건' 버튼 → CMTAS 통지조회 팝업 (js/components/noticeModal.js, 2026-12-24 사용자 요청)
     (이력 건 수·'예측' 표시는 2026-12-24 사용자 요청으로 타일에서 뺌)
   * 타일(버튼 밖)을 누르면 상태감시 화면으로 이동 — 링크는 타일 전체를 덮는 .tile__link, 통지 버튼은 그 위에 놓임
   사용: statusTile({ id, name, status, opState, plantName, plantShort, notices })
     notices = 통지 건수 (숫자). 없으면(undefined) 버튼을 그리지 않음
   ========================================================= */
(function (MP) {
  const { esc, statusLabel } = MP.core.utils;
  const KNOWN = ['alarm', 'caution', 'normal'];

  MP.components.statusTile = function ({ id, name, status, opState = 'run', plantName = '', plantShort = '', notices }) {
    const code = KNOWN.includes(status) ? status : 'unknown';
    return `<div class="tile tile--${code} tile--op-${esc(opState)}">
      <a class="tile__link" href="#/status/${encodeURIComponent(id)}" title="${esc(id)} ${esc(name)} — 상태감시로" aria-label="${esc(name)} ${statusLabel(code)} — 상태감시로"></a>
      <span class="tile__top"><span class="tile__status">${statusLabel(code)}</span>${MP.components.opChip(opState)}</span>
      <span class="tile__name">${esc(name)}</span>
      <span class="tile__foot"><span class="tile__code">${esc(id)}</span>${plantName ? `<span class="tile__plant">${esc(plantName)}</span>` : ''}
      ${notices === undefined ? '' : `<button type="button" class="tile__chip tile__notice ${notices ? '' : 'is-zero'}" data-notice="${esc(id)}" data-plant="${esc(plantShort)}" data-n="${notices}" title="CMTAS 통지조회 (${notices}건)">${MP.components.icon('wrench', 11)}통지 ${notices}건</button>`}</span>
    </div>`;
  };

  /** 타일 안의 '통지 N건' 버튼 연결 (root 안 모든 타일). 화면 mount 에서 호출 */
  MP.components.statusTile.bindNotices = function (root) {
    const onClick = (e) => {
      const b = e.target.closest('[data-notice]');
      if (!b) return;
      e.preventDefault();
      MP.components.noticeModal.open({ equipmentId: b.dataset.notice, plantShort: b.dataset.plant });
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  };

  MP.components.statusTile.icon = (status) => MP.components.statusIcon(status, 14);
})(window.MyPlant);
