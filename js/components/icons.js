/* =========================================================
   icons.js — 선 아이콘 모음 (SVG, 외부 파일·CDN 없이 사용)
   사용: MyPlant.components.icon('activity')           → 18px 아이콘
         MyPlant.components.icon('activity', 14, 'cls') → 크기·클래스 지정
   * 색은 글자색(currentColor)을 따름. 굵기는 CSS .ic { stroke-width } 로 조절
   * 새 아이콘은 ICONS 에 24×24 기준 path 를 추가
   ========================================================= */
(function (MP) {
  const ICONS = {
    // 기기 상태 (정상·주의·조치·데이터 없음) — 색과 모양을 함께 바꿔 색약도 구분 가능
    'st-normal': '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.5"/>',
    'st-caution': '<path d="M10.3 4.2L2.9 17a2 2 0 001.7 3h14.8a2 2 0 001.7-3L13.7 4.2a2 2 0 00-3.4 0z"/><path d="M12 9.5v4"/><path d="M12 17h.01"/>',
    'st-alarm': '<path d="M8.2 2.5h7.6l5.7 5.7v7.6l-5.7 5.7H8.2l-5.7-5.7V8.2z"/><path d="M12 7.5v5.5"/><path d="M12 16.5h.01"/>',
    'st-unknown': '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M8 12h8"/>',
    // 운전 상태
    'op-run': '<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="4"/>',
    'op-stop': '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    'op-maint': '<path d="M14.7 6.3a4 4 0 00-5.4 5.4L3.5 17.5a1.4 1.4 0 002 2l5.8-5.8a4 4 0 005.4-5.4l-2.5 2.5-2-.5-.5-2z"/>',
    // 메뉴
    dashboard: '<rect x="3" y="3" width="7.5" height="9" rx="1.8"/><rect x="13.5" y="3" width="7.5" height="5.5" rx="1.8"/><rect x="13.5" y="11.5" width="7.5" height="9.5" rx="1.8"/><rect x="3" y="15" width="7.5" height="6" rx="1.8"/>',
    monitor: '<path d="M3 12h3.5l2.5-6 4 12 2.5-6H21"/>',
    alarms: '<path d="M6 9a6 6 0 0112 0c0 6.5 2.5 8 2.5 8h-17S6 15.5 6 9z"/><path d="M10 20.5a2.2 2.2 0 004 0"/><path d="M2.5 6.5A9 9 0 015 3M21.5 6.5A9 9 0 0019 3"/>',
    cases: '<path d="M9 4h6a1 1 0 011 1v1.5H8V5a1 1 0 011-1z"/><path d="M16 5.5h2a2 2 0 012 2V19a2 2 0 01-2 2H6a2 2 0 01-2-2V7.5a2 2 0 012-2h2"/><path d="M8.5 13.5l2.3 2.3 4.7-4.8"/>',
    sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z"/><path d="M5 2.5l.5 1.5 1.5.5-1.5.5L5 6.5 4.5 5 3 4.5 4.5 4z"/>',
    // 상태감시 탭
    'tab-all': '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    'tab-info': '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    'tab-daily': '<path d="M3 12h3.5l2.5-6 4 12 2.5-6H21"/>',
    'tab-quarterly': '<path d="M3 20h18"/><path d="M4 16l5-5 4 3 7-7"/><path d="M15 7h5v5"/>',
    // 예측감시: 예측 범위 띠 위의 실측선
    'tab-predict': '<path d="M3 15c3-1 4-6 7-6s4 5 7 5 3-3 4-3" stroke-dasharray="2.5 2.5"/><path d="M3 18c3-1 4-5 7-5s4 2 6 0 3-6 5-7"/>',
    // 예측 모델 (모델관리)
    model: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    'tab-perf': '<path d="M4.5 18.5a9 9 0 1115 0"/><path d="M12 13l4-5"/><circle cx="12" cy="13.5" r="1.5"/>',
    'tab-cases': '<path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8"/><path d="M3 3v5h5"/><path d="M12 7.5V12l3 2"/>',
    // 공용
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    bell: '<path d="M6 9a6 6 0 0112 0c0 6.5 2.5 8 2.5 8h-17S6 15.5 6 9z"/><path d="M10 20.5a2.2 2.2 0 004 0"/>',
    moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
    pin: '<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"/><path d="M12 14v7"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    palette: '<circle cx="13.5" cy="6.5" r="1.2"/><circle cx="17.5" cy="10.5" r="1.2"/><circle cx="8.5" cy="7.5" r="1.2"/><circle cx="6.5" cy="12.5" r="1.2"/><path d="M12 2a10 10 0 000 20c1 0 1.7-.8 1.7-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-1 .8-1.7 1.7-1.7H16a6 6 0 006-6C22 5.9 17.5 2 12 2z"/>',
    layers: '<path d="M12 2l10 5-10 5L2 7z"/><path d="M2 12l10 5 10-5"/><path d="M2 17l10 5 10-5"/>',
    send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    refresh: '<path d="M21 12a9 9 0 11-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4"/><circle cx="12" cy="3.5" r="1"/><path d="M9 13.5h.01M15 13.5h.01"/><path d="M9.5 17h5"/>',
    graph: '<circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="5" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M7.3 11l9.4-4.8M7.3 13l9.4 4.8"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 00-5.4 5.4L3.5 17.5a1.4 1.4 0 002 2l5.8-5.8a4 4 0 005.4-5.4l-2.5 2.5-2-.5-.5-2z"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5z"/><path d="M4 19.5A2.5 2.5 0 006.5 22H20v-5"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  };

  MP.components.icon = function (name, size = 18, cls = '') {
    const body = ICONS[name];
    if (!body) return '';
    return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
  };
  MP.components.icon.names = Object.keys(ICONS);
  /** 기기 상태 아이콘 (statusTile·배지·목록 공용) */
  MP.components.statusIcon = (status, size = 14) => MP.components.icon(`st-${['normal', 'caution', 'alarm'].includes(status) ? status : 'unknown'}`, size, `st-ic st-ic--${status}`);
})(window.MyPlant);
