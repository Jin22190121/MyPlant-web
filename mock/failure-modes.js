/* =========================================================
   가상 데이터: 고장모드 코드 (이력관리의 '추정 원인'·'확정 원인' 선택 목록)
   * 대표 코드 초안 (2026-12-18). 사내 표준 코드가 정해지면 이 표만 교체
   * kind: pump | motor | common(공통) — 기기 대분류에 맞는 코드 + 공통 코드를 함께 보여줌
   * tags: 이 고장모드와 관련이 깊은 계측 태그 (추정 원인 기본값 제안에 사용)
   ========================================================= */
MyPlant.mock.failureModes = [
  // 펌프
  { code: 'P01', kind: 'pump', label: '베어링 손상·열화', tags: ['VP1', 'VP2', 'TB'] },
  { code: 'P02', kind: 'pump', label: '축정렬 불량', tags: ['VP1', 'VP2'] },
  { code: 'P03', kind: 'pump', label: '회전체 불평형', tags: ['VP1', 'VP2'] },
  { code: 'P04', kind: 'pump', label: '임펠러 마모·손상', tags: ['PD', 'Q', 'P'] },
  { code: 'P05', kind: 'pump', label: '웨어링 간극 증가 (내부 누설)', tags: ['PD', 'Q', 'P', 'I'] },
  { code: 'P06', kind: 'pump', label: '메커니컬 씰 누설', tags: [] },
  { code: 'P07', kind: 'pump', label: '캐비테이션', tags: ['PS', 'VP1', 'PD'] },
  { code: 'P08', kind: 'pump', label: '흡입측 막힘 (스크린·이물질)', tags: ['PS', 'Q', 'PD'] },
  { code: 'P09', kind: 'pump', label: '윤활 불량', tags: ['TB'] },
  { code: 'P10', kind: 'pump', label: '체결 이완·기초 불량', tags: ['VP1', 'VP2'] },
  // 전동기
  { code: 'M01', kind: 'motor', label: '베어링 손상·열화', tags: ['VDE', 'VNDE', 'TDE', 'TNDE'] },
  { code: 'M02', kind: 'motor', label: '권선 절연 열화', tags: ['TW', 'I'] },
  { code: 'M03', kind: 'motor', label: '냉각 불량 (필터·팬·냉각수)', tags: ['TW', 'TDE'] },
  { code: 'M04', kind: 'motor', label: '회전자 결함 (바 균열 등)', tags: ['VDE', 'I'] },
  { code: 'M05', kind: 'motor', label: '전원 불평형·전압 이상', tags: ['I', 'P', 'TW'] },
  { code: 'M06', kind: 'motor', label: '윤활 불량', tags: ['TDE', 'TNDE'] },
  // 공통
  { code: 'C01', kind: 'common', label: '계기 이상 (센서·전송기)', tags: [] },
  { code: 'C02', kind: 'common', label: '운전조건 변화 (계통 운전 변경)', tags: [] },
  { code: 'C03', kind: 'common', label: '오경보 (기준값 부적정)', tags: [] },
  { code: 'C09', kind: 'common', label: '원인 미상 (관찰 필요)', tags: [] },
];
