/* =========================================================
   caseUi.js — 이력관리 화면 공용 조각 (목록·상세·보고서·유사 사례에서 함께 씀)
   * statusPill: 처리 상태 표시 (검토 대기 · 검토 중 · 지속 모니터링 · 승인 대기 · 조치 진행 · 종결)
   * stepper: 처리 단계 표시줄 (판단에 따라 길이 달라짐)
   * nextStep: 목록의 '다음 할 일' 문구
   * noAlarmDays: 지속 모니터링의 '무경보 일수' (상시감시 경보범위 이탈 없는 일수)
   * fullView: 이력 건 전체 내용 (읽기 전용) — 타 발전소 이력 열람, 종결 건 요약에 사용
   ========================================================= */
(function (MP) {
  const { esc, fmtDate } = MP.core.utils;
  const D = 86400000;
  const cfg = () => MP.config.cases;
  const ui = {};

  /* ---- 이름·코드 ---- */
  ui.user = (id) => (MP.mock.users || []).find((u) => u.id === id) || null;
  ui.userName = (id) => {
    if (!id) return '-';
    if (id === 'system') return '시스템';
    const u = ui.user(id);
    return u ? `${u.name}${u.lead ? ' 파트장' : ''}` : id;
  };
  /** 담당자의 승인 파트장: approverId 가 있으면 그 사람, 없으면 같은 부서 파트장 */
  ui.approverOf = (ownerId) => {
    const o = ui.user(ownerId);
    if (!o) return null;
    if (o.approverId) return ui.user(o.approverId) || null;
    return (MP.mock.users || []).find((u) => u.lead && u.team === o.team) || null;
  };
  ui.canApprove = (c, userId) => {
    const u = ui.user(userId), a = ui.approverOf(c.owner);
    return !!(u && u.lead && a && a.id === u.id);
  };
  ui.modeLabel = (code) => {
    const m = (MP.mock.failureModes || []).find((x) => x.code === code);
    return m ? `${m.code} ${m.label}` : (code || '-');
  };
  ui.sourceChips = (sources) => (sources || []).map((s) => `<span class="src-chip src-chip--${s}">${s === 'daily' ? '상시' : '분기'}</span>`).join('');
  ui.statusPill = (status) => {
    const s = cfg().statuses[status] || { label: status, tone: 'done' };
    return `<span class="case-pill case-pill--${s.tone}" title="${esc(s.desc || '')}">${s.tone === 'approve' ? '🔏 ' : ''}${esc(s.label)}</span>`;
  };

  /** 이력 건 바로가기 (상시·분기감시 표에서 사용). c 가 없으면 빈 칸 */
  ui.caseLink = (c) => {
    if (!c) return '';
    const s = cfg().statuses[c.status] || {};
    return `<a class="case-link case-pill--${s.tone}" href="#/cases/${encodeURIComponent(c.id)}" title="이력 건 ${esc(c.id)} — ${esc(s.label)}">${MP.components.icon('cases', 13)}${esc(s.label)}</a>`;
  };
  /** 기기의 처리 중 이력 건을 태그별로: { 태그 key: 건 } */
  ui.byTag = (cases) => Object.fromEntries((cases || []).map((c) => [c.tagKey, c]));

  /* ---- 날짜 ---- */
  ui.dt = (t) => (t ? fmtDate(t).slice(5, 16).replace('-', '/') : '-');   // 12/17 11:00
  ui.day = (t) => (t ? fmtDate(t).slice(0, 10) : '-');                    // 2026-12-17
  ui.now = () => (MP.mock.clock ? MP.mock.clock() : Date.now());
  ui.daysBetween = (a, b) => Math.floor((Date.parse(b) - Date.parse(a)) / D);

  /** 무경보 일수: 마지막 경보(또는 모니터링 시작) 이후 지난 날 수 */
  ui.noAlarmDays = (c) => {
    const ref = [c.lastAlarmAt, c.monitor && c.monitor.startAt].filter(Boolean).sort().pop();
    return ref ? Math.max(0, Math.floor((ui.now() - Date.parse(ref)) / D)) : null;
  };

  const pendingOf = (c) => (c.approvals || []).find((a) => a.status === 'pending');

  /** 목록의 '다음 할 일' */
  ui.nextStep = (c) => {
    switch (c.status) {
      case 'new': return '<b class="dev--alarm">검토 시작 필요</b>';
      case 'review': return '분석·판단 입력';
      case 'monitor': return `<b class="nowrap">${ui.noAlarmDays(c)}일째 무경보</b>`;
      case 'planApproval':
      case 'closeApproval': {
        const p = pendingOf(c), a = ui.approverOf(c.owner);
        return `<span class="nowrap">${esc(a ? a.name : '파트장')} 승인 대기</span><div class="cell-sub text-muted">요청 ${ui.dt(p && p.requestedAt)}</div>`;
      }
      case 'inProgress': {
        const due = c.plan && c.plan.due;
        const left = due ? Math.ceil((Date.parse(due) - ui.now()) / D) : null;
        return `<span class="nowrap">조치 후 결과 입력</span><div class="cell-sub ${left !== null && left < 0 ? 'dev--alarm' : 'text-muted'}">목표일 ${ui.day(due).slice(5).replace('-', '/')}${left !== null && left < 0 ? ` (${-left}일 지남)` : ''}</div>`;
      }
      case 'closed': return `<span class="text-muted">종결 ${ui.day(c.closedAt)}</span>`;
      default: return '-';
    }
  };

  /** 처리 단계 표시줄. 판단(decision)에 따라 단계 구성이 바뀜. 🔏 = 파트장 승인 단계 */
  ui.stepper = (c) => {
    const path = c.decision === 'monitor' && c.status !== 'review'
      ? [['create', '발생·자동 생성'], ['review', '검토·판단'], ['monitor', '지속 모니터링'], ['closeApproval', '🔏 종결 승인'], ['closed', '종결']]
      : c.decision === 'close'
        ? [['create', '발생·자동 생성'], ['review', '검토·판단'], ['closeApproval', '🔏 종결 승인'], ['closed', '종결']]
        : [['create', '발생·자동 생성'], ['review', '검토·판단'], ['planApproval', '🔏 계획 승인'], ['inProgress', '조치·결과 입력'], ['closeApproval', '🔏 종결 승인'], ['closed', '종결']];
    const curKey = c.status === 'new' ? 'review' : c.status;
    const ci = Math.max(0, path.findIndex(([k]) => k === curKey));
    return `<ol class="case-steps">${path.map(([k, label], i) => {
      const st = c.status === 'closed' || i < ci ? 'done' : i === ci ? 'current' : 'todo';
      return `<li class="case-step case-step--${st}"><span class="case-step__dot">${st === 'done' ? '✓' : i + 1}</span>${esc(label)}</li>`;
    }).join('')}</ol>`;
  };

  /** 유사 사례 요약 4줄 (증상·원인·조치·효과) — 타 발전소 건은 summary, 우리 건은 필드에서 만듦 */
  ui.summaryOf = (x) => x.summary || {
    symptom: (x.occurrences[x.occurrences.length - 1] || {}).text || '-',
    cause: `${ui.modeLabel((x.result && x.result.causeConfirmed) || (x.analysis && x.analysis.failureMode)).replace(/^\w+ /, '')} — ${(x.analysis && x.analysis.text) || ''}`,
    action: x.plan ? `${x.plan.type}: ${x.plan.detail}` : (x.decision === 'monitor' ? '지속 모니터링' : '조치 없음'),
    effect: x.effect || (x.closeRequest && x.closeRequest.reason) || '-',
  };

  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`;
  const val = (v) => (v === null || v === undefined || v === '' ? '<span class="text-muted">-</span>' : esc(v));

  /** 이력 건 전체 내용 (읽기 전용). 타 발전소 건이면 owner 대신 ownerName 사용 */
  ui.fullView = (x) => {
    const who = (id) => (x.fleet ? (id === 'lead' ? x.leadName : id === 'owner' ? x.ownerName : '시스템') : ui.userName(id));
    const plan = x.plan, res = x.result;
    return `<div class="case-full">
      <h3>1. 개요</h3>
      <table class="kv-table">
        ${row('발전소·호기', val(x.plantName))}
        ${row('기기', `${val(x.equipmentName)} <code class="cell-sub">${esc(x.equipmentId)}</code>`)}
        ${row('설비유형 / 모델', `${val(MP.core.utils.classLabel(x.classCode))} / ${val(x.model)}`)}
        ${row('계통', `${val(x.systemCode)} ${val(x.system)}`)}
        ${row('PI Tag / 측정 항목', `<code>${esc(x.tagId)}</code> ${val(x.tagItem)} (${val(x.tagPart)})`)}
        ${row('감시 구분 / 등급', `${ui.sourceChips(x.sources)} ${MP.components.statusBadge(x.level)}`)}
        ${row('기간', `${ui.day(x.firstAt)} 발생 → ${ui.day(x.closedAt)} 종결 (${ui.daysBetween(x.firstAt, x.closedAt)}일)`)}
      </table>
      <h3>2. 발생 현황</h3>
      <ul>${x.occurrences.map((o) => `<li>${ui.dt(o.t)} ${esc(o.text)}</li>`).join('')}</ul>
      <h3>3. 분석 및 판단</h3>
      <table class="kv-table">
        ${row('분석 내용', val(x.analysis && x.analysis.text))}
        ${row('추정 원인', val(ui.modeLabel(x.analysis && x.analysis.failureMode)))}
        ${row('판단', val(cfg().decisions[x.decision] && cfg().decisions[x.decision].label))}
      </table>
      ${plan ? `<h3>4. 조치 계획</h3><table class="kv-table">
        ${row('조치 유형', val(plan.type))}${row('조치 내용', val(plan.detail))}${row('수행 시기', val(plan.outage))}${row('통지번호', val(plan.cmtasNotice))}
      </table>` : ''}
      <h3>${plan ? 5 : 4}. 조치 결과 및 효과</h3>
      <table class="kv-table">
        ${res ? `${row('완료일', val(ui.day(res.doneAt)))}${row('발견 사항', val(res.findings))}${row('수행 작업', val(res.work))}${row('교체 부품', val(res.parts))}${row('확정 원인', val(ui.modeLabel(res.causeConfirmed)))}` : ''}
        ${row('효과', val(x.effect || '-'))}
        ${row('종결 의견', val(x.closeRequest && x.closeRequest.reason))}
      </table>
      <h3>${plan ? 6 : 5}. 처리 경과</h3>
      <ul class="case-timeline">${x.events.map((e) => `<li><span class="nowrap">${ui.dt(e.at)}</span> <b>${esc(who(e.by))}</b> ${esc(e.text)}</li>`).join('')}</ul>
    </div>`;
  };

  /** 간단한 팝업 (닫기: 바깥 클릭·Esc·✕) */
  ui.openModal = ({ title, subtitle = '', body }) => {
    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.innerHTML = `<div class="modal case-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal__head"><div><b>${esc(title)}</b><div class="text-muted cell-sub">${subtitle}</div></div>
        <button class="btn btn--icon" data-close title="닫기">✕</button></div>
      <div class="case-modal__body">${body}</div></div>`;
    const close = () => { el.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(el);
    return close;
  };

  /* ---- 오늘 할 일 (Dashboard·상단 메뉴 숫자) ----
     담당자: 검토 대기·검토 중(내 건), 파트장 승인 대기(내가 요청), 목표일 7일 이내·지난 조치, 지속 모니터링
     파트장: 위 항목 + 내가 승인할 건 */
  ui.todo = (cases, userId) => {
    const mine = cases.filter((c) => c.owner === userId);
    const toApprove = cases.filter((c) => ['planApproval', 'closeApproval'].includes(c.status) && ui.canApprove(c, userId));
    const dueSoon = mine.filter((c) => c.status === 'inProgress' && c.plan && c.plan.due
      && (Date.parse(c.plan.due) - ui.now()) / D <= 7);
    const t = {
      review: mine.filter((c) => c.status === 'new' || c.status === 'review'),
      waiting: mine.filter((c) => c.status === 'planApproval' || c.status === 'closeApproval'),
      toApprove,
      dueSoon,
      monitor: mine.filter((c) => c.status === 'monitor'),
    };
    // 상단 '경보·이력' 숫자 = 지금 내가 손댈 건 (검토 + 승인할 건 + 목표일 임박)
    t.actionable = t.review.length + toApprove.length + dueSoon.length;
    return t;
  };

  /** 이력관리 메뉴 안의 탭 (처리할 일 · 전체 이력 · 보고서) */
  ui.sectionNav = (active) => `<nav class="seg-tabs section-nav no-print" aria-label="이력관리">${(MP.config.caseSections || [])
    .map((t) => `<a class="seg-tab ${t.id === active ? 'is-active' : ''}" href="${esc(t.href)}">${esc(t.label)}</a>`).join('')}</nav>`;

  MP.components.caseUi = ui;
})(window.MyPlant);
