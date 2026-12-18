/* card.js — 흰 바탕 상자. 대부분의 화면 블록을 이 안에 넣음
   사용: card({ title: '최근 경보', actions: '<a href="#/alarms">전체</a>', body: '...', className: 'span-2' }) */
(function (MP) {
  MP.components.card = function ({ title = '', actions = '', body = '', className = '' } = {}) {
    const head = title || actions
      ? `<div class="card__title"><span>${MP.core.utils.esc(title)}</span><span>${actions}</span></div>` : '';
    return `<section class="card ${className}">${head}${body}</section>`;
  };
})(window.MyPlant);
