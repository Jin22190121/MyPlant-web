/* =========================================================
   predictChart.js — 예측감시 차트 2종 (라이브러리 없이 SVG)
   ---------------------------------------------------------
   ① band(…)     : 실측선 + 예측값 μ(x) 점선 + ±2σ·±3σ 예측 범위 띠 + 주의·조치 점
   ② residual(…)  : 잔차 z 막대 + ±2σ·±3σ 기준선
   사용:
     MP.components.predictChart.band({ series: [[t, 실측, μ, σ], ...], digits: 1, unit: '°C', from, to })
     MP.components.predictChart.residual({ series, from, to })
   * 색은 tokens.css 의 --chart-* · --status-* 변수 (테마 따라 바뀜)
   * 시각 표기 '12/17' (상대 표현 없음)
   ========================================================= */
(function (MP) {
  const { esc, fmt } = MP.core.utils;
  const W = 760, PL = 52, PR = 12;
  const D = 86400000;

  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const hm = (t) => { const d = new Date(t); return `${md(t)} ${String(d.getHours()).padStart(2, '0')}:00`; };

  function ticks(min, max, n = 4) {
    const span = max - min || 1;
    const s0 = span / n;
    const mag = 10 ** Math.floor(Math.log10(s0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= s0) || s0;
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }

  /** 시간 눈금: 기간에 따라 1일·2일·5일 간격 */
  function timeTicks(from, to) {
    const days = (to - from) / D;
    const every = days <= 2 ? 0.25 : days <= 10 ? 1 : days <= 40 ? 5 : 15;
    const out = [];
    const start = new Date(from); start.setHours(0, 0, 0, 0);
    for (let t = start.getTime(); t <= to; t += every * D) if (t >= from) out.push(t);
    return { list: out, label: every < 1 ? hm : md };
  }

  const lvl = (z) => (Math.abs(z) > MP.config.predict.actionSigma ? 'alarm' : Math.abs(z) > MP.config.predict.cautionSigma ? 'caution' : 'normal');

  function band({ series, digits = 1, unit = '', from, to, height = 230 }) {
    if (!series.length) return '<p class="text-muted">표시할 데이터가 없습니다</p>';
    const PT = 12, PB = 24;
    const k2 = MP.config.predict.cautionSigma, k3 = MP.config.predict.actionSigma;
    let lo = Infinity, hi = -Infinity;
    series.forEach(([, v, mu, sd]) => { lo = Math.min(lo, v, mu - k3 * sd); hi = Math.max(hi, v, mu + k3 * sd); });
    const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
    from = from || series[0][0]; to = to || series[series.length - 1][0];
    const X = (t) => PL + ((W - PL - PR) * (t - from)) / (to - from || 1);
    const Y = (v) => PT + ((height - PT - PB) * (hi - v)) / (hi - lo);
    const area = (k) => `M${series.map(([t, , mu, sd]) => `${X(t).toFixed(1)},${Y(mu + k * sd).toFixed(1)}`).join(' L')} L${[...series].reverse().map(([t, , mu, sd]) => `${X(t).toFixed(1)},${Y(mu - k * sd).toFixed(1)}`).join(' L')} Z`;
    const line = (i) => `M${series.map((d) => `${X(d[0]).toFixed(1)},${Y(d[i]).toFixed(1)}`).join(' L')}`;
    const yt = ticks(lo, hi).map((v) => `<line class="pc-grid" x1="${PL}" x2="${W - PR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="pc-tick" x="${PL - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${fmt(v, digits)}</text>`).join('');
    const tt = timeTicks(from, to);
    const xt = tt.list.map((t) => `<line class="pc-grid pc-grid--v" x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${PT}" y2="${height - PB}"/><text class="pc-tick" x="${(X(t) + 3).toFixed(1)}" y="${height - 8}">${tt.label(t)}</text>`).join('');
    const dots = series.map(([t, v, mu, sd]) => {
      const l = lvl((v - mu) / sd);
      return l === 'normal' ? '' : `<circle class="pc-dot pc-dot--${l}" cx="${X(t).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.6"><title>${hm(t)} · 실측 ${fmt(v, digits)} ${esc(unit)} · 예측 ${fmt(mu, digits)} · ${((v - mu) / sd).toFixed(1)}σ</title></circle>`;
    }).join('');
    return `<svg class="pc" viewBox="0 0 ${W} ${height}" role="img" aria-label="실측값과 예측 범위 추이">
      ${yt}${xt}
      <path class="pc-band3" d="${area(k3)}"/><path class="pc-band2" d="${area(k2)}"/>
      <path class="pc-mu" d="${line(2)}"/><path class="pc-act" d="${line(1)}"/>${dots}
    </svg>`;
  }

  function residual({ series, from, to, height = 110 }) {
    if (!series.length) return '';
    const PT = 6, PB = 18;
    const k2 = MP.config.predict.cautionSigma, k3 = MP.config.predict.actionSigma;
    const zs = series.map(([t, v, mu, sd]) => [t, (v - mu) / sd]);
    const zmax = Math.max(4, ...zs.map(([, z]) => Math.abs(z))) * 1.05;
    const lo = Math.min(-4, ...zs.map(([, z]) => z)) * 1.05, hi = zmax;
    from = from || series[0][0]; to = to || series[series.length - 1][0];
    const X = (t) => PL + ((W - PL - PR) * (t - from)) / (to - from || 1);
    const Y = (v) => PT + ((height - PT - PB) * (hi - v)) / (hi - lo);
    const bw = Math.max(1, ((W - PL - PR) / series.length) * 0.8);
    const refs = [[k3, 'alarm', `+${k3}σ`], [k2, 'caution', `+${k2}σ`], [0, 'zero', '0'], [-k2, 'caution', `−${k2}σ`], [-k3, 'alarm', `−${k3}σ`]]
      .map(([v, c, l]) => `<line class="pc-ref pc-ref--${c}" x1="${PL}" x2="${W - PR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="pc-tick pc-tick--${c}" x="${PL - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${l}</text>`).join('');
    const bars = zs.map(([t, z]) => {
      const y0 = Y(0), y1 = Y(z);
      return `<rect class="pc-bar pc-bar--${lvl(z)}" x="${(X(t) - bw / 2).toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.5, Math.abs(y1 - y0)).toFixed(1)}"/>`;
    }).join('');
    return `<svg class="pc pc--z" viewBox="0 0 ${W} ${height}" role="img" aria-label="잔차 z 추이">${refs}${bars}</svg>`;
  }

  /** 범례 (차트 위) */
  const legend = () => `<span class="pc-legend">
    <span><i class="pc-lg pc-lg--act"></i>실측</span><span><i class="pc-lg pc-lg--mu"></i>예측 μ(x)</span>
    <span><i class="pc-lg pc-lg--b2"></i>±${MP.config.predict.cautionSigma}σ 예측 범위</span><span><i class="pc-lg pc-lg--b3"></i>±${MP.config.predict.actionSigma}σ</span>
    <span><i class="pc-lg pc-lg--c"></i>주의</span><span><i class="pc-lg pc-lg--a"></i>조치</span></span>`;

  MP.components.predictChart = { band, residual, legend };
})(window.MyPlant);
