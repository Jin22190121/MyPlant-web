/* =========================================================
   가상 데이터: 고장·정비 이력 (통지데이터 — CMTAS 연동 예정). 분기감시 탭에서 추이와 함께 표시
   type: 고장정비 | 예방정비 | 점검
   ========================================================= */
MyPlant.mock.failureHistory = [
  { equipmentId: '2135-431-M-PP02', date: '2026-11-02', woNo: 'WO-2026-11873', type: '점검', mode: '베어링 진동 증가', action: '진동 정밀측정, 윤활유 교체', downtimeH: 4 },
  { equipmentId: '2135-431-M-PP02', date: '2026-06-18', woNo: 'WO-2026-06422', type: '고장정비', mode: '메커니컬 씰 누설', action: '메커니컬 씰 교체', downtimeH: 16 },
  { equipmentId: '2135-431-M-PP02', date: '2025-10-07', woNo: 'WO-2025-10115', type: '예방정비', mode: '-', action: '정기 분해점검 (웨어링 간극 측정)', downtimeH: 48 },
  { equipmentId: '2135-465-M-PP04', date: '2026-10-21', woNo: 'WO-2026-10950', type: '고장정비', mode: '토출압력 저하', action: '흡입 스크린 이물질 제거', downtimeH: 8 },
  { equipmentId: '2135-421-M-PP02', date: '2026-09-12', woNo: 'WO-2026-09311', type: '점검', mode: '진동 경향 증가', action: '축정렬 점검', downtimeH: 6 },
  { equipmentId: '2135-461-M-PP03', date: '2026-08-30', woNo: 'WO-2026-08807', type: '고장정비', mode: '베어링 온도 상승', action: '베어링 교체', downtimeH: 20 },
  { equipmentId: '2135-411-E-MO03', date: '2026-04-15', woNo: 'WO-2026-04120', type: '예방정비', mode: '-', action: '권선 절연저항 측정', downtimeH: 0 },
  { equipmentId: '2235-461-M-PP01', date: '2026-11-25', woNo: 'WO-2026-12008', type: '고장정비', mode: '임펠러 마모', action: '임펠러 교체 예정 (부품 대기)', downtimeH: 0 },
];
