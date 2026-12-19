/* =========================================================
   가상 데이터: 예측감시 (GPR, 가우시안 프로세스 회귀) — 2026-12-19
   ---------------------------------------------------------
   * 외부환경 5개(해수온도·원자로 출력·터빈 출력·T_avg·주증기 유량)를 호기별로 가상 생성
   * 태그마다 '학습된 모델'이 있다고 가정하고, 예측값 μ(x)·예측 폭 σ(x)·정확도·입력 영향도를 만듦
     - μ(x) = mock/measurements.js 의 expected() (운전조건으로 설명되는 부분)
     - 실측 = 상시감시와 같은 시계열 → 잔차 = 측정 잡음 + 이상 사례 효과
   * 실제 GPR 계산은 하지 않음. 백엔드가 생기면 api.js 가 이 파일 대신 서버 결과를 받음
   * 숫자는 모두 가상 (실제 발전소 값 아님). 재학습 요청·승인은 브라우저 localStorage(myplant.models.v1)에 저장
   * 학습 설정 (2026-12-20): 기기마다 학습 기간·사용할 외부 신호를 고르고 '모델 학습 및 예측'을 누르면
     localStorage(myplant.predcfg.v1)에 저장 → 아래 규칙으로 예측 결과가 바뀜 (모두 가정한 흉내)
     - 뺀 신호의 영향도 몫(missing)만큼 예측값이 운전조건을 덜 따라가고(μ 가 학습 평균 쪽으로), σ 는 (1 + 2.2×missing) 배
     - 학습 기간이 90일보다 짧으면 σ 가 최대 25% 넓어지고 R²·적중률이 조금 낮아짐
     - 학습 범위(판정 가능 여부)는 고른 기간·고른 신호로 다시 계산
   ========================================================= */
(function (MP) {
  const H = 3600000, D = 86400000;
  const NOW = MP.mock.NOW;
  const M = MP.mock.measurements;
  const { seedOf, rng } = M;
  const KEY = 'myplant.models.v1';
  const CFG_KEY = 'myplant.predcfg.v1';

  /* ---------- 외부환경 (호기 단위) ---------- */
  // 출력 감발 구간 (가상): 학습 범위 지도에 낮은 출력 점이 생기도록
  const DERATE = {
    2135: [[Date.parse('2026-09-20T00:00:00+09:00'), Date.parse('2026-09-23T12:00:00+09:00'), 90], [Date.parse('2026-11-02T02:00:00+09:00'), Date.parse('2026-11-02T14:00:00+09:00'), 92]],
    2235: [[Date.parse('2026-10-10T00:00:00+09:00'), Date.parse('2026-10-11T18:00:00+09:00'), 88], [Date.parse('2026-08-03T06:00:00+09:00'), Date.parse('2026-08-03T20:00:00+09:00'), 94]],
  };

  /** 시각 t 의 외부환경 값 { sea, rx, tg, tavg, ms } */
  function envAt(plantId, t) {
    const r = rng(seedOf(plantId + ':' + Math.floor(t / H)));
    const doy = (t - Date.parse('2026-01-01T00:00:00+09:00')) / D;
    const off = plantId === '2235' ? 0.4 : 0;
    const sea = 19 + off + 8 * Math.sin((2 * Math.PI * (doy - 146)) / 365) + 0.35 * Math.sin((t / D) * 2 * Math.PI - 1.2) + (r() - 0.5) * 0.2;
    let rx = 99.9 + (r() - 0.5) * 0.12;
    (DERATE[plantId] || []).forEach(([a, b, lv]) => { if (t >= a && t <= b) rx = lv + (r() - 0.5) * 0.6; });
    const tg = 14.18 * rx - 2.2 * (sea - 19) + (r() - 0.5) * 3;
    const tavg = 291.6 + 0.16 * rx + (r() - 0.5) * 0.08;
    const ms = 79.1 * rx + (r() - 0.5) * 18;
    return { sea, rx, tg, tavg, ms };
  }

  const train = () => ({ from: NOW - 183 * D, to: NOW - 24 * H }); // 06/17 ~ 12/16
  const envCache = {};

  /* ---------- 기기별 학습 설정 (기간·사용 신호) ---------- */
  let cfgState = null;
  function loadCfg() {
    if (!cfgState) { try { cfgState = JSON.parse(localStorage.getItem(CFG_KEY)) || {}; } catch (e) { cfgState = {}; } }
    return cfgState;
  }
  const allKeys = () => MP.config.predict.inputs.map((i) => i.key);
  /** 기기의 학습 설정 { from, to, inputs[키], trainedAt, by, custom } — 저장값이 없으면 기본(최근 6개월·5개 모두) */
  function getConfig(eqId) {
    const st = loadCfg()[eqId];
    const d = train();
    if (!st) return { from: d.from, to: d.to, inputs: allKeys(), trainedAt: null, by: null, custom: false };
    return { ...st, inputs: allKeys().filter((k) => st.inputs.includes(k)), custom: true };
  }
  function setConfig(eqId, cfg) {
    const s = loadCfg();
    if (cfg) s[eqId] = cfg; else delete s[eqId];
    try { localStorage.setItem(CFG_KEY, JSON.stringify(s)); } catch (e) { /* 저장 불가 환경은 무시 */ }
    return getConfig(eqId);
  }

  /** 학습 기간의 외부환경 범위·표본 (6시간 간격). from·to 를 주면 그 기간 */
  function trainEnv(plantId, from, to) {
    if (from == null) ({ from, to } = train());
    const ck = `${plantId}|${from}|${to}`;
    if (envCache[ck]) return envCache[ck];
    const samples = [];
    for (let t = from; t <= to; t += 6 * H) samples.push(envAt(plantId, t));
    const range = {};
    MP.config.predict.inputs.forEach(({ key }) => {
      const v = samples.map((s) => s[key]);
      range[key] = [Math.min(...v), Math.max(...v)];
    });
    envCache[ck] = { samples, range };
    return envCache[ck];
  }

  /**
   * 지금 운전조건 + 학습 범위 안인지 + 비슷한 조건의 학습 시간 수
   * cfg(학습 설정)를 주면 그 기간·그 신호로 판단. 학습 범위 끝에서 범위 폭의 5%까지는 '안'으로 봄 (가정)
   */
  function environment(plantId, t = NOW, cfg = null) {
    const now = envAt(plantId, t);
    const c = cfg || { ...train(), inputs: allKeys() };
    const tr = trainEnv(plantId, c.from, c.to);
    const inputs = MP.config.predict.inputs.map((i) => {
      const [min, max] = tr.range[i.key];
      const pad = (max - min) * 0.05;
      const used = c.inputs.includes(i.key);
      return { ...i, value: now[i.key], min, max, used, inside: now[i.key] >= min - pad && now[i.key] <= max + pad };
    });
    const inRange = inputs.every((i) => !i.used || i.inside);
    const near = (s) => (!c.inputs.includes('sea') || Math.abs(s.sea - now.sea) < 1.5) && (!c.inputs.includes('rx') || Math.abs(s.rx - now.rx) < 2);
    const similar = tr.samples.filter(near).length * 6;
    return { at: t, inputs, inRange, similarHours: similar, trainHours: tr.samples.length * 6, from: c.from, to: c.to };
  }

  function envSeries(plantId, from, to, step = H) {
    const out = [];
    for (let t = Math.ceil(from / step) * step; t <= Math.min(to, NOW); t += step) out.push([t, envAt(plantId, t)]);
    return out;
  }

  /* ---------- 태그별 모델 ---------- */
  const GROUP = (key) => (['TB', 'TF', 'TW', 'TDE', 'TNDE'].includes(key) ? 'temp' : key[0] === 'V' ? 'vib' : key === 'N' ? 'speed' : ['I', 'P'].includes(key) ? 'elec' : 'hyd');
  const BASE_W = { // 입력 영향도 기본값 (sea, rx, tg, tavg, ms)
    temp: [0.62, 0.14, 0.06, 0.08, 0.10],
    hyd: [0.10, 0.34, 0.20, 0.08, 0.28],
    elec: [0.12, 0.32, 0.22, 0.08, 0.26],
    vib: [0.25, 0.30, 0.15, 0.10, 0.20],
    speed: [0.20, 0.20, 0.20, 0.20, 0.20],
  };
  const BASE_R2 = { temp: 0.93, hyd: 0.96, elec: 0.95, vib: 0.72, speed: 0.98 };

  function loadState() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function saveState(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* 저장 불가 환경은 무시 */ } }

  /**
   * 태그 모델 정보
   * 반환: { id, equipmentId, key, sigmaFrac, sigma, r2, rmse, hit, trainFrom, trainTo, hours, weights[{key,label,w}], state, request }
   *   state: 'ok'(사용중) | 'retrain'(재학습 권장) | 'requested'(재학습 승인 대기) · request: 요청 정보
   */
  function model(eq, p) {
    const r = rng(seedOf(eq.id + p.key + 'gpr'));
    const g = GROUP(p.key);
    const cfg = getConfig(eq.id);
    const st = loadState()[`${eq.id}|${p.key}`] || null;
    // 직접 학습(최근 7일 안까지 포함한 기간) 또는 재학습 승인 = 새 데이터로 학습한 것으로 봄
    const fresh = cfg.custom && cfg.to >= NOW - 7 * D;
    const retrained = (st && st.status === 'approved') || fresh;
    let hit = 94.2 + r() * 2.2;
    if (r() < 0.08 && !retrained) hit = 87.2 + r() * 2.6; // 일부 모델: 적중률 저하 → 재학습 권장
    const raw = BASE_W[g].map((w) => w * (0.85 + r() * 0.3));
    const sum = raw.reduce((a, b) => a + b, 0);
    const base = raw.map((w) => w / sum);
    const keys = allKeys();
    const missing = base.reduce((a, w, k) => a + (cfg.inputs.includes(keys[k]) ? 0 : w), 0); // 뺀 신호의 영향도 몫
    const kept = 1 - missing || 1;
    const weights = MP.config.predict.inputs.map((i, k) => {
      const used = cfg.inputs.includes(i.key);
      return { key: i.key, label: i.label, used, w: used ? base[k] / kept : 0 };
    });
    const days = (cfg.to - cfg.from) / D;
    const short = Math.max(0, Math.min(1, (90 - days) / 83)); // 7일 = 1, 90일 이상 = 0
    const sigmaFrac = 0.0105 * (1 + 2.2 * missing) * (1 + 0.25 * short);
    const sigma = p.span * sigmaFrac;
    const r2 = Math.min(0.995, BASE_R2[g] + (r() - 0.5) * 0.04 + (retrained ? 0.01 : 0)) * (1 - 0.7 * missing) * (1 - 0.06 * short);
    const hitV = (retrained ? 95.6 : hit) - 6 * missing - 3 * short;
    const useReq = st && (st.status === 'approved' || st.status === 'requested') && !cfg.custom;
    return {
      id: `${eq.id}|${p.key}`,
      equipmentId: eq.id,
      key: p.key,
      sigmaFrac,
      sigma,
      missing,
      r2,
      rmse: sigma * (0.88 + r() * 0.1),
      hit: hitV,
      trainFrom: useReq && st.trainFrom ? st.trainFrom : cfg.from,
      trainTo: useReq && st.trainTo ? st.trainTo : cfg.to,
      hours: Math.round((cfg.to - cfg.from) / H * (0.86 + r() * 0.06)),
      weights,
      inputs: cfg.inputs,
      trainedAt: cfg.trainedAt,
      state: st && st.status === 'requested' ? 'requested' : (hitV >= MP.config.predict.retrainBelow ? 'ok' : 'retrain'),
      request: st,
      kernel: MP.config.predict.kernel,
    };
  }

  /** 예측값: 뺀 신호 몫만큼 운전조건을 덜 따라감 (학습 평균 쪽으로) */
  const muOf = (eq, p, t, m) => {
    const e = M.expected(eq, p, t);
    return m.missing ? e - m.missing * (e - p.mean) : e;
  };

  /** 예측 시계열: [[시각, 실측, μ, σ], ...] (최소 1시간 간격) */
  function series(eq, p, from, to, maxPoints = 600) {
    const m = model(eq, p);
    return M.series(eq, p, from, to, maxPoints).map(([t, v]) => [t, v, muOf(eq, p, t, m), m.sigma]);
  }

  /** 잔차 z 의 판정 단계 (지속 조건 없이 한 점) */
  function levelOf(z) {
    const c = MP.config.predict;
    const a = Math.abs(z);
    return a > c.actionSigma ? 'alarm' : a > c.cautionSigma ? 'caution' : 'normal';
  }

  /** 지금 판정: 최근 onDelayHours 시간이 모두 넘으면 그 단계 (가장 낮은 단계 기준) */
  function current(eq, p) {
    const c = MP.config.predict;
    const s = series(eq, p, NOW - (c.onDelayHours - 1) * H, NOW, c.onDelayHours);
    const zs = s.map(([, v, mu, sd]) => (v - mu) / sd);
    const z = zs[zs.length - 1];
    const order = ['normal', 'caution', 'alarm'];
    const lv = zs.map(levelOf).reduce((a, b) => (order.indexOf(b) < order.indexOf(a) ? b : a), 'alarm');
    return { z, level: zs.length ? lv : 'normal', mu: s.length ? s[s.length - 1][2] : null, sd: s.length ? s[0][3] : null };
  }

  /** 예측 경보 발생 건 (지속 onDelayHours 이상). 반환 형식은 api.getTagEvents 와 같게 + source: 'predict' */
  function events(eq, from, to) {
    if (eq.status === 'unknown') return [];
    const c = MP.config.predict;
    const out = [];
    M.points(eq).forEach((p) => {
      const s = series(eq, p, from, to, Math.ceil((to - from) / H) + 1);
      let run = null;
      const close = (endT) => { if (run && run.n >= c.onDelayHours) out.push({ ...run, end: endT }); run = null; };
      s.forEach(([t, v, mu, sd]) => {
        const z = (v - mu) / sd;
        const lv = levelOf(z);
        if (lv === 'normal') { close(t); return; }
        if (!run) run = { equipmentId: eq.id, key: p.key, no: p.no, item: p.item, part: p.part, tagId: p.tagId, unit: p.unit, digits: p.digits, value: p.value, time: t, n: 0, nA: 0, level: 'caution', peakZ: 0, source: 'predict' };
        run.n += 1;
        if (lv === 'alarm') { run.nA += 1; if (run.nA >= c.onDelayHours) run.level = 'alarm'; }
        if (Math.abs(z) > Math.abs(run.peakZ)) run.peakZ = z;
      });
      if (run && run.n >= c.onDelayHours) out.push({ ...run, end: to >= NOW - H ? null : to });
    });
    return out.map((e) => ({ ...e, ongoing: e.end === null })).sort((a, b) => b.time - a.time);
  }

  /** 예측값을 운전조건별 기여로 나눔: 기준값(학습 평균) + 입력별 기여 = 예측값 (가상 분해) */
  function contributions(eq, p, mu) {
    const m = model(eq, p);
    const total = mu - p.mean;
    return { base: p.mean, items: m.weights.map((w) => ({ ...w, value: total * w.w })) }; // 뺀 신호는 w = 0 → 기여 0
  }

  /** 재학습 요청 · 승인 (가상, localStorage) */
  function setRequest(id, patch) {
    const s = loadState();
    s[id] = { ...(s[id] || {}), ...patch };
    saveState(s);
    return s[id];
  }
  /** 모델 학습 및 예측 (가상): 설정을 저장하면 다음 계산부터 반영. cfg = { from, to, inputs } */
  function trainWith(eqId, cfg, by) {
    return setConfig(eqId, { from: cfg.from, to: cfg.to, inputs: cfg.inputs, trainedAt: NOW, by: by || null });
  }
  function reset() { saveState({}); cfgState = {}; try { localStorage.removeItem(CFG_KEY); } catch (e) { /* 무시 */ } }

  MP.mock.prediction = { envAt, environment, envSeries, trainEnv, model, series, current, events, contributions, levelOf, setRequest, reset, train, getConfig, trainWith, allKeys };
})(window.MyPlant);
