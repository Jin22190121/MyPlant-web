/* =========================================================
   tab-cases.js — 상태감시 > 이력 탭 (이 기기의 이력 건)
   * 처리 중인 건(위)과 종결된 건(아래)을 한 화면에. 행을 누르면 이력 건 상세(#/cases/:id)
   * 모든 건 처리·승인은 경보·이력 메뉴와 같음 — 여기서는 이 기기 것만 모아 보여줌
   ========================================================= */
(function (MP) {
  const { dataTable, statusBadge, caseUi: ui } = MP.components;
  const { esc } = MP.core.utils;

  const table = (rows, empty) => dataTable({
    columns: [
      { key: 'id', label: '건번호', html: (c) => `<b class="nowrap">${esc(c.id)}</b>${c.reopenedFrom ? ' <span class="reopen-chip">재발</span>' : ''}` },
      { key: 'level', label: '등급', html: (c) => statusBadge(c.level) },
      { key: 'tag', label: '측정 항목 / PI Tag', html: (c) => `<span class="nowrap">${esc(c.tagItem)} <span class="text-muted cell-sub">${esc(c.tagPart)}</span></span><div><code class="cell-sub">${esc(c.tagId)}</code></div>` },
      { key: 'src', label: '감시', html: (c) => `<span class="nowrap">${ui.sourceChips(c.sources)}</span>` },
      { key: 'occ', label: '발생 (최초 / 최근)', html: (c) => `<span class="nowrap">${ui.dt(c.firstAt)}</span><div class="cell-sub text-muted nowrap">최근 ${ui.dt(c.lastAt)} · ${c.occurrences.length}회</div>` },
      { key: 'status', label: '처리 상태', html: (c) => ui.statusPill(c.status) },
      { key: 'next', label: '다음 할 일 / 결과', html: (c) => (c.status === 'closed'
        ? `<span class="cell-sub">${esc(ui.modeLabel((c.result && c.result.causeConfirmed) || (c.analysis && c.analysis.failureMode)))}</span>` : ui.nextStep(c)) },
      { key: 'owner', label: '담당자', html: (c) => `<span class="nowrap">${esc(ui.userName(c.owner))}</span>` },
    ],
    rows,
    rowLink: (c) => `#/cases/${encodeURIComponent(c.id)}`,
    rowClass: (c) => (c.status === 'new' ? 'row--new' : ''),
    empty,
  });

  MP.statusTabs.cases = {
    id: 'cases',
    label: '이력',
    icon: 'tab-cases',

    async render(eq) {
      const all = await MP.core.api.getCases({ equipmentId: eq.id });
      const open = all.filter((c) => MP.config.cases.open.includes(c.status));
      const closed = all.filter((c) => !MP.config.cases.open.includes(c.status));
      return `<div data-tab-root="cases" class="fit fit--cases">
        <section class="card">
          <div class="card__title"><span>처리 중 ${open.length}건</span>
            <a class="cell-sub" href="#/cases?scope=all&eq=${encodeURIComponent(eq.id)}">이력관리에서 보기 →</a></div>
          ${table(open, '처리 중인 이력 건이 없습니다')}
        </section>
        <section class="card">
          <div class="card__title"><span>종결 ${closed.length}건</span>
            <span class="text-muted cell-sub">같은 모델·타 발전소 사례는 이력 건 상세의 '유사 사례'에서 볼 수 있습니다</span></div>
          ${table(closed, '종결된 이력 건이 없습니다')}
        </section>
      </div>`;
    },

    mount(root) { return MP.components.dataTable.bindRowLinks(root); },
  };
})(window.MyPlant);
