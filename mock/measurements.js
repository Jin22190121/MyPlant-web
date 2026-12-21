/* =========================================================
   가상 데이터: 기기별 계측 포인트(PI Tag), 현재값, 추이, 기본 개요
   ---------------------------------------------------------
   * 설비 종류(pump / motor)마다 계측 포인트 견본(TEMPLATES)을 두고
     기기마다 PI Tag ID·명칭과 값을 자동으로 만듦
   * 값은 기기 id 를 씨앗(seed)으로 한 의사난수라 열 때마다 같음
   * DIAGRAM_POS: 설비유형별 도면(assets/img/diagrams/*.svg) 위 번호 위치 [x%, y%]
     → 실제 도면으로 바꾸면 이 좌표만 다시 맞추면 됨
   * base: 정상 운전 대표값 계산 함수 (r = 정격)
   * 경보범위: 정상운전 기준기간 μ ± 2σ (config.tagAlarm) — 실제로는 PI 이력에서 계산해 API 로 받음
   ========================================================= */
(function (MP) {
  const g = 9.81;
  const dischargeMPa = (r) => 0.2 + (1000 * g * r.head) / 1e6; // 흡입 0.2 MPa + 양정 환산

  const TEMPLATES = {
    pump: [
      { key: 'PS', part: '흡입 배관', item: '흡입압력', unit: 'MPa', abbr: 'PT', name: 'SUCT PRESS', imp: '중', digits: 3,
        base: () => 0.2, range: (b) => [b * 0.75, b * 1.25] },
      { key: 'PD', part: '토출 배관', item: '토출압력', unit: 'MPa', abbr: 'PT', name: 'DISCH PRESS', imp: '상', digits: 2,
        base: dischargeMPa, range: (b) => [b * 0.93, b * 1.07] },
      { key: 'Q', part: '토출 배관', item: '유량', unit: 'm³/h', abbr: 'FT', name: 'DISCH FLOW', imp: '상', digits: 0,
        base: (r) => r.flow * 0.98, range: (b, r) => [r.flow * 0.7, r.flow * 1.2] },
      { key: 'VP1', part: '펌프 베어링 (구동측)', item: '진동 속도', unit: 'mm/s', abbr: 'VT', name: 'PUMP DE BRG VIB', imp: '상', digits: 1,
        base: () => 2.1, range: () => [0, 4.5] },
      { key: 'VP2', part: '펌프 베어링 (반구동측)', item: '진동 속도', unit: 'mm/s', abbr: 'VT', name: 'PUMP NDE BRG VIB', imp: '중', digits: 1,
        base: () => 1.8, range: () => [0, 4.5] },
      { key: 'TB', part: '펌프 베어링', item: '베어링 온도', unit: '°C', abbr: 'TE', name: 'PUMP BRG TEMP', imp: '중', digits: 1,
        base: () => 52, range: () => [10, 80] },
      { key: 'TF', part: '흡입 배관', item: '유체 온도', unit: '°C', abbr: 'TE', name: 'SUCT FLUID TEMP', imp: '하', digits: 1,
        base: () => 32, range: () => [10, 45] },
      { key: 'I', part: '전동기', item: '전류', unit: 'A', abbr: 'IT', name: 'MOTOR CURRENT', imp: '중', digits: 1,
        base: (r) => r.motorKw * 1000 / (Math.sqrt(3) * 4160 * 0.88 * 0.95) * 0.9, range: (b) => [0, b * 1.15] },
      { key: 'P', part: '전동기', item: '소비전력', unit: 'kW', abbr: 'JT', name: 'MOTOR POWER', imp: '상', digits: 0,
        base: (r) => r.motorKw * 0.9, range: (b, r) => [0, r.motorKw * 1.1] },
      { key: 'TW', part: '전동기 권선', item: '권선 온도', unit: '°C', abbr: 'TE', name: 'MOTOR WDG TEMP', imp: '중', digits: 1,
        base: () => 85, range: () => [20, 120] },
      { key: 'N', part: '축', item: '회전수', unit: 'rpm', abbr: 'ST', name: 'SHAFT SPEED', imp: '하', digits: 0,
        base: (r) => r.speed, range: (b) => [b * 0.99, b * 1.01] },
    ],
    motor: [
      { key: 'I', part: '고정자', item: '전류', unit: 'A', abbr: 'IT', name: 'MOTOR CURRENT', imp: '상', digits: 1,
        base: (r) => r.power * 1000 / (Math.sqrt(3) * 13800 * 0.9 * 0.96) * 0.9, range: (b) => [0, b * 1.15] },
      { key: 'P', part: '고정자', item: '소비전력', unit: 'kW', abbr: 'JT', name: 'MOTOR POWER', imp: '상', digits: 0,
        base: (r) => r.power * 0.9, range: (b, r) => [0, r.power * 1.1] },
      { key: 'TW', part: '고정자 권선', item: '권선 온도', unit: '°C', abbr: 'TE', name: 'STATOR WDG TEMP', imp: '상', digits: 1,
        base: () => 88, range: () => [20, 125] },
      { key: 'VDE', part: '베어링 (구동측)', item: '진동 속도', unit: 'mm/s', abbr: 'VT', name: 'DE BRG VIB', imp: '상', digits: 1,
        base: () => 1.9, range: () => [0, 4.5] },
      { key: 'VNDE', part: '베어링 (반구동측)', item: '진동 속도', unit: 'mm/s', abbr: 'VT', name: 'NDE BRG VIB', imp: '중', digits: 1,
        base: () => 1.6, range: () => [0, 4.5] },
      { key: 'TDE', part: '베어링 (구동측)', item: '베어링 온도', unit: '°C', abbr: 'TE', name: 'DE BRG TEMP', imp: '중', digits: 1,
        base: () => 55, range: () => [10, 85] },
      { key: 'TNDE', part: '베어링 (반구동측)', item: '베어링 온도', unit: '°C', abbr: 'TE', name: 'NDE BRG TEMP', imp: '중', digits: 1,
        base: () => 50, range: () => [10, 85] },
      { key: 'N', part: '축', item: '회전수', unit: 'rpm', abbr: 'ST', name: 'SHAFT SPEED', imp: '하', digits: 0,
        base: (r) => r.speed, range: (b) => [b * 0.99, b * 1.01] },
    ],
  };

  // 도면 위 계측 번호 위치 (도면 가로·세로 대비 %)
  const DIAGRAM_POS = {
    PPHC: { PS: [93, 43.7], PD: [84.2, 23], Q: [62, 7], VP1: [54.6, 45.3], VP2: [66.2, 45.3], TB: [60.3, 46.5], TF: [94.5, 68], I: [20.5, 38.8], P: [25, 38.8], TW: [30, 66.7], N: [48.3, 45.3] },
    PPVT: { PS: [46, 93], PD: [72.8, 25], Q: [86, 25], VP1: [32.4, 32], VP2: [31.2, 41.7], TB: [47.6, 32], TF: [23.1, 70], I: [49.3, 15], P: [49.3, 19.5], TW: [35, 13], N: [40, 6.3] },
    MTMV: { I: [45.5, 28.8], P: [51.5, 28.8], TW: [56, 42], VDE: [72.2, 35.7], VNDE: [23, 35.7], TDE: [72.2, 71], TNDE: [23, 71], N: [84.4, 49.3] },
    MTRC: { I: [61.7, 52.5], P: [61.7, 57.5], TW: [34.5, 38], VDE: [47.4, 59.7], VNDE: [47.4, 14.7], TDE: [32.6, 59.7], TNDE: [32.6, 14.7], N: [50.6, 6] },
  };

  const NOW = Date.parse('2026-12-17T13:00:00+09:00'); // 가상 '현재 시각'
  MP.mock.NOW = NOW;

  /*
   * 이상 사례(시나리오)별로 어느 계측을 어떻게 바꿀지 — 기기별 시나리오는 mock/equipment.js SCENARIO
   *  both   : 상시+분기 모두 이상 — 최근 60일 동안 서서히 나빠져 지금은 설계범위까지 벗어남
   *  daily  : 상시감시만 이상(조치) — 몇 시간 전 갑자기 크게 변함(일별 값엔 아직 안 잡혀 분기감시는 정상)
   *  dcaution: 상시감시만 주의     — 몇 시간 전 2.5σ 만큼 변함 (2σ 초과·3σ 이하)
   *  qtrend : 분기감시만 이상(추세) — 3개월 동안 꾸준히 증가하지만 아직 경보범위(2σ) 안
   *  qfreq  : 분기감시만 이상(다빈도) — 분기 중 30일 넘게 간헐 경보, 최근 며칠은 정상으로 돌아옴
   *  gpr    : 예측감시만 이상 — 최근 2일 동안 운전조건(해수온도 낮음)으로 내려가야 할 값이 그대로 → 고정 범위(μ±2σ) 안이라 상시감시는 정상
   * 효과: ['ramp', 'lo'|'hi', 설계한계 배율] · ['step', 'lo'|'hi', 설계한계 배율] · ['stepSigma', σ배] · ['trend', σ배] · ['freq', σ배]
   */
  const EFFECTS = {
    pump: {
      both: { PD: ['ramp', 'lo', 0.88], VP1: ['ramp', 'hi', 1.12] },
      daily: { VP1: ['step', 'hi', 1.05], TB: ['step', 'hi', 0.92] },
      dcaution: { TB: ['stepSigma', 2.5] },
      qtrend: { VP1: ['trend', 1.5], TB: ['trend', 1.5] },
      qfreq: { VP1: ['freq', 4], VP2: ['freq', 4] },
      gpr: { TB: ['gpr', 0.036] }, // [모드, 잔차 크기(span 비율)] — 이 태그는 운전조건 영향 3배 (cycScale)
    },
    motor: {
      both: { TW: ['ramp', 'hi', 1.12], TDE: ['ramp', 'hi', 0.97] },
      daily: { VDE: ['step', 'hi', 1.05] },
      dcaution: { TDE: ['stepSigma', 2.5] },
      qtrend: { VDE: ['trend', 1.5], TW: ['trend', 1.3] },
      qfreq: { VDE: ['freq', 4] },
    },
  };
  const GPR_PHASE = 0; // gpr 사례 태그의 주기 위상 보정 (현재 시각에 '운전조건상 낮아야 할 때'가 되도록)
  const RAMP_DAYS = 60, STEP_HOURS = 3, TREND_DAYS = 90, FREQ_FROM = 88, FREQ_TO = 5;

  /* ---------- 의사난수 (기기마다 고정) ---------- */
  function seedOf(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const shortName = (name) => name.toUpperCase()
    .replace('COMPONENT COOLING WATER', 'CCW').replace('ESSENTIAL SERVICE WATER', 'ESW')
    .replace('AUXILIARY FEEDWATER', 'AFW').replace('SAFETY INJECTION', 'SI')
    .replace('CIRCULATING WATER', 'CW').replace('REACTOR COOLANT', 'RC');

  /* 이상 진행 기간(일): 현재값 쪽으로 서서히 이동하는 기간. 경보 기기는 길게(경보 일수 많음), 주의 기기는 짧게(추세 위주) */
  const H = 3600000, D = 86400000;
  const cache = {};

  /** 이상 사례 효과 (기준값 base 에 더할 양). 기준기간(91일 이전)에는 항상 0 */
  function effectAt(point, t) {
    const e = point.effect;
    if (!e) return 0;
    const daysAgo = (NOW - t) / D;
    switch (e.mode) {
      case 'ramp': return daysAgo < RAMP_DAYS ? e.amp * (1 - daysAgo / RAMP_DAYS) : 0;
      case 'step': return NOW - t < STEP_HOURS * H ? e.amp : 0;
      case 'trend': return daysAgo < TREND_DAYS ? e.amp * (1 - daysAgo / TREND_DAYS) : 0;
      case 'freq': {
        const day = Math.floor(t / D);
        return daysAgo <= FREQ_FROM && daysAgo >= FREQ_TO && (day % 5 < 2 || rng(seedOf(e.seed + ':' + day))() < 0.4) ? e.amp : 0; // 5일 중 2일 + 무작위
      }
      case 'gpr': { // 최근 2일: 운전조건상 내려가야 할 때도 덜 내려감. 고정 범위(μ±2σ) 안에 머물도록 상한을 둠
        if (daysAgo > 2) return 0;
        const ramp = Math.min(1, (2 - daysAgo) / 0.5);
        const { cyc } = partsAt(e.eq, point, t);
        const cap = 1.75 * e.sigma - (cyc + 0.015) * point.span; // 상시감시 경보범위 안 (잡음 최대치 포함)
        return ramp * Math.max(0, Math.min(e.amp, cap));
      }
      default: return 0;
    }
  }

  /** 원시 시계열 (상태와 무관하게 계산) — 같은 시각은 항상 같은 값 */
  /** 시각 t 의 값 구성: cyc = 운전조건(외부환경)에 따른 주기 변화, noise = 측정 잡음 (span 대비 비율) */
  function partsAt(eq, point, t) {
    const seed = seedOf(eq.id + point.key);
    const ph = (seed % 1000) / 159 + (point.cycPhase || 0);
    const k = point.cycScale || 1; // 운전조건 영향이 큰 태그 (gpr 사례)
    return {
      cyc: k * (Math.sin((t / D) * 2 * Math.PI + ph) * 0.012 + Math.sin((t / (7 * D)) * 2 * Math.PI + ph * 2) * 0.01),
      noise: (rng(seed ^ Math.floor(t / H))() - 0.5) * 0.03,
    };
  }

  /**
   * 경보 수 줄이기 (2026-12-21 사용자 요청 '경보기록이 너무 많다'):
   * 이상 효과가 없는 신호는 최근 기간(기준기간 이후)에 평균에서 1.7σ 넘게 벗어난 만큼을 40%로 줄임
   * → 정상 신호가 우연히 2σ 밖에 3시간 머무는 일이 드묾. 기준기간 값(μ·σ 계산)은 그대로
   */
  const SOFT_Z = 1.7, SOFT_K = 0.4;
  function soften(point, t, v) {
    if (point.effect || point.mean == null || !point.sigma) return v;
    if (t <= NOW - MP.config.tagAlarm.baselineToDaysAgo * D) return v;
    const z = (v - point.mean) / point.sigma;
    const a = Math.abs(z);
    return a <= SOFT_Z ? v : point.mean + Math.sign(z) * (SOFT_Z + (a - SOFT_Z) * SOFT_K) * point.sigma;
  }

  function rawSeries(eq, point, from, to, maxPoints) {
    const step = Math.max(H, Math.ceil((to - from) / maxPoints / H) * H);
    const out = [];
    for (let t = Math.ceil(from / step) * step; t <= Math.min(to, NOW); t += step) {
      const { cyc, noise } = partsAt(eq, point, t);
      let v = point.base + effectAt(point, t) + point.span * (cyc + noise);
      v = soften(point, t, v);
      if (t === NOW && point.value != null) v = point.value; // 현재값과 일치
      out.push([t, +v.toFixed(point.digits + 1)]);
    }
    return out;
  }

  /**
   * 기기의 계측 포인트 목록 (정적 정보 + 경보범위 + 현재값)
   *  normalMin/Max : 설계 정상범위 (제작사·설계 기준)
   *  mean/sigma    : 정상운전 기준기간(config.tagAlarm, 기본 365~91일 전) 1시간 값의 평균·표준편차
   *  alarmMin/Max  : 경보범위 μ ± kσ (k = config.tagAlarm.sigma = 2)
   */
  function points(eq) {
    if (cache[eq.id]) return cache[eq.id];
    const kind = MP.config.equipmentClasses[eq.classCode].kind;
    const tpl = TEMPLATES[kind] || [];
    const r = { ...eq.rated, motorKw: Math.round((eq.rated.power || 500) * 1.15) };
    const sc = eq.scenario || null;
    const eff = ((EFFECTS[kind] || {})[sc]) || {};
    const cur = (MP.mock.pumpPerformance[eq.id] || {}).current;
    const ta = MP.config.tagAlarm;
    const plantTag = eq.id.slice(0, 4);
    const list = tpl.map((t, i) => {
      let base = t.base(r);
      const [lo, hi] = t.range(base, r);
      const seq = String(i + 1).padStart(2, '0');
      const p = {
        no: i + 1,
        key: t.key,
        part: t.part,
        item: t.item,
        unit: t.unit,
        tagId: `${plantTag}-${eq.systemCode}-${t.abbr}${eq.id.slice(-2)}${seq}`, // 예: 2135-431-PT0201
        tagName: `${shortName(eq.name)} ${t.name}`,
        normalMin: +lo.toFixed(t.digits + 1),
        normalMax: +hi.toFixed(t.digits + 1),
        importance: t.imp,
        digits: t.digits,
        pos: (DIAGRAM_POS[eq.classCode] || {})[t.key] || null,
        value: null,
        base,
        span: hi - lo || Math.abs(base) || 1,
        effect: null,
      };
      if (eff[t.key] && eff[t.key][0] === 'gpr') { p.cycScale = 3; p.cycPhase = GPR_PHASE; }
      // 기준기간 통계 → 경보범위 (효과는 기준기간에 0 이라 먼저 계산해도 됨)
      const bl = rawSeries(eq, p, NOW - ta.baselineFromDaysAgo * D, NOW - ta.baselineToDaysAgo * D, 1e5);
      const st = MP.core.judge.sigmaRange(bl.map((d) => d[1]), ta.sigma);
      const fx = (v) => +v.toFixed(t.digits + 2);
      p.mean = fx(st.mean); p.sigma = +st.sigma.toPrecision(3);
      p.alarmMin = fx(st.lo); p.alarmMax = fx(st.hi);
      p.baselineDays = ta.baselineFromDaysAgo - ta.baselineToDaysAgo;

      // 이상 사례 효과
      const e = eff[t.key];
      if (e) {
        const amp = e[0] === 'ramp' || e[0] === 'step' ? (e[1] === 'lo' ? lo : hi) * e[2] - base : e[0] === 'gpr' ? e[1] * p.span : e[1] * st.sigma;
        p.effect = { mode: e[0] === 'stepSigma' ? 'step' : e[0], amp, seed: seedOf(eq.id + t.key + 'fx'), eq, sigma: st.sigma };
      }
      // 펌프 유량·전동기 소비전력은 성능분석 운전점과 맞춤 (소비전력 ≈ 축동력 / 전동기 효율 0.95)
      const perfVal = cur && (t.key === 'Q' ? cur.flow : t.key === 'P' ? cur.power / 0.95 : null);
      if (perfVal != null) {
        if (sc === 'both') p.effect = { mode: 'ramp', amp: perfVal - base };
        else if (sc === 'daily') p.effect = { mode: 'step', amp: perfVal - base };
        else {
          // 기준선 자체를 운전점에 맞춤 (경보범위도 같이 이동)
          const d = perfVal - base;
          p.base = perfVal; p.mean = fx(st.mean + d); p.alarmMin = fx(st.lo + d); p.alarmMax = fx(st.hi + d);
        }
      }

      // 현재값 = 시계열의 현재 시각 값. 지금 이상이 아닌 신호는 우연한 경보가 나지 않게 ±1.5σ 안으로
      if (eq.status !== 'unknown') {
        let v = rawSeries(eq, p, NOW, NOW, 1)[0][1];
        const nowAbnormal = p.effect && ['ramp', 'step'].includes(p.effect.mode);
        const z = (v - p.mean) / (p.sigma || 1);
        if (!nowAbnormal && Math.abs(z) > 1.5) v = p.mean + Math.sign(z) * 1.3 * p.sigma;
        if (eff[t.key] && eff[t.key][0] === 'stepSigma') v = p.mean + eff[t.key][1] * p.sigma; // 주의 사례는 정확히 kσ
        p.value = +v.toFixed(t.digits + 1);
      }
      return p;
    });
    cache[eq.id] = list;
    return list;
  }

  /** 임의 기간 시계열: from~to(ms) 를 최대 maxPoints 개로 (최소 간격 1시간). 대기(데이터 없음) 기기는 빈 배열 */
  function series(eq, point, from, to, maxPoints = 600) {
    if (eq.status === 'unknown') return [];
    return rawSeries(eq, point, from, to, maxPoints);
  }

  /** 일별 추이 (분기감시 표용) */
  function trend(eq, point, days) {
    return series(eq, point, NOW - (days - 1) * D, NOW, days);
  }

  /** PMBD 형식 기본 개요 (가상) */
  function profile(eq) {
    const rand = rng(seedOf(eq.id + 'profile'));
    const kind = MP.config.equipmentClasses[eq.classCode].kind;
    const critical = ['411', '431', '441', '461', '421'].includes(eq.systemCode);
    return {
      maker: ['제작사 A', '제작사 B', '제작사 C'][Math.floor(rand() * 3)],
      model: kind === 'pump' ? `HC-${200 + Math.floor(rand() * 300)}` : `IM-${1000 + Math.floor(rand() * 9000)}`,
      installYear: 2016 + Math.floor(rand() * 3),
      criticality: critical ? 'Critical (중요)' : 'Non-critical (비중요)',
      dutyCycle: ['441', '421'].includes(eq.systemCode) ? 'Low duty (대기·간헐 운전)' : 'High duty (연속 운전)',
      serviceCondition: eq.systemCode === '465' || eq.systemCode === '461' ? 'Severe (해수·이물질)' : 'Mild (청정 냉각수)',
      safetyClass: critical ? '안전등급 3' : '비안전등급',
    };
  }

  /**
   * 운전조건만으로 설명되는 값 (예측감시 가상 모델의 '정답'): 기준값 + 주기 변화. 이상 효과·잡음 제외
   * 현재 시각은 현재값 보정(points 의 ±1.5σ 제한)만큼 함께 옮겨 잔차가 시계열과 같게 유지
   */
  function expected(eq, point, t) {
    const { cyc, noise } = partsAt(eq, point, t);
    let v = point.base + point.span * cyc;
    if (t === NOW && point.value != null) v += point.value - (point.base + effectAt(point, t) + point.span * (cyc + noise));
    return v;
  }

  MP.mock.measurements = { TEMPLATES, points, trend, series, profile, expected, seedOf, rng };
})(window.MyPlant);
