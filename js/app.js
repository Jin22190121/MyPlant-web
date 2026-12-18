/* =========================================================
   app.js — 시작점. 맨 마지막에 불러옴
   1) 저장된 테마·내 기기 목록 고정 상태 적용, 담당자 기본값
   2) 상단 바·내 기기 목록(서랍) 그리기
   3) 첫 접속이면 '내 기기 설정'으로 안내
   4) 라우터 시작 (주소에 맞는 페이지 표시)
   ========================================================= */
(function (MP) {
  const store = MP.core.store;
  const appEl = document.getElementById('app');

  function applyUiState() {
    document.documentElement.dataset.theme = store.get('theme');
    appEl.classList.toggle('is-drawer-pinned', !!store.get('drawerPinned'));
  }

  async function start() {
    applyUiState();
    if (!store.get('userId')) store.set('userId', MP.mock.users ? MP.mock.users[0].id : null);
    // 이전 버전(담당자 구분 전)에 저장한 내 기기 → 첫 담당자 것으로 옮김
    const legacy = store.get('myEquipmentIds');
    if (legacy && MP.mock.users) {
      const map = store.get('myEquipmentByUser') || {};
      const uid = MP.mock.users[0].id;
      if (!map[uid]) store.set('myEquipmentByUser', { ...map, [uid]: legacy });
      store.set('myEquipmentIds', null);
    }
    await MP.components.header.render(document.getElementById('header'));
    await MP.components.sidebar.render(document.getElementById('sidebar'));

    // 첫 접속(내 기기를 한 번도 저장하지 않음)이면 내 기기 설정 화면부터
    const goSetupIfNew = async () => {
      const myIds = await MP.core.api.getMyEquipmentIds();
      const hash = location.hash.replace(/^#/, '');
      if (myIds === null && (!hash || hash === MP.config.defaultRoute)) { location.hash = '/my-equipment?first=1'; return true; }
      return false;
    };
    await goSetupIfNew();

    MP.core.router.start();

    store.subscribe((key) => {
      if (key === 'theme' || key === 'drawerPinned') applyUiState();
      if (key === 'userId') { // 담당자 변경 → 그 담당자의 Dashboard로
        store.set('lastStatusId', null);
        MP.components.header.render(document.getElementById('header'));
        location.hash = MP.config.defaultRoute;
        goSetupIfNew().then((moved) => { if (!moved) MP.core.router.refresh(); });
      }
    });
  }

  document.addEventListener('DOMContentLoaded', start);
})(window.MyPlant);
