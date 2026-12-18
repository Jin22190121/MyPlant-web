/* =========================================================
   가상 데이터: 담당자 (상단 우측 '담당자' 선택)
   * 담당자마다 '내 기기' 목록을 따로 가짐. defaultIds = 처음 보여줄 기기(화면 확인용 견본)
   * defaultIds 가 null 이면 첫 접속처럼 '내 기기 설정' 화면으로 안내
   * lead: true = 파트장 (이력관리 승인권자)
   * 이름·소속은 가상. 실제로는 로그인 계정(사번)과 연동 예정
   ========================================================= */
(function (MP) {
  const eqs = MP.mock.equipment;
  const kindOf = (e) => MP.config.equipmentClasses[e.classCode].kind;
  MP.mock.users = [
    { id: 'u01', name: '김민준', team: '기계정비팀', role: '펌프 담당',
      defaultIds: eqs.filter((e) => kindOf(e) === 'pump' && (e.plantId === '2135' || e.scenario)).map((e) => e.id) },
    { id: 'u02', name: '이서연', team: '전기정비팀', role: '전동기 담당',
      defaultIds: eqs.filter((e) => kindOf(e) === 'motor').map((e) => e.id) },
    { id: 'u03', name: '박도윤', team: '성능감시팀', role: '1호기 전체',
      defaultIds: eqs.filter((e) => e.plantId === '2135').map((e) => e.id) },
    { id: 'u04', name: '정하은', team: '기계정비팀', role: '신규 담당자', defaultIds: null },
    // 파트장: 이력관리의 조치 계획·종결을 승인 (같은 팀 담당자의 건)
    { id: 'u05', name: '최영호', team: '기계정비팀', role: '파트장', lead: true,
      defaultIds: eqs.filter((e) => kindOf(e) === 'pump').map((e) => e.id) },
    { id: 'u06', name: '한지우', team: '전기정비팀', role: '파트장', lead: true,
      defaultIds: eqs.filter((e) => kindOf(e) === 'motor').map((e) => e.id) },
  ];
})(window.MyPlant);
