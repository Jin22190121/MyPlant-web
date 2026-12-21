/* =========================================================
   tab-all.js — 모두보기 탭: 네 영역의 요약을 2×2 로 한 화면에
   * 각 탭 파일의 summary(eq) 를 모아 보여줌 → 탭에 summary 를 추가하면 여기에도 나타남
   * 각 칸의 '자세히 →' 로 해당 탭 이동, 행·도면 번호 클릭 → 시계열 팝업
   ========================================================= */
(function (MP) {
  const { esc } = MP.core.utils;

  MP.statusTabs.all = {
    id: 'all',
    label: '모두보기',
    icon: 'tab-all',

    async render(eq) {
      const ids = MP.config.statusTabs.filter((id) => id !== 'all' && MP.statusTabs[id] && MP.statusTabs[id].summary);
      const parts = await Promise.all(ids.map((id) => MP.statusTabs[id].summary(eq)));
      return `<div data-tab-root="all" data-trend-days="30" class="fit fit--all">
        ${ids.map((id, i) => {
          const t = MP.statusTabs[id];
          return `<section class="card fit__cell fit__scroll">
            <div class="card__title"><span class="card__ttl"><span class="card__ic" data-tab="${esc(id)}">${MP.components.icon(t.icon, 16)}</span>${esc(t.label)}</span>
              <a class="cell-sub" href="#/status/${encodeURIComponent(eq.id)}?tab=${id}">자세히 →</a></div>
            ${parts[i]}
          </section>`;
        }).join('')}
      </div>`;
    },
  };
})(window.MyPlant);
