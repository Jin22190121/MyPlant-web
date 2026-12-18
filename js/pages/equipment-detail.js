/* equipment-detail.js — 예전 주소(#/equipment/:id)를 기기 상태(#/status/:id)로 넘겨주는 연결용.
   기기 상세 화면은 js/pages/equipment-status.js 로 옮겨짐 */
(function (MP) {
  MP.core.router.register({
    id: 'equipment-detail',
    path: '/equipment/:id',
    title: '기기 상태',
    async render(ctx) {
      location.replace(`#/status/${encodeURIComponent(ctx.params.id)}`);
      return '';
    },
  });
})(window.MyPlant);
