/* =========================================================
   judge.js — 판정 로직 (계측값 범위 판정, 펌프 성능 판정·원인 추정)
   ---------------------------------------------------------
   * 화면과 분리해 두어 알고리즘 담당자가 이 파일만 보고 고칠 수 있게 함
   * 기준값은 js/config.js (tagAlarm, quarterly, perfCriteria)
   * 백엔드가 판정 결과를 직접 주게 되면 이 파일 대신 API 값을 사용
   ========================================================= */
(function (MP) {
  const judge = {};

  /* ===================== 통계 도우미 ===================== */

  /** 평균·표준편차와 μ ± kσ 범위. values: 숫자 배열 */
  judge.sigmaRange = function (values, k = MP.config.tagAlarm.sigma) {
    const n = values.length;
    if (!n) return null;
    const mean = values.reduce((a, b) => a + b, 0) / n;
    const sigma = Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / Math.max(1, n - 1));
    return { mean, sigma, lo: mean - k * sigma, hi: mean + k * sigma, n };
  };

  /**
   * 선형회귀 (y = a + b·x) 와 결정계수 R²
   * data: [[x, y], ...] (x = 시각 ms). 반환: { slope(단위/일), intercept, r2 }
   */
  judge.linearRegression = function (data) {
    const n = data.length;
    if (n < 3) return { slope: 0, intercept: 0, r2: 0 };
    const x0 = data[0][0];
    const xs = data.map((d) => (d[0] - x0) / 86400000), ys = data.map((d) => d[1]);
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i += 1) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    const slope = sxx ? sxy / sxx : 0;
    const r2 = sxx && syy ? (sxy * sxy) / (sxx * syy) : 0;
    return { slope, intercept: my - slope * mx, r2, x0 };
  };

  /** R² 구간 (label: 해석, level: 단계) */
  judge.r2Band = function (r2) {
    return [...MP.config.quarterly.r2Bands].reverse().find((b) => r2 >= b.min);
  };
  judge.r2Label = (r2) => judge.r2Band(r2).label;

  /** 여러 단계 중 가장 높은 단계 */
  const RANK = { normal: 0, unknown: 0, caution: 1, alarm: 2 };
  judge.worst = (levels) => levels.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'normal');

  /* ===================== 계측값 판정 (상시감시) ===================== */

  /** 값 하나가 경보범위(μ ± kσ) 밖인지 */
  judge.isOut = (p, v) => v > p.alarmMax || v < p.alarmMin;

  /**
   * 계측값 판정 (상시감시) — 경보범위 = 기준기간 μ ± 2σ (config.tagAlarm.sigma)
   *  |z| ≤ 2σ 정상 · 2σ 초과 주의(caution) · 3σ(actionSigma) 초과 조치(alarm)
   * 반환: { status: 'normal'|'caution'|'alarm'|'unknown', z, deviationPct, beyondDesign, text }
   *  z: (값 − μ)/σ,  deviationPct: 넘어선 경보한계 대비 %
   */
  judge.tag = function (p) {
    if (p.value === null || p.value === undefined) return { status: 'unknown', z: null, deviationPct: null, text: '데이터 없음' };
    const k = MP.config.tagAlarm.sigma;
    const z = p.sigma ? (p.value - p.mean) / p.sigma : 0;
    if (!judge.isOut(p, p.value)) return { status: 'normal', z, deviationPct: 0, text: `범위 내 (${z >= 0 ? '+' : ''}${z.toFixed(1)}σ)` };
    const lim = p.value > p.alarmMax ? p.alarmMax : p.alarmMin;
    const dev = ((p.value - lim) / Math.abs(lim || 1)) * 100;
    const beyondDesign = p.normalMin != null && (p.value > p.normalMax || p.value < p.normalMin);
    return {
      status: Math.abs(z) > MP.config.tagAlarm.actionSigma || beyondDesign ? 'alarm' : 'caution', // 설계범위까지 넘으면 바로 조치
      z,
      deviationPct: dev,
      beyondDesign,
      text: `${dev > 0 ? '상한' : '하한'} ${k}σ 이탈 ${z >= 0 ? '+' : ''}${z.toFixed(1)}σ (${dev > 0 ? '+' : ''}${dev.toFixed(1)}%)${beyondDesign ? ' · 설계범위 초과' : ''}`,
    };
  };

  /** 값의 위치 (0~1) — 범위 막대 표시용. 막대 = μ−4σ ~ μ+4σ (가운데 ±2σ 정상, 2~3σ 주의, 3σ 밖 조치) */
  judge.BAR_SIGMA = 4;
  judge.rangePosition = function (p) {
    if (p.value === null || !p.sigma) return null;
    const z = (p.value - p.mean) / p.sigma;
    return Math.max(0, Math.min(1, (z + judge.BAR_SIGMA) / (2 * judge.BAR_SIGMA)));
  };

  /* ===================== 분기감시 판정 ===================== */

  /**
   * daily: 기간 내 일별 값 [[t, v], ...], days: 기간 일수
   * ① 경보 일수 > alarmDaysPerQuarter × (days/90) → freqLevel(조치)
   * ② R² 구간 → 0.09~0.49 주의, 0.49 이상 조치
   * 태그 판정 level = ①② 중 높은 단계
   */
  judge.quarterly = function (p, daily, days) {
    const c = MP.config.quarterly;
    const outDays = daily.filter(([, v]) => judge.isOut(p, v));
    const limitDays = Math.round(c.alarmDaysPerQuarter * (days / 90));
    const reg = judge.linearRegression(daily);
    const byFreq = outDays.length > limitDays;
    const byTrend = reg.r2 >= c.r2Threshold;
    const reasons = [];
    if (byFreq) reasons.push(`경보 일수 ${outDays.length}일 > ${limitDays}일`);
    if (byTrend) reasons.push(`R² ${reg.r2.toFixed(2)} ≥ ${c.r2Threshold}`);
    const freqLevel = byFreq ? c.freqLevel : 'normal';
    const band = judge.r2Band(reg.r2);
    const level = daily.length ? judge.worst([freqLevel, band.level]) : 'unknown';
    // 추세를 엔지니어가 읽기 쉬운 양으로: 기간 동안 변화량(단위, σ배)과 설계한계 도달 예상 일수
    const n = daily.length;
    const change = reg.slope * Math.max(1, days - 1);
    const fitNow = n ? reg.intercept + reg.slope * ((daily[n - 1][0] - reg.x0) / 86400000) : null;
    let daysToLimit = null, limitSide = null;
    if (n && reg.slope && p.normalMin != null) {
      limitSide = reg.slope > 0 ? 'max' : 'min';
      const lim = reg.slope > 0 ? p.normalMax : p.normalMin;
      const d = (lim - fitNow) / reg.slope;
      daysToLimit = d <= 0 ? 0 : d;
    }
    return {
      level,
      freqLevel,
      change,
      changeSigma: p.sigma ? change / p.sigma : null,
      daysToLimit,
      limitSide,
      trendLevel: band.level,
      alarmDays: outDays.length,
      days: daily.length,
      limitDays,
      recent: outDays.length ? outDays[outDays.length - 1][0] : null,
      slope: reg.slope,
      r2: reg.r2,
      r2Label: band.label,
      abnormal: level === 'caution' || level === 'alarm',
      byFreq,
      byTrend,
      reason: reasons.join(', '),
    };
  };

  /** 펌프 성능지표 하나 판정 → 'normal'|'caution'|'alarm' */
  judge.perfIndicator = function (key, v) {
    const c = MP.config.perfCriteria[key];
    if (v === null || v === undefined || !c) return 'unknown';
    if (key === 'opPoint') return v < c.min || v > c.max ? 'caution' : 'normal';
    if (c.dir === 'low') return v <= c.alarm ? 'alarm' : v <= c.caution ? 'caution' : 'normal';
    return v >= c.alarm ? 'alarm' : v >= c.caution ? 'caution' : 'normal';
  };

  /**
   * 진단 지도: 양정비 × 동력비 3×3 칸과 추정 원인
   * 열(col) = 동력비 low/normal/high, 행(row) = 양정비 high/normal/low
   * ※ 원인 문구는 초안. 펌프 성능감시 연구 결과·전문가 검토로 다듬을 것
   */
  judge.DIAG_MAP = {
    'high-low': { title: '양정↑ · 동력↓', cause: '유량계 과대 지시 의심', action: '휴대용 초음파 유량계 등 독립 유량 측정으로 확인' },
    'high-normal': { title: '양정↑ · 동력 정상', cause: '압력계 오차 또는 유량 과대 지시 가능', action: '압력계 교정 이력·유량계 확인' },
    'high-high': { title: '양정↑ · 동력↑', cause: '회전수 증가 또는 압력·동력 계측 오차', action: '회전수·계측기 교정 상태 확인' },
    'normal-low': { title: '양정 정상 · 동력↓', cause: '동력(전력) 측정 오차 가능', action: '전력 계측 회로·CT 비 확인' },
    'normal-normal': { title: '정상', cause: '기준곡선과 일치 — 특이사항 없음', action: '상시 감시 유지' },
    'normal-high': { title: '양정 정상 · 동력↑', cause: '기계 손실 증가 (베어링·패킹·축정렬) 또는 전동기 효율 저하', action: '진동·베어링 온도 추이, 축정렬 점검' },
    'low-low': { title: '양정↓ · 동력↓', cause: '회전수 저하 또는 임펠러 외경 감소·심한 마모', action: '회전수 확인, 분해점검 시 임펠러 치수 측정' },
    'low-normal': { title: '양정↓ · 동력 정상', cause: '임펠러 마모·손상 또는 흡입 조건 불량(NPSH 부족, 공동현상)', action: '흡입압력·유체온도 확인, 소음·진동 점검' },
    'low-high': { title: '양정↓ · 동력↑', cause: '내부 누설(웨어링 간극 증가) 또는 유량계 과소 지시 — 한 점만으로는 구별 불가', action: '독립 유량 측정: 누설은 m³/h 일정, 계기 오차는 % 일정' },
  };

  judge.diagnose = function (headRatio, powerRatio) {
    const c = MP.config.perfCriteria;
    if (headRatio == null || powerRatio == null) return null;
    const row = headRatio < c.mapHead.low ? 'low' : headRatio > c.mapHead.high ? 'high' : 'normal';
    const col = powerRatio < c.mapPower.low ? 'low' : powerRatio > c.mapPower.high ? 'high' : 'normal';
    return { row, col, ...judge.DIAG_MAP[`${row}-${col}`] };
  };

  /* ---- 경보 발생 이력 (상시감시 '경보 발생 이력', 경보기록 화면 공용) ---- */
  /** 1시간 값 하나의 단계 */
  judge.levelOf = (p, v) => {
    if (!judge.isOut(p, v)) return 'normal';
    return Math.abs((v - p.mean) / p.sigma) > MP.config.tagAlarm.actionSigma || v > p.normalMax || v < p.normalMin ? 'alarm' : 'caution';
  };
  /**
   * 경보 건 묶기 (상시감시·예측감시 공통). levelAt(t, v) → 'normal'|'caution'|'alarm', zAt(t, v) → 이탈 σ
   *  · 범위 밖이 onDelayHours 시간 이상 이어지면 '발생' 1건 (순간 튐은 제외)
   *  · 범위 안으로 돌아와도 offDelayHours 안에 다시 벗어나면 같은 건으로 이어 봄 (경보 깜빡임 방지, 2026-12-21)
   *    offDelayHours 동안 계속 안이면 처음 돌아온 시각에 '해제'
   *  · 기간 끝에도 밖이면 '진행 중'(end = null). 건의 등급 = 그 사이 가장 높은 단계
   *  · carried = 조회 시작 전부터 이어진 건
   */
  judge.groupEvents = function (series, levelAt, zAt, winFrom, nowOut, base = {}) {
    const { onDelayHours: on, offDelayHours: off = 0 } = MP.config.tagAlarm;
    const out = [];
    let run = null, back = null, quiet = 0;
    const close = (endT) => { if (run && run.n >= on) out.push({ ...run, end: endT }); run = null; back = null; quiet = 0; };
    series.forEach(([t, v]) => {
      const lv = levelAt(t, v);
      if (lv === 'normal') {
        if (!run) return;
        if (run.n < on) { close(t); return; } // 확정 전 순간 튐은 버림
        if (back === null) back = t;
        quiet += 1;
        if (quiet >= off) close(back);
        return;
      }
      if (!run) run = { ...base, time: t, n: 0, level: 'caution', peakZ: 0, carried: t <= winFrom };
      back = null; quiet = 0;
      run.n += 1;
      if (lv === 'alarm') run.level = 'alarm';
      const z = zAt(t, v);
      if (Math.abs(z) > Math.abs(run.peakZ)) run.peakZ = z;
    });
    if (run) {
      if (back !== null) close(back); // 돌아왔지만 아직 offDelay 전 → 돌아온 시각에 해제
      else if (run.n >= on || nowOut) out.push({ ...run, end: null });
    }
    return out;
  };

  /** 태그 하나의 상시감시 경보 발생 건 (1시간 값 시계열에서) — 규칙은 groupEvents */
  judge.tagEvents = function (p, series, winFrom, isNow = true) {
    return judge.groupEvents(series, (t, v) => judge.levelOf(p, v), (t, v) => (v - p.mean) / p.sigma, winFrom,
      isNow && judge.tag(p).status !== 'normal');
  };

  MP.core.judge = judge;
})(window.MyPlant);
