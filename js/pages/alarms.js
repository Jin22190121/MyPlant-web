/* =========================================================
   alarms.js — 경보기록 (#/alarms, 상단 메뉴 '경보기록')
   ---------------------------------------------------------
   * 내가 관리하는 모든 기기(내 기기)의 경보 발생 기록을 기간으로 조회
   * 기본 기간 = 최근 1주일 (config.alarmLog.defaultDays). 빠른 선택: 오늘 · 1주일 · 1개월 · 3개월, 또는 날짜 직접 입력
   * 경보 1건 = 계측 태그가 상시감시 경보범위(μ±2σ) 밖에 3시간 이상 머문 구간. 12시간 안에 다시 벗어나면 같은 건 (계산: judge.tagEvents)
       등급 = 그 사이 가장 높은 단계 (3σ·설계범위 초과가 있으면 조치) · 지금도 밖이면 '진행 중'
   * 위: 요약 숫자 + 날짜별 발생 막대 · 아래: 표 (행 클릭 = 그 기기의 상시감시)
   * 감시 방식 (2026-12-19): 상시감시 경보 + 예측감시 경보(잔차 2σ 초과 3시간 이상, 검증 기간 '참고'). ?src=daily|predict 로 거름
   * 분기감시 (2026-12-21): 매일 00:30 분기감시 판정이 오른 날 = 1건 (근거: R² 추세·경보 일수), 내려간 날 = 해제. ?src=quarterly
   * CSV 내려받기: 지금 걸러진 표 그대로
   주소 예: #/alarms?from=2026-12-11&to=2026-12-17&level=alarm&state=ongoing
   ========================================================= */
(function (MP) {
  const { dataTable, statusBadge, caseUi: ui, opChip, icon } = MP.components;
  const { esc, fmtDate, classLabel } = MP.core.utils;
  const D = 86400000;

  const ymd = (t) => fmtDate(t).slice(0, 10);
  const day0 = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const link = (q) => `#/alarms?${new URLSearchParams(Object.fromEntries(Object.entries(q).filter(([, v]) => v)))}`;
  const SRC = {
    daily: '<span class="src-chip src-chip--daily">상시</span>',
    quarterly: '<span class="src-chip src-chip--quarterly" title="분기감시: 매일 00:30, 최근 90일 추세(R²)·경보 일수로 판정">분기</span>',
    predict: '<span class="src-chip src-chip--predict" title="예측감시: 운전조건별 예측 대비 잔차 (검증 기간 참고)">예측</span>',
  };
  /** 분기감시 근거: R² 추세 · 경보 일수 */
  const qReason = (e) => {
    const parts = [];
    if (e.r2 >= MP.config.quarterly.r2Threshold) parts.push(`R² ${e.r2.toFixed(2)} 추세`);
    if (e.alarmDays > e.limitDays) parts.push(`경보 ${e.alarmDays}일/90일`);
    return `<b class="dev dev--${e.level} nowrap">${esc(parts.join(' · ') || '분기 판정')}</b>`;
  };
  const durText = (ms) => {
    const h = Math.round(ms / 3600000);
    return h >= 48 ? `${Math.round(h / 24)}일` : `${h}시간`;
  };

  /** 조회 기간 (주소 → [from, to] ms). to 가 오늘이면 지금 시각까지 */
  function period(q) {
    const now = MP.mock.NOW || Date.now();
    const { defaultDays, maxDays } = MP.config.alarmLog;
    let to = q.to ? Date.parse(`${q.to}T23:59:59`) : now;
    if (!(to > 0) || to > now) to = now;
    let from = q.from ? Date.parse(`${q.from}T00:00:00`) : day0(now) - (defaultDays - 1) * D;
    if (!(from > 0) || from > to) from = day0(to) - (defaultDays - 1) * D;
    if (to - from > maxDays * D) from = day0(to) - (maxDays - 1) * D;
    return [from, to];
  }

  /** 날짜별 발생 막대 (조치·주의 쌓기) */
  function dayBars(events, from, to) {
    const days = [];
    for (let t = day0(from); t <= to; t += D) days.push(t);
    const cnt = days.map((t) => ({
      t,
      alarm: events.filter((e) => e.level === 'alarm' && e.time >= t && e.time < t + D).length,
      caution: events.filter((e) => e.level === 'caution' && e.time >= t && e.time < t + D).length,
    }));
    const max = Math.max(1, ...cnt.map((c) => c.alarm + c.caution));
    const W = 100 / days.length;
    const every = Math.ceil(days.length / 14);
    return `<div class="al-bars" role="img" aria-label="날짜별 경보 발생 건수">
      ${cnt.map((c, i) => `<div class="al-bars__col" style="width:${W}%" title="${ymd(c.t)} · 조치 ${c.alarm} · 주의 ${c.caution}">
        <div class="al-bars__stack" style="height:${((c.alarm + c.caution) / max) * 100}%">
          ${c.alarm ? `<i class="al-bars__a" style="flex:${c.alarm}"></i>` : ''}${c.caution ? `<i class="al-bars__c" style="flex:${c.caution}"></i>` : ''}
        </div>
        <span class="al-bars__lbl">${i % every === 0 ? ymd(c.t).slice(5).replace('-', '/') : ''}</span>
      </div>`).join('')}
    </div>`;
  }

  MP.core.router.register({
    id: 'alarms',
    path: '/alarms',
    title: '경보기록',

    async render(ctx) {
      const api = MP.core.api;
      const q = ctx.query;
      const [from, to] = period(q);
      const mine = await api.getMyEquipment();
      if (!mine.length) {
        return `<div class="card empty-state"><h2>내 기기가 없습니다</h2><p class="text-muted">내 기기를 먼저 설정하면 그 기기들의 경보 기록을 볼 수 있습니다.</p>
          <a class="btn btn--primary" href="#/my-equipment">내 기기 설정</a></div>`;
      }
      const eqMap = Object.fromEntries(mine.map((e) => [e.id, e]));
      const ids = mine.map((e) => e.id);
      const [daily, qtr, pred, openCases] = await Promise.all([api.getAlarmLog(ids, from, to), api.getQuarterlyLog(ids, from, to), api.getPredictLog(ids, from, to), api.getCases({ open: true })]);
      const all = [...daily.map((e) => ({ ...e, source: 'daily' })), ...qtr, ...pred].sort((a, b) => b.time - a.time);
      const caseOf = Object.fromEntries(openCases.map((c) => [`${c.equipmentId}|${c.tagKey}`, c]));
      const kw = (q.kw || '').trim().toLowerCase();
      const rows = all.filter((e) =>
        (!q.level || e.level === q.level) &&
        (!q.src || e.source === q.src) &&
        (!q.state || (q.state === 'ongoing' ? e.ongoing : !e.ongoing)) &&
        (!q.cls || eqMap[e.equipmentId].classCode === q.cls) &&
        (!kw || `${e.equipmentId} ${eqMap[e.equipmentId].name} ${e.item} ${e.tagId}`.toLowerCase().includes(kw)));
      const now = MP.mock.NOW || Date.now();
      const nDays = Math.round((day0(to) - day0(from)) / D) + 1;
      const quick = [['오늘', 1], ['1주일', 7], ['1개월', 30], ['3개월', 90]];
      const isQuick = (n) => nDays === n && ymd(to) === ymd(now);
      const sum = (f) => all.filter(f).length;
      const stat = (label, n, cls, q2) => `<a class="al-stat ${cls}" href="${link({ ...q, ...q2 })}"><span>${label}</span><b>${n}</b></a>`;

      return `
        <div class="section-head">
          <h1>경보기록</h1>
          <span class="text-muted cell-sub">내 기기 ${mine.length}대 · 상시감시 경보범위(μ±${MP.config.tagAlarm.sigma}σ) 밖 또는 예측감시 잔차 ${MP.config.predict.cautionSigma}σ 초과가 ${MP.config.tagAlarm.onDelayHours}시간 이상 = 1건 · 분기감시는 매일 00:30 판정이 오른 날 = 1건 · 예측감시는 검증 기간 참고</span>
        </div>

        <div class="card al-filter">
          <div class="al-filter__row">
            <span class="al-filter__lbl">${icon('calendar', 16)} 조회 기간</span>
            <div class="seg-tabs seg-tabs--sm">${quick.map(([l, n]) => `<a class="seg-tab ${isQuick(n) ? 'is-active' : ''}" href="${link({ ...q, from: ymd(day0(now) - (n - 1) * D), to: ymd(now) })}">${l}</a>`).join('')}</div>
            <form class="al-range" data-role="range">
              <input class="input" type="date" name="from" value="${ymd(from)}" max="${ymd(now)}" aria-label="시작일">
              <span class="text-muted">~</span>
              <input class="input" type="date" name="to" value="${ymd(to)}" max="${ymd(now)}" aria-label="종료일">
              <button class="btn btn--primary" type="submit">${icon('search', 15)} 조회</button>
            </form>
            <span class="text-muted cell-sub">${nDays}일 · 최대 ${MP.config.alarmLog.maxDays}일</span>
          </div>
          <div class="al-filter__row">
            <select class="select" data-filter="level" aria-label="등급"><option value="">등급 전체</option>
              <option value="alarm" ${q.level === 'alarm' ? 'selected' : ''}>조치</option><option value="caution" ${q.level === 'caution' ? 'selected' : ''}>주의</option></select>
            <select class="select" data-filter="src" aria-label="감시 방식"><option value="">감시 방식 전체</option>
              <option value="daily" ${q.src === 'daily' ? 'selected' : ''}>상시감시</option><option value="quarterly" ${q.src === 'quarterly' ? 'selected' : ''}>분기감시</option><option value="predict" ${q.src === 'predict' ? 'selected' : ''}>예측감시 (참고)</option></select>
            <select class="select" data-filter="state" aria-label="상태"><option value="">진행·해제 모두</option>
              <option value="ongoing" ${q.state === 'ongoing' ? 'selected' : ''}>진행 중</option><option value="cleared" ${q.state === 'cleared' ? 'selected' : ''}>해제</option></select>
            <select class="select" data-filter="cls" aria-label="설비유형"><option value="">설비유형 전체</option>
              ${[...new Set(mine.map((e) => e.classCode))].map((c) => `<option value="${esc(c)}" ${q.cls === c ? 'selected' : ''}>${esc(classLabel(c))}</option>`).join('')}</select>
            <input class="input" data-filter="kw" placeholder="기기·측정 항목·PI Tag 검색" value="${esc(q.kw || '')}">
            <span style="margin-left:auto"></span>
            <button class="btn" data-action="csv">${icon('download', 15)} CSV</button>
          </div>
        </div>

        <div class="al-top">
          <div class="al-stats">
            ${stat('전체', all.length, 'al-stat--all', { level: '', state: '' })}
            ${stat('조치', sum((e) => e.level === 'alarm'), 'al-stat--alarm', { level: 'alarm', state: '' })}
            ${stat('주의', sum((e) => e.level === 'caution'), 'al-stat--caution', { level: 'caution', state: '' })}
            ${stat('진행 중', sum((e) => e.ongoing), 'al-stat--live', { state: 'ongoing', level: '' })}
            ${stat('예측 (참고)', sum((e) => e.source === 'predict'), 'al-stat--pred', { src: 'predict', level: '', state: '' })}
            ${stat('경보 난 기기', new Set(all.map((e) => e.equipmentId)).size, 'al-stat--eq', {})}
          </div>
          <div class="card al-chart"><div class="card__title"><span>날짜별 발생</span>
            <span class="al-legend"><i class="al-bars__a"></i>조치 <i class="al-bars__c"></i>주의</span></div>${dayBars(all, from, to)}</div>
        </div>

        <div class="card">
          <div class="card__title"><span>경보 ${rows.length}건 <span class="text-muted cell-sub">최신 발생순 · 행 클릭 = 그 기기의 해당 감시 탭</span></span></div>
          ${dataTable({
            columns: [
              { key: 'time', label: '발생', html: (e) => `<b class="nowrap">${ui.dt(e.time)}</b>${e.overDays ? '<div class="cell-sub text-muted">90일 이전부터</div>' : ''}` },
              { key: 'level', label: '등급', html: (e) => statusBadge(e.level) },
              { key: 'src', label: '감시 방식', html: (e) => SRC[e.source] || SRC.daily },
              { key: 'eq', label: '기기', html: (e) => { const q2 = eqMap[e.equipmentId]; return `<span class="nowrap">${esc(q2.name)}</span><div class="cell-sub text-muted nowrap">${esc(e.equipmentId)} ${opChip(q2.opState, true)}</div>`; } },
              { key: 'tag', label: '측정 항목 / PI Tag', html: (e) => `<span class="nowrap">${esc(e.item)} <span class="text-muted cell-sub">${esc(e.part)}</span></span><div><code class="cell-sub">${esc(e.tagId)}</code></div>` },
              { key: 'peak', label: '최대 이탈 · 근거', html: (e) => (e.source === 'quarterly' ? qReason(e) : `<b class="dev dev--${e.level} nowrap">${e.source === 'predict' ? '잔차 ' : ''}${e.peakZ >= 0 ? (e.source === 'predict' ? '+' : '상한 +') : (e.source === 'predict' ? '' : '하한 ')}${e.peakZ.toFixed(1)}σ</b>`) },
              { key: 'state', label: '상태', html: (e) => (e.ongoing ? '<span class="live-pill"><i></i>진행 중</span>' : `<span class="text-muted nowrap">${e.raised ? '조치로 상향' : '해제'} ${ui.dt(e.end)}</span>`) },
              { key: 'dur', label: '지속', html: (e) => `<span class="nowrap">${durText((e.end || now) - e.time)}</span>` },
              { key: 'case', label: '이력 건', html: (e) => ui.caseLink(caseOf[`${e.equipmentId}|${e.key}`]) },
            ],
            rows,
            rowLink: (e) => (e.source === 'predict' ? `#/status/${encodeURIComponent(e.equipmentId)}?tab=predict&ptag=${encodeURIComponent(e.key)}` : `#/status/${encodeURIComponent(e.equipmentId)}?tab=${e.source === 'quarterly' ? 'quarterly' : 'daily'}`),
            rowClass: (e) => (e.ongoing ? `row--${e.level}` : ''),
            empty: '이 기간에 경보가 없습니다',
          })}
        </div>`;
    },

    mount(root, ctx) {
      const go = (patch) => { location.hash = link({ ...ctx.query, ...patch }).slice(1); };
      root.querySelector('[data-role="range"]')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        go({ from: f.from.value, to: f.to.value });
      });
      root.querySelectorAll('select[data-filter]').forEach((el) => el.addEventListener('change', () => go({ [el.dataset.filter]: el.value })));
      root.querySelector('input[data-filter="kw"]')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') go({ kw: e.target.value }); });
      root.querySelector('[data-action="csv"]')?.addEventListener('click', () => {
        const rows = [...root.querySelectorAll('.card:last-child tbody tr')].filter((tr) => !tr.querySelector('.table__empty'));
        const head = [...root.querySelectorAll('.card:last-child thead th')].map((th) => th.textContent.trim());
        const cell = (td) => `"${td.innerText.replace(/\s+/g, ' ').trim().replace(/"/g, '""')}"`;
        const csv = '\ufeff' + [head.map((h) => `"${h}"`).join(','), ...rows.map((tr) => [...tr.children].map(cell).join(','))].join('\r\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        a.download = `경보기록_${ctx.query.from || ''}_${ctx.query.to || ''}.csv`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
      return MP.components.dataTable.bindRowLinks(root);
    },
  });
})(window.MyPlant);
