/* =========================================================
   prediction-models.js — 예측 모델 관리 (#/prediction-models, 담당자 메뉴 › 설정 아래)  2026-12-19
   ---------------------------------------------------------
   예측감시(GPR) 모델을 기기·태그별로 모아 관리하는 화면 (관리자·파트장용)
   * 위: 숫자 카드 (사용 중 · 평균 R² · 평균 적중률 · 재학습 권장 · 승인 대기)
   * 왼쪽: 모델 표 (학습 기간 · 시간 수 · R² · 평균 오차 · 적중률 · 상태). 행 클릭 = 오른쪽 상세 (?sel=)
   * 오른쪽: 입력 영향도(ARD) · 학습 범위 지도(해수온도 × 원자로 출력) · 재학습 요청/승인
   * 재학습: 담당자 요청 → 파트장 승인 (이력관리와 같은 방식, 가상 · localStorage)
   * 기기별로 빨리 보는 곳은 상태감시 › 예측감시 탭의 [모델 정보] 패널
   주소 예: #/prediction-models?scope=mine&eq=2135-431-M-PP01&sel=2135-431-M-PP01|TB
   ========================================================= */
(function (MP) {
  const { dataTable, icon } = MP.components;
  const { esc, fmt, fmtDate } = MP.core.utils;
  const md = (t) => fmtDate(t).slice(5, 10).replace('-', '/');
  const link = (q) => `#/prediction-models?${new URLSearchParams(Object.fromEntries(Object.entries(q).filter(([, v]) => v)))}`;

  const stateChip = (m) => (m.state === 'ok' ? '<span class="mstate mstate--ok">사용중</span>'
    : m.state === 'requested' ? '<span class="mstate mstate--req">승인 대기</span>' : '<span class="mstate mstate--warn">재학습 권장</span>');

  /** 학습 범위 지도: 학습 표본(해수온도 × 원자로 출력) + 지금 운전점 */
  function rangeMap(tr, env) {
    const W = 460, Hh = 230, L = 44, R = 12, T = 10, B = 34;
    const xs = tr.samples.map((s) => s.sea), ys = tr.samples.map((s) => s.rx);
    const x0 = Math.floor(Math.min(...xs) - 1), x1 = Math.ceil(Math.max(...xs) + 1);
    const y0 = Math.floor(Math.min(...ys) - 1), y1 = 101;
    const X = (v) => L + ((W - L - R) * (v - x0)) / (x1 - x0);
    const Y = (v) => T + ((Hh - T - B) * (y1 - v)) / (y1 - y0);
    const sea = env.inputs.find((i) => i.key === 'sea').value, rx = env.inputs.find((i) => i.key === 'rx').value;
    const pts = tr.samples.filter((_, i) => i % 2 === 0).map((s) => `<circle class="pm-pt" cx="${X(s.sea).toFixed(1)}" cy="${Y(s.rx).toFixed(1)}" r="2.3"/>`).join('');
    const xt = []; for (let v = Math.ceil(x0 / 5) * 5; v <= x1; v += 5) xt.push(v);
    const yt = []; for (let v = Math.ceil(y0 / 5) * 5; v <= 100; v += 5) yt.push(v);
    return `<svg class="pm-map" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="학습 데이터의 해수온도와 원자로 출력 분포, 지금 운전점 표시">
      <rect class="pm-frame" x="${L}" y="${T}" width="${W - L - R}" height="${Hh - T - B}"/>
      ${xt.map((v) => `<text class="pc-tick" x="${X(v).toFixed(1)}" y="${Hh - B + 14}" text-anchor="middle">${v}</text>`).join('')}
      ${yt.map((v) => `<text class="pc-tick" x="${L - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`).join('')}
      ${pts}
      <circle class="pm-now-ring" cx="${X(sea).toFixed(1)}" cy="${Y(rx).toFixed(1)}" r="7"/><circle class="pm-now" cx="${X(sea).toFixed(1)}" cy="${Y(rx).toFixed(1)}" r="3"/>
      <text class="pc-tick pc-tick--alarm" x="${(X(sea) + 10).toFixed(1)}" y="${(Y(rx) + 18).toFixed(1)}">지금 ${md(env.at)} ${fmtDate(env.at).slice(11, 16)}</text>
      <text class="pc-tick" x="${(L + W - R) / 2}" y="${Hh - 4}" text-anchor="middle">해수온도 (°C)</text>
      <text class="pc-tick" x="12" y="${(T + Hh - B) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(T + Hh - B) / 2})">원자로 출력 (%)</text>
    </svg>`;
  }

  MP.core.router.register({
    id: 'prediction-models',
    path: '/prediction-models',
    title: '예측 모델 관리',

    async render(ctx) {
      const api = MP.core.api;
      const q = ctx.query;
      const scope = q.scope === 'all' ? 'all' : 'mine';
      const [mine, user] = await Promise.all([api.getMyEquipment(), api.getCurrentUser()]);
      const isLead = !!user.lead;
      const ids = scope === 'all' ? null : mine.map((e) => e.id);
      let models = await api.getModels(ids ? { ids } : {});
      const eqIds = [...new Set(models.map((m) => m.equipmentId))];
      const eqName = Object.fromEntries(models.map((m) => [m.equipmentId, m.equipmentName]));
      if (q.eq) models = models.filter((m) => m.equipmentId === q.eq);
      const scoped = models; // 숫자 카드는 상태 거르기 전 기준
      if (q.state) models = models.filter((m) => m.state === q.state);
      models.sort((a, b) => ['requested', 'retrain', 'ok'].indexOf(a.state) - ['requested', 'retrain', 'ok'].indexOf(b.state) || a.equipmentId.localeCompare(b.equipmentId) || a.hit - b.hit);
      const sel = models.find((m) => m.id === q.sel) || models[0];

      const n = (f) => scoped.filter(f).length;
      const avg = (f) => (scoped.length ? scoped.reduce((s, m) => s + f(m), 0) / scoped.length : 0);
      const kpi = (label, val, cls = '', q2) => `<a class="card pm-kpi ${cls}" href="${link({ ...q, ...q2, sel: '' })}"><span>${label}</span><b>${val}</b></a>`;

      let detail = '<p class="text-muted">모델을 고르세요.</p>';
      if (sel) {
        const [tr, env] = await Promise.all([api.getTrainingEnv(sel.plantId), api.getEnvironment(sel.plantId)]);
        const maxW = Math.max(...sel.weights.map((w) => w.w));
        const rq = sel.request;
        const reqBox = sel.state === 'requested'
          ? `<div class="pm-req">${icon('refresh', 14)} 재학습 요청 · ${esc(rq.by)} · ${md(rq.at)} — 파트장 승인 대기${rq.reason ? `<div class="cell-sub">${esc(rq.reason)}</div>` : ''}</div>`
          : rq && rq.status === 'approved' ? `<div class="pill pill--ok">재학습 승인 · ${esc(rq.approvedBy)} · ${md(rq.approvedAt)}</div>` : '';
        const buttons = sel.state === 'requested'
          ? (isLead ? `<button class="btn btn--primary" data-action="approve" data-model="${esc(sel.id)}">승인 (재학습 적용)</button><button class="btn" data-action="reject" data-model="${esc(sel.id)}">반려</button>`
            : '<span class="text-muted cell-sub">승인은 파트장이 합니다 (오른쪽 위 담당자를 파트장으로 바꿔 확인)</span>')
          : `<button class="btn btn--primary" data-action="request" data-model="${esc(sel.id)}">${icon('refresh', 15)} 재학습 요청</button>`;
        detail = `<div class="card__title"><span>${esc(sel.item)} <span class="text-muted cell-sub">${esc(sel.part)} · <code>${esc(sel.tagId)}</code></span></span>${stateChip(sel)}</div>
          <p class="cell-sub text-muted" style="margin:0">${esc(sel.equipmentName)} (${esc(sel.equipmentId)}) · 학습 ${md(sel.trainFrom)} ~ ${md(sel.trainTo)} · ${fmt(sel.hours, 0)}시간 · ${esc(sel.kernel)}</p>
          <div class="pr-sub">입력 영향도 <span class="text-muted cell-sub">입력별 길이 척도(ARD)로 계산, 합 1.0</span></div>
          <div class="pm-imp">${sel.weights.slice().sort((a, b) => b.w - a.w).map((w) => `<div class="pm-imp__row"><span>${esc(w.label)}</span>
            <span class="pr-why__track"><i class="pr-why__in" style="width:${((w.w / maxW) * 100).toFixed(1)}%"></i></span><b>${w.w.toFixed(2)}</b></div>`).join('')}</div>
          <div class="pr-sub">학습 범위 지도 <span class="text-muted cell-sub">점 = 학습에 쓴 시간 · 지금 운전점이 점 구름 밖이면 판정 보류</span></div>
          ${rangeMap(tr, env)}
          ${reqBox}
          <div class="pr-panel__actions">${buttons}<a class="btn" href="#/status/${encodeURIComponent(sel.equipmentId)}?tab=predict&ptag=${encodeURIComponent(sel.key)}">예측감시 탭 보기 →</a></div>`;
      }

      return `
        <div class="section-head">
          <span class="text-muted">설정 ›</span><h1>예측 모델 관리</h1>
          <span class="pill pill--ref">검증 기간 · 참고 판정</span>
          <span class="text-muted cell-sub">태그마다 모델 1개 · 입력 = 외부환경 ${MP.config.predict.inputs.length}개 (${MP.config.predict.inputs.map((i) => esc(i.label)).join(' · ')})</span>
        </div>
        <div class="card al-filter"><div class="al-filter__row">
          <div class="seg-tabs seg-tabs--sm"><a class="seg-tab ${scope === 'mine' ? 'is-active' : ''}" href="${link({ scope: 'mine' })}">내 기기</a><a class="seg-tab ${scope === 'all' ? 'is-active' : ''}" href="${link({ scope: 'all' })}">전체 기기</a></div>
          <select class="select" data-filter="eq" aria-label="기기"><option value="">기기 전체 (${eqIds.length}대)</option>
            ${eqIds.map((id) => `<option value="${esc(id)}" ${q.eq === id ? 'selected' : ''}>${esc(id)} ${esc(eqName[id])}</option>`).join('')}</select>
          <select class="select" data-filter="state" aria-label="상태"><option value="">상태 전체</option>
            <option value="retrain" ${q.state === 'retrain' ? 'selected' : ''}>재학습 권장</option><option value="requested" ${q.state === 'requested' ? 'selected' : ''}>승인 대기</option><option value="ok" ${q.state === 'ok' ? 'selected' : ''}>사용중</option></select>
          <span style="margin-left:auto"></span>
          <button class="btn" data-action="reset" title="재학습 요청·승인 기록을 처음 상태로">예시 초기화</button>
        </div></div>
        <div class="pm-kpis">
          ${kpi('사용 중 모델', `${n((m) => m.state === 'ok')}<small class="text-muted"> / ${scoped.length}</small>`, '', { state: 'ok' })}
          ${kpi('평균 정확도 R²', avg((m) => m.r2).toFixed(2), '', {})}
          ${kpi(`95% 예측 범위 적중률 (목표 ${MP.config.predict.hitTarget}%)`, `${avg((m) => m.hit).toFixed(1)}%`, '', {})}
          ${kpi(`재학습 권장 · 승인 대기`, `${n((m) => m.state === 'retrain')} · ${n((m) => m.state === 'requested')}`, 'pm-kpi--warn', { state: 'retrain' })}
        </div>
        <div class="pm-grid">
          <section class="card">
            <div class="card__title"><span>태그별 모델 ${models.length}개 <span class="text-muted cell-sub">승인 대기 → 재학습 권장 → 사용중 순 · 행 클릭 = 오른쪽 상세</span></span></div>
            <div class="pm-table">${dataTable({
              columns: [
                { key: 'eq', label: '기기', html: (m) => `<span class="nowrap">${esc(m.equipmentName)}</span><div class="cell-sub text-muted nowrap">${esc(m.equipmentId)}</div>` },
                { key: 'tag', label: '측정 항목 / PI Tag', html: (m) => `<span class="nowrap">${esc(m.item)} <span class="text-muted cell-sub">${esc(m.part)}</span></span><div><code class="cell-sub">${esc(m.tagId)}</code></div>` },
                { key: 'period', label: '학습 기간', html: (m) => `<span class="nowrap">${md(m.trainFrom)} ~ ${md(m.trainTo)}</span>` },
                { key: 'hours', label: '시간 수', align: 'num', html: (m) => fmt(m.hours, 0) },
                { key: 'r2', label: 'R²', align: 'num', html: (m) => `<b>${m.r2.toFixed(2)}</b>` },
                { key: 'rmse', label: '평균 오차', align: 'num', html: (m) => `<span class="nowrap">${fmt(m.rmse, m.digits + 1)} ${esc(m.unit)}</span>` },
                { key: 'hit', label: '적중률', align: 'num', html: (m) => `<span class="${m.hit < MP.config.predict.retrainBelow ? 'dev dev--caution' : ''}">${m.hit.toFixed(1)}%</span>` },
                { key: 'st', label: '상태', html: stateChip },
              ],
              rows: models,
              rowClass: (m) => `is-clickable ${sel && m.id === sel.id ? 'is-selected' : ''}`,
              rowAttrs: (m) => ({ 'data-sel': m.id }),
              empty: '조건에 맞는 모델이 없습니다',
            })}</div>
            <p class="text-muted cell-sub">R² = 예측이 실측 변화를 설명하는 정도 · 평균 오차 = 예측과 실측 차이의 평균 크기 · 적중률 = 시험 기간 실측이 95% 예측 범위 안에 든 비율.
              ${MP.config.predict.retrainBelow}% 아래이거나 정비·계절 변화 뒤에는 재학습을 권장합니다. 모든 값은 가상입니다.</p>
          </section>
          <section class="card pm-detail">${detail}</section>
        </div>`;
    },

    mount(root, ctx) {
      const go = (patch) => { location.hash = link({ ...ctx.query, ...patch }).slice(1); };
      root.querySelectorAll('select[data-filter]').forEach((el) => el.addEventListener('change', () => go({ [el.dataset.filter]: el.value, sel: '' })));
      const onClick = async (e) => {
        const act = e.target.closest('[data-action]');
        if (act) {
          const api = MP.core.api;
          if (act.dataset.action === 'reset') { await api.resetModels(); MP.components.toast('재학습 기록을 처음 상태로 되돌렸습니다.'); MP.core.router.refresh(); return; }
          const msg = { request: '재학습을 요청했습니다. 파트장 승인 후 적용됩니다.', approve: '승인했습니다. 새 학습 기간으로 모델을 바꿨습니다.', reject: '반려했습니다.' }[act.dataset.action];
          await api.modelAction(act.dataset.model, act.dataset.action, { reason: '예측 모델 관리 화면에서 요청' });
          MP.components.toast(msg);
          MP.core.router.refresh();
          return;
        }
        const row = e.target.closest('[data-sel]');
        if (row) go({ sel: row.dataset.sel });
      };
      root.addEventListener('click', onClick);
      return () => root.removeEventListener('click', onClick);
    },
  });
})(window.MyPlant);
