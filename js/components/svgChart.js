/* =========================================================
   svgChart.js — 라이브러리 없이 그리는 간단한 SVG 차트 (선·점·범위 띠·세로선)
   ---------------------------------------------------------
   사용:
     svgChart({
       width: 640, height: 260,   // 내부 좌표 크기 (화면 폭에 맞춰 늘어남). 넓은 영역용은 width 1000 정도
       x: { label: '유량 (m³/h)', min: 0, max: 3500, format: (v) => fmt(v) },   // min/max 생략 시 자동
       y: { label: '양정 (m)' },
       series: [
         { type: 'band',   data: [[x, lo, hi], ...], label: '정상범위' },
         { type: 'line',   data: [[x, y], ...], color: 'var(--chart-1)', label: '시험성적서', dash: false },
         { type: 'points', data: [[x, y], ...], color: 'var(--chart-history)', r: 3, label: '최근 3개월' },
         { type: 'vline',  data: [x, ...], color: 'var(--chart-event)', label: '정비', texts: ['WO-…'] },
       ],
     })
   * 색은 CSS 변수(tokens.css 의 --chart-*)를 씀 → 테마에 따라 바뀜
   * 더 복잡한 차트가 필요해지면 vendor/ 에 라이브러리를 넣고 이 함수 내부만 교체
   ========================================================= */
(function (MP) {
  const { esc } = MP.core.utils;
  const PAD = { l: 56, r: 16, t: 12, b: 40 };

  function niceTicks(min, max, n = 5) {
    const span = max - min || 1;
    const step0 = span / n;
    const mag = 10 ** Math.floor(Math.log10(step0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || step0;
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }

  function extent(series, axis) {
    const vals = [];
    series.forEach((s) => {
      if (s.type === 'vline') { if (axis === 'x') vals.push(...s.data); return; }
      s.data.forEach((d) => {
        if (axis === 'x') vals.push(d[0]);
        else if (s.type === 'band') vals.push(d[1], d[2]);
        else vals.push(d[1]);
      });
    });
    const f = vals.filter((v) => v !== null && Number.isFinite(v));
    return f.length ? [Math.min(...f), Math.max(...f)] : [0, 1];
  }

  MP.components.svgChart = function ({ width = 640, height = 260, x = {}, y = {}, series = [], legend = true }) {
    const W = width, H = height; // 좌표계 크기. 넓은 칸에 넣을 차트는 width 를 키워야 글자가 너무 커지지 않음
    let [x0, x1] = extent(series, 'x');
    let [y0, y1] = extent(series, 'y');
    if (y.min === undefined) { const pad = (y1 - y0) * 0.08 || 1; y0 -= pad; y1 += pad; }
    x0 = x.min ?? x0; x1 = x.max ?? x1; y0 = y.min ?? y0; y1 = y.max ?? y1;
    const sx = (v) => PAD.l + ((v - x0) / ((x1 - x0) || 1)) * (W - PAD.l - PAD.r);
    const sy = (v) => H - PAD.b - ((v - y0) / ((y1 - y0) || 1)) * (H - PAD.t - PAD.b);
    const xf = x.format || ((v) => MP.core.utils.fmt(v, Math.abs(x1 - x0) < 10 ? 1 : 0));
    const yf = y.format || ((v) => MP.core.utils.fmt(v, Math.abs(y1 - y0) < 10 ? 2 : 0));

    const xt = (x.ticks || niceTicks(x0, x1)).filter((v) => v >= x0 && v <= x1);
    const yt = niceTicks(y0, y1).filter((v) => v >= y0 && v <= y1);
    const grid = yt.map((v) => `<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${sy(v)}" y2="${sy(v)}" style="stroke:var(--chart-grid)"/>
        <text x="${PAD.l - 6}" y="${sy(v) + 4}" text-anchor="end">${esc(yf(v))}</text>`).join('')
      + xt.map((v) => `<text x="${sx(v)}" y="${H - PAD.b + 16}" text-anchor="middle">${esc(xf(v))}</text>`).join('');

    const body = series.map((s) => {
      const color = s.color || 'var(--chart-1)';
      if (s.type === 'band') {
        if (!s.data.length) return '';
        const top = s.data.map((d) => `${sx(d[0])},${sy(d[2])}`);
        const bot = s.data.slice().reverse().map((d) => `${sx(d[0])},${sy(d[1])}`);
        return `<polygon points="${top.concat(bot).join(' ')}" style="fill:${s.color || 'var(--chart-band)'}"/>`;
      }
      if (s.type === 'line') {
        const pts = s.data.filter((d) => d[1] !== null).map((d) => `${sx(d[0])},${sy(d[1])}`).join(' ');
        return `<polyline points="${pts}" fill="none" style="stroke:${color};stroke-width:${s.width || 2}" ${s.dash ? 'stroke-dasharray="6 4"' : ''}/>`;
      }
      if (s.type === 'points') {
        return s.data.map((d) => `<circle cx="${sx(d[0])}" cy="${sy(d[1])}" r="${s.r || 3}" style="fill:${color};${s.stroke ? 'stroke:var(--color-surface);stroke-width:2' : ''}">${d[2] ? `<title>${esc(d[2])}</title>` : ''}</circle>`).join('');
      }
      if (s.type === 'vline') {
        return s.data.filter((v) => v >= x0 && v <= x1).map((v, i) => `<line x1="${sx(v)}" x2="${sx(v)}" y1="${PAD.t}" y2="${H - PAD.b}" style="stroke:${s.color || 'var(--chart-event)'}" stroke-dasharray="3 3"/>
          ${s.texts ? `<text x="${sx(v) + 3}" y="${PAD.t + 10}" style="fill:${s.color || 'var(--chart-event)'}">${esc(s.texts[i] || '')}</text>` : ''}`).join('');
      }
      return '';
    }).join('');

    const leg = legend ? `<div class="chart-legend">${series.filter((s) => s.label).map((s) => {
      const c = s.type === 'band' ? (s.color || 'var(--chart-band)') : (s.color || (s.type === 'vline' ? 'var(--chart-event)' : 'var(--chart-1)'));
      return `<span><i class="chart-legend__mark chart-legend__mark--${s.type} ${s.dash ? 'is-dash' : ''}" style="--c:${c}"></i>${esc(s.label)}</span>`;
    }).join('')}</div>` : '';

    return `<figure class="svg-chart">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(y.label || '')} 차트">
        <g class="svg-chart__axis">${grid}</g>
        <line x1="${PAD.l}" x2="${W - PAD.r}" y1="${H - PAD.b}" y2="${H - PAD.b}" style="stroke:var(--color-border)"/>
        ${body}
        <text class="svg-chart__label" x="${(W + PAD.l) / 2}" y="${H - 6}" text-anchor="middle">${esc(x.label || '')}</text>
        <text class="svg-chart__label" x="12" y="${(H - PAD.b) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(H - PAD.b) / 2})">${esc(y.label || '')}</text>
      </svg>${leg}
    </figure>`;
  };

  /** 아주 작은 추이선 (표 안에 넣는 용도) */
  MP.components.sparkline = function (data, { width = 110, height = 28, lo, hi } = {}) {
    if (!data || !data.length) return '<span class="text-muted">-</span>';
    const ys = data.map((d) => d[1]).concat(lo ?? [], hi ?? []);
    const y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sx = (i) => (i / (data.length - 1)) * width;
    const sy = (v) => height - 2 - ((v - y0) / ((y1 - y0) || 1)) * (height - 4);
    const band = lo !== undefined && hi !== undefined
      ? `<rect x="0" width="${width}" y="${sy(hi)}" height="${Math.max(0, sy(lo) - sy(hi))}" style="fill:var(--chart-band)"/>` : '';
    return `<svg class="sparkline" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${band}
      <polyline fill="none" style="stroke:var(--chart-1);stroke-width:1.5" points="${data.map((d, i) => `${sx(i)},${sy(d[1])}`).join(' ')}"/></svg>`;
  };
})(window.MyPlant);
