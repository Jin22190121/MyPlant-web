/* =========================================================
   ai-search.js — AI검색 (#/ai, 상단 메뉴 'AI검색')
   ---------------------------------------------------------
   * 대화형(LLM 채팅) 화면. 기기 고장에 대해 물으면 아래 순서로 답변이 '자동 재생'됨
       ① 현재 상태 분석 (상시감시 이탈 σ · 분기감시 R²·경보 일수 · 처리 중 이력)
       ② 추정 원인 (고장모드 순위 — 이상 계측과 고장모드의 관련 태그, 유사 사례 빈도로 점수)
       ③ 고장 계층 온톨로지 그래프 (기기 → 부품 → 고장모드 → 증상(계측) → 조치)
       ④ 조치 방안 (즉시 · 단기 · 계획정비)
       ⑤ 과거 유사 고장 사례·조치 이력 (우리 발전소 종결 건 + 타 발전소 이력 + 통지 이력)
   * ⚠ 데모: 실제 LLM 은 연결되어 있지 않음. 질문에서 기기를 찾아 가상 데이터로 답변을 조립
     (지식 문구: mock/ai-demo.js). 백엔드 연동 시 analyze() 를 api 호출로 바꾸면 됨
   * 처음 열면 예시 질문이 입력창에 타이핑된 뒤 답변이 재생됨 (자동 재생). 일시정지 · 바로 보기 · 다시 재생 가능
   * 주소 예: #/ai?q=2235-461-M-PP01 상태 어때?   (#/ai?noplay=1 → 자동 재생 없이 빈 대화)
   ========================================================= */
(function (MP) {
  const { esc, fmt, statusLabel } = MP.core.utils;
  const { icon, statusBadge, opChip, statusIcon } = MP.components;
  const ui = () => MP.components.caseUi;
  const K = () => MP.mock.aiDemo;
  const D = 86400000;

  /* ---------------- 질문 → 기기 찾기 ---------------- */
  function findEquipment(text, all, mineIds) {
    const T = text.toUpperCase();
    const full = T.match(/\d{4}-\d{3}-[ME]-[A-Z]{2}\d{2}/);
    if (full) return all.find((e) => e.id === full[0]) || null;
    const plant = /2\s*호기/.test(text) ? '2235' : /1\s*호기/.test(text) ? '2135' : null;
    const pick = (list) => {
      if (!list.length) return null;
      return list.find((e) => plant && e.plantId === plant) || (!plant && list.find((e) => mineIds.includes(e.id))) || list[0];
    };
    const part = T.match(/(\d{3})-([ME])-([A-Z]{2}\d{2})/);
    if (part) return pick(all.filter((e) => e.id.endsWith(part[0])));
    const flat = text.replace(/\s+/g, '').toLowerCase();
    const byKo = all.filter((e) => flat.includes(K().koName(e).replace(/\s+/g, '').toLowerCase()));
    if (byKo.length) return pick(byKo);
    const byEn = all.filter((e) => T.includes(e.name.toUpperCase()));
    return pick(byEn);
  }

  /* ---------------- 데이터 모으기 (백엔드 연동 시 api.askAi 로 대체) ---------------- */
  async function analyze(eq, question) {
    const api = MP.core.api;
    const judge = MP.core.judge;
    const kind = MP.config.equipmentClasses[eq.classCode].kind;
    const [ov, plants, cases, history, pred] = await Promise.all([
      api.getEquipmentOverview(eq.id), api.getPlants(), api.getCases(), api.getFailureHistory(eq.id), api.getPrediction(eq.id),
    ]);
    const plantName = (plants.find((p) => p.id === eq.plantId) || {}).name || eq.plantId;
    const trends = await Promise.all(ov.points.map((p) => api.getTagTrend(eq.id, p.key, 90)));
    // 질문에 나온 계측(진동·압력·온도·유량·전류·전력)을 먼저
    const focus = ['진동', '압력', '온도', '유량', '전류', '전력'].filter((w) => question.includes(w));
    const tags = ov.points.map((p, i) => ({ p, d: judge.tag(p), q: judge.quarterly(p, trends[i], 90) }))
      .map((t) => ({ ...t, level: judge.worst([t.d.status === 'unknown' ? 'normal' : t.d.status, t.q.level === 'unknown' ? 'normal' : t.q.level]),
        asked: focus.some((w) => t.p.item.includes(w)) }));
    const abn = tags.filter((t) => t.level !== 'normal')
      .sort((a, b) => (b.asked - a.asked) || (MP.core.utils.statusRank(b.level) - MP.core.utils.statusRank(a.level)) || (Math.abs(b.d.z || 0) - Math.abs(a.d.z || 0)));
    const zOf = (key) => { const t = tags.find((x) => x.p.key === key); return t && t.level !== 'normal' ? (t.d.z || t.q.slope || 0) : 0; };

    // 유사 사례: 우리 발전소 종결 건 + 타 발전소 이력 (동일 모델 > 동일 설비유형·같은 태그)
    const model = MP.mock.modelOf(eq);
    const pName = Object.fromEntries(plants.map((p) => [p.id, p.name]));
    const own = cases.filter((c) => c.status === 'closed').map((c) => {
      const e = MP.mock.equipment.find((x) => x.id === c.equipmentId);
      return { ...c, plantName: pName[c.plantId] || c.plantId, equipmentName: e.name, classCode: e.classCode, systemCode: e.systemCode, system: e.system, model: MP.mock.modelOf(e) };
    });
    const abnKeys = abn.map((t) => t.p.key);
    const pool = [...own, ...MP.mock.fleetCases].map((x) => {
      const mode = (x.result && x.result.causeConfirmed) || (x.analysis && x.analysis.failureMode);
      let match = 0;
      if (x.model === model && x.systemCode === String(eq.systemCode)) match = 1;
      else if (x.model === model) match = 2;
      else if (x.classCode === eq.classCode && abnKeys.includes(x.tagKey)) match = 3;
      return match ? { ...x, mode, match, sameTag: abnKeys.includes(x.tagKey) } : null;
    }).filter(Boolean);

    // 고장모드 점수 (데모 규칙): 관련 태그 이상(조치 3 · 주의 1.5) + 증상 조합 규칙 + 유사 사례 1건당 1
    const W = { alarm: 3, caution: 1.5 };
    const modes = MP.mock.failureModes.filter((m) => m.kind === kind || m.kind === 'common').map((m) => {
      const hit = abn.filter((t) => m.tags.includes(t.p.key));
      let score = hit.reduce((s, t) => s + W[t.level], 0);
      const cases = pool.filter((x) => x.mode === m.code && x.sameTag);
      score += cases.length;
      if (kind === 'pump') {
        if (m.code === 'P05' && zOf('PD') < 0 && (zOf('P') > 0 || zOf('I') > 0)) score += 3;
        if (m.code === 'P04' && zOf('PD') < 0 && zOf('Q') < 0) score += 2;
        if (m.code === 'P01' && (zOf('VP1') > 0 || zOf('VP2') > 0) && zOf('TB') > 0) score += 2;
        if (m.code === 'P07' && zOf('PS') < 0 && zOf('VP1') > 0) score += 2;
      } else if (m.code === 'M03' && zOf('TW') > 0 && (zOf('TDE') > 0 || zOf('TNDE') > 0)) score += 2;
      if (m.code === 'C01' && abn.length === 1) score += 2.5;
      return { ...m, score, hit, cases, component: K().COMPONENT[m.code] || '-', hint: K().HINT[m.code] || '' };
    }).filter((m) => m.score > 0 && (m.hit.length || m.code === 'C01'))
      .sort((a, b) => b.score - a.score).slice(0, 4);
    const total = modes.reduce((s, m) => s + m.score, 0) || 1;
    modes.forEach((m) => { m.pct = Math.round((m.score / total) * 100); });

    const similar = pool.sort((a, b) => a.match - b.match || (b.sameTag - a.sameTag)
      || ((modes.findIndex((m) => m.code === a.mode) + 99) % 99) - ((modes.findIndex((m) => m.code === b.mode) + 99) % 99)
      || (a.firstAt < b.firstAt ? 1 : -1)).slice(0, 4);

    return {
      eq, kind, plantName, ko: K().koName(eq), model, tags, abn, modes, similar, history,
      openCases: cases.filter((c) => c.equipmentId === eq.id && c.status !== 'closed'),
      daily: tags.filter((t) => t.d.status !== 'normal' && t.d.status !== 'unknown'),
      quarterly: tags.filter((t) => t.q.abnormal),
      // 예측감시 근거 (검증 기간 참고): 운전조건으로 설명 안 되는 태그
      predict: (pred ? pred.rows : []).filter((r) => r.level === 'alarm' || r.level === 'caution'),
      predictEnv: pred ? pred.env : null,
    };
  }

  /* ---------------- 재생기: 일시정지 · 바로 보기 · 취소 ---------------- */
  function Player() {
    const self = { paused: false, fast: false, gen: 0 };
    self.wait = async (ms, gen) => {
      let left = ms;
      while (left > 0 || self.paused) {
        if (gen !== self.gen) throw new Error('cancel');
        await new Promise((r) => setTimeout(r, 40));
        if (!self.paused) left -= self.fast ? ms : 40;
      }
      if (gen !== self.gen) throw new Error('cancel');
    };
    /** 글자 단위로 흘려 쓰기 (끝나면 html 로 바꿈 — 굵게 등) */
    self.stream = async (el, text, html, gen, cps = 90) => {
      el.classList.add('is-typing');
      const step = Math.max(1, Math.round(cps / 25));
      for (let i = 0; i < text.length && !self.fast; i += step) {
        el.textContent = text.slice(0, i + step);
        await self.wait(1000 / 25, gen);
        self.onTick && self.onTick();
      }
      el.innerHTML = html;
      el.classList.remove('is-typing');
    };
    return self;
  }

  /* ---------------- 답변 블록 HTML ---------------- */
  const valTxt = (p, v) => (v === null || v === undefined ? '-' : `${fmt(v, p.digits)} <small>${esc(p.unit)}</small>`);
  const zTxt = (z) => (z === null || z === undefined ? '-' : `${z >= 0 ? '+' : ''}${z.toFixed(1)}σ`);
  const strip = (s) => s.replace(/<[^>]+>/g, '');

  function summaryHtml(a) {
    const st = a.eq.status;
    const n = (lv) => a.daily.filter((t) => t.d.status === lv).length;
    const top = a.modes[0];
    if (!a.abn.length) {
      return `<b>${esc(a.ko)}</b> (${esc(a.eq.id)}) 는 지금 <b class="st-txt st-txt--normal">정상</b>입니다. 상시감시·분기감시 모두 기준 안에 있어 뚜렷한 고장 징후는 보이지 않습니다. 아래에 최근 고장·정비 이력과 비슷한 기기의 사례를 정리했습니다.`;
    }
    return `<b>${esc(a.ko)}</b> (${esc(a.eq.id)}) 는 지금 <b class="st-txt st-txt--${st}">${esc(statusLabel(st))}</b> 단계입니다. `
      + `상시감시에서 계측 ${a.daily.length}개가 경보범위를 벗어났고 (조치 ${n('alarm')} · 주의 ${n('caution')}), 분기감시에서는 ${a.quarterly.length}개 태그가 이상 추세입니다. `
      + (top ? `가장 가능성이 높은 원인은 <b>${esc(top.label)}</b> (${esc(top.component)}) 이고, ` : '')
      + `우리·타 발전소 유사 사례 ${a.similar.length}건을 함께 찾았습니다.`;
  }

  function opinionHtml(a) {
    if (!a.abn.length) return '모든 계측이 정상운전 기준(μ±2σ) 안에 있고, 90일 추세도 뚜렷하지 않습니다 (R² 0.09 미만).';
    const lines = a.abn.slice(0, 3).map((t) => {
      const dir = (t.d.z || 0) >= 0 ? '높게' : '낮게';
      const q = t.q.abnormal ? `, 90일 동안 ${t.q.r2Label} (R² ${t.q.r2.toFixed(2)}${t.q.alarmDays ? ` · 경보 ${t.q.alarmDays}일` : ''})` : '';
      return `<li><b>${esc(t.p.item)}</b> (${esc(t.p.part)}) 이 기준보다 ${dir} 나옵니다 — 지금 ${zTxt(t.d.z)}${t.d.beyondDesign ? ', 설계범위 초과' : ''}${q}.</li>`;
    });
    const top = a.modes[0];
    return `<ul class="ai-ul">${lines.join('')}</ul>${top && top.hint ? `<p class="ai-hint">${icon('sparkles', 14)} ${esc(top.hint)}.</p>` : ''}`;
  }

  function statusBlock(a) {
    const rows = a.abn.slice(0, 6).map((t) => {
      const z = t.d.z || 0;
      const w = Math.min(100, (Math.abs(z) / 6) * 100);
      return `<tr>
        <td>${statusIcon(t.level, 15)}</td>
        <td><b>${esc(t.p.item)}</b> <span class="text-muted cell-sub">${esc(t.p.part)}</span><div><code class="cell-sub">${esc(t.p.tagId)}</code></div></td>
        <td class="num nowrap">${valTxt(t.p, t.p.value)}</td>
        <td><span class="ai-zbar ai-zbar--${t.d.status}"><i style="width:${w}%"></i></span><b class="nowrap dev dev--${t.d.status}">${zTxt(t.d.z)}</b></td>
        <td class="nowrap">${t.q.abnormal ? `R² <b>${t.q.r2.toFixed(2)}</b><div class="cell-sub text-muted">경보 ${t.q.alarmDays} / 90일</div>` : '<span class="text-muted">-</span>'}</td>
      </tr>`;
    }).join('');
    return `<div class="ai-kpis">
        <div class="ai-kpi"><span>기기 상태</span>${statusBadge(a.eq.status)}</div>
        <div class="ai-kpi"><span>운전</span>${opChip(a.eq.opState)}</div>
        <div class="ai-kpi"><span>상시 이상</span><b>${a.daily.length}<small> / ${a.tags.length}</small></b></div>
        <div class="ai-kpi"><span>분기 이상</span><b>${a.quarterly.length}<small> / ${a.tags.length}</small></b></div>
        <div class="ai-kpi"><span>예측 이상 <small>참고</small></span><b>${a.predict.length}<small> / ${a.tags.length}</small></b></div>
        <div class="ai-kpi"><span>처리 중 이력</span><b>${a.openCases.length}<small> 건</small></b></div>
      </div>
      ${rows ? `<div class="table-wrap"><table class="table ai-table"><thead><tr><th></th><th>측정 항목 / PI Tag</th><th class="num">현재값</th><th>상시 이탈</th><th>분기 추세</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
      ${predictEvidence(a)}
      <div class="ai-opinion" data-stream="opinion"></div>`;
  }

  /** 예측감시 근거 카드 (운전조건 영향을 뺀 잔차) — 검증 기간 참고 */
  function predictEvidence(a) {
    const sea = a.predictEnv && a.predictEnv.inputs.find((i) => i.key === 'sea');
    const envTxt = sea ? `해수온도 ${MP.core.utils.fmt(sea.value, 1)}°C 등 현재 운전조건 기준` : '현재 운전조건 기준';
    const href = (r) => `#/status/${encodeURIComponent(a.eq.id)}?tab=predict&ptag=${encodeURIComponent(r.key)}`;
    const body = a.predict.length
      ? `<ul class="ai-ul">${a.predict.slice(0, 3).map((r) => {
        const d = r.value - r.mu;
        return `<li><a href="${href(r)}"><b>${esc(r.item)}</b></a> (${esc(r.part)}): 예측 ${MP.core.utils.fmt(r.mu, r.digits + 1)} ${esc(r.unit)} → 운전조건 영향을 빼도 <b class="dev dev--${r.level}">${d >= 0 ? '+' : '−'}${MP.core.utils.fmt(Math.abs(d), r.digits + 1)} ${esc(r.unit)}</b> (${zTxt(r.z)}) 남음</li>`;
      }).join('')}</ul><p class="cell-sub text-muted">운전조건보다 기기 자체 변화 가능성이 높다는 근거입니다.</p>`
      : `<p class="cell-sub">모든 태그가 운전조건 예측 범위 안 → 지금 값의 변화는 운전조건으로 설명됩니다.</p>`;
    return `<div class="ai-evidence"><div class="ai-evidence__ttl">${icon('tab-predict', 14)} 근거 · 예측감시 <span class="pill pill--ref">검증 기간 참고</span> <span class="text-muted cell-sub">${envTxt}</span></div>${body}</div>`;
  }

  function causeBlock(a) {
    if (!a.modes.length) return '<p class="text-muted">이상 계측이 없어 추정 원인을 내지 않았습니다.</p>';
    return `<ol class="ai-causes">${a.modes.map((m, i) => `<li class="ai-cause ${i === 0 ? 'is-top' : ''}">
        <span class="ai-cause__rank">${i + 1}</span>
        <div class="ai-cause__body">
          <div class="ai-cause__head"><b>${esc(m.label)}</b> <code class="cell-sub">${esc(m.code)}</code> <span class="ai-tag">${esc(m.component)}</span>
            ${m.cases.length ? `<span class="ai-tag ai-tag--case">${icon('book', 12)} 사례 ${m.cases.length}</span>` : ''}</div>
          <div class="ai-cause__bar"><i style="--w:${m.pct}%"></i></div>
          <div class="ai-cause__why text-muted">${m.hit.length ? `근거: ${m.hit.map((t) => `${esc(t.p.item)}(${esc(t.p.part)}) ${statusLabel(t.level)}`).join(' · ')}` : '근거: 관련 계측 1개만 이탈'}</div>
        </div>
        <b class="ai-cause__pct">${m.pct}<small>%</small></b>
      </li>`).join('')}</ol>
      <p class="cell-sub text-muted">% = 후보 사이의 상대 점수 (데모 규칙: 관련 계측 이상 + 증상 조합 + 유사 사례 빈도). 확률이 아닙니다.</p>`;
  }

  /** 고장 계층 온톨로지: 기기 → 부품 → 고장모드 → 증상(계측) → 조치 */
  function ontologySvg(a) {
    const ms = a.modes;
    if (!ms.length) return '<p class="text-muted">이상 계측이 없어 그래프를 만들지 않았습니다.</p>';
    const short = (s, n = 12) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
    const comps = [...new Set(ms.map((m) => m.component))];
    const syms = [...new Map(ms.flatMap((m) => m.hit).map((t) => [t.p.key, t])).values()];
    const acts = ms.map((m) => {
      const A = K().ACTIONS[m.code] || {};
      return { code: m.code, text: (A.plan && A.plan[0]) || (A.short && A.short[0]) || (A.now && A.now[0]) || '점검' };
    });
    const cols = [
      [{ id: 'eq', label: short(a.ko, 13), full: `${a.ko} ${a.eq.id}`, kind: 'eq' }],
      comps.map((c) => ({ id: `c:${c}`, label: c, full: `부품: ${c}`, kind: 'comp' })),
      ms.map((m) => ({ id: `m:${m.code}`, label: short(m.label), full: `고장모드 ${m.code} ${m.label}`, kind: 'mode', badge: m.cases.length })),
      syms.map((t) => ({ id: `s:${t.p.key}`, label: short(`${t.p.item} ${(t.d.z || 0) >= 0 ? '↑' : '↓'}`), full: `${t.p.item} (${t.p.part}) ${zTxt(t.d.z)}`, kind: `sym sym-${t.level}` })),
      acts.map((x) => ({ id: `a:${x.code}`, label: short(x.text), full: `조치: ${x.text}`, kind: 'act' })),
    ];
    const NW = 158, NH = 38, GAP = 18, CX = [10, 214, 418, 622, 826];
    const H = Math.max(...cols.map((c) => c.length)) * (NH + GAP) + 50;
    const pos = {};
    cols.forEach((col, ci) => {
      const top = (H + 30 - col.length * (NH + GAP) + GAP) / 2;
      col.forEach((n, ri) => { pos[n.id] = { x: CX[ci], y: top + ri * (NH + GAP), ci }; });
    });
    const topCode = ms[0].code;
    const edges = [];
    ms.forEach((m) => {
      const on = m.code === topCode;
      edges.push(['eq', `c:${m.component}`, on], [`c:${m.component}`, `m:${m.code}`, on]);
      m.hit.forEach((t) => edges.push([`m:${m.code}`, `s:${t.p.key}`, on]));
      edges.push([`m:${m.code}`, `a:${m.code}`, on]);
    });
    const seen = new Set();
    const edgeSvg = edges.filter(([f, t, on]) => { const k = `${f}>${t}`; if (seen.has(k) && !on) return false; seen.add(k); return true; })
      .sort((x, y) => x[2] - y[2]).map(([f, t, on]) => {
        const A = pos[f], B = pos[t];
        const x1 = A.x + NW, y1 = A.y + NH / 2, x2 = B.x, y2 = B.y + NH / 2, mx = (x1 + x2) / 2;
        // 조치 칸은 고장모드에서 바로 이어지므로 증상 칸을 건너 아래로 돌아감
        const d = B.ci - A.ci === 2 ? `M${x1},${y1} C${x1 + 60},${y1} ${x2 - 60},${y2} ${x2},${y2}` : `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
        return `<path class="ao-edge ${on ? 'is-on' : ''} ${B.ci - A.ci === 2 ? 'is-skip' : ''}" style="--d:${A.ci * 0.35}s" d="${d}" pathLength="1"/>`;
      }).join('');
    const onIds = new Set(['eq', `c:${ms[0].component}`, `m:${topCode}`, `a:${topCode}`, ...ms[0].hit.map((t) => `s:${t.p.key}`)]);
    const nodeSvg = cols.flat().map((n) => {
      const p = pos[n.id];
      return `<g class="ao-node ao-node--${n.kind.split(' ')[0]} ${n.kind.includes('sym-') ? `ao-node--${n.kind.split(' ')[1]}` : ''} ${onIds.has(n.id) ? 'is-on' : ''}" style="--d:${p.ci * 0.35}s" transform="translate(${p.x},${p.y})">
        <title>${esc(n.full)}</title>
        <rect width="${NW}" height="${NH}" rx="11"/>
        <text x="${NW / 2}" y="${NH / 2 + 4.5}" text-anchor="middle">${esc(n.label)}</text>
        ${n.badge ? `<g class="ao-badge" transform="translate(${NW - 8},-6)"><circle r="10"/><text y="4" text-anchor="middle">${n.badge}</text></g>` : ''}
      </g>`;
    }).join('');
    const heads = ['기기', '부품 (고장 위치)', '고장모드', '증상 (이상 계측)', '조치'].map((h, i) => `<text class="ao-head" x="${CX[i] + NW / 2}" y="16" text-anchor="middle">${h}</text>`).join('');
    return `<div class="ao-wrap"><svg class="ao" viewBox="0 0 ${CX[4] + NW + 10} ${H + 30}" role="img" aria-label="고장 계층 온톨로지 그래프: ${esc(a.ko)}">
      <defs><linearGradient id="ao-g" x1="0" x2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#d946ef"/></linearGradient></defs>
      ${heads}${edgeSvg}${nodeSvg}</svg></div>
      <div class="ao-legend cell-sub text-muted"><span><i class="ao-lg ao-lg--on"></i>가장 가능성 높은 경로 (${esc(ms[0].label)})</span><span><i class="ao-lg"></i>다른 후보</span><span><i class="ao-lg ao-lg--badge"></i>유사 사례 수</span></div>`;
  }

  function actionBlock(a) {
    const top = a.modes[0];
    if (!top) {
      return `<p>현재는 조치가 필요하지 않습니다. 정기 점검 주기대로 관리하고, 상시감시 경보가 나면 이력 건이 자동으로 만들어집니다.</p>`;
    }
    const A = K().ACTIONS[top.code] || { now: ['현장 점검'], short: [], plan: [] };
    const second = a.modes[1] && K().ACTIONS[a.modes[1].code];
    const now = [...A.now, ...(second && second.now ? [`(함께 확인 · ${a.modes[1].label}) ${second.now[0]}`] : [])];
    const col = (cls, ic, title, sub, items) => `<div class="ai-step ai-step--${cls}"><div class="ai-step__h">${icon(ic, 16)}<b>${title}</b><span>${sub}</span></div>
      <ul>${(items.length ? items : ['-']).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    return `<div class="ai-steps">
        ${col('now', 'eye', '즉시', '오늘', now)}
        ${col('short', 'wrench', '단기', '1~2주', A.short || [])}
        ${col('plan', 'calendar', '계획정비', '다음 정비 기간', A.plan || [])}
      </div>
      ${a.eq.status === 'alarm' ? `<p class="ai-warn">${statusIcon('alarm', 15)} 조치 단계입니다. 추세가 계속 나빠지면 운전부서와 협의해 예비 기기로 전환을 검토하세요.</p>` : ''}`;
  }

  function similarBlock(a) {
    const card = (x) => {
      const s = ui().summaryOf(x);
      return `<button class="ai-sim" data-sim="${esc(x.id)}" title="눌러서 전체 내용 보기">
        <span class="ai-sim__top"><span class="ai-tag ${x.fleet ? 'ai-tag--fleet' : 'ai-tag--own'}">${esc(x.plantName)}</span>
          <span class="ai-tag">${x.match === 1 ? '동일 모델·계통' : x.match === 2 ? '동일 모델' : '동일 설비유형·계측'}</span>${statusBadge(x.level)}</span>
        <b class="ai-sim__ttl">${esc(x.tagItem)} — ${esc(ui().modeLabel(x.mode).replace(/^\w+ /, ''))}</b>
        <span class="ai-sim__eq text-muted">${esc(x.equipmentName)} · ${ui().day(x.firstAt)} ~ ${ui().day(x.closedAt)}</span>
        <dl><dt>증상</dt><dd>${esc(s.symptom)}</dd><dt>조치</dt><dd>${esc(s.action)}</dd><dt>효과</dt><dd>${esc(s.effect)}</dd></dl>
      </button>`;
    };
    const hist = a.history.slice(0, 4).map((h) => `<li><span class="nowrap"><b>${esc(h.date)}</b></span> <span class="ai-tag">${esc(h.type)}</span> ${esc(h.mode !== '-' ? h.mode : '')} ${esc(h.mode !== '-' ? '→ ' : '')}${esc(h.action)} <code class="cell-sub">${esc(h.woNo)}</code></li>`).join('');
    return `${a.similar.length ? `<div class="ai-sims">${a.similar.map(card).join('')}</div>` : '<p class="text-muted">비슷한 사례를 찾지 못했습니다.</p>'}
      <div class="ai-hist"><div class="ai-hist__h">${icon('tab-cases', 15)} 이 기기의 고장·정비 이력 (통지 데이터)</div>
        ${hist ? `<ul>${hist}</ul>` : '<p class="text-muted">기록 없음</p>'}</div>`;
  }

  const SECTIONS = [
    { key: 'status', no: 1, icon: 'monitor', title: '현재 상태 분석', html: statusBlock },
    { key: 'cause', no: 2, icon: 'sparkles', title: '추정 원인', html: causeBlock },
    { key: 'graph', no: 3, icon: 'graph', title: '고장 계층 온톨로지', html: ontologySvg },
    { key: 'action', no: 4, icon: 'wrench', title: '조치 방안', html: actionBlock },
    { key: 'similar', no: 5, icon: 'book', title: '과거 유사 고장 사례·조치 이력', html: similarBlock },
  ];

  /* ---------------- 화면 ---------------- */
  MP.core.router.register({
    id: 'ai',
    path: '/ai',
    title: 'AI검색',

    async render() {
      const api = MP.core.api;
      const [mine, user] = await Promise.all([api.getMyEquipment(), api.getCurrentUser()]);
      const bad = mine.filter((e) => e.status === 'alarm' || e.status === 'caution').slice(0, 4);
      const sugg = [
        ...bad.map((e) => `${e.plantId === '2235' ? '새울 2호기' : '새울 1호기'} ${K().koName(e)} (${e.id}) 고장 원인과 조치 방안 알려줘`),
        '새울 2호기 필수용수펌프 1A 토출압력이 떨어지는데 과거에 비슷한 사례 있어?',
      ].slice(0, 5);
      return `<div class="ai">
        <aside class="ai-side">
          <div class="ai-side__brand"><span class="ai-orb ai-orb--sm">${icon('sparkles', 16)}</span><b>AI검색</b><span class="ai-demo">DEMO</span></div>
          <button class="btn ai-side__new" data-action="new">${icon('refresh', 15)} 새 대화</button>
          <div class="ai-side__h">추천 질문</div>
          <div class="ai-side__list">${sugg.map((q) => `<button class="ai-q" data-q="${esc(q)}">${icon('search', 13)}<span>${esc(q)}</span></button>`).join('')}</div>
          <div class="ai-side__note">${icon('bot', 15)}<span>실제 AI(LLM)는 아직 연결되어 있지 않습니다. 질문에서 기기를 찾아 <b>가상 데이터</b>로 답변을 조립해 보여주는 화면 시안입니다.</span></div>
        </aside>
        <section class="ai-main">
          <div class="ai-bar">
            <span class="ai-bar__ttl">${icon('bot', 18)} 설비 고장 상담 <span class="text-muted cell-sub">· ${esc(user.name)} 님의 내 기기 ${mine.length}대 기준</span></span>
            <span class="ai-bar__play" data-role="play" hidden>
              <span class="ai-live"><i></i>자동 재생</span>
              <button class="btn btn--sm" data-action="pause">${icon('pause', 14)}<span>일시정지</span></button>
              <button class="btn btn--sm" data-action="skip">바로 보기</button>
            </span>
            <button class="btn btn--sm" data-action="replay" hidden>${icon('play', 14)} 다시 재생</button>
          </div>
          <div class="ai-thread" data-role="thread" aria-live="polite">
            <div class="ai-welcome" data-role="welcome">
              <span class="ai-orb">${icon('sparkles', 34)}</span>
              <h2>무엇이 궁금하신가요?</h2>
              <p class="text-muted">기기 이름이나 기능위치와 함께 증상을 물어보세요. 현재 상태 분석 → 추정 원인 → 고장 계층 그래프 → 조치 방안 → 유사 사례 순서로 답합니다.</p>
            </div>
          </div>
          <form class="ai-compose" data-role="compose">
            <textarea name="q" rows="1" placeholder="예: 기기냉각수펌프 1B 진동이 오르는데 원인이 뭐야?  (Enter 보내기 · Shift+Enter 줄바꿈)" aria-label="질문 입력"></textarea>
            <button class="ai-send" type="submit" aria-label="보내기">${icon('send', 18)}</button>
          </form>
        </section>
      </div>`;
    },

    mount(root, ctx) {
      const api = MP.core.api;
      const thread = root.querySelector('[data-role="thread"]');
      const form = root.querySelector('[data-role="compose"]');
      const ta = form.querySelector('textarea');
      const playBar = root.querySelector('[data-role="play"]');
      const replayBtn = root.querySelector('[data-action="replay"]');
      const pauseBtn = root.querySelector('[data-action="pause"]');
      const player = Player();
      let lastQ = null;
      let alive = true;
      let stick = true;
      thread.addEventListener('scroll', () => { stick = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80; });
      const toBottom = () => { if (stick) thread.scrollTop = thread.scrollHeight; };
      player.onTick = toBottom;

      const setPlaying = (on) => {
        playBar.hidden = !on;
        replayBtn.hidden = on || !lastQ;
        if (!on) { player.paused = false; player.fast = false; }
        pauseBtn.innerHTML = `${icon(player.paused ? 'play' : 'pause', 14)}<span>${player.paused ? '계속' : '일시정지'}</span>`;
      };
      pauseBtn.onclick = () => { player.paused = !player.paused; setPlaying(true); };
      root.querySelector('[data-action="skip"]').onclick = () => { player.fast = true; player.paused = false; setPlaying(true); };
      replayBtn.onclick = () => { if (lastQ) ask(lastQ, true); };
      root.querySelector('[data-action="new"]').onclick = () => {
        player.gen++;
        thread.querySelectorAll('.ai-msg').forEach((m) => m.remove());
        root.querySelector('[data-role="welcome"]').hidden = false;
        lastQ = null;
        setPlaying(false);
        ta.focus();
      };

      const add = (html, cls) => {
        const el = document.createElement('div');
        el.className = `ai-msg ${cls}`;
        el.innerHTML = html;
        thread.appendChild(el);
        toBottom();
        return el;
      };

      async function ask(q, replay = false) {
        const gen = ++player.gen;
        lastQ = q;
        player.fast = false;
        player.paused = false;
        root.querySelector('[data-role="welcome"]').hidden = true;
        if (replay) thread.querySelectorAll('.ai-msg').forEach((m) => m.remove());
        stick = true;
        setPlaying(true);
        const user = await api.getCurrentUser();
        add(`<div class="ai-bubble">${esc(q)}</div><span class="ai-ava ai-ava--me" aria-hidden="true">${esc((user.name || '?').slice(0, 1))}</span>`, 'ai-msg--me');
        const bot = add(`<span class="ai-ava ai-ava--bot" aria-hidden="true">${icon('sparkles', 16)}</span><div class="ai-answer"><ul class="ai-tools"></ul></div>`, 'ai-msg--bot');
        const body = bot.querySelector('.ai-answer');
        const tools = body.querySelector('.ai-tools');
        try {
          const [all, mineIds] = await Promise.all([api.getEquipmentList(), api.getMyEquipmentIds()]);
          const eq = findEquipment(q, all, mineIds);
          // 도구 호출 단계 표시
          const steps = eq ? K().STEPS : K().STEPS.slice(0, 1);
          for (const s of steps) {
            const li = document.createElement('li');
            li.innerHTML = `<span class="ai-spin"></span>${esc(s.label)}${s.key === 'find' && eq ? ` <b>→ ${esc(K().koName(eq))} ${esc(eq.id)}</b>` : ''}`;
            tools.appendChild(li);
            toBottom();
            await player.wait(s.key === 'find' ? 600 : 420, gen);
            li.classList.add('is-done');
            li.querySelector('.ai-spin').outerHTML = icon('st-normal', 14);
          }
          tools.classList.add('is-done');
          if (!eq) {
            const bad = (await api.getMyEquipment()).filter((e) => e.status !== 'normal').slice(0, 6);
            const p = document.createElement('p');
            body.appendChild(p);
            await player.stream(p, '어느 기기에 대한 질문인지 찾지 못했습니다. 기능위치(예: 2135-431-M-PP02)나 기기 이름(예: 기기냉각수펌프 1B)을 함께 적어 주세요. 지금 이상이 있는 내 기기는 아래와 같습니다.', '어느 기기에 대한 질문인지 찾지 못했습니다. 기능위치(예: <code>2135-431-M-PP02</code>)나 기기 이름(예: 기기냉각수펌프 1B)을 함께 적어 주세요. 지금 이상이 있는 내 기기는 아래와 같습니다.', gen);
            const chips = document.createElement('div');
            chips.className = 'ai-follow';
            chips.innerHTML = bad.map((e) => `<button class="ai-chip" data-q="${esc(`${K().koName(e)} (${e.id}) 상태와 조치 방안 알려줘`)}">${statusIcon(e.status, 13)} ${esc(K().koName(e))} <code class="cell-sub">${esc(e.id)}</code></button>`).join('');
            body.appendChild(chips);
            toBottom();
            setPlaying(false);
            return;
          }
          const a = await analyze(eq, q);
          await player.wait(250, gen);
          const lead = document.createElement('p');
          lead.className = 'ai-lead';
          body.appendChild(lead);
          const sum = summaryHtml(a);
          await player.stream(lead, strip(sum), sum, gen);
          for (const s of SECTIONS) {
            await player.wait(350, gen);
            const sec = document.createElement('section');
            sec.className = `ai-block ai-block--${s.key}`;
            sec.innerHTML = `<h3 class="ai-block__h"><span class="ai-block__no">${s.no}</span>${icon(s.icon, 16)}${esc(s.title)}</h3><div class="ai-block__b">${s.html(a)}</div>`;
            body.appendChild(sec);
            toBottom();
            const op = sec.querySelector('[data-stream="opinion"]');
            if (op) { await player.wait(300, gen); const h = opinionHtml(a); await player.stream(op, strip(h), h, gen); }
            if (s.key === 'graph') await player.wait(1400, gen);
            toBottom();
          }
          await player.wait(300, gen);
          const fol = document.createElement('div');
          fol.className = 'ai-follow';
          const caseQ = a.openCases[0];
          fol.innerHTML = `<a class="ai-chip ai-chip--go" href="#/status/${encodeURIComponent(eq.id)}">${icon('monitor', 14)} 상태감시 열기</a>
            ${caseQ ? `<a class="ai-chip ai-chip--go" href="#/cases/${encodeURIComponent(caseQ.id)}">${icon('cases', 14)} 처리 중 이력 건 (${a.openCases.length})</a>` : ''}
            <a class="ai-chip ai-chip--go" href="#/alarms?kw=${encodeURIComponent(eq.id)}">${icon('alarms', 14)} 이 기기 경보기록</a>
            ${a.modes[1] ? `<button class="ai-chip" data-q="${esc(`${a.ko} (${eq.id}) 가 ${a.modes[1].label} 이라면 어떻게 확인해?`)}">${icon('sparkles', 13)} ${esc(a.modes[1].label)} 이면?</button>` : ''}`;
          body.appendChild(fol);
          toBottom();
        } catch (e) {
          if (e.message !== 'cancel') { console.error(e); add('<div class="ai-bubble ai-bubble--err">답변을 만들지 못했습니다.</div>', 'ai-msg--bot'); }
          return;
        }
        if (gen === player.gen) setPlaying(false);
      }

      // 클릭: 추천 질문·후속 질문 칩, 유사 사례 카드
      root.addEventListener('click', async (e) => {
        const qb = e.target.closest('[data-q]');
        if (qb) { e.preventDefault(); ask(qb.dataset.q); return; }
        const sim = e.target.closest('[data-sim]');
        if (sim) {
          const id = sim.dataset.sim;
          const x = MP.mock.fleetCases.find((c) => c.id === id) || await api.getCase(id);
          if (!x) return;
          const plants = await api.getPlants();
          const eqx = MP.mock.equipment.find((q) => q.id === x.equipmentId);
          const full = x.fleet ? x : { ...x, plantName: (plants.find((p) => p.id === x.plantId) || {}).name, equipmentName: eqx.name, classCode: eqx.classCode, systemCode: eqx.systemCode, system: eqx.system, model: MP.mock.modelOf(eqx) };
          ui().openModal({
            title: `${full.id}`,
            subtitle: `${full.equipmentName} — ${full.tagItem} · ${x.fleet ? '타 발전소 이력 (읽기 전용)' : '우리 발전소 종결 건'}`,
            body: ui().fullView(full) + (x.fleet ? '' : `<p><a class="btn" href="#/cases/${encodeURIComponent(x.id)}" data-close>이 건 열기 →</a></p>`),
          });
        }
      });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = ta.value.trim();
        if (!q) return;
        ta.value = '';
        ta.style.height = '';
        ask(q);
      });
      ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      ta.addEventListener('input', () => { ta.style.height = ''; ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; });

      // 자동 재생: 예시 질문을 입력창에 타이핑 → 보내기
      (async () => {
        if (ctx.query.q) { ask(ctx.query.q); return; }
        if (ctx.query.noplay) return;
        const gen = player.gen;
        const text = K().autoplay.text;
        try {
          setPlaying(true);
          await player.wait(500, gen);
          ta.classList.add('is-auto');
          for (let i = 1; i <= text.length && !player.fast; i += 2) { ta.value = text.slice(0, i); await player.wait(28, gen); }
          ta.value = text;
          await player.wait(400, gen);
          ta.classList.remove('is-auto');
          if (alive && gen === player.gen) form.requestSubmit();
        } catch (_) { /* 다른 질문으로 바뀜 */ }
      })();

      return () => { alive = false; player.gen++; };
    },
  });
})(window.MyPlant);
