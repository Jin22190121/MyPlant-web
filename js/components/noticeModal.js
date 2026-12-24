/* =========================================================
   noticeModal.js — 'CMTAS 통지조회' 팝업 (Dashboard 타일의 '통지 N건'을 누르면 열림, 2026-12-24 사용자 요청)
   * 위: 조회 조건 (발전소명 · 구분 '대상통지' · 기능위치) — 읽기 전용
   * 아래: 통지 표 14열 (번호 · 발전소명 · 통지번호 · 기능위치 · 기능위치명 · 설비번호 · 설비명 · 통지내역 ·
           통지발행일 · 통지완료일 · 고장부품(코드) · 고장부품내역 · 고장원인(코드) · 고장원인내역)
   * 데이터는 MP.core.api.getNotices (지금은 가상 데이터 mock/notifications.js)
   * 닫기: ✕ · Esc · 바깥 클릭
   사용: MyPlant.components.noticeModal.open({ equipmentId, name, plantShort })
   ========================================================= */
(function (MP) {
  const { esc } = MP.core.utils;
  let cur = null;

  const COLS = [
    ['번호', (r, i) => i + 1, 'num'],
    ['발전소명', (r) => r.plantShort],
    ['통지번호', (r) => r.no, 'mono'],
    ['기능위치', (r) => r.equipmentId, 'mono'],
    ['기능위치명', (r) => r.equipName, 'wide'],
    ['설비번호', (r) => r.equipNo, 'mono'],
    ['설비명', (r) => r.equipName, 'wide'],
    ['통지내역', (r) => r.text, 'text'],
    ['통지발행일', (r) => r.issued, 'mono'],
    ['통지완료일', (r) => r.done || '미완료', 'mono'],
    ['고장부품', (r) => r.partCode, 'mono'],
    ['고장부품내역', (r) => r.partName],
    ['고장원인', (r) => r.causeCode || '-', 'mono'],
    ['고장원인내역', (r) => r.causeName || '-'],
  ];

  function close() {
    if (!cur) return;
    document.removeEventListener('keydown', cur.onKey);
    cur.el.remove();
    if (cur.back) cur.back.focus();
    cur = null;
  }

  async function open({ equipmentId, plantShort = '' }) {
    close();
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.innerHTML = `<div class="modal nt" role="dialog" aria-modal="true" aria-label="CMTAS 통지조회">
      <div class="modal__head">
        <div class="nt__title">${MP.components.icon('wrench', 18)}<b>CMTAS 통지조회</b></div>
        <button class="btn btn--icon" data-act="close" title="닫기 (Esc)">✕</button>
      </div>
      <div class="nt__cond">
        <label>발전소명 <span class="nt__field">${esc(plantShort)}</span></label>
        <label>구분 <span class="nt__field">대상통지</span></label>
        <label>기능위치 <span class="nt__field nt__field--mono">${esc(equipmentId)}</span></label>
        <span class="nt__count" data-role="count"></span>
      </div>
      <div class="nt__body" data-role="body"><p class="text-muted nt__empty">불러오는 중…</p></div>
      <div class="nt__foot text-muted">가상 데이터입니다 (CMTAS 연동 전). 코드 체계는 실제 코드표를 받으면 바꿉니다.</div>
    </div>`;
    document.body.appendChild(el);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    cur = { el, onKey, back: document.activeElement };
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-act="close"]')) close(); });
    el.querySelector('[data-act="close"]').focus();

    const rows = await MP.core.api.getNotices(equipmentId);
    if (!cur || cur.el !== el) return;
    el.querySelector('[data-role="count"]').innerHTML = `조회 결과 <b>${rows.length}</b>건`;
    el.querySelector('[data-role="body"]').innerHTML = rows.length
      ? `<table class="nt__table"><thead><tr>${COLS.map(([l]) => `<th>${esc(l)}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((r, i) => `<tr class="${r.done ? '' : 'is-open'}">${COLS.map(([, f, cls]) => `<td class="${cls ? `nt__${cls}` : ''}">${esc(String(f(r, i) ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      : '<p class="text-muted nt__empty">이 기능위치의 통지가 없습니다.</p>';
  }

  MP.components.noticeModal = { open, close };
})(window.MyPlant);
