/* =========================================================
   store.js — 여러 화면이 함께 쓰는 상태(선택한 담당자, 테마 등)
   * get / set / subscribe 세 가지만 제공하는 아주 단순한 저장소
   * persistKeys 에 있는 값은 브라우저(localStorage)에 기억됨
   ========================================================= */
(function (MP) {
  const STORAGE_KEY = 'myplant.state';
  const persistKeys = ['userId', 'theme', 'themeChosen', 'drawerPinned', 'myEquipmentByUser', 'myEquipmentIds', 'dashboardSort', 'lastStatusId'];

  const state = {
    userId: null,         // 선택한 담당자 id (mock/users.js). 백엔드 연동 시 로그인 계정으로 대체
    theme: 'dark',        // 'light' | 'dark' — 기본 다크 (사용자 결정 12-20)
    themeChosen: false,   // 사용자가 설정 화면에서 테마를 직접 고른 적이 있는지 (없으면 기본 다크 적용)
    drawerPinned: false,  // 내 기기 목록을 왼쪽에 고정 (기본: 숨김, ☰ 로 열기)
    myEquipmentByUser: {}, // { 담당자 id: 내 기기 id 배열 } — mock 모드 전용 보관
    myEquipmentIds: null, // (이전 버전 호환용) 담당자 구분 전에 저장한 내 기기 → 첫 담당자 것으로 옮김
    lastStatusId: null, // 마지막으로 본 기기 상태 화면의 기기 id ('상태감시' 메뉴가 이 기기를 엶)
    dashboardSort: 'code', // 대시보드 타일 정렬: 'code'(기능위치순) | 'risk'(위험도순)
  };
  const listeners = [];

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    // 예전 버전은 기본값(light)까지 저장했으므로, 직접 고른 적이 없으면 저장된 테마를 무시하고 기본 다크를 씀
    if (!saved.themeChosen) delete saved.theme;
    Object.assign(state, saved);
  } catch (e) { /* 저장값이 깨졌으면 무시 */ }

  function save() {
    const out = {};
    persistKeys.forEach((k) => { out[k] = state[k]; });
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(out)); } catch (e) { /* 저장 불가 환경 */ }
  }

  MP.core.store = {
    get(key) { return state[key]; },
    set(key, value) {
      if (state[key] === value && typeof value !== 'object') return;
      state[key] = value;
      save();
      listeners.forEach((fn) => fn(key, value));
    },
    /** 값이 바뀔 때 호출될 함수 등록. 반환값을 호출하면 해제 */
    subscribe(fn) {
      listeners.push(fn);
      return () => listeners.splice(listeners.indexOf(fn), 1);
    },
  };
})(window.MyPlant);
