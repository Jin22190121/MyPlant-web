/* =========================================================
   가상 데이터: 펌프 성능곡선 (모든 펌프에 대해 정격값으로 자동 생성)
   ---------------------------------------------------------
   design  : 설계성적서 곡선 점 (Q m³/h, H m, P kW, eta %)
   test    : 시험성적서(공장 성능시험) 곡선 점
   current : 최근 운전점 (정격회전수 환산값). 기기의 indicators 와 맞춰 계산
   history : 최근 3개월 운전점 (분석 화면에 옅게 표시)
   곡선 모양(무차원): H/Hr = 1.25 − 0.25q²,  P/Pr = 0.45 + 0.55q   (q = Q/Qr, BEP = 정격점)
   ========================================================= */
(function (MP) {
  const RHO_G = 1000 * 9.81;
  const pw = (Q, H) => (RHO_G * (Q / 3600) * H) / 1000; // 수동력 kW

  function curve(r, hScale, pScale) {
    const Pr = pw(r.flow, r.head) / 0.82; // 정격 효율 82% 가정
    const pts = [];
    for (let i = 0; i <= 14; i += 1) {
      const q = i * 0.1;
      const Q = r.flow * q;
      const H = r.head * (1.25 - 0.25 * q * q) * hScale;
      const P = Pr * (0.45 + 0.55 * q) * pScale;
      pts.push({ flow: +Q.toFixed(1), head: +H.toFixed(2), power: +P.toFixed(1), eta: +((pw(Q, H) / P) * 100).toFixed(1) });
    }
    return pts;
  }
  const at = (pts, Q, key) => { // 선형 보간
    for (let i = 1; i < pts.length; i += 1) {
      if (Q <= pts[i].flow) {
        const a = pts[i - 1], b = pts[i], t = (Q - a.flow) / (b.flow - a.flow);
        return a[key] + (b[key] - a[key]) * t;
      }
    }
    return pts[pts.length - 1][key];
  };

  MP.mock.pumpPerformance = {};
  MP.mock.equipment.filter((e) => MP.config.equipmentClasses[e.classCode].kind === 'pump').forEach((e) => {
    const r = e.rated;
    const design = curve(r, 1, 1);
    const test = curve(r, 0.985, 1.01);
    const ind = e.indicators || { headRatio: 1, powerRatio: 1, opPoint: 0.98 };
    const point = (hr, prr, op) => {
      const Q = r.flow * op;
      const H = at(test, Q, 'head') * hr;
      const P = at(test, Q, 'power') * prr;
      return { flow: +Q.toFixed(1), head: +H.toFixed(2), power: +P.toFixed(1), eta: +((pw(Q, H) / P) * 100).toFixed(1) };
    };
    const history = [];
    for (let k = 0; k < 45; k += 1) { // 2일 간격 90일
      const f = k / 44;
      const wob = Math.sin(k * 1.7) * 0.006;
      history.push({ ...point(1 + (ind.headRatio - 1) * f + wob, 1 + (ind.powerRatio - 1) * f - wob, ind.opPoint + Math.cos(k) * 0.03),
        time: new Date(Date.parse('2026-12-17T09:00:00+09:00') - (44 - k) * 2 * 86400000).toISOString() });
    }
    MP.mock.pumpPerformance[e.id] = {
      speedRpm: r.speed,
      bep: { flow: r.flow },
      design,
      test,
      current: e.status === 'unknown' ? null : { ...point(ind.headRatio, ind.powerRatio, ind.opPoint), time: '2026-12-17T09:40:00+09:00' },
      history: e.status === 'unknown' ? [] : history,
    };
  });
  MP.mock.pumpPerformanceInterp = at;
})(window.MyPlant);
