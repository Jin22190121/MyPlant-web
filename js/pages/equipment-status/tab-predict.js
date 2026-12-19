/* =========================================================
   tab-predict.js — 예측감시 탭 (GPR, 가우시안 프로세스 회귀)  2026-12-19
   ---------------------------------------------------------
   "지금 운전조건(외부환경 5개)이라면 이 태그 값은 얼마여야 하는가"를 예측하고
   실측이 예측에서 몇 σ 벗어났는지(잔차 z)로 판정
   * 위: 현재 운전조건 띠 (모델 입력 5개, 학습 범위 안 위치)
   * 왼쪽: 태그별 예측 결과 표 (|z| 큰 순). 행 클릭 = 오른쪽 차트 태그 변경 (?ptag=)
   * 오른쪽: 실측 vs 예측 범위 차트 · 잔차 차트 · '왜 이렇게 예측했나' 기여도
   * [모델 정보] 버튼: 이 기기 태그별 모델 정확도·재학습 요청 패널 (전체 관리는 설정 › 예측 모델 관리)
   * 판정은 검증 기간 동안 '참고' (config.predict.reference) — 기기 상태에는 넣지 않음
   주소 예: #/status/2135-431-M-PP01?tab=predict&ptag=TB&pdays=7
   ========================================================= */
(function (MP) {
  const { dataTable, statusBadge, predictChart, icon } = MP.components;
  const { esc, fmt, fmtDate } = MP.core.utils;
  const H = 3600000, D = 86400000;
  const C = () => MP.config.predict;
  const dt = (t) => fmtDate(t).slice(5, 16).replace('-', '/');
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
      <div class="pr-env__head"><b>현재 운전조건 <span class="text-muted cell-sub">모델 입력 · ${dt(env.at)}</span></b>
        ${env.inRange ? '<span class="pill pill--ok">학습 범위 안 · 판정 가능</span>' : '<span class="pill pill--warn">학습 범위 밖 · 판정 보류</span>'}
        ${C().reference ? '<span class="pill pill--ref">검증 기간 · 참고 판정 (기기 상태 미반영)</span>' : ''}
        <span class="text-muted cell-sub">학습 데이터 중 비슷한 조건 ${fmt(env.similarHours, 0)}시간</span></div>
      <div class="pr-env__list">${env.inputs.map((i) => {
        const pos = Math.max(0, Math.min(1, (i.value - i.min) / (i.max - i.min || 1)));
        const label = i.html || esc(i.label);
        return `<div class="pr-env__item"><span class="pr-env__lbl">${label}</span>
          <b class="pr-env__val">${fmt(i.value, i.digits)}<small>${esc(i.unit)}</small></b>
          <span class="pr-env__bar" title="학습 범위 안 위치"><i style="left:${(pos * 100).toFixed(1)}%"></i></span>
          <span class="pr-env__rng">학습 범위 ${fmt(i.min, i.digits)} ~ ${fmt(i.max, i.digits)}</span></div>`;
      }).join('')}</div>
    </section>`;
  }

  /** '왜 이렇게 예측했나' */
  function whyBox(r) {
    const c = r.contrib;
    const items = [{ label: '기준값 (학습 평균)', value: c.base, base: true }, ...c.items.map((i) => ({ label: MP.config.predict.inputs.find((x) => x.key === i.key).label, value: i.value }))];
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
      ${items.slice(1).map((i) => row(i.label, i.value, 'pr-why__in', pm(i.value))).join('')}
      ${row('설명 안 되는 차이 (실측 − 예측)', resid, abn ? `pr-why__res pr-why__res--${r.level}` : 'pr-why__res', pm(resid))}
      <p class="cell-sub pr-why__msg">${abn
        ? `운전조건 영향을 빼도 <b class="dev dev--${r.level}">${pm(resid)}</b>(${sg(r.z)})가 남습니다 → 운전조건보다 <b>기기 자체 변화</b>를 먼저 의심합니다.`
        : `실측이 예측 범위 안입니다 → 지금 값의 변화는 <b>운전조건으로 설명</b>됩니다.`}</p>
    </div>`;
  }

  /** 모델 정보 패널 (오른쪽에서 열림) */
  function modelPanel(eq, pred, sel) {
    const stateTxt = (m) => (m.state === 'ok' ? '<span class="mstate mstate--ok">사용중</span>' : m.state === 'requested' ? '<span class="mstate mstate--req">승인 대기</span>' : '<span class="mstate mstate--warn">재학습 권장</span>');
    const m0 = pred.rows[0] ? pred.rows[0].model : null;
    return `<aside class="pr-panel" data-role="model-panel" aria-label="모델 정보" hidden>
      <div class="pr-panel__head"><b>${icon('model', 17)} 모델 정보</b><button class="btn btn--icon" data-action="close-model" aria-label="닫기">${icon('x', 16)}</button></div>
      <p class="text-muted cell-sub">${esc(eq.id)} · 학습 ${m0 ? `${fmtDate(m0.trainFrom).slice(5, 10).replace('-', '/')} ~ ${fmtDate(m0.trainTo).slice(5, 10).replace('-', '/')}` : '-'} · ${esc(C().kernel)}</p>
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
      <div class="pr-panel__note ${pred.env.inRange ? 'is-ok' : 'is-warn'}">${pred.env.inRange ? '지금 운전조건은 학습 범위 안 → 이 판정은 믿을 만합니다.' : '지금 운전조건이 학습 범위 밖 → 판정을 보류합니다.'}</div>
      <p class="cell-sub text-muted">R² = 예측이 실측 변화를 설명하는 정도 (1에 가까울수록 좋음) · 적중률 = 시험 기간 실측이 95% 예측 범위 안에 든 비율 (목표 ${C().hitTarget}%, ${C().retrainBelow}% 아래면 재학습 권장)</p>
      <div class="pr-panel__actions">
        <button class="btn btn--primary" data-action="retrain" data-model="${esc(`${eq.id}|${sel}`)}">${icon('refresh', 15)} 선택 태그 재학습 요청</button>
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
        ${modelPanel(eq, pred, sel)}
      </div>`;
    },

    mount(el, eqId, ctx) {
      const panel = el.querySelector('[data-role="model-panel"]');
      const onClick = async (e) => {
        const row = e.target.closest('[data-ptag]');
        if (row && !e.target.closest('a')) {
          const q = new URLSearchParams({ ...ctx.query, tab: 'predict', ptag: row.dataset.ptag });
          location.hash = `/status/${encodeURIComponent(eqId)}?${q}`;
          return;
        }
        const act = e.target.closest('[data-action]');
        if (!act) return;
        if (act.dataset.action === 'open-model') { panel.hidden = false; panel.querySelector('button')?.focus(); }
        if (act.dataset.action === 'close-model') panel.hidden = true;
        if (act.dataset.action === 'retrain') {
          await MP.core.api.modelAction(act.dataset.model, 'request', { reason: '예측감시 탭에서 요청' });
          MP.components.toast('재학습을 요청했습니다. 파트장 승인 후 적용됩니다.');
          MP.core.router.refresh();
        }
      };
      const onKey = (e) => { if (e.key === 'Escape' && panel && !panel.hidden) panel.hidden = true; };
      el.addEventListener('click', onClick);
      document.addEventListener('keydown', onKey);
      return () => { el.removeEventListener('click', onClick); document.removeEventListener('keydown', onKey); };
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
