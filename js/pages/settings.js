/* settings.js — 설정: 화면 테마, (추후) 판정 기준값·사용자 정보 */
(function (MP) {
  const { card } = MP.components;

  MP.core.router.register({
    id: 'settings',
    path: '/settings',
    title: '설정',

    async render() {
      const theme = MP.core.store.get('theme');
      return `
        <div class="page-header"><h1>설정</h1></div>
        <div class="grid grid--2">
          ${card({
            title: '화면',
            body: `<label>테마
              <select class="select" data-role="theme">
                <option value="light" ${theme === 'light' ? 'selected' : ''}>밝게</option>
                <option value="dark" ${theme === 'dark' ? 'selected' : ''}>어둡게</option>
              </select></label>`,
          })}
          ${card({ title: '판정 기준 (예정)', body: '<p class="text-muted">양정비·효율차·동력비 주의/조치 기준값 관리</p>' })}
        </div>
        <p class="text-muted">${MP.config.appName} v${MP.config.version} · 데이터 모드: ${MP.config.dataMode}</p>
      `;
    },

    mount(root) {
      root.querySelector('[data-role="theme"]').addEventListener('change', (e) => MP.core.store.set('theme', e.target.value));
    },
  });
})(window.MyPlant);
