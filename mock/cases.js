/* =========================================================
   가상 데이터: 이력관리 (이력 건) — 화면 확인용
   ---------------------------------------------------------
   * 이력 건 = 주의·조치가 난 '기기 + 태그' 하나 (상시·분기가 같은 태그면 한 건으로 묶음)
   * 지금 주의·조치인 태그마다 자동 생성 (judge 판정 결과를 그대로 사용) → 처리 단계는 화면 확인용으로 골고루 배정
   * 종결된 과거 건(closedSeed)과 타 발전소 이력(fleet)은 직접 적은 예시
   * 화면에서 바꾼 내용은 브라우저(localStorage)에 저장. 이력관리 화면의 '예시 초기화'로 되돌림
   * 제작사·모델은 가상 (실제 기기 정보 확인 후 교체)
   ========================================================= */
(function (MP) {
  const D = 86400000;
  const NOW = MP.mock.NOW;
  const judge = MP.core.judge;
  const M = MP.mock.measurements;
  const kindOf = (classCode) => MP.config.equipmentClasses[classCode].kind;
  const iso = (t) => new Date(t).toISOString();
  const at = (daysAgo, hh = 9, mm = 0) => { const d = new Date(NOW - daysAgo * D); d.setHours(hh, mm, 0, 0); return d.getTime(); };

  /* ---- 기기 모델 (타 발전소 '동일 설비' 찾기 기준) — 설비유형-계통별. 가상 ---- */
  const MODELS = {
    'PPHC-421': 'A사 HSB-150 (다단 원심)', 'PPHC-431': 'A사 HSC-250 (양흡입 원심)', 'PPHC-461': 'B사 SWP-300',
    'PPVT-465': 'C사 VCW-900 (수직 사류)', 'MTMV-421': 'D사 HM-600', 'MTMV-431': 'D사 HM-600', 'MTMV-461': 'D사 HM-800',
    'MTRC-411': 'E사 RCM-9000',
  };
  MP.mock.modelOf = (eq) => MODELS[`${eq.classCode}-${eq.systemCode}`] || '-';

  /* ---- 담당자·승인권자 ---- */
  const ownerOf = (eq) => (kindOf(eq.classCode) === 'pump' ? 'u01' : 'u02');

  /* ---- 태그별로 먼저 떠올릴 고장모드 (추정 원인 초안) ---- */
  const GUESS = {
    pump: { PD: 'P04', Q: 'P05', P: 'P05', I: 'P05', VP1: 'P01', VP2: 'P02', TB: 'P09', PS: 'P08' },
    motor: { VDE: 'M01', VNDE: 'M01', TDE: 'M06', TNDE: 'M06', TW: 'M03', I: 'M05', P: 'M05' },
  };
  const PLAN = {
    P01: ['부품 교체', '구동측 베어링 교체, 윤활유 분석 의뢰'],
    P02: ['정렬·밸런싱', '커플링 축정렬 측정·보정 (레이저 정렬)'],
    P04: ['분해 정비', '임펠러 점검·교체, 웨어링 간극 측정'],
    P05: ['분해 정비', '웨어링 링 간극 측정 및 교체'],
    P08: ['점검', '흡입 스크린 점검·청소'],
    P09: ['윤활 (급유·교체)', '베어링 윤활유 교체 및 오일 분석'],
    M01: ['부품 교체', '구동측 베어링 교체'],
    M03: ['점검', '냉각 필터·팬 점검 및 청소'],
    M05: ['점검', '공급 전압·상불평형 측정'],
    M06: ['윤활 (급유·교체)', '베어링 그리스 보충·교체'],
  };
  const modeLabel = (code) => (MP.mock.failureModes.find((m) => m.code === code) || {}).label || code;

  const fmtN = (v, d) => (v == null ? '-' : Number(v).toFixed(d));

  /* ---- 1) 지금 주의·조치인 태그 → 열린 이력 건 ---- */
  function abnormalTags() {
    const out = [];
    MP.mock.equipment.forEach((eq) => {
      // 담당자는 모두 새울 1호기 담당 (2026-12-21 사용자 결정) → 이력 예시도 1호기 기기만
      if (!eq.scenario || eq.plantId !== '2135') return;
      M.points(eq).forEach((p) => {
        const d = judge.tag(p);
        const q = judge.quarterly(p, M.trend(eq, p, 90), 90);
        if (d.status === 'normal' && q.level === 'normal') return;
        out.push({ eq, p, d, q });
      });
    });
    return out;
  }

  const D_CYCLE = ['new', 'review', 'planApproval', 'inProgress', 'new', 'review', 'inProgress'];
  // 분기감시만 이상인 태그: 최근 5일 안에 2σ 이탈이 없으면(조용) 모니터링·종결 요청 예시, 있으면 검토 예시
  const QQ_CYCLE = ['monitor', 'monitor', 'closeApproval', 'new', 'monitor', 'review', 'planApproval'];
  const QB_CYCLE = ['new', 'review'];
  const AGE = { new: 0, review: 2, planApproval: 4, inProgress: 9, monitor: 26, closeApproval: 41 };

  function snapshotOf(p, d, q) {
    return {
      at: iso(NOW), value: p.value, unit: p.unit, digits: p.digits, mean: p.mean, sigma: p.sigma,
      alarmMin: p.alarmMin, alarmMax: p.alarmMax, normalMin: p.normalMin, normalMax: p.normalMax,
      dailyLevel: d.status, z: d.z, dailyText: d.text,
      quarterlyLevel: q.level, r2: q.r2, alarmDays: q.alarmDays, limitDays: q.limitDays, period: 90,
      changeSigma: q.changeSigma, change: q.change, reason: q.reason,
    };
  }

  function seedOpen() {
    const list = [];
    let di = 0, qq = 0, qb = 0, n = 0;
    abnormalTags().forEach(({ eq, p, d, q }) => {
      n += 1;
      const kind = kindOf(eq.classCode);
      const dailyAbn = d.status !== 'normal';
      const quiet = !q.recent || NOW - q.recent >= 5 * D;
      let status = dailyAbn ? D_CYCLE[di++ % D_CYCLE.length]
        : quiet ? QQ_CYCLE[qq++ % QQ_CYCLE.length] : QB_CYCLE[qb++ % QB_CYCLE.length];
      const special = eq.id === '2135-431-M-PP02' && p.key === 'PD'; // '조치 진행 중' 예시 1건
      if (special) status = 'inProgress';
      const age = AGE[status] + (n % 3);
      const first = at(age, dailyAbn ? 10 : 0, dailyAbn ? 5 : 30);
      const level = judge.worst([d.status, q.level]);
      const sources = [dailyAbn && 'daily', q.level !== 'normal' && 'quarterly'].filter(Boolean);
      const owner = ownerOf(eq);
      const mode = (GUESS[kind] || {})[p.key] || 'C09';

      // 발생 기록: 같은 태그의 경보는 모두 이 건에 쌓임 (분기감시는 매일 00:30 판정)
      const occ = [];
      if (q.level !== 'normal') {
        for (let k = Math.min(age, 6); k >= 0; k -= Math.max(1, Math.ceil(age / 4))) {
          occ.push({ t: iso(at(k, 0, 30)), source: 'quarterly', level: q.level, text: `분기감시 ${q.reason || ''}`.trim() });
        }
      }
      if (dailyAbn) {
        occ.push({ t: iso(first), source: 'daily', level: d.status, text: `상시감시 ${d.text}` });
        if (age > 3) occ.push({ t: iso(at(1, 14, 10)), source: 'daily', level: d.status, text: `상시감시 재발생 ${d.text}` });
      }
      occ.sort((a, b) => (a.t < b.t ? 1 : -1));

      const c = {
        id: '', equipmentId: eq.id, plantId: eq.plantId, tagKey: p.key, tagItem: p.item, tagPart: p.part, tagId: p.tagId,
        sources, level, owner, status,
        createdAt: iso(first), firstAt: iso(first), lastAt: occ[0] ? occ[0].t : iso(first),
        occurrences: occ,
        snapshot: snapshotOf(p, d, q),
        lastAlarmAt: q.recent ? iso(q.recent) : (dailyAbn ? iso(NOW) : null),
        suggestedMode: mode, // 태그로 미리 제안하는 추정 원인 (검토 화면 기본값)
        analysis: null, decision: null, monitor: null, plan: null, result: null, closeRequest: null,
        approvals: [], reopenedFrom: null,
        events: [{ at: iso(first), by: 'system', type: 'create', text: '주의·조치 발생으로 이력 건 자동 생성' }],
      };
      const lead = owner === 'u01' ? 'u05' : 'u06';
      const ev = (daysAgo, by, type, text) => c.events.push({ at: iso(at(daysAgo, 10, 0)), by, type, text });

      if (status !== 'new') {
        ev(Math.max(0, age - 1), owner, 'review', '검토 시작');
        c.analysis = {
          text: `${p.item}(${p.part}) ${sources.includes('daily') ? `현재 ${fmtN(d.z, 1)}σ 이탈` : `분기 추세 R² ${fmtN(q.r2, 2)}`}. `
            + `같은 기기 다른 태그와 함께 보면 ${modeLabel(mode)} 가능성이 높음.`,
          failureMode: mode, at: iso(at(Math.max(0, age - 1), 15)), by: owner,
        };
      }
      if (status === 'monitor' || (status === 'closeApproval')) {
        c.decision = 'monitor';
        c.monitor = { startAt: iso(at(age - 2, 11)), note: '당장 조치보다 추세를 더 지켜봄. 다음 분기 판정 때 재검토', reviewAt: null };
        ev(age - 2, owner, 'decision', '판단: 지속 모니터링');
      }
      if (status === 'closeApproval') {
        c.closeRequest = { reason: '모니터링 기간 동안 2σ 이탈 재발 없음, 추세 완화 확인 — 종결 요청', at: iso(at(1, 9)), by: owner };
        c.approvals.push({ step: 'close', requestedAt: iso(at(1, 9)), requestedBy: owner, status: 'pending' });
        ev(1, owner, 'request', '종결 승인 요청');
      }
      if (['planApproval', 'inProgress'].includes(status)) {
        const [type, detail] = PLAN[mode] || ['점검', `${p.part} 점검`];
        c.decision = 'plan';
        c.plan = {
          type, detail: special ? '임펠러 교체 (부품 입고 대기 중)' : detail, owner,
          due: iso(at(special ? -20 : -(10 + (n % 4) * 5), 17)), outage: n % 2 ? '운전 중 수행' : '계획정비(OH) 반영',
          cmtasNotice: special ? 'WO-2026-12008' : (status === 'inProgress' ? `N-2026-${String(12100 + n)}` : ''),
          at: iso(at(age - 2, 16)), by: owner,
        };
        ev(age - 2, owner, 'decision', '판단: 조치 계획 수립');
        ev(age - 2, owner, 'request', '계획 승인 요청');
        if (status === 'planApproval') {
          c.approvals.push({ step: 'plan', requestedAt: iso(at(age - 2, 16)), requestedBy: owner, status: 'pending' });
        } else {
          c.approvals.push({ step: 'plan', requestedAt: iso(at(age - 2, 16)), requestedBy: owner, status: 'approved', by: lead, at: iso(at(age - 3, 9)), comment: '계획 승인. 작업 일정 CMTAS 통지 바람' });
          ev(age - 3, lead, 'approve', '파트장 계획 승인');
        }
      }
      list.push(c);
    });
    return list;
  }

  /* ---- 2) 종결된 과거 건 (고장·정비 이력과 연결) ---- */
  function seedClosed() {
    const base = (eqId, key, o) => {
      const eq = MP.mock.equipment.find((e) => e.id === eqId);
      const p = M.points(eq).find((x) => x.key === key);
      const owner = ownerOf(eq), lead = owner === 'u01' ? 'u05' : 'u06';
      const t = (s) => iso(Date.parse(s + 'T10:00:00+09:00'));
      return {
        id: '', equipmentId: eq.id, plantId: eq.plantId, tagKey: p.key, tagItem: p.item, tagPart: p.part, tagId: p.tagId,
        sources: o.sources, level: o.level, owner, status: 'closed',
        createdAt: t(o.first), firstAt: t(o.first), lastAt: t(o.last || o.first),
        occurrences: [{ t: t(o.first), source: o.sources[0], level: o.level, text: o.occText }],
        snapshot: { at: t(o.first), value: o.value, unit: p.unit, digits: p.digits, mean: p.mean, sigma: p.sigma, alarmMin: p.alarmMin, alarmMax: p.alarmMax, normalMin: p.normalMin, normalMax: p.normalMax, dailyLevel: o.sources.includes('daily') ? o.level : 'normal', z: o.z, dailyText: o.occText, quarterlyLevel: o.sources.includes('quarterly') ? o.level : 'normal', r2: o.r2 ?? null, alarmDays: o.alarmDays ?? null, limitDays: 30, period: 90 },
        lastAlarmAt: t(o.last || o.first),
        analysis: { text: o.analysis, failureMode: o.mode, at: t(o.first), by: owner },
        decision: o.decision, monitor: o.decision === 'monitor' ? { startAt: t(o.first), note: o.monitorNote } : null,
        plan: o.plan ? { ...o.plan, owner, due: t(o.plan.due), at: t(o.first), by: owner } : null,
        result: o.result ? { ...o.result, doneAt: t(o.result.doneAt), at: t(o.result.doneAt), by: owner } : null,
        closeRequest: { reason: o.closeReason, at: t(o.closed), by: owner },
        effect: o.effect,
        approvals: [
          ...(o.plan ? [{ step: 'plan', requestedAt: t(o.first), requestedBy: owner, status: 'approved', by: lead, at: t(o.first), comment: '승인' }] : []),
          { step: 'close', requestedAt: t(o.closed), requestedBy: owner, status: 'approved', by: lead, at: t(o.closed), comment: '종결 승인' },
        ],
        closedAt: t(o.closed), reopenedFrom: null,
        events: [
          { at: t(o.first), by: 'system', type: 'create', text: '주의·조치 발생으로 이력 건 자동 생성' },
          { at: t(o.first), by: owner, type: 'decision', text: `판단: ${MP.config.cases.decisions[o.decision].label}` },
          ...(o.result ? [{ at: t(o.result.doneAt), by: owner, type: 'result', text: '조치 결과 입력' }] : []),
          { at: t(o.closed), by: owner, type: 'request', text: '종결 승인 요청' },
          { at: t(o.closed), by: lead, type: 'approve', text: '파트장 종결 승인' },
        ],
      };
    };
    return [
      base('2135-431-M-PP02', 'VP1', {
        sources: ['daily'], level: 'caution', first: '2026-10-28', closed: '2026-11-20', value: 3.4, z: 2.6,
        occText: '상시감시 진동 속도 상한 2σ 이탈 +2.6σ', mode: 'P09',
        analysis: '구동측 진동이 서서히 증가, 베어링 온도 동반 상승 없음. 윤활 상태 불량 의심',
        decision: 'plan', plan: { type: '윤활 (급유·교체)', detail: '진동 정밀측정, 윤활유 교체', due: '2026-11-05', outage: '운전 중 수행', cmtasNotice: 'WO-2026-11873' },
        result: { doneAt: '2026-11-02', findings: '윤활유 변색·금속분 소량', work: '윤활유 교체, 진동 정밀측정 (스펙트럼 1X 우세)', parts: '윤활유 20L', causeConfirmed: 'P09', workOrder: 'WO-2026-11873' },
        effect: '교체 후 2주간 진동 2σ 이내로 회복',
        closeReason: '조치 후 14일간 경보 없음',
      }),
      base('2135-465-M-PP04', 'PD', {
        sources: ['daily'], level: 'alarm', first: '2026-10-19', closed: '2026-10-30', value: 0.21, z: -3.4,
        occText: '상시감시 토출압력 하한 2σ 이탈 −3.4σ', mode: 'P08',
        analysis: '토출압력·유량 동시 저하, 흡입압력 낮음. 흡입 스크린 막힘 추정',
        decision: 'plan', plan: { type: '점검', detail: '흡입 스크린 점검·청소', due: '2026-10-22', outage: '운전 중 수행', cmtasNotice: 'WO-2026-10950' },
        result: { doneAt: '2026-10-21', findings: '흡입 스크린에 해양 부착물 다량', work: '흡입 스크린 이물질 제거', parts: '-', causeConfirmed: 'P08', workOrder: 'WO-2026-10950' },
        effect: '청소 직후 토출압력 정상 복귀',
        closeReason: '조치 효과 확인 (토출압력 정상)',
      }),
      base('2135-421-M-PP02', 'VP1', {
        sources: ['quarterly'], level: 'caution', first: '2026-09-08', closed: '2026-10-15', value: 2.9, z: 1.8, r2: 0.21, alarmDays: 9,
        occText: '분기감시 R² 0.21 ≥ 0.09 (약한 상관)', mode: 'P02',
        analysis: '진동 증가 추세, 축방향 성분 큼. 축정렬 불량 의심',
        decision: 'plan', plan: { type: '정렬·밸런싱', detail: '커플링 축정렬 점검', due: '2026-09-15', outage: '운전 중 수행', cmtasNotice: 'WO-2026-09311' },
        result: { doneAt: '2026-09-12', findings: '축정렬 편차 0.12 mm (기준 0.05 mm)', work: '레이저 정렬 보정', parts: '-', causeConfirmed: 'P02', workOrder: 'WO-2026-09311' },
        effect: '진동 추세 꺾임 확인 (R² 0.21 → 0.04)',
        closeReason: '보정 후 추세 해소',
      }),
      base('2135-411-E-MO03', 'TW', {
        sources: ['daily'], level: 'caution', first: '2026-04-10', closed: '2026-04-16', value: 98.1, z: 2.2,
        occText: '상시감시 권선 온도 상한 2σ 이탈 +2.2σ', mode: 'C02',
        analysis: '여름철 냉각수 온도 상승 시기와 일치. 같은 계통 다른 전동기도 같은 경향',
        decision: 'close', closeReason: '계절 영향(냉각수 온도)으로 판단 — 조치 불요, 기준기간 재검토 요청',
        effect: '-',
      }),
      base('2135-461-M-PP03', 'TB', {
        sources: ['daily', 'quarterly'], level: 'alarm', first: '2026-08-22', closed: '2026-09-10', value: 71.5, z: 3.6, r2: 0.62, alarmDays: 18,
        occText: '상시감시 베어링 온도 상한 3σ 초과 +3.6σ', mode: 'P01',
        analysis: '베어링 온도 급상승, 진동 고주파 성분 증가. 베어링 손상',
        decision: 'plan', plan: { type: '부품 교체', detail: '펌프 베어링 교체', due: '2026-08-31', outage: '운전 중 수행', cmtasNotice: 'WO-2026-08807' },
        result: { doneAt: '2026-08-30', findings: '외륜 박리(플레이킹)', work: '베어링 교체', parts: '베어링 6314 2EA', causeConfirmed: 'P01', workOrder: 'WO-2026-08807' },
        effect: '교체 후 온도 52 °C로 정상',
        closeReason: '교체 완료, 10일간 정상 운전 확인',
      }),
    ];
  }

  /* ---- 3) 타 발전소 이력 (발전소: 한울·신월성 — 발전소명은 실제, 이력 내용은 가상). 이력 건과 같은 모양, 읽기 전용 ---- */
  const FLEET_PLANTS = { HU1: '한울 1호기', HU2: '한울 2호기', SW1: '신월성 1호기', SW2: '신월성 2호기' };
  function fleet() {
    const rows = [
      // [호기, 계통, 기기번호, 설비유형, 명칭, 태그key, 측정항목, 부위, 감시, 등급, 고장모드, 발생, 종결, 증상, 원인 분석, 조치 유형, 조치 내용, 발견 사항, 효과]
      ['HU1', 431, 'M-PP02', 'PPHC', 'Component Cooling Water Pump 1B', 'VP1', '진동 속도', '펌프 베어링 (구동측)', 'daily', 'alarm', 'P01', '2025-03-11', '2025-03-29', '구동측 진동 급상승 3.1σ', '진동 스펙트럼 BPFO 성분, 베어링 외륜 손상', '부품 교체', '구동측 베어링 교체', '외륜 박리', '교체 후 정상 (진동 1.8 mm/s)'],
      ['HU2', 431, 'M-PP01', 'PPHC', 'Component Cooling Water Pump 1A', 'PD', '토출압력', '토출 배관', 'quarterly', 'alarm', 'P05', '2025-08-02', '2025-11-20', '토출압력 하락 추세 R² 0.71, 동력 상승', '양정↓·동력↑ — 내부 누설(웨어링 간극 증가) 추정, 유량계 교차 확인으로 계기 오차 배제', '분해 정비', 'OH 중 웨어링 링 교체', '웨어링 간극 1.2 mm (설계 0.5 mm)', 'OH 후 토출압력 회복, 효율 +4%p'],
      ['SW1', 431, 'M-PP03', 'PPHC', 'Component Cooling Water Pump 2A', 'VP2', '진동 속도', '펌프 베어링 (반구동측)', 'quarterly', 'caution', 'P02', '2026-02-14', '2026-03-05', '반구동측 진동 증가 추세 R² 0.24', '축방향 진동 큼, 기초 볼트 이상 없음 — 축정렬 불량', '정렬·밸런싱', '레이저 축정렬 보정', '각도 편차 0.09 mm/100 mm', '보정 후 추세 해소'],
      ['SW2', 431, 'M-PP02', 'PPHC', 'Component Cooling Water Pump 1B', 'TB', '베어링 온도', '펌프 베어링', 'daily', 'caution', 'P09', '2026-06-21', '2026-07-02', '베어링 온도 2.4σ 상승', '오일 레벨 낮음, 오일 분석 산화 진행', '윤활 (급유·교체)', '윤활유 교체, 오일 레벨 게이지 교체', '오일 변색, 레벨 게이지 오지시', '교체 후 온도 정상'],
      ['HU1', 431, 'M-PP04', 'PPHC', 'Component Cooling Water Pump 2B', 'PD', '토출압력', '토출 배관', 'daily', 'caution', 'C01', '2026-05-09', '2026-05-12', '토출압력 2.2σ 하락 (다른 태그 정상)', '유량·동력 변화 없음 — 압력 전송기 드리프트', '계기 점검·교정', '압력 전송기 교정', '전송기 영점 −0.03 MPa 편차', '교정 후 정상'],
      ['SW1', 431, 'M-PP01', 'PPHC', 'Component Cooling Water Pump 1A', 'VP1', '진동 속도', '펌프 베어링 (구동측)', 'quarterly', 'alarm', 'P01', '2024-10-03', '2024-12-18', '구동측 진동 다빈도 경보 41일/90일', '간헐 진동 상승, 엔벨로프 분석 베어링 결함 초기', '부품 교체', '계획정비 시 베어링 교체 (그때까지 주 1회 정밀측정)', '내륜 미세 손상', '교체 후 해소'],
      ['HU2', 461, 'M-PP01', 'PPHC', 'Essential Service Water Pump 1A', 'PD', '토출압력', '토출 배관', 'daily', 'alarm', 'P08', '2025-07-15', '2025-07-17', '토출압력 −3.5σ, 흡입압력 동반 하락', '해양 생물 유입 시기, 흡입 스크린 막힘', '점검', '흡입 스크린 청소', '스크린 부착물 다량', '즉시 회복'],
      ['SW2', 461, 'M-PP02', 'PPHC', 'Essential Service Water Pump 1B', 'PD', '토출압력', '토출 배관', 'quarterly', 'alarm', 'P04', '2025-01-20', '2025-05-30', '토출압력 하락 추세 R² 0.66', '해수 부식으로 임펠러 마모 추정', '분해 정비', '임펠러 교체 (재질 변경)', '임펠러 깃 끝 마모 4 mm', '교체 후 양정 회복'],
      ['HU1', 465, 'M-PP02', 'PPVT', 'Circulating Water Pump 2', 'VP1', '진동 속도', '펌프 베어링 (구동측)', 'daily', 'alarm', 'P10', '2025-12-02', '2025-12-20', '진동 3.3σ 급상승', '기초 앵커 볼트 이완', '점검', '앵커 볼트 재체결·그라우팅 보수', '볼트 2개 이완', '재체결 후 정상'],
      ['SW1', 431, 'E-MO02', 'MTMV', 'Component Cooling Water Pump Motor 1B', 'TW', '권선 온도', '고정자 권선', 'quarterly', 'caution', 'M03', '2026-07-01', '2026-07-25', '권선 온도 상승 추세 R² 0.31', '공기 필터 막힘으로 냉각 불량', '점검', '냉각 공기 필터 청소·교체', '필터 차압 높음', '교체 후 온도 6 °C 하락'],
      ['HU2', 421, 'E-MO01', 'MTMV', 'Auxiliary Feedwater Pump Motor A', 'VDE', '진동 속도', '베어링 (구동측)', 'daily', 'caution', 'M01', '2025-09-11', '2025-10-02', '구동측 진동 2.5σ', '베어링 그리스 열화, 소음 동반', '부품 교체', '구동측 베어링 교체', '그리스 경화', '교체 후 정상'],
      ['SW2', 461, 'E-MO01', 'MTMV', 'Essential Service Water Pump Motor 1A', 'TDE', '베어링 온도', '베어링 (구동측)', 'daily', 'caution', 'M06', '2026-03-18', '2026-03-25', '구동측 베어링 온도 2.3σ', '그리스 보충 주기 초과', '윤활 (급유·교체)', '그리스 보충', '그리스 부족', '보충 후 정상'],
      ['HU1', 411, 'E-MO02', 'MTRC', 'Reactor Coolant Pump Motor 1B', 'TW', '권선 온도', '고정자 권선', 'quarterly', 'caution', 'C02', '2025-06-05', '2025-06-30', '권선 온도 상승 추세 R² 0.18', '여름철 냉각수 온도 상승 영향 — 같은 계통 전동기 모두 같은 경향', '기준값 재설정', '계절별 기준기간 적용 검토 (조치 불요 종결)', '-', '조치 없이 종결, 9월 이후 정상'],
      ['SW1', 411, 'E-MO04', 'MTRC', 'Reactor Coolant Pump Motor 2B', 'VDE', '진동 속도', '베어링 (구동측)', 'quarterly', 'alarm', 'M01', '2024-11-12', '2025-04-10', '구동측 진동 다빈도 경보 35일/90일', '오일 분석 금속분 증가, 베어링 초기 손상', '부품 교체', 'OH 시 상부 베어링 교체', '베어링 메탈 긁힘', 'OH 후 해소'],
    ];
    return rows.map((r, i) => {
      const [pl, sys, no, cls, name, key, item, part, src, level, mode, first, closed, symptom, analysis, type, action, findings, effect] = r;
      const t = (s, h = 10) => iso(Date.parse(`${s}T${String(h).padStart(2, '0')}:00:00+09:00`));
      const isNoAction = type === '기준값 재설정';
      const eqId = `${pl}-${sys}-${no}`;
      return {
        id: `${pl}-HC-${first.slice(0, 4)}-${String(101 + i).slice(1)}`, fleet: true, plantName: FLEET_PLANTS[pl],
        equipmentId: eqId, equipmentName: name, classCode: cls, systemCode: String(sys), system: MP.mock.systems[sys],
        model: MODELS[`${cls}-${sys}`] || '-', tagKey: key, tagItem: item, tagPart: part, tagId: `${eqId.replace(/-[ME]-/, '-')}-${key}`,
        sources: [src], level, status: 'closed', ownerName: `${FLEET_PLANTS[pl]} 담당자`, leadName: `${FLEET_PLANTS[pl]} 파트장`,
        createdAt: t(first), firstAt: t(first), lastAt: t(first), closedAt: t(closed, 16),
        occurrences: [{ t: t(first), source: src, level, text: symptom }],
        summary: { symptom, cause: `${modeLabel(mode)} — ${analysis}`, action: `${type}: ${action}`, effect },
        analysis: { text: analysis, failureMode: mode, at: t(first, 15) },
        decision: isNoAction ? 'close' : 'plan',
        plan: isNoAction ? null : { type, detail: action, due: t(closed), outage: '-', cmtasNotice: '-' },
        result: isNoAction ? null : { doneAt: t(closed, 11), findings, work: action, parts: '-', causeConfirmed: mode },
        effect, closeRequest: { reason: effect, at: t(closed, 14) },
        events: [
          { at: t(first), by: 'system', type: 'create', text: '이력 건 자동 생성' },
          { at: t(first, 15), by: 'owner', type: 'decision', text: isNoAction ? '판단: 조치 불요' : '판단: 조치 계획 수립 → 파트장 승인' },
          ...(isNoAction ? [] : [{ at: t(closed, 11), by: 'owner', type: 'result', text: '조치 결과 입력' }]),
          { at: t(closed, 16), by: 'lead', type: 'approve', text: '파트장 종결 승인' },
        ],
      };
    });
  }

  /* ---- 저장소 (mock 전용) ---- */
  const KEY = 'myplant.cases.v2'; // v2: 1호기 기기만 (12-21). 예전 저장값(v1)은 쓰지 않음
  function seed() {
    const all = [...seedClosed(), ...seedOpen()].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    all.forEach((c, i) => { c.id = `HC-${c.createdAt.slice(0, 4)}-${String(i + 1).padStart(4, '0')}`; });
    // 재발: 같은 기기·태그의 종결 건이 있으면 연결
    all.forEach((c) => {
      if (c.status === 'closed') return;
      const prev = all.filter((x) => x.status === 'closed' && x.equipmentId === c.equipmentId && x.tagKey === c.tagKey).pop();
      if (prev) c.reopenedFrom = prev.id;
    });
    return { seq: all.length, cases: all };
  }

  let db = null;
  MP.mock.casesDb = {
    get() {
      if (db) return db;
      try { db = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { db = null; }
      if (!db || !Array.isArray(db.cases)) { db = seed(); this.save(); }
      return db;
    },
    save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* 저장 불가 */ } },
    reset() { db = seed(); this.save(); return db; },
  };
  MP.mock.fleetCases = fleet();
  // 처리 시각용 가상 시계: 가상 '현재'(NOW)에서 화면을 연 뒤 흐른 시간만큼 더함
  const LOADED = Date.now();
  MP.mock.clock = () => NOW + (Date.now() - LOADED);
  MP.mock.fleetPlants = FLEET_PLANTS;
})(window.MyPlant);
