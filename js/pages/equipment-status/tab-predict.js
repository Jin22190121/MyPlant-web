/* =========================================================
   tab-predict.js — 예측감시 탭 (GPR, 가우시안 프로세스 회귀)  2026-12-19
   ---------------------------------------------------------
   "지금 운전조건(외부환경 5개)이라면 이 태그 값은 얼마여야 하는가"를 예측하고
   실측이 예측에서 몇 σ 벗어났는지(잔차 z)로 판정
   * 위: 현재 운전조건 띠 (모델 입력 5개, 학습 범위 안 위치)
   * 왼쪽: 태그별 예측 결과 표 (|z| 큰 순). 행 클릭 = 오른쪽 차트 태그 변경 (?ptag=)
   * 오른쪽: 실측 vs 예측 범위 차트 · 잔차 차트 · '왜 이렇게 예측했나' 기여도
   * [모델 정보] 버튼: 이 기기 태그별 모델 정확도 + 학습 설정 패널 (전체 관리는 설정 › 예측 모델 관리)
     - 학습 기간·외부 신호 5개(체크박스)를 고르고 [모델 학습 및 예측] → 진행 막대 → 예측 결과 다시 표시 (2026-12-20)
     - 결과를 다시 그린 뒤에도 패널이 열려 있도록 주소에 ?pmodel=1
   * 판정은 검증 기간 동안 '참고' (config.predict.reference) — 기기 상태에는 넣지 않음
   주소 예: #/status/2135-431-M-PP01?tab=predict&ptag=TB&pdays=7
   ========================================================= */
(function (MP) {
  const { dataTable, statusBadge, predictChart, icon } = MP.components;
  const { esc, fmt, fmtDate } = MP.core.utils;
  const H = 3600000, D = 86400000;
  const C = () => MP.config.predict;
  const dt = (t) => fmtDate(t).slice(5, 16).replace('-', '/');
  const day = (t) => new Date(t + 9 * H).toISOString().slice(0, 10); // KST 날짜 (YYYY-MM-DD, date 입력용)
  const md = (t) => fmtDate(t).slice(5, 10).replace('-', '/');
  let lastRun = null; // 방금 학습한 결과 비교용 { eqId, before, cfg } (화면 메모리에만)
  const sg = (z) => `${z >= 0 ? '+' : '−'}${Math.abs(z).toFixed(1)}σ`;

  const refBadge = (lv) => (lv === 'unknown' ? '<span class="badge badge--hold">판정 보류</span>' : statusBadge(lv));

  /** 작은 추이선 (최근 48시간 실측) */
  function spark(series, lv) {
    if (!series.length) return '';
    const vs = series.map((d) => d[1]);
    const lo = Math.min(...vs), hi = Math.max(...vs);
    const p = series.map((d, i) => `${((i / (series.length - 1)) * 88 + 1).toFixed(1)},${(22 - ((d[1] - lo) / (hi - lo || 1)) * 18).toFixed(1)}`).join(' ');
    return `<svg class="pr-spark pr-spark--${lv}" width="90" height="24" viewBox="0 0 90 24" aria-hidden="true"><polyline points="${p}"/></svg>`;
  }

  /** 운전조건 띠 */
  function envStrip(env) {
    return `<section class="card pr-env" aria-label="현재 운전조건">
      <div class="pr-env__head"><b>현재 운전조건 <span class="text-muted cell-sub">모델 입력 ${env.inputs.filter((i) => i.used).length}개 · ${dt(env.at)} · 학습 ${md(env.from)} ~ ${md(env.to)}</span></b>
        ${env.inRange ? '<span class="pill pill--ok">학습 범위 안 · 판정 가능</span>' : '<span class="pill pill--warn">학습 범위 밖 · 판정 보류</span>'}
        ${C().reference ? '<span class="pill pill--ref">검증 기간 · 참고 판정 (기기 상태 미반영)</span>' : ''}
        <span class="text-muted cell-sub">학습 데이터 중 비슷한 조건 ${fmt(env.similarHours, 0)}시간</span></div>
      <div class="pr-env__list">${env.inputs.map((i) => {
        const pos = Math.max(0, Math.min(1, (i.value - i.min) / (i.max - i.min || 1)));
        const label = i.html || esc(i.label);
        if (!i.used) return `<div class="pr-env__item is-off" title="학습에 쓰지 않는 신호"><span class="pr-env__lbl">${label}</span>
          <b class="pr-env__val">${fmt(i.value, i.digits)}<small>${esc(i.unit)}</small></b>
          <span class="pr-env__off">학습 미사용</span></div>`;
        return `<div class="pr-env__item ${i.inside ? '' : 'is-out'}"><span class="pr-env__lbl">${label}</span>
          <b class="pr-env__val">${fmt(i.value, i.digits)}<small>${esc(i.unit)}</small></b>
          <span class="pr-env__bar" title="학습 범위 안 위치"><i style="left:${(pos * 100).toFixed(1)}%"></i></span>
          <span class="pr-env__rng">학습 범위 ${fmt(i.min, i.digits)} ~ ${fmt(i.max, i.digits)}</span></div>`;
      }).join('')}</div>
    </section>`;
  }

  /** '왜 이렇게 예측했나' */
  function whyBox(r) {
    const c = r.contrib;
    const items = [{ label: '기준값 (학습 평균)', value: c.base, base: true }, ...c.items.map((i) => ({ label: MP.config.predict.inputs.find((x) => x.key === i.key).label, value: i.value, used: i.used !== false }))];
    const resid = r.value - r.mu;
    const max = Math.max(...c.items.map((i) => Math.abs(i.value)), Math.abs(resid), 1e-9);
    const row = (label, v, cls, txt) => `<div class="pr-why__row"><span>${esc(label)}</span>
      <span class="pr-why__track"><i class="${cls}" style="width:${Math.max(1.5, Math.min(100, (Math.abs(v) / max) * 100)).toFixed(1)}%"></i></span><b>${txt}</b></div>`;
    const u = esc(r.unit);
    const pm = (v) => `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), r.digits + 2)} ${u}`;
    const abn = r.level === 'alarm' || r.level === 'caution';
    return `<div class="pr-why">
      <div class="pr-why__ttl"><b>왜 ${fmt(r.mu, r.digits + 1)} ${u}로 예측했나</b><span class="text-muted cell-sub">${dt(MP.mock.NOW)} 기준 · 운전조건별 기여 (가상 분해)</span></div>
      <div class="pr-why__row pr-why__row--base"><span>기준값 (학습 평균)</span><span></span><b>${fmt(c.base, r.digits + 1)} ${u}</b></div>
      ${items.slice(1).map((i) => (i.used ? row(i.label, i.value, 'pr-why__in', pm(i.value))
        : `<div class="pr-why__row pr-why__row--off"><span>${esc(i.label)}</span><span class="pr-why__track"></span><b>학습 미사용</b></div>`)).join('')}
      ${row('설명 안 되는 차이 (실측 − 예측)', resid, abn ? `pr-why__res pr-why__res--${r.level}` : 'pr-why__res', pm(resid))}
      <p class="cell-sub pr-why__msg">${abn
        ? `운전조건 영향을 빼도 <b class="dev dev--${r.level}">${pm(resid)}</b>(${sg(r.z)})가 남습니다 → 운전조건보다 <b>기기 자체 변화</b>를 먼저 의심합니다.`
        : `실측이 예측 범위 안입니다 → 지금 값의 변화는 <b>운전조건으로 설명</b>됩니다.`}</p>
    </div>`;
  }

  /** 지금 결과 요약 (학습 전후 비교용) */
  const summarize = (rows) => ({
    r2: rows.reduce((a, r) => a + r.model.r2, 0) / (rows.length || 1),
    hit: rows.reduce((a, r) => a + r.model.hit, 0) / (rows.length || 1),
    abn: rows.filter((r) => r.level === 'alarm' || r.level === 'caution').length,
    sigma: rows.reduce((a, r) => a + r.model.sigmaFrac, 0) / (rows.length || 1),
  });

  /** 학습 설정 (기간·외부 신호) + [모델 학습 및 예측] + 진행 막대 */
  function trainBox(eq, pred) {
    const cfg = pred.config;
    const now = MP.mock.NOW || Date.now();
    const maxDay = day(now - D), minDay = day(now - 365 * D);
    const quick = [[1, '1개월'], [3, '3개월'], [6, '6개월'], [12, '1년']];
    const run = lastRun && lastRun.eqId === eq.id ? lastRun : null;
    const after = run ? summarize(pred.rows) : null;
    const arrow = (a, b, d, unit = '') => `${a.toFixed(d)}${unit} → <b>${b.toFixed(d)}${unit}</b>`;
    return `<section class="pr-train" data-role="train" data-before='${esc(JSON.stringify(summarize(pred.rows)))}'>
      <div class="pr-train__ttl"><b>학습 설정</b><span class="text-muted cell-sub">이 기기 태그 ${pred.rows.length}개 모델에 같이 적용</span></div>
      <div class="pr-train__row"><span class="pr-train__lbl">학습 기간</span>
        <span class="pr-train__dates"><input type="date" class="input pr-train__date" data-role="tr-from" min="${minDay}" max="${maxDay}" value="${day(cfg.from)}" aria-label="학습 시작일">
        <span class="text-muted">~</span>
        <input type="date" class="input pr-train__date" data-role="tr-to" min="${minDay}" max="${maxDay}" value="${day(cfg.to)}" aria-label="학습 종료일"></span></div>
      <div class="pr-train__row"><span class="pr-train__lbl"></span>
        <span class="pr-train__quick">${quick.map(([m, t]) => `<button type="button" class="pr-qbtn" data-months="${m}">최근 ${t}</button>`).join('')}</span></div>
      <div class="pr-train__row pr-train__row--top"><span class="pr-train__lbl">외부 신호</span>
        <span class="pr-train__inputs">${C().inputs.map((i) => `<label class="pr-chk"><input type="checkbox" data-role="tr-input" value="${esc(i.key)}" ${cfg.inputs.includes(i.key) ? 'checked' : ''}>
          <span class="pr-chk__box" aria-hidden="true">${icon('check', 11)}</span><span>${i.html || esc(i.label)}</span></label>`).join('')}</span></div>
      <p class="cell-sub pr-train__hint" data-role="tr-hint"></p>
      <button class="btn btn--primary pr-train__go" data-action="train">${icon('sparkles', 15)} 모델 학습 및 예측</button>
      <div class="pr-progress" data-role="progress" hidden>
        <div class="pr-progress__bar"><i data-role="bar"></i></div>
        <div class="pr-progress__txt"><span data-role="stage">준비 중</span><b data-role="pct">0%</b></div>
      </div>
      ${run ? `<div class="pr-train__done" data-role="done">${icon('check', 14)}<div><b>학습 완료 · 예측 결과를 새로 계산했습니다</b>
        <div class="cell-sub">신호 ${cfg.inputs.length}개 · ${md(cfg.from)} ~ ${md(cfg.to)} (${Math.round((cfg.to - cfg.from) / D)}일)</div>
        <div class="cell-sub">평균 R² ${arrow(run.before.r2, after.r2, 2)} · 평균 적중률 ${arrow(run.before.hit, after.hit, 1, '%')} · 이상 태그 ${run.before.abn} → <b>${after.abn}</b>개</div></div></div>`
        : cfg.trainedAt ? `<p class="cell-sub text-muted">마지막 학습 ${dt(cfg.trainedAt)}${cfg.by ? ` · ${esc(cfg.by)}` : ''}</p>` : ''}
    </section>`;
  }

  /** 모델 정보 패널 (오른쪽에서 열림) */
  function modelPanel(eq, pred, sel, open) {
    const stateTxt = (m) => (m.state === 'ok' ? '<span class="mstate mstate--ok">사용중</span>' : m.state === 'requested' ? '<span class="mstate mstate--req">승인 대기</span>' : '<span class="mstate mstate--warn">재학습 권장</span>');
    const m0 = pred.rows[0] ? pred.rows[0].model : null;
    return `<aside class="pr-panel" data-role="model-panel" aria-label="모델 정보" ${open ? '' : 'hidden'}>
      <div class="pr-panel__head"><b>${icon('model', 17)} 모델 정보</b><button class="btn btn--icon" data-action="close-model" aria-label="닫기">${icon('x', 16)}</button></div>
      <p class="text-muted cell-sub">${esc(eq.id)} · 학습 ${m0 ? `${md(m0.trainFrom)} ~ ${md(m0.trainTo)}` : '-'} · ${esc(C().kernel)}</p>
      ${trainBox(eq, pred)}
      ${dataTable({
        columns: [
          { key: 'item', label: '태그', html: (r) => `<span class="nowrap">${esc(r.item)}</span><div class="cell-sub text-muted nowrap">${esc(r.part)}</div>` },
          { key: 'r2', label: 'R²', align: 'num', html: (r) => r.model.r2.toFixed(2) },
          { key: 'hit', label: '적중률', align: 'num', html: (r) => `${r.model.hit.toFixed(1)}%` },
          { key: 'st', label: '상태', html: (r) => stateTxt(r.model) },
        ],
        rows: pred.rows,
        rowClass: (r) => (r.key === sel ? 'is-selected' : ''),
      })}
      <div class="pr-panel__note ${pred.env.inRange ? 'is-ok' : 'is-warn'}">${pred.env.inRange ? '지금 운전조건은 학습 범위 안 → 이 판정은 믿을 만합니다.' : '지금 운전조건이 학습 범위 밖 → 판정을 보류합니다. 학습 기간을 넓혀 보세요.'}</div>
      <p class="cell-sub text-muted">R² = 예측이 실측 변화를 설명하는 정도 (1에 가까울수록 좋음) · 적중률 = 시험 기간 실측이 95% 예측 범위 안에 든 비율 (목표 ${C().hitTarget}%, ${C().retrainBelow}% 아래면 재학습 권장) · 신호를 빼면 예측 폭이 넓어지고 R²가 낮아집니다</p>
      <div class="pr-panel__actions">
        <a class="btn" href="#/prediction-models?eq=${encodeURIComponent(eq.id)}">전체 모델관리 →</a>
      </div>
    </aside>`;
  }

  async function data(eq) {
    const api = MP.core.api;
    const pred = await api.getPrediction(eq.id);
    const now = MP.mock.NOW || Date.now();
    const sparks = await Promise.all(pred.rows.map((r) => api.getPredictSeries(eq.id, r.key, now - 47 * H, now, 48)));
    pred.rows.forEach((r, i) => { r.spark = sparks[i]; });
    return pred;
  }

  const counts = (rows) => ['alarm', 'caution', 'normal'].map((s) => {
    const n = rows.filter((r) => r.level === s).length;
    return `<span class="count-chip count-chip--${s} ${n ? '' : 'is-zero'}">${MP.core.utils.statusLabel(s)} <b>${n}</b></span>`;
  }).join('');

  const columns = [
    { key: 'item', label: '측정 항목 / PI Tag', html: (r) => `<span class="nowrap">${esc(r.item)} <span class="text-muted cell-sub">${esc(r.part)}</span></span><div class="nowrap"><code class="cell-sub">${esc(r.tagId)}</code></div>` },
    { key: 'value', label: '실측', align: 'num', html: (r) => `<span class="nowrap"><b>${fmt(r.value, r.digits)}</b> <span class="text-muted cell-sub">${esc(r.unit)}</span></span>` },
    { key: 'mu', label: '예측', align: 'num', html: (r) => `<span class="nowrap pr-mu">${fmt(r.mu, r.digits + 1)}</span>` },
    { key: 'sd', label: `예측 폭 ±${MP.config.predict.cautionSigma}σ`, align: 'num', html: (r) => `<span class="nowrap text-muted">±${fmt(r.sd * MP.config.predict.cautionSigma, r.digits + 1)}</span>` },
    { key: 'z', label: '잔차', align: 'num', html: (r) => `<b class="nowrap ${r.level === 'alarm' || r.level === 'caution' ? `dev dev--${r.level}` : ''}">${sg(r.z)}</b>` },
    { key: 'level', label: '참고 판정', html: (r) => refBadge(r.level) },
    { key: 'spark', label: '48시간', html: (r) => spark(r.spark, r.level) },
  ];

  MP.statusTabs.predict = {
    id: 'predict',
    label: '예측감시',
    icon: 'tab-predict',

    async render(eq, ctx) {
      const pred = await data(eq);
      if (!pred.rows.length) return '<div class="card empty-state"><h2>예측할 데이터가 없습니다</h2></div>';
      const sel = (pred.rows.find((r) => r.key === ctx.query.ptag) || pred.rows[0]).key;
      const r = pred.rows.find((x) => x.key === sel);
      const days = [1, 7, 30].includes(Number(ctx.query.pdays)) ? Number(ctx.query.pdays) : 7;
      const now = MP.mock.NOW || Date.now();
      const from = now - days * D;
      const series = await MP.core.api.getPredictSeries(eq.id, sel, from, now, days * 24 + 1);
      const caseOf = MP.components.caseUi.byTag(await MP.core.api.getCases({ equipmentId: eq.id, open: true }));
      const q = (patch) => `#/status/${encodeURIComponent(eq.id)}?${new URLSearchParams({ tab: 'predict', ptag: sel, pdays: days, ...patch })}`;

      return `<div data-tab-root="predict" class="fit fit--predict">
        ${envStrip(pred.env)}
        <section class="card fit__cell fit__scroll">
          <div class="card__title"><span>태그별 예측 결과 <span class="text-muted cell-sub">잔차가 큰 순 · 행 클릭 = 오른쪽 차트</span></span>
            <span class="count-chips">${counts(pred.rows)}<button class="btn btn--sm" data-action="open-model">${icon('model', 15)} 모델 정보</button></span></div>
          ${dataTable({
            columns,
            rows: pred.rows,
            rowClass: (x) => `${x.level === 'alarm' || x.level === 'caution' ? `row--${x.level}` : ''} is-clickable ${x.key === sel ? 'is-selected' : ''}`,
            rowAttrs: (x) => ({ 'data-ptag': x.key }),
          })}
          <p class="text-muted cell-sub">잔차 = (실측 − 예측) ÷ σ. ${C().cautionSigma}σ 초과 ${C().onDelayHours}시간 연속 <b>주의</b>, ${C().actionSigma}σ 초과 ${C().onDelayHours}시간 연속 <b>조치</b>.
            검증 기간에는 <b>참고 판정</b>으로만 표시하고 기기 상태·Dashboard 색에는 넣지 않습니다.</p>
        </section>
        <section class="card fit__cell fit__scroll pr-chart">
          <div class="card__title"><span>${esc(r.item)} <span class="text-muted cell-sub">${esc(r.part)} · <code>${esc(r.tagId)}</code></span></span>
            <span class="seg-tabs seg-tabs--sm">${[1, 7, 30].map((d) => `<a class="seg-tab ${d === days ? 'is-active' : ''}" href="${q({ pdays: d })}">${d}일</a>`).join('')}</span></div>
          ${predictChart.legend()}
          ${predictChart.band({ series, digits: r.digits, unit: r.unit, from, to: now })}
          <div class="pr-sub">잔차 z <span class="text-muted cell-sub">몇 σ 벗어났나</span></div>
          ${predictChart.residual({ series, from, to: now })}
          ${whyBox(r)}
          <div class="pr-links">${MP.components.caseUi.caseLink(caseOf[sel])}
            <a href="#/ai">${icon('sparkles', 14)} AI검색에 묻기</a>
            <a href="#/status/${encodeURIComponent(eq.id)}?tab=daily">상시감시와 비교 →</a></div>
        </section>
        ${modelPanel(eq, pred, sel, ctx.query.pmodel === '1')}
      </div>`;
    },

    mount(el, eqId, ctx) {
      const panel = el.querySelector('[data-role="model-panel"]');
      const box = el.querySelector('[data-role="train"]');
      const now = MP.mock.NOW || Date.now();
      const query = () => { const q = { ...ctx.query }; delete q.pmodel; return q; };
      const $ = (sel) => box && box.querySelector(sel);
      const fromV = () => Date.parse(`${$('[data-role="tr-from"]').value}T00:00:00+09:00`);
      const toV = () => Math.min(Date.parse(`${$('[data-role="tr-to"]').value}T23:59:00+09:00`), now - H);
      const picked = () => [...box.querySelectorAll('[data-role="tr-input"]:checked')].map((x) => x.value);
      let running = false;

      /** 입력 확인: 기간 7일 이상, 신호 1개 이상 */
      const validate = () => {
        if (!box) return false;
        const f = fromV(), t = toV(), n = picked().length;
        const days = Math.round((t - f) / D);
        let msg = `학습 ${Number.isFinite(days) ? days : '-'}일 · 신호 ${n}개`, ok = true;
        if (!Number.isFinite(f) || !Number.isFinite(t) || days < 7) { msg = '학습 기간은 7일 이상으로 정해 주세요.'; ok = false; }
        else if (!n) { msg = '외부 신호를 1개 이상 골라 주세요.'; ok = false; }
        else if (days < 90) msg += ' · 90일보다 짧으면 예측 폭이 넓어집니다';
        const hint = $('[data-role="tr-hint"]');
        hint.textContent = msg;
        hint.classList.toggle('is-warn', !ok);
        $('[data-action="train"]').disabled = !ok || running;
        return ok;
      };

      const STAGES = (n, cfg) => {
        const days = Math.round((cfg.to - cfg.from) / D);
        const labels = C().inputs.filter((i) => cfg.inputs.includes(i.key)).map((i) => i.label).join('·');
        return [
          [0.18, `학습 데이터 불러오기 · ${md(cfg.from)} ~ ${md(cfg.to)} (${days}일, ${MP.core.utils.fmt(days * 24, 0)}시간)`],
          [0.34, `외부 신호 ${cfg.inputs.length}개 정규화 · ${labels}`],
          [0.58, `커널 하이퍼파라미터 최적화 · ${C().kernel}`],
          [0.86, `태그 ${n}개 모델 학습`],
          [1.0, '예측값·잔차 다시 계산'],
        ];
      };

      /** 진행 막대 (약 2.6초) → 저장 → 결과 다시 그리기 */
      const train = async () => {
        if (running || !validate()) return;
        running = true;
        const cfg = { from: fromV(), to: toV(), inputs: picked() };
        const before = JSON.parse(box.dataset.before || '{}');
        const n = Number((box.querySelector('.pr-train__ttl .cell-sub').textContent.match(/\d+/) || [0])[0]);
        const prog = $('[data-role="progress"]'), bar = $('[data-role="bar"]'), stage = $('[data-role="stage"]'), pct = $('[data-role="pct"]');
        const done = $('[data-role="done"]');
        if (done) done.remove();
        box.classList.add('is-running');
        box.querySelectorAll('input').forEach((x) => { x.disabled = true; });
        $('[data-action="train"]').disabled = true;
        prog.hidden = false;
        const stages = STAGES(n, cfg);
        const total = 2600, t0 = performance.now();
        const saved = MP.core.api.trainPredictModels(eqId, cfg);
        await new Promise((resolve) => {
          const tick = (ts) => {
            if (!el.isConnected) { resolve(); return; }
            const f = Math.min(1, (ts - t0) / total);
            const eased = 1 - Math.pow(1 - f, 1.6);
            const st = stages.find(([lim]) => eased <= lim) || stages[stages.length - 1];
            let txt = st[1];
            if (st === stages[3]) { const k = Math.min(n, Math.max(1, Math.ceil(((eased - stages[2][0]) / (stages[3][0] - stages[2][0])) * n))); txt += ` (${k}/${n})`; }
            bar.style.width = `${(eased * 100).toFixed(1)}%`;
            stage.textContent = txt;
            pct.textContent = `${Math.round(eased * 100)}%`;
            if (f < 1) requestAnimationFrame(tick); else resolve();
          };
          requestAnimationFrame(tick);
        });
        await saved;
        if (!el.isConnected) return;
        lastRun = { eqId, before };
        MP.components.toast('학습 완료 · 예측 결과를 새로 계산했습니다');
        const next = `/status/${encodeURIComponent(eqId)}?${new URLSearchParams({ ...query(), tab: 'predict', pmodel: '1' })}`;
        if (location.hash.slice(1) === next) MP.core.router.refresh(); else location.hash = next;
      };

      const onClick = (e) => {
        const row = e.target.closest('[data-ptag]');
        if (row && !e.target.closest('a')) {
          const q = new URLSearchParams({ ...query(), tab: 'predict', ptag: row.dataset.ptag });
          location.hash = `/status/${encodeURIComponent(eqId)}?${q}`;
          return;
        }
        const qb = e.target.closest('[data-months]');
        if (qb && box && !running) {
          const to = now - D;
          $('[data-role="tr-to"]').value = day(to);
          $('[data-role="tr-from"]').value = day(to - Math.round(Number(qb.dataset.months) * 30.4 * D));
          validate();
          return;
        }
        const act = e.target.closest('[data-action]');
        if (!act) return;
        if (act.dataset.action === 'open-model') { panel.hidden = false; panel.querySelector('button')?.focus(); }
        if (act.dataset.action === 'close-model') panel.hidden = true;
        if (act.dataset.action === 'train') train();
      };
      const onChange = (e) => { if (e.target.closest('[data-role="train"]')) validate(); };
      const onKey = (e) => { if (e.key === 'Escape' && panel && !panel.hidden && !running) panel.hidden = true; };
      validate();
      if (lastRun && lastRun.eqId === eqId) lastRun = null; // 비교 표시는 학습 직후 한 번만
      el.addEventListener('click', onClick);
      el.addEventListener('change', onChange);
      el.addEventListener('input', onChange);
      document.addEventListener('keydown', onKey);
      return () => { el.removeEventListener('click', onClick); el.removeEventListener('change', onChange); el.removeEventListener('input', onChange); document.removeEventListener('keydown', onKey); };
    },

    /** 모두보기용 요약: 잔차 큰 태그 위주 */
    async summary(eq) {
      const pred = await MP.core.api.getPrediction(eq.id);
      const abn = pred.rows.filter((r) => r.level === 'alarm' || r.level === 'caution');
      return `<div class="count-chips">${counts(pred.rows)}<span class="pill pill--ref">참고 판정</span></div>
        ${dataTable({
          columns: columns.filter((c) => ['item', 'value', 'mu', 'z', 'level'].includes(c.key)),
          rows: pred.rows.slice(0, Math.max(4, abn.length)),
          rowClass: (r) => (r.level === 'alarm' || r.level === 'caution' ? `row--${r.level}` : ''),
        })}
        <p class="text-muted cell-sub">${abn.length ? `운전조건으로 설명 안 되는 태그 ${abn.length}개` : '모든 태그가 예측 범위 안'} · 검증 기간 참고 판정 (기기 상태 미반영)</p>`;
    },
  };
})(window.MyPlant);
