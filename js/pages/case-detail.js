/* =========================================================
   case-detail.js — 이력 건 상세 (#/cases/:id)
   ---------------------------------------------------------
   한 화면 3칸
     ① 발생 근거: 기기·태그, 판정 당시 값(스냅샷), 90일 추이, 발생 기록(같은 태그 경보가 모두 모임)
     ② 처리: 지금 단계의 입력 양식 + 지난 단계 요약
          검토 대기 → [검토 시작]
          검토 중   → 분석·추정 원인(고장모드) + 판단 3가지 (조치 불요 종결 / 지속 모니터링 / 조치 계획)
          지속 모니터링 → 'N일째 무경보' 표시, 담당자가 [종결 승인 요청] 또는 [조치 계획으로 전환]
          승인 대기 → 파트장: [승인]/[반려] · 담당자: [요청 회수]
          조치 진행 → 결과 입력 + 효과 확인 → [종결 승인 요청]
     ③ 유사 사례(타 발전소 포함, 요약 → 누르면 전체 내용) + 진행 기록·의견
   ========================================================= */
(function (MP) {
  const { statusBadge, caseUi: ui, svgChart } = MP.components;
  const { esc, fmt, classLabel } = MP.core.utils;
  const C = () => MP.config.cases;

  const row = (k, v) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`;
  const val = (v) => (v === null || v === undefined || v === '' ? '<span class="text-muted">-</span>' : esc(v));
  const today = () => ui.day(ui.now());

  /* ---------- ① 근거 ---------- */
  function evidence(c, eq, trend) {
    const s = c.snapshot || {};
    const d = s.digits ?? 1;
    const sg = (v) => (v >= 0 ? '+' : '');
    const lo = s.alarmMin, hi = s.alarmMax;
    const chart = trend.length ? svgChart({
      width: 520, height: 190,
      x: { format: (t) => ui.day(t).slice(5).replace('-', '/') },
      y: { label: s.unit },
      series: [
        { type: 'band', data: trend.map(([t]) => [t, lo, hi]), label: `경보범위 μ±${MP.config.tagAlarm.sigma}σ` },
        { type: 'line', data: trend, color: 'var(--chart-1)', label: c.tagItem },
        { type: 'vline', data: [Date.parse(c.firstAt)].filter((t) => t >= trend[0][0]), color: 'var(--status-alarm)', label: '최초 발생' },
      ],
    }) : '<p class="text-muted">추이 데이터 없음</p>';
    return `
      <table class="kv-table">
        ${row('기기', `${esc(eq.name)} <code class="cell-sub">${esc(eq.id)}</code><div class="cell-sub text-muted">${esc(classLabel(eq.classCode))} · 모델 ${esc(MP.mock.modelOf(eq))}</div>`)}
        ${row('측정 항목', `${esc(c.tagItem)} <span class="text-muted">(${esc(c.tagPart)})</span> <code class="cell-sub">${esc(c.tagId)}</code>`)}
        ${row('감시 구분', `${ui.sourceChips(c.sources)} ${statusBadge(c.level)} <span class="cell-sub text-muted">같은 태그의 상시·분기 경보를 이 건 하나로 관리</span>`)}
        ${row('발생', `최초 <b>${ui.dt(c.firstAt)}</b> · 최근 ${ui.dt(c.lastAt)} · <b>${c.occurrences.length}회</b>`)}
        ${c.reopenedFrom ? row('재발', `<a href="#/cases/${esc(c.reopenedFrom)}">${esc(c.reopenedFrom)}</a> 종결 후 다시 발생`) : ''}
      </table>
      <div class="case-sub-title">판정 당시 값 <span class="text-muted cell-sub">스냅샷 ${ui.dt(s.at)} — 데이터가 바뀌어도 판단 근거로 남음</span></div>
      <table class="table table--compact">
        <thead><tr><th>구분</th><th>판정 근거</th><th>단계</th></tr></thead>
        <tbody>
          <tr><td>상시감시</td><td>${s.value != null ? `현재값 <b>${fmt(s.value, d)}</b> ${esc(s.unit)} · 경보범위 ${fmt(lo, d + 1)}~${fmt(hi, d + 1)}${s.z != null ? ` · <b>${sg(s.z)}${fmt(s.z, 1)}σ</b>` : ''}` : '-'}</td><td>${statusBadge(s.dailyLevel || 'normal')}</td></tr>
          <tr><td>분기감시</td><td>${s.alarmDays != null ? `경보 일수 <b>${s.alarmDays}</b> / ${s.period || 90}일 · R² <b>${fmt(s.r2, 2)}</b>${s.changeSigma != null ? ` · 추세 ${sg(s.changeSigma)}${fmt(s.changeSigma, 1)}σ` : ''}` : '-'}</td><td>${statusBadge(s.quarterlyLevel || 'normal')}</td></tr>
        </tbody>
      </table>
      <div class="case-sub-title">최근 90일 추이 <button class="btn btn--sm" data-action="trend">시계열 크게 보기</button></div>
      ${chart}
      <div class="case-sub-title">발생 기록 <span class="text-muted cell-sub">최신순</span></div>
      <table class="table table--compact">
        <tbody>${c.occurrences.map((o) => `<tr><td class="nowrap">${ui.dt(o.t)}</td><td>${ui.sourceChips([o.source])}</td><td>${statusBadge(o.level)}</td><td>${esc(o.text)}</td></tr>`).join('')}</tbody>
      </table>`;
  }

  /* ---------- ② 처리 ---------- */
  function modeOptions(modes, kind, selected) {
    const grp = (k, label) => `<optgroup label="${label}">${modes.filter((m) => m.kind === k).map((m) =>
      `<option value="${m.code}" ${m.code === selected ? 'selected' : ''}>${m.code} ${esc(m.label)}</option>`).join('')}</optgroup>`;
    return `<option value="">— 선택 —</option>${grp(kind, kind === 'pump' ? '펌프' : '전동기')}${grp('common', '공통')}`;
  }

  /** 지난 단계 요약 (접힌 상자) */
  function history(c) {
    const blocks = [];
    if (c.analysis && c.status !== 'review') {
      blocks.push(['검토·판단', c.analysis.by, c.analysis.at, `
        <p>${val(c.analysis.text)}</p>
        <p class="cell-sub">추정 원인 <b>${esc(ui.modeLabel(c.analysis.failureMode))}</b> · 판단 <b>${esc((C().decisions[c.decision] || {}).label || '-')}</b></p>`]);
    }
    if (c.monitor && c.status !== 'monitor') blocks.push(['지속 모니터링', null, c.monitor.startAt, `<p>${val(c.monitor.note)}</p>`]);
    if (c.plan) {
      const ap = (c.approvals || []).filter((a) => a.step === 'plan' && a.status === 'approved').pop();
      blocks.push(['조치 계획', c.plan.by, c.plan.at, `
        <table class="kv-table kv-table--sm">${row('유형', val(c.plan.type))}${row('내용', val(c.plan.detail))}${row('담당 · 목표일', `${esc(ui.userName(c.plan.owner))} · ${ui.day(c.plan.due)}`)}${row('수행 시기', val(c.plan.outage))}${row('CMTAS 통지', val(c.plan.cmtasNotice))}</table>
        ${ap ? `<p class="cell-sub approve-line">🔏 ${esc(ui.userName(ap.by))} 승인 ${ui.dt(ap.at)}${ap.comment ? ` — ${esc(ap.comment)}` : ''}</p>` : ''}`]);
    }
    if (c.result) {
      blocks.push(['조치 결과', c.result.by, c.result.at, `
        <table class="kv-table kv-table--sm">${row('완료일', ui.day(c.result.doneAt))}${row('발견 사항', val(c.result.findings))}${row('수행 작업', val(c.result.work))}${row('교체 부품', val(c.result.parts))}${row('확정 원인', val(ui.modeLabel(c.result.causeConfirmed)))}${row('작업오더', val(c.result.workOrder))}</table>`]);
    }
    if (c.status === 'closed') {
      const ap = (c.approvals || []).filter((a) => a.step === 'close' && a.status === 'approved').pop();
      blocks.push(['종결', c.closeRequest && c.closeRequest.by, c.closedAt, `<p>${val(c.closeRequest && c.closeRequest.reason)}</p>${c.effect ? `<p class="cell-sub">효과: ${esc(c.effect)}</p>` : ''}
        ${ap ? `<p class="cell-sub approve-line">🔏 ${esc(ui.userName(ap.by))} 종결 승인 ${ui.dt(ap.at)}</p>` : ''}`]);
    }
    return blocks.map(([title, by, at, body]) => `<details class="case-done" ${c.status === 'closed' ? 'open' : ''}>
      <summary><span class="case-done__check">✓</span> <b>${esc(title)}</b> <span class="text-muted cell-sub">${by ? esc(ui.userName(by)) + ' · ' : ''}${ui.dt(at)}</span></summary>${body}</details>`).join('');
  }

  function planFields(c, users) {
    const owners = users.filter((u) => !u.lead);
    return `<div class="form-grid">
      <label>조치 유형<select class="select" name="planType">${C().actionTypes.map((t) => `<option>${esc(t)}</option>`).join('')}</select></label>
      <label>목표일<input class="input" type="date" name="planDue" value="${ui.day(ui.now() + 14 * 86400000)}"></label>
      <label class="span-2">조치 내용<textarea class="input" name="planDetail" rows="2" placeholder="예: 구동측 베어링 교체, 윤활유 분석 의뢰"></textarea></label>
      <label>조치 담당자<select class="select" name="planOwner">${owners.map((u) => `<option value="${u.id}" ${u.id === c.owner ? 'selected' : ''}>${esc(u.name)} · ${esc(u.team)}</option>`).join('')}</select></label>
      <label>수행 시기<select class="select" name="planOutage"><option>운전 중 수행</option><option>계획정비(OH) 반영</option></select></label>
      <label class="span-2">CMTAS 통지번호 <span class="text-muted cell-sub">(있으면 입력 — 추후 자동 연동)</span><input class="input" name="planNotice" placeholder="예: N-2026-12345"></label>
    </div>`;
  }

  function actionPanel(c, eq, ctx) {
    const { user, modes, users, current } = ctx;
    const kind = MP.config.equipmentClasses[eq.classCode].kind;
    const approver = ui.approverOf(c.owner);
    const pending = (c.approvals || []).find((a) => a.status === 'pending');
    const lastReject = (c.approvals || []).filter((a) => a.status === 'rejected').pop();
    const rejectNote = lastReject && ['review', 'monitor', 'inProgress'].includes(c.status)
      ? `<div class="notice notice--warn">↩ ${esc(ui.userName(lastReject.by))} 반려 (${ui.dt(lastReject.at)}): ${esc(lastReject.comment || '사유 없음')}</div>` : '';

    switch (c.status) {
      case 'new':
        return `<div class="case-action">
          <p>주의·조치가 발생해 이 건이 <b>자동으로 생성</b>되었습니다. 왼쪽 근거를 보고 검토를 시작하세요.</p>
          <button class="btn btn--primary" data-action="startReview">검토 시작</button>
        </div>`;

      case 'review': {
        const guess = (c.analysis && c.analysis.failureMode) || c.suggestedMode || '';
        return `${rejectNote}<form class="case-action" data-form="decide">
          <label>분석 내용<textarea class="input" name="analysis" rows="3" placeholder="근거를 보고 판단한 내용 (관련 태그, 운전 조건, 현장 확인 등)">${esc(c.analysis ? c.analysis.text : '')}</textarea></label>
          <label>추정 원인 (고장모드) <span class="text-muted cell-sub">— 측정 항목으로 미리 제안, 바꿀 수 있음</span><select class="select" name="failureMode">${modeOptions(modes, kind, guess)}</select></label>
          <fieldset class="decision-group"><legend>판단</legend>
            ${Object.entries(C().decisions).map(([k, d]) => `<label class="decision decision--${k}">
              <input type="radio" name="decision" value="${k}" ${k === 'plan' ? 'checked' : ''}>
              <span><b>${esc(d.label)}</b><small>${esc(d.desc)}</small></span></label>`).join('')}
          </fieldset>
          <div data-when="close" hidden><label>종결 사유 (필수)<textarea class="input" name="reason" rows="2" placeholder="예: 계기 이상으로 확인, 교정 후 정상"></textarea></label></div>
          <div data-when="monitor" hidden><label>모니터링 메모<textarea class="input" name="monitorNote" rows="2" placeholder="무엇을 지켜볼지 (예: 진동 추세, 다음 분기 판정)"></textarea></label>
            <p class="text-muted cell-sub">모니터링 중에는 'N일째 무경보'가 표시됩니다. 종결은 담당자가 판단해 요청합니다.</p></div>
          <div data-when="plan">${planFields(c, users)}</div>
          <div class="case-action__foot">
            <span class="text-muted cell-sub" data-role="approver-hint">🔏 ${esc(approver ? approver.name : '파트장')} 파트장 승인 후 진행</span>
            <button class="btn btn--primary" type="submit" data-role="submit">계획 승인 요청</button>
          </div>
        </form>`;
      }

      case 'monitor': {
        const days = ui.noAlarmDays(c);
        const since = Math.floor((ui.now() - Date.parse(c.monitor.startAt)) / 86400000);
        return `${rejectNote}<div class="case-action">
          <div class="noalarm">
            <div class="noalarm__num"><b>${days}</b>일째</div>
            <div><b>무경보</b><div class="text-muted cell-sub">상시감시 경보범위(μ±${MP.config.tagAlarm.sigma}σ) 이탈 없는 날 수</div>
              <div class="cell-sub">모니터링 시작 ${ui.day(c.monitor.startAt)} (${since}일 경과) · 마지막 경보 ${c.lastAlarmAt ? ui.dt(c.lastAlarmAt) : '모니터링 시작 이후 없음'}</div>
              <div class="cell-sub">현재 판정 ${statusBadge(current.status)}</div></div>
          </div>
          ${c.monitor.note ? `<p class="cell-sub">메모: ${esc(c.monitor.note)}</p>` : ''}
          <p class="text-muted cell-sub">종결 시점은 정해 두지 않았습니다. 무경보 일수와 추이를 보고 담당자가 판단해 요청합니다.</p>
          <form data-form="close">
            <label>종결 의견<textarea class="input" name="reason" rows="2">${days}일 동안 경보 재발 없음 — 모니터링 종결 요청</textarea></label>
            <div class="case-action__foot">
              <button class="btn" type="button" data-action="toPlan">조치 계획으로 전환</button>
              <button class="btn btn--primary" type="submit">🔏 종결 승인 요청</button>
            </div>
          </form>
        </div>`;
      }

      case 'planApproval':
      case 'closeApproval': {
        const isPlan = c.status === 'planApproval';
        const can = ui.canApprove(c, user.id);
        const what = isPlan
          ? `<table class="kv-table kv-table--sm">${row('조치 유형', val(c.plan.type))}${row('내용', val(c.plan.detail))}${row('담당 · 목표일', `${esc(ui.userName(c.plan.owner))} · ${ui.day(c.plan.due)}`)}${row('수행 시기', val(c.plan.outage))}${row('CMTAS 통지', val(c.plan.cmtasNotice))}</table>`
          : `<p>${val(c.closeRequest && c.closeRequest.reason)}</p>`;
        return `<div class="case-action case-action--approve">
          <div class="approve-head">🔏 <b>${isPlan ? '조치 계획' : '종결'} 승인 요청</b>
            <span class="text-muted cell-sub">${esc(ui.userName(pending && pending.requestedBy))} · ${ui.dt(pending && pending.requestedAt)} → ${esc(approver ? approver.name : '파트장')} 파트장</span></div>
          ${what}
          ${can ? `<form data-form="approve">
              <label>의견<textarea class="input" name="comment" rows="2" placeholder="승인 조건, 반려 사유 등"></textarea></label>
              <div class="case-action__foot">
                <button class="btn btn--danger-outline" type="button" data-action="reject">반려</button>
                <button class="btn btn--primary" type="submit">승인</button>
              </div></form>`
            : `<p class="waiting">⏳ 파트장 승인 대기 중입니다.</p>
              <div class="case-action__foot"><span class="text-muted cell-sub">화면 확인: 상단 담당자를 '${esc(approver ? approver.name : '파트장')} (파트장)'으로 바꾸면 승인 화면이 보입니다.</span>
              <button class="btn" data-action="withdraw">요청 회수</button></div>`}
        </div>`;
      }

      case 'inProgress': {
        const eff = current.status === 'normal'
          ? `<span class="badge badge--normal">해소</span> 현재 상시감시 정상 (${esc(current.text)})`
          : `${statusBadge(current.status)} 현재도 ${esc(current.text)} — 조치 후 경보가 이어지면 종결 전에 다시 확인`;
        return `${rejectNote}<form class="case-action" data-form="result">
          <div class="case-sub-title">조치 결과 입력</div>
          <div class="form-grid">
            <label>완료일<input class="input" type="date" name="doneAt" value="${today()}"></label>
            <label>작업오더 (CMTAS)<input class="input" name="workOrder" value="${esc(c.plan.cmtasNotice || '')}"></label>
            <label class="span-2">발견 사항<textarea class="input" name="findings" rows="2" placeholder="예: 외륜 박리, 윤활유 변색"></textarea></label>
            <label class="span-2">수행 작업<textarea class="input" name="work" rows="2">${esc(c.plan.detail)}</textarea></label>
            <label>교체 부품<input class="input" name="parts" placeholder="예: 베어링 6314 2EA"></label>
            <label>확정 원인<select class="select" name="causeConfirmed">${modeOptions(modes, kind, c.analysis && c.analysis.failureMode)}</select></label>
          </div>
          <div class="effect-box"><b>효과 확인 (자동)</b><div class="cell-sub">${eff}</div></div>
          <label>종결 의견<textarea class="input" name="reason" rows="2" placeholder="예: 교체 후 7일간 정상 운전 확인"></textarea></label>
          <div class="case-action__foot">
            <span class="text-muted cell-sub">🔏 ${esc(approver ? approver.name : '파트장')} 파트장 승인 후 종결</span>
            <button class="btn btn--primary" type="submit">결과 저장 · 종결 승인 요청</button>
          </div>
        </form>`;
      }

      case 'closed':
        return `<div class="case-action case-action--closed"><b>✓ 종결된 건입니다.</b>
          <span class="text-muted cell-sub">같은 기기·태그에서 다시 주의·조치가 나면 새 건이 생기고 이 건과 '재발'로 연결됩니다.</span></div>`;
      default: return '';
    }
  }

  /* ---------- ③ 유사 사례·기록 ---------- */
  function similarPanel(sim) {
    if (!sim.items.length) return '<p class="text-muted">유사 사례가 없습니다.</p>';
    const stats = sim.stats.byMode.slice(0, 4).map((m) => `${esc(m.label)} <b>${m.n}</b>`).join(' · ');
    return `<p class="cell-sub">모델 <b>${esc(sim.model)}</b> · 종결 사례 <b>${sim.stats.total}</b>건 — 원인: ${stats}</p>
      <div class="sim-list">${sim.items.slice(0, 12).map((x) => {
        const s = ui.summaryOf(x);
        return `<button class="sim-card" data-sim="${esc(x.id)}" data-fleet="${x.fleet ? 1 : 0}" title="눌러서 전체 내용 보기">
          <div class="sim-card__head"><span class="match-chip match-chip--${x.match}">${esc(x.matchLabel)}</span>${x.sameTag ? '<span class="match-chip match-chip--tag">같은 태그</span>' : ''}
            <b>${esc(x.plantName)}</b> <span class="text-muted cell-sub">${ui.day(x.firstAt).slice(0, 7)}</span></div>
          <div class="cell-sub"><b>${esc(x.equipmentName)}</b> · ${esc(x.tagItem)} (${esc(x.tagPart)})</div>
          <dl class="sim-card__sum"><dt>증상</dt><dd>${esc(s.symptom)}</dd><dt>원인</dt><dd>${esc(s.cause)}</dd><dt>조치</dt><dd>${esc(s.action)}</dd><dt>효과</dt><dd>${esc(s.effect)}</dd></dl>
        </button>`;
      }).join('')}</div>`;
  }

  function timeline(c) {
    const icon = { create: '⚙️', review: '🔎', decision: '🧭', request: '📨', approve: '🔏', reject: '↩', withdraw: '↩', result: '🛠️', comment: '💬' };
    return `<ul class="case-timeline">${[...c.events].reverse().map((e) => `<li>
      <span class="case-timeline__icon">${icon[e.type] || '•'}</span>
      <div><span class="nowrap text-muted cell-sub">${ui.dt(e.at)}</span> <b>${esc(ui.userName(e.by))}</b><div>${esc(e.text)}</div></div></li>`).join('')}</ul>
      <form class="comment-form" data-form="comment"><input class="input" name="text" placeholder="의견 남기기 (파트장·담당자 모두)"><button class="btn" type="submit">등록</button></form>`;
  }

  MP.core.router.register({
    id: 'case-detail',
    path: '/cases/:id',
    title: '이력 건',

    async render(ctx) {
      const api = MP.core.api;
      const c = await api.getCase(ctx.params.id);
      if (!c) return '<div class="card"><h1>이력 건을 찾을 수 없습니다</h1><a href="#/cases">이력관리로</a></div>';
      const eq = await api.getEquipment(c.equipmentId);
      const kind = MP.config.equipmentClasses[eq.classCode].kind;
      const [user, users, modes, trend, ov, sim, plants] = await Promise.all([
        api.getCurrentUser(), api.getUsers(), api.getFailureModes(kind), api.getTagTrend(eq.id, c.tagKey, 90),
        api.getEquipmentOverview(eq.id), api.getSimilarCases(c.id), api.getPlants(),
      ]);
      const p = ov.points.find((x) => x.key === c.tagKey);
      const current = p ? MP.core.judge.tag(p) : { status: 'unknown', text: '-' };
      const plant = (plants.find((x) => x.id === eq.plantId) || {}).name;
      const fullUsers = users.map((u) => ({ ...u, ...(MP.mock.users.find((m) => m.id === u.id) || {}) }));

      return `
        <div class="case-head">
          <div class="case-head__title">
            <div class="text-muted cell-sub"><a href="#/cases">← 이력관리</a> · ${esc(plant)} › ${esc(eq.systemCode)} ${esc(eq.system)} · 담당 ${esc(ui.userName(c.owner))}</div>
            <h1>${statusBadge(c.level)} <span class="text-muted">${esc(c.id)}</span> ${esc(eq.name)} — ${esc(c.tagItem)} <span class="text-muted cell-sub">${esc(c.tagPart)}</span> ${ui.statusPill(c.status)}</h1>
          </div>
          <div class="toolbar toolbar--end">
            <a class="btn" href="#/status/${encodeURIComponent(eq.id)}">⚙️ 기기 상태</a>
            <a class="btn" href="#/cases/${encodeURIComponent(c.id)}/report">📄 보고서</a>
          </div>
        </div>
        ${ui.stepper(c)}
        <div class="fit fit--case">
          <section class="card fit__cell fit__scroll fit__cell--tall">
            <div class="card__title"><span>① 발생 근거</span></div>
            ${evidence(c, eq, trend)}
          </section>
          <section class="card fit__cell fit__scroll fit__cell--tall">
            <div class="card__title"><span>② 처리</span><span class="cell-sub">${ui.statusPill(c.status)}</span></div>
            ${history(c)}
            ${actionPanel(c, eq, { user, modes, users: fullUsers, current })}
          </section>
          <section class="card fit__cell fit__scroll">
            <div class="card__title"><span>③ 유사 사례 <span class="text-muted cell-sub">우리 발전소·타 발전소 종결 건</span></span><span class="cell-sub text-muted">누르면 전체 내용</span></div>
            ${similarPanel(sim)}
          </section>
          <section class="card fit__cell fit__scroll">
            <div class="card__title"><span>진행 기록·의견</span></div>
            ${timeline(c)}
          </section>
        </div>`;
    },

    mount(root, ctx) {
      const api = MP.core.api;
      const id = ctx.params.id;
      const done = (msg) => { MP.components.toast(msg); MP.core.router.refresh(); };
      const fail = (e) => MP.components.toast(e.message || String(e));
      const run = (action, payload, msg) => api.caseAction(id, action, payload).then(() => done(msg)).catch(fail);
      const fd = (form) => Object.fromEntries(new FormData(form).entries());

      root.querySelector('[data-action="trend"]')?.addEventListener('click', async () => {
        const c = await api.getCase(id);
        MP.statusTabs.openTagTrend(c.equipmentId, c.tagKey, 90);
      });
      root.querySelector('[data-action="startReview"]')?.addEventListener('click', () => run('startReview', {}, '검토를 시작했습니다.'));
      root.querySelector('[data-action="toPlan"]')?.addEventListener('click', () => run('toPlan', {}, '조치 계획을 작성하세요.'));
      root.querySelector('[data-action="withdraw"]')?.addEventListener('click', () => run('withdraw', {}, '승인 요청을 회수했습니다.'));

      // 판단 양식: 선택에 따라 입력칸·버튼 문구 바꿈
      const decide = root.querySelector('[data-form="decide"]');
      if (decide) {
        const LABEL = { close: '🔏 종결 승인 요청', monitor: '모니터링 시작', plan: '🔏 계획 승인 요청' };
        const sync = () => {
          const v = decide.querySelector('input[name="decision"]:checked').value;
          decide.querySelectorAll('[data-when]').forEach((el) => { el.hidden = el.dataset.when !== v; });
          decide.querySelector('[data-role="submit"]').textContent = LABEL[v];
          decide.querySelector('[data-role="approver-hint"]').style.visibility = v === 'monitor' ? 'hidden' : 'visible';
        };
        decide.addEventListener('change', sync);
        sync();
        decide.addEventListener('submit', (e) => {
          e.preventDefault();
          const f = fd(decide);
          if (!f.analysis.trim()) return MP.components.toast('분석 내용을 입력하세요.');
          if (f.decision === 'close' && !f.reason.trim()) return MP.components.toast('종결 사유를 입력하세요.');
          if (f.decision === 'plan' && !f.planDetail.trim()) return MP.components.toast('조치 내용을 입력하세요.');
          const payload = { decision: f.decision, analysis: f.analysis, failureMode: f.failureMode, reason: f.reason, monitorNote: f.monitorNote };
          if (f.decision === 'plan') {
            payload.plan = { type: f.planType, detail: f.planDetail, owner: f.planOwner, due: new Date(`${f.planDue}T17:00:00+09:00`).toISOString(), outage: f.planOutage, cmtasNotice: f.planNotice };
          }
          run('decide', payload, { close: '종결 승인을 요청했습니다.', monitor: '지속 모니터링을 시작했습니다.', plan: '계획 승인을 요청했습니다.' }[f.decision]);
        });
      }
      root.querySelector('[data-form="close"]')?.addEventListener('submit', (e) => {
        e.preventDefault();
        run('requestClose', { reason: fd(e.target).reason }, '종결 승인을 요청했습니다.');
      });
      root.querySelector('[data-form="result"]')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = fd(e.target);
        if (!f.work.trim()) return MP.components.toast('수행 작업을 입력하세요.');
        run('requestClose', {
          reason: f.reason,
          result: { doneAt: new Date(`${f.doneAt}T17:00:00+09:00`).toISOString(), findings: f.findings, work: f.work, parts: f.parts, causeConfirmed: f.causeConfirmed, workOrder: f.workOrder },
        }, '조치 결과를 저장하고 종결 승인을 요청했습니다.');
      });
      const approve = root.querySelector('[data-form="approve"]');
      if (approve) {
        approve.addEventListener('submit', (e) => { e.preventDefault(); run('approve', fd(approve), '승인했습니다.'); });
        approve.querySelector('[data-action="reject"]').addEventListener('click', () => {
          const f = fd(approve);
          if (!f.comment.trim()) return MP.components.toast('반려 사유를 의견에 적어 주세요.');
          run('reject', f, '반려했습니다.');
        });
      }
      root.querySelector('[data-form="comment"]')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = fd(e.target).text.trim();
        if (text) run('comment', { text }, '의견을 남겼습니다.');
      });

      // 유사 사례 → 전체 내용 팝업 (읽기 전용)
      const onSim = async (e) => {
        const btn = e.target.closest('[data-sim]');
        if (!btn) return;
        const sim = await api.getSimilarCases(id);
        const x = sim.items.find((s) => s.id === btn.dataset.sim);
        if (!x) return;
        ui.openModal({
          title: `${x.plantName} · ${x.id}`,
          subtitle: `${esc(x.equipmentName)} — ${esc(x.tagItem)} · ${esc(x.matchLabel)} · ${x.fleet ? '타 발전소 이력 (읽기 전용)' : '우리 발전소 종결 건'}`,
          body: ui.fullView(x) + (x.fleet ? '' : `<p><a class="btn" href="#/cases/${encodeURIComponent(x.id)}" data-close>이 건 열기 →</a></p>`),
        });
      };
      root.addEventListener('click', onSim);
      return () => root.removeEventListener('click', onSim);
    },
  });
})(window.MyPlant);
