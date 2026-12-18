/* =========================================================
   dataTable.js — 표
   사용:
     dataTable({
       columns: [
         { key: 'tag', label: '태그' },
         { key: 'flow', label: '유량', align: 'num', format: (v) => fmt(v, 1) },
         { key: 'status', label: '상태', html: (row) => statusBadge(row.status) },
       ],
       rows: [...],
       rowLink: (row) => `#/status/${row.id}`,   // 선택: 행 클릭 시 이동
       empty: '데이터가 없습니다',
       rowClass: (row) => 'row--alarm',               // 선택: 행에 붙일 class
       rowAttrs: (row) => ({ 'data-point': row.no }), // 선택: 행에 붙일 속성
     })
   * format: 값 → 글자 (자동 이스케이프) / html: 행 → HTML (이스케이프 책임은 작성자)
   ========================================================= */
(function (MP) {
  const { esc } = MP.core.utils;

  MP.components.dataTable = function ({ columns, rows, rowLink, empty = '데이터가 없습니다', rowClass, rowAttrs }) {
    const head = columns.map((c) => `<th class="${c.align || ''}">${esc(c.label)}</th>`).join('');
    const body = rows.length
      ? rows.map((row) => {
          const link = rowLink ? rowLink(row) : '';
          const cls = [link ? 'is-clickable' : '', rowClass ? rowClass(row) : ''].filter(Boolean).join(' ');
          const extra = rowAttrs ? Object.entries(rowAttrs(row)).map(([k, v]) => ` ${k}="${esc(v)}"`).join('') : '';
          const attrs = (cls ? ` class="${cls}"` : '') + (link ? ` data-href="${esc(link)}"` : '') + extra;
          const cells = columns.map((c) => {
            const content = c.html ? c.html(row) : esc(c.format ? c.format(row[c.key], row) : row[c.key]);
            return `<td class="${c.align || ''}">${content}</td>`;
          }).join('');
          return `<tr${attrs}>${cells}</tr>`;
        }).join('')
      : `<tr><td class="table__empty" colspan="${columns.length}">${esc(empty)}</td></tr>`;
    return `<div class="table-wrap"><table class="table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  };

  /** 표가 들어간 영역에 한 번 호출하면 data-href 행 클릭 시 이동 */
  MP.components.dataTable.bindRowLinks = function (root) {
    const onClick = (e) => {
      const tr = e.target.closest('tr[data-href]');
      if (tr) location.hash = tr.dataset.href.replace(/^#/, '');
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  };
})(window.MyPlant);
