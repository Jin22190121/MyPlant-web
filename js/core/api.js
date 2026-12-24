/* =========================================================
   api.js — 데이터 창구. 화면(pages)은 반드시 이 파일을 통해서만 데이터를 가져옴
   ---------------------------------------------------------
   * 지금은 mock/ 의 가짜 데이터를 돌려줌 (config.dataMode = 'mock')
   * 백엔드가 생기면 각 함수의 'api' 분기만 채우면 되고, 화면 코드는 바꾸지 않음
   * 모든 함수는 Promise 를 반환 (실제 서버 호출과 같은 사용법 유지)
   ========================================================= */
(function (MP) {
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));

  /** mock 응답을 서버처럼 약간 늦게, 복사본으로 돌려줌 */
  async function mock(data) {
    await delay(80);
    return JSON.parse(JSON.stringify(data));
  }

  /** 백엔드 연동용 (dataMode = 'api' 일 때 사용) */
  async function http(path, params) {
    const qs = params ? '?' + new URLSearchParams(params) : '';
    const res = await fetch(MP.config.apiBaseUrl + path + qs);
    if (!res.ok) throw new Error(`API 오류 ${res.status}: ${path}`);
    return res.json();
  }

  const isMock = () => MP.config.dataMode === 'mock';

  MP.core.api = {
    /** 발전소·호기 목록 */
    getPlants() {
      return isMock() ? mock(MP.mock.plants) : http('/plants');
    },

    /** 기기 목록. filter: { plantId, classCode, kind, status, keyword, ids } */
    async getEquipmentList(filter = {}) {
      if (!isMock()) return http('/equipment', filter);
      const kw = (filter.keyword || '').trim().toLowerCase();
      const kindOf = MP.core.utils.classKind;
      return mock(MP.mock.equipment.filter((e) =>
        (!filter.plantId || e.plantId === filter.plantId) &&
        (!filter.classCode || e.classCode === filter.classCode) &&
        (!filter.kind || kindOf(e.classCode) === filter.kind) &&
        (!filter.ids || filter.ids.includes(e.id)) &&
        (!filter.status || e.status === filter.status) &&
        (!kw || (e.tag + e.name).toLowerCase().includes(kw))
      ));
    },

    /**
     * 전체 기기 계층 트리: 호기 > 설비유형 > 계통 > 기능위치
     * 반환: [{ id, code, name, classes: [{ code, label, systems: [{ code, name, items: [{ id, name, status }] }] }] }]
     */
    async getEquipmentTree() {
      if (!isMock()) return http('/equipment/tree');
      const tree = MP.mock.plants.map((p) => ({ id: p.id, code: p.code, name: p.name, classes: [] }));
      MP.mock.equipment.forEach((e) => {
        const plant = tree.find((p) => p.id === e.plantId);
        let cls = plant.classes.find((c) => c.code === e.classCode);
        if (!cls) {
          cls = { code: e.classCode, label: MP.config.equipmentClasses[e.classCode].label, systems: [] };
          plant.classes.push(cls);
        }
        let sys = cls.systems.find((s) => s.code === e.systemCode);
        if (!sys) { sys = { code: e.systemCode, name: e.system, items: [] }; cls.systems.push(sys); }
        sys.items.push({ id: e.id, name: e.name, status: e.status, opState: e.opState });
      });
      const order = Object.keys(MP.config.equipmentClasses);
      tree.forEach((p) => {
        p.classes.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
        p.classes.forEach((c) => c.systems.sort((a, b) => a.code.localeCompare(b.code)));
      });
      return mock(tree);
    },

    /** 담당자 목록 (상단 담당자 선택용) */
    getUsers() {
      return isMock() ? mock(MP.mock.users.map(({ defaultIds, ...u }) => u)) : http('/users');
    },

    /** 현재 담당자 */
    async getCurrentUser() {
      const users = await this.getUsers();
      return users.find((u) => u.id === MP.core.store.get('userId')) || users[0];
    },

    /** 현재 담당자의 내 기기(감시 대상) id 목록. 아직 설정 안 했으면 null */
    async getMyEquipmentIds() {
      if (!isMock()) return http('/me/equipment');
      const store = MP.core.store;
      const user = MP.mock.users.find((u) => u.id === store.get('userId')) || MP.mock.users[0];
      const saved = store.get('myEquipmentByUser') || {};
      if (saved[user.id]) return mock(saved[user.id]);
      return mock(user.defaultIds); // 저장한 적 없으면 견본 목록 (신규 담당자는 null)
    },

    /** 내 기기 저장. 백엔드 연동 시 사용자 계정별로 서버에 저장 */
    async saveMyEquipmentIds(ids) {
      if (!isMock()) {
        const res = await fetch(MP.config.apiBaseUrl + '/me/equipment', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ids),
        });
        if (!res.ok) throw new Error(`저장 실패 ${res.status}`);
      } else {
        const store = MP.core.store;
        const uid = store.get('userId') || MP.mock.users[0].id;
        store.set('myEquipmentByUser', { ...(store.get('myEquipmentByUser') || {}), [uid]: [...ids] });
      }
      return mock(ids);
    },

    /** 내 기기 상세 목록 (대시보드용) */
    async getMyEquipment() {
      const ids = await this.getMyEquipmentIds();
      if (!ids || !ids.length) return [];
      return this.getEquipmentList({ ids });
    },

    /** 기기 1건 상세 */
    async getEquipment(id) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}`);
      return mock(MP.mock.equipment.find((e) => e.id === id) || null);
    },

    /** 경보·이벤트 목록. filter: { plantId, equipmentId, level } */
    async getAlarms(filter = {}) {
      if (!isMock()) return http('/alarms', filter);
      return mock(MP.mock.alarms.filter((a) =>
        (!filter.plantId || a.plantId === filter.plantId) &&
        (!filter.equipmentId || a.equipmentId === filter.equipmentId) &&
        (!filter.level || a.level === filter.level)
      ));
    },

    /**
     * 계측 태그 경보 발생 건 (1시간 값 기준, judge.tagEvents). from·to: 시각(ms)
     * 반환: [{ equipmentId, key, no, item, part, tagId, unit, digits, value, level, time, end, ongoing, peakZ, overDays }] 최신 발생순
     *   end = null 이면 진행 중 (to 가 지금일 때만). overDays = 90일 넘게 이어진 건
     */
    async getTagEvents(id, from, to) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/events`, { from, to });
      const H = 3600000, D = 86400000;
      const eq = MP.mock.equipment.find((e) => e.id === id);
      if (!eq || eq.status === 'unknown') return mock([]);
      const judge = MP.core.judge;
      const now = MP.mock.NOW;
      const isNow = to >= now - H;
      const pts = MP.mock.measurements.points(eq);
      const out = [];
      pts.forEach((p) => {
        const series = MP.mock.measurements.series(eq, p, from, to, Math.ceil((to - from) / H) + 1);
        judge.tagEvents(p, series, from, isNow).forEach((e) => {
          let time = e.time, overDays = false;
          if (e.carried) { // 기간 시작 전부터 이어진 건: 실제 시작 시각을 최대 90일 거슬러 찾음
            const back = MP.mock.measurements.series(eq, p, from - 90 * D, from, 90 * 24 + 1);
            let i = back.length - 1;
            while (i >= 0 && judge.isOut(p, back[i][1])) i -= 1;
            time = i + 1 < back.length ? back[i + 1][0] : from;
            overDays = i < 0;
          }
          out.push({ equipmentId: id, key: p.key, no: p.no, item: p.item, part: p.part, tagId: p.tagId, unit: p.unit, digits: p.digits,
            value: p.value, level: e.level, time, end: e.end, ongoing: e.end === null, peakZ: e.peakZ, overDays });
        });
      });
      return mock(out.sort((a, b) => b.time - a.time));
    },

    /** 여러 기기의 경보 발생 건 (경보기록 화면). ids: 기기 id 배열 */
    async getAlarmLog(ids, from, to) {
      if (!isMock()) return http('/alarm-log', { ids: ids.join(','), from, to });
      const lists = await Promise.all(ids.map((id) => this.getTagEvents(id, from, to)));
      return lists.flat().sort((a, b) => b.time - a.time);
    },

    /**
     * 분기감시 판정 기록 (2026-12-21 사용자 결정): 매일 00:30 판정(최근 90일 추세 R²·경보 일수)이
     * 오른 날(정상→주의·조치, 주의→조치)을 1건. 판정이 그 단계 아래로 내려간 날 = 해제
     * 반환: getTagEvents 와 같은 모양 + source: 'quarterly', r2, alarmDays, limitDays, reason
     */
    async getQuarterlyLog(ids, from, to) {
      if (!isMock()) return http('/quarterly-log', { ids: ids.join(','), from, to });
      const D = 86400000, H = 3600000, NOW = MP.mock.NOW;
      const M = MP.mock.measurements, J = MP.core.judge;
      const rank = { normal: 0, caution: 1, alarm: 2 };
      const judgeAt = (t) => Math.floor((t + 9 * H) / D) * D - 9 * H + 30 * 60000; // 그날 00:30 (KST)
      const end = Math.min(to, NOW);
      const look = 90; // 조회 시작 전 90일도 판정해서 이미 이어지던 건을 찾음
      const nEval = Math.ceil((end - from) / D) + look;
      const out = [];
      ids.forEach((id) => {
        const eq = MP.mock.equipment.find((e) => e.id === id);
        if (!eq || eq.status === 'unknown') return;
        M.points(eq).forEach((p) => {
          const nAll = nEval + 89;
          const s = M.series(eq, p, NOW - (nAll - 1) * D, NOW, nAll); // 하루 1점
          const skip = Math.max(0, Math.floor((NOW - end) / D));
          const runs = [];
          let cur = null;
          for (let k = 89; k < s.length - skip; k += 1) {
            const q = J.quarterly(p, s.slice(k - 89, k + 1), 90);
            const t = judgeAt(s[k][0]);
            const lv = q.level === 'unknown' ? 'normal' : q.level;
            if (cur && rank[lv] < rank[cur.level]) { cur.end = t; cur = null; }
            if (lv !== 'normal' && (!cur || rank[lv] > rank[cur.level])) {
              if (cur) { cur.end = t; cur.raised = true; } // 주의 → 조치로 오르면 주의 건은 그날 끝나고(raised) 조치 건이 새로 시작
              cur = { equipmentId: eq.id, key: p.key, no: p.no, item: p.item, part: p.part, tagId: p.tagId, unit: p.unit, digits: p.digits,
                time: t, end: null, level: lv, source: 'quarterly', r2: q.r2, alarmDays: q.alarmDays, limitDays: q.limitDays, reason: q.reason, overDays: k === 89 };
              runs.push(cur);
            }
          }
          runs.forEach((r) => { if (r.time <= to && (r.end === null || r.end >= from)) out.push({ ...r, ongoing: r.end === null }); });
        });
      });
      return mock(out.sort((a, b) => b.time - a.time));
    },

    /** 지금 경보범위를 벗어나 있는(주의·조치) 태그 수 — 상단 '경보기록' 숫자 */
    async getActiveAlarmCount(ids) {
      if (!isMock()) return (await http('/alarm-log/active-count', { ids: ids.join(',') })).count;
      let n = 0;
      ids.forEach((id) => {
        const eq = MP.mock.equipment.find((e) => e.id === id);
        if (eq) n += MP.mock.measurements.points(eq).filter((p) => MP.core.judge.tag(p).status !== 'normal').length;
      });
      return mock(n);
    },

    /**
     * 기기 기본 개요 (PMBD 형식) + 계측 포인트 목록과 현재값
     * 반환: { profile: {...}, points: [{ no, part, item, unit, tagId, tagName, normalMin, normalMax, mean, sigma, alarmMin, alarmMax, importance, value, pos }] }
     *   normal* = 설계 정상범위, alarm* = 경보범위(정상운전 기준기간 평균 μ ± 2σ), mean·sigma = 기준기간 통계
     */
    async getEquipmentOverview(id) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/overview`);
      const eq = MP.mock.equipment.find((e) => e.id === id);
      if (!eq) return mock(null);
      return mock({ profile: MP.mock.measurements.profile(eq), points: MP.mock.measurements.points(eq) });
    },

    /** 계측 태그 일별 추이. 반환: [[시각(ms), 값], ...] */
    async getTagTrend(id, key, days = 90) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/trend`, { key, days });
      const eq = MP.mock.equipment.find((e) => e.id === id);
      const p = MP.mock.measurements.points(eq).find((x) => x.key === key);
      return mock(eq.status === 'unknown' ? [] : MP.mock.measurements.trend(eq, p, days));
    },

    /**
     * 계측 태그 시계열 (팝업 차트용). from/to: 시각(ms). 기간이 길면 maxPoints 개로 줄여서 반환
     * 반환: [[시각(ms), 값], ...]
     */
    async getTagSeries(id, key, from, to, maxPoints = 600) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/series`, { key, from, to, maxPoints });
      const eq = MP.mock.equipment.find((e) => e.id === id);
      const p = MP.mock.measurements.points(eq).find((x) => x.key === key);
      return mock(MP.mock.measurements.series(eq, p, from, to, maxPoints));
    },

    /** 고장·정비 이력. days 를 주면 최근 days 일만 */
    async getFailureHistory(id, days) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/history`, days ? { days } : undefined);
      const from = days ? Date.parse('2026-12-17') - days * 86400000 : 0;
      return mock(MP.mock.failureHistory
        .filter((h) => h.equipmentId === id && Date.parse(h.date) >= from)
        .sort((a, b) => (a.date < b.date ? 1 : -1)));
    },

    /** 펌프 성능 데이터 (기준곡선 + 운전점) */
    async getPumpPerformance(equipmentId) {
      if (!isMock()) return http(`/performance/pump/${encodeURIComponent(equipmentId)}`);
      return mock(MP.mock.pumpPerformance[equipmentId] || null);
    },
    /* ===================== 이력관리 ===================== */
    /* 이력 건 = 주의·조치가 난 기기+태그 하나. 상태: config.cases.statuses
       mock: mock/cases.js 의 casesDb (브라우저 저장). api: /cases ... (docs/data-contract.md) */

    /** 이력 건 목록. filter: { owner, equipmentId, plantId, status, open, approver } */
    async getCases(filter = {}) {
      if (!isMock()) return http('/cases', filter);
      const open = MP.config.cases.open;
      // approver: 이 파트장이 승인할 건 (담당자의 approverId, 없으면 같은 부서)
      const leadTeam = filter.approver ? (MP.mock.users.find((u) => u.id === filter.approver) || {}).team : null;
      const approverOf = (uid) => { const o = MP.mock.users.find((u) => u.id === uid) || {}; return o.approverId || (o.team === leadTeam ? filter.approver : null); };
      return mock(MP.mock.casesDb.get().cases.filter((c) =>
        (!filter.owner || c.owner === filter.owner) &&
        (!filter.equipmentId || c.equipmentId === filter.equipmentId) &&
        (!filter.plantId || c.plantId === filter.plantId) &&
        (!filter.status || c.status === filter.status) &&
        (filter.open === undefined || open.includes(c.status) === filter.open) &&
        (!filter.approver || approverOf(c.owner) === filter.approver)
      ).sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1)));
    },

    /** 이력 건 1건 */
    async getCase(id) {
      if (!isMock()) return http(`/cases/${encodeURIComponent(id)}`);
      return mock(MP.mock.casesDb.get().cases.find((c) => c.id === id) || null);
    },

    /** 기기별 처리 중(종결 전) 이력 건 수: { 기기 id: 건수 } */
    /** CMTAS 통지 건수 { 기능위치: 건수 } (Dashboard 타일 '통지 N건') */
    async getNoticeCounts(ids) {
      if (!isMock()) return http('/notices/counts', { ids: ids.join(',') });
      const out = Object.fromEntries(ids.map((id) => [id, 0]));
      MP.mock.notifications.forEach((n) => { if (n.equipmentId in out) out[n.equipmentId] += 1; });
      return mock(out);
    },

    /** CMTAS 통지 목록 (대상통지 = 이 기능위치의 통지, 발행일 최신순). 행마다 plantShort(발전소명) 포함 */
    async getNotices(equipmentId) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(equipmentId)}/notices`);
      const short = Object.fromEntries(MP.mock.plants.map((p) => [p.id, p.short || p.name]));
      return mock(MP.mock.notifications.filter((n) => n.equipmentId === equipmentId)
        .map((n) => ({ ...n, plantShort: short[n.plantId] })));
    },

    async getOpenCaseCounts() {
      if (!isMock()) return http('/cases/open-counts');
      const out = {};
      MP.mock.casesDb.get().cases.forEach((c) => {
        if (MP.config.cases.open.includes(c.status)) out[c.equipmentId] = (out[c.equipmentId] || 0) + 1;
      });
      return mock(out);
    },

    /**
     * 이력 건 처리 (단계 진행). action:
     *   startReview · decide{decision, analysis, failureMode, reason, monitorNote, plan} · requestClose{reason, result}
     *   toPlan(모니터링 → 다시 검토) · approve{comment} · reject{comment} · withdraw · comment{text}
     * 승인·반려는 파트장만 (userId 가 lead)
     */
    async caseAction(id, action, payload = {}) {
      if (!isMock()) {
        const res = await fetch(`${MP.config.apiBaseUrl}/cases/${encodeURIComponent(id)}/${action}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error(`처리 실패 ${res.status}`);
        return res.json();
      }
      const dbx = MP.mock.casesDb.get();
      const c = dbx.cases.find((x) => x.id === id);
      if (!c) throw new Error('이력 건을 찾을 수 없습니다');
      const uid = MP.core.store.get('userId') || MP.mock.users[0].id;
      const user = MP.mock.users.find((u) => u.id === uid);
      const t = new Date(MP.mock.clock()).toISOString();
      const ev = (type, text) => c.events.push({ at: t, by: uid, type, text });
      const pending = () => c.approvals.find((a) => a.status === 'pending');
      const back = () => { c.status = c.result ? 'inProgress' : c.decision === 'monitor' && c.monitor ? 'monitor' : 'review'; };
      const D = MP.config.cases.decisions;

      switch (action) {
        case 'startReview':
          c.status = 'review'; c.owner = c.owner || uid; ev('review', '검토 시작'); break;
        case 'decide': {
          c.analysis = { text: payload.analysis || '', failureMode: payload.failureMode || '', at: t, by: uid };
          c.decision = payload.decision;
          ev('decision', `판단: ${D[payload.decision].label}`);
          if (payload.decision === 'close') {
            c.closeRequest = { reason: payload.reason || '', at: t, by: uid };
            c.approvals.push({ step: 'close', requestedAt: t, requestedBy: uid, status: 'pending' });
            c.status = 'closeApproval'; ev('request', '종결 승인 요청');
          } else if (payload.decision === 'monitor') {
            c.monitor = { startAt: t, note: payload.monitorNote || '' };
            c.status = 'monitor';
          } else {
            c.plan = { ...payload.plan, at: t, by: uid };
            c.approvals.push({ step: 'plan', requestedAt: t, requestedBy: uid, status: 'pending' });
            c.status = 'planApproval'; ev('request', '계획 승인 요청');
          }
          break;
        }
        case 'requestClose':
          if (payload.result) { c.result = { ...payload.result, at: t, by: uid }; ev('result', '조치 결과 입력'); }
          c.closeRequest = { reason: payload.reason || '', at: t, by: uid };
          c.approvals.push({ step: 'close', requestedAt: t, requestedBy: uid, status: 'pending' });
          c.status = 'closeApproval'; ev('request', '종결 승인 요청'); break;
        case 'toPlan':
          c.status = 'review'; ev('decision', '지속 모니터링 → 조치 계획 작성으로 전환'); break;
        case 'approve':
        case 'reject': {
          if (!user || !user.lead) throw new Error('파트장만 승인·반려할 수 있습니다');
          const a = pending();
          if (!a) throw new Error('승인 대기 중인 요청이 없습니다');
          Object.assign(a, { status: action === 'approve' ? 'approved' : 'rejected', by: uid, at: t, comment: payload.comment || '' });
          const what = a.step === 'plan' ? '계획' : '종결';
          if (action === 'approve') {
            if (a.step === 'plan') c.status = 'inProgress';
            else { c.status = 'closed'; c.closedAt = t; }
            ev('approve', `파트장 ${what} 승인${payload.comment ? ` — ${payload.comment}` : ''}`);
          } else {
            if (a.step === 'plan') c.status = 'review'; else back();
            ev('reject', `파트장 ${what} 반려${payload.comment ? ` — ${payload.comment}` : ''}`);
          }
          break;
        }
        case 'withdraw': {
          const a = pending();
          if (a) { a.status = 'withdrawn'; a.at = t; }
          if (a && a.step === 'plan') c.status = 'review'; else back();
          ev('withdraw', '승인 요청 회수'); break;
        }
        case 'comment':
          ev('comment', payload.text || ''); break;
        default: throw new Error(`알 수 없는 처리: ${action}`);
      }
      MP.mock.casesDb.save();
      return mock(c);
    },

    /** 고장모드 코드 (kind: pump | motor). 공통 코드 포함 */
    getFailureModes(kind) {
      if (!isMock()) return http('/codes/failure-modes', { kind });
      return mock(MP.mock.failureModes.filter((m) => !kind || m.kind === kind || m.kind === 'common'));
    },

    /**
     * 유사 사례: 같은 발전소 다른 호기·과거 건 + 타 발전소 이력 (종결 건만)
     * 유사도 1 동일 모델·동일 계통 / 2 동일 모델 / 3 동일 설비유형·같은 고장모드
     * 반환: { items: [{ ...요약, match, matchLabel }], stats: { total, byMode: [{code,label,n}], resolved } }
     */
    async getSimilarCases(caseId) {
      if (!isMock()) return http(`/cases/${encodeURIComponent(caseId)}/similar`);
      const c = MP.mock.casesDb.get().cases.find((x) => x.id === caseId);
      const eq = MP.mock.equipment.find((e) => e.id === c.equipmentId);
      const model = MP.mock.modelOf(eq);
      const mode = c.analysis && c.analysis.failureMode;
      const plants = Object.fromEntries(MP.mock.plants.map((p) => [p.id, p.name]));
      const own = MP.mock.casesDb.get().cases.filter((x) => x.status === 'closed' && x.id !== c.id).map((x) => {
        const e = MP.mock.equipment.find((q) => q.id === x.equipmentId);
        return { ...x, plantName: plants[x.plantId], equipmentName: e.name, classCode: e.classCode, systemCode: e.systemCode, system: e.system, model: MP.mock.modelOf(e) };
      });
      const LABEL = { 1: '동일 모델·동일 계통', 2: '동일 모델', 3: '동일 설비유형·고장모드' };
      const items = [...own, ...MP.mock.fleetCases].map((x) => {
        let match = 0;
        if (x.model === model && x.systemCode === eq.systemCode) match = 1;
        else if (x.model === model) match = 2;
        else if (x.classCode === eq.classCode && mode && x.analysis && x.analysis.failureMode === mode) match = 3;
        return match ? { ...x, match, matchLabel: LABEL[match], sameTag: x.tagKey === c.tagKey } : null;
      }).filter(Boolean).sort((a, b) => a.match - b.match || (b.sameTag - a.sameTag) || (a.firstAt < b.firstAt ? 1 : -1));
      const byMode = {};
      items.forEach((x) => { const m = (x.result && x.result.causeConfirmed) || (x.analysis && x.analysis.failureMode); if (m) byMode[m] = (byMode[m] || 0) + 1; });
      const modeName = (code) => (MP.mock.failureModes.find((m) => m.code === code) || {}).label || code;
      return mock({
        model, items,
        stats: {
          total: items.length,
          byMode: Object.entries(byMode).sort((a, b) => b[1] - a[1]).map(([code, n]) => ({ code, label: modeName(code), n })),
        },
      });
    },

    /** 타 발전소 이력 1건 (전체 내용, 읽기 전용) */
    async getFleetCase(id) {
      if (!isMock()) return http(`/fleet/cases/${encodeURIComponent(id)}`);
      return mock(MP.mock.fleetCases.find((x) => x.id === id) || null);
    },

    /* ---------------- 예측감시 (GPR) — 2026-12-19 ---------------- */

    /**
     * 호기의 현재 운전조건 (예측 모델 입력)
     * 반환: { at, inputs: [{ key, label, unit, digits, value, min, max }], inRange, similarHours, trainHours }
     *   min·max = 학습 기간에 나온 범위. inRange = 모든 입력이 학습 범위 안 (밖이면 판정 보류)
     */
    async getEnvironment(plantId) {
      if (!isMock()) return http(`/plants/${encodeURIComponent(plantId)}/environment`);
      return mock(MP.mock.prediction.environment(plantId));
    },

    /**
     * 기기의 태그별 예측 결과 (지금 시각)
     * 반환: { env, rows: [{ ...계측 포인트, mu, sd, z, level, model }] } — rows 는 |z| 큰 순
     *   level = 참고 판정 (최근 onDelayHours 시간 모두 넘을 때). 기기 상태에는 넣지 않음 (config.predict.reference)
     */
    async getPrediction(id) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/prediction`);
      const eq = MP.mock.equipment.find((e) => e.id === id);
      if (!eq) return mock(null);
      const P = MP.mock.prediction;
      const cfg = P.getConfig(eq.id);
      const env = P.environment(eq.plantId, MP.mock.NOW, cfg);
      const rows = eq.status === 'unknown' ? [] : MP.mock.measurements.points(eq).map((p) => {
        const c = P.current(eq, p);
        const level = env.inRange ? c.level : 'unknown';
        return { ...p, effect: undefined, mu: c.mu, sd: c.sd, z: c.z, level, model: P.model(eq, p), contrib: P.contributions(eq, p, c.mu) };
      }).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
      return mock({ env, rows, config: cfg });
    },

    /** 기기의 예측 모델 학습 설정. 반환: { from, to, inputs[신호 키], trainedAt, by, custom } */
    async getTrainConfig(id) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/prediction/config`);
      return mock(MP.mock.prediction.getConfig(id));
    },

    /**
     * 모델 학습 및 예측 (기기 단위, 태그 모델 모두). cfg = { from, to, inputs[신호 키] }
     * 백엔드에서는 학습 작업을 돌리고 끝나면 새 예측 결과를 돌려줌. mock 은 설정만 저장 → 다음 조회부터 반영
     */
    async trainPredictModels(id, cfg) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/prediction/train`, cfg);
      const user = await this.getCurrentUser();
      return mock(MP.mock.prediction.trainWith(id, cfg, user && user.name));
    },

    /** 태그 예측 시계열. 반환: [[시각, 실측, 예측 μ, 예측 폭 σ], ...] */
    async getPredictSeries(id, key, from, to, maxPoints = 600) {
      if (!isMock()) return http(`/equipment/${encodeURIComponent(id)}/prediction/series`, { key, from, to, maxPoints });
      const eq = MP.mock.equipment.find((e) => e.id === id);
      const p = eq && MP.mock.measurements.points(eq).find((x) => x.key === key);
      return mock(p ? MP.mock.prediction.series(eq, p, from, to, maxPoints) : []);
    },

    /** 예측 경보 발생 건 (여러 기기). 반환 형식 = getTagEvents + source: 'predict' */
    async getPredictLog(ids, from, to) {
      if (!isMock()) return http('/prediction/events', { ids: ids.join(','), from, to });
      const out = ids.flatMap((id) => {
        const eq = MP.mock.equipment.find((e) => e.id === id);
        return eq ? MP.mock.prediction.events(eq, from, to) : [];
      });
      return mock(out.sort((a, b) => b.time - a.time));
    },

    /** 기기별 예측감시 참고 판정 (Dashboard·서랍 표시용). 반환: { 기기id: { level, z, key, item } } — 정상은 빠짐 */
    async getPredictStatus(ids) {
      if (!isMock()) return http('/prediction/status', { ids: ids.join(',') });
      const out = {};
      const order = ['normal', 'caution', 'alarm'];
      ids.forEach((id) => {
        const eq = MP.mock.equipment.find((e) => e.id === id);
        if (!eq || eq.status === 'unknown') return;
        MP.mock.measurements.points(eq).forEach((p) => {
          const c = MP.mock.prediction.current(eq, p);
          if (c.level === 'normal') return;
          const cur = out[id];
          if (!cur || order.indexOf(c.level) > order.indexOf(cur.level) || (c.level === cur.level && Math.abs(c.z) > Math.abs(cur.z))) out[id] = { level: c.level, z: c.z, key: p.key, item: p.item };
        });
      });
      return mock(out);
    },

    /**
     * 예측 모델 목록 (설정 › 예측 모델 관리). filter: { ids: 기기 id 배열 }
     * 반환: [{ ...model, equipmentName, plantId, item, part, tagId, unit, digits }]
     */
    async getModels(filter = {}) {
      if (!isMock()) return http('/prediction/models', filter.ids ? { ids: filter.ids.join(',') } : {});
      const eqs = MP.mock.equipment.filter((e) => e.status !== 'unknown' && (!filter.ids || filter.ids.includes(e.id)));
      return mock(eqs.flatMap((eq) => MP.mock.measurements.points(eq).map((p) => ({
        ...MP.mock.prediction.model(eq, p), equipmentName: eq.name, plantId: eq.plantId, item: p.item, part: p.part, tagId: p.tagId, unit: p.unit, digits: p.digits,
      }))));
    },

    /** 학습 범위 지도용 표본: 학습 기간 외부환경 (6시간 간격) */
    async getTrainingEnv(plantId) {
      if (!isMock()) return http(`/plants/${encodeURIComponent(plantId)}/environment/training`);
      return mock(MP.mock.prediction.trainEnv(plantId));
    },

    /**
     * 재학습 요청 · 승인 (승인 = 파트장). action: 'request' | 'approve' | 'reject'
     * 반환: 바뀐 요청 정보
     */
    async modelAction(modelId, action, payload = {}) {
      if (!isMock()) return http(`/prediction/models/${encodeURIComponent(modelId)}/${action}`, payload);
      const P = MP.mock.prediction;
      const user = await this.getCurrentUser();
      const now = MP.mock.NOW;
      if (action === 'request') return mock(P.setRequest(modelId, { status: 'requested', by: user.name, at: now, reason: payload.reason || '' }));
      if (action === 'approve') return mock(P.setRequest(modelId, { status: 'approved', approvedBy: user.name, approvedAt: now, trainFrom: now - 183 * 86400000, trainTo: now }));
      if (action === 'reject') return mock(P.setRequest(modelId, { status: 'rejected', approvedBy: user.name, approvedAt: now }));
      throw new Error(`알 수 없는 동작: ${action}`);
    },

    /** (mock 전용) 예측 모델 재학습 기록 초기화 */
    async resetModels() {
      if (isMock()) MP.mock.prediction.reset();
      return mock(true);
    },

    /** (mock 전용) 이력관리 예시 데이터 초기화 */
    async resetCases() {
      if (isMock()) MP.mock.casesDb.reset();
      return mock(true);
    },
  };
})(window.MyPlant);
