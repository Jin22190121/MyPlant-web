/* toast.js — 화면 아래쪽에 잠깐 떴다 사라지는 알림
   사용: MyPlant.components.toast('저장했습니다') */
(function (MP) {
  MP.components.toast = function (message, ms = 2500) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('is-visible'));
    setTimeout(() => { el.classList.remove('is-visible'); setTimeout(() => el.remove(), 300); }, ms);
  };
})(window.MyPlant);
