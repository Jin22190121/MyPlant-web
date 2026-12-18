/* statusBadge.js — 기기 상태 배지 (정상/주의/조치/데이터 없음) + 운전 상태 표시
   사용: statusBadge('caution') → [아이콘 주의]   ·   opChip('run') → [● 운전중]
   * 상태 아이콘은 js/components/icons.js (정상 ✓원 · 주의 !삼각 · 조치 !팔각) — 색과 모양을 함께 바꿔 구분 */
(function (MP) {
  MP.components.statusBadge = function (status) {
    const code = MP.config.status[status] ? status : 'unknown';
    return `<span class="badge badge--${code}">${MP.components.statusIcon(code, 13)}${MP.core.utils.statusLabel(code)}</span>`;
  };

  /** 운전 상태 칩: 운전중(초록 점 맥동) · 정지(회색) · 정비중(파랑 공구). compact = 점·아이콘만 */
  MP.components.opChip = function (op, compact = false) {
    const o = MP.config.opStates[op] || MP.config.opStates.run;
    const key = MP.config.opStates[op] ? op : 'run';
    return `<span class="op-chip op-chip--${key} ${compact ? 'op-chip--compact' : ''}" title="운전 상태: ${o.label}">${key === 'run'
      ? '<i class="op-chip__pulse" aria-hidden="true"></i>' : MP.components.icon(o.icon, 12)}${compact ? `<span class="sr-only">${o.label}</span>` : o.label}</span>`;
  };
})(window.MyPlant);
