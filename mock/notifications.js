/* =========================================================
   가상 데이터: CMTAS 통지 (Dashboard 타일 '통지 N건' → 'CMTAS 통지조회' 팝업)
   * CMTAS = 설비 정비 관리 시스템. 실제 연동 전까지 화면 확인용으로 지어낸 값 (2026-12-24)
   * 기기마다 0~4건을 고정 규칙(기능위치 해시)으로 만들고, mock/failure-history.js 의 고장·정비 이력도 통지로 넣음
   * 통지번호·설비번호·고장부품 코드·고장원인 코드는 모두 가상 체계 — 실제 코드표를 받으면 PARTS·CAUSES 만 교체
   * 항목: no 통지번호 · equipNo 설비번호 · equipName 설비명 · text 통지내역 · issued 통지발행일 · done 통지완료일('' = 미완료)
   *       partCode/partName 고장부품 · causeCode/causeName 고장원인
   ========================================================= */
(function (MP) {
  // 고장부품 (가상 코드): [코드, 이름, 어울리는 고장원인 코드, 통지내역 예시]
  const PARTS = {
    pump: [
      ['PBRG', '펌프 베어링', ['CA01', 'CA05', 'CA02'], ['베어링 진동 증가로 점검 요청', '베어링 온도 상승, 윤활유 상태 점검', '베어링 이음 발생 점검']],
      ['PSEL', '메커니컬 씰', ['CA01', 'CA02', 'CA03'], ['메커니컬 씰 누설 발생', '씰 냉각수 유량 저하 점검']],
      ['PIMP', '임펠러', ['CA01', 'CA07'], ['토출압력 저하, 임펠러 상태 점검', '임펠러 마모 확인 및 교체']],
      ['PWRG', '웨어링', ['CA01'], ['웨어링 간극 측정 및 교체', '유량 대비 양정 저하 — 웨어링 점검']],
      ['PCPL', '커플링', ['CA04', 'CA02'], ['커플링 정렬 불량 점검', '커플링 고무 손상 교체']],
      ['PSTR', '흡입 스트레이너', ['CA03'], ['흡입 스트레이너 차압 상승, 청소', '흡입측 이물질 제거']],
      ['PCSG', '케이싱', ['CA06', 'CA07', 'CA09'], ['케이싱 플랜지 미세 누설 점검']],
    ],
    motor: [
      ['MBRG', '전동기 베어링', ['CA01', 'CA05'], ['전동기 베어링 진동 증가 점검', '전동기 베어링 그리스 보충']],
      ['MWDG', '고정자 권선', ['CA02'], ['권선 온도 상승 점검', '절연저항 측정 결과 저하 — 정밀 점검']],
      ['MFAN', '냉각팬', ['CA03', 'CA06'], ['냉각팬 소음 발생 점검', '공기 필터 막힘 청소']],
      ['MTRM', '단자함', ['CA06'], ['단자함 체결부 과열 점검']],
    ],
    common: [['INST', '계기(전송기)', ['CA02', 'CA09'], ['압력 전송기 지시 불안정, 교정', '온도 계기 지시 오류 점검']]],
  };
  // 고장원인 (가상 코드)
  const CAUSES = [
    ['CA01', '마모'], ['CA02', '노화·열화'], ['CA03', '이물질 유입'], ['CA04', '정렬 불량'],
    ['CA05', '윤활 불량'], ['CA06', '체결 이완'], ['CA07', '부식'], ['CA09', '원인 미상'],
  ];
  // 고장·정비 이력의 고장모드 → 고장부품·원인
  const FROM_HISTORY = {
    '베어링 진동 증가': ['PBRG', 'CA05'], '메커니컬 씰 누설': ['PSEL', 'CA01'], '토출압력 저하': ['PSTR', 'CA03'],
    '진동 경향 증가': ['PCPL', 'CA04'], '베어링 온도 상승': ['PBRG', 'CA05'], '임펠러 마모': ['PIMP', 'CA01'],
  };

  const NOW = Date.parse('2026-12-17T13:00:00+09:00');
  const D = 86400000;
  const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const rnd = (seed) => { let x = seed || 1; return () => ((x = (x * 1103515245 + 12345) >>> 0) / 4294967296); };
  const day = (t) => { const d = new Date(t + 9 * 3600000); return d.toISOString().slice(0, 10); };
  const allParts = Object.values(PARTS).flat();
  const part = (code) => allParts.find((p) => p[0] === code);
  const cause = (code) => CAUSES.find((c) => c[0] === code);

  const list = [];
  let seq = 0;
  MP.mock.equipment.forEach((eq) => {
    const kind = MP.config.equipmentClasses[eq.classCode].kind === 'motor' ? 'motor' : 'pump';
    const h = hash(eq.id);
    const r = rnd(h);
    const equipNo = String(10000000 + (h % 900000) * 7 + 3).slice(0, 8);
    const base = { equipmentId: eq.id, plantId: eq.plantId, equipNo, equipName: eq.name };
    const rows = [];
    // 고장·정비 이력에서 온 통지
    (MP.mock.failureHistory || []).filter((f) => f.equipmentId === eq.id && f.type !== '예방정비').forEach((f) => {
      const [pc, cc] = FROM_HISTORY[f.mode] || [kind === 'motor' ? 'MBRG' : 'PBRG', 'CA09'];
      const t = Date.parse(f.date);
      rows.push({ text: `${f.mode} — ${f.action}`, t, doneDays: Math.max(1, Math.ceil(f.downtimeH / 8)), pc, cc, open: /예정|대기/.test(f.action) });
    });
    // 고정 규칙으로 만든 통지 0~4건 (일부 기기는 0건)
    const n = h % 5 === 4 ? 0 : h % 4;
    for (let i = 0; i < n; i += 1) {
      const pool = r() < 0.15 ? PARTS.common : PARTS[kind];
      const p = pool[Math.floor(r() * pool.length)];
      const t = NOW - Math.floor(20 + r() * 1000) * D;
      rows.push({ text: p[3][Math.floor(r() * p[3].length)], t, doneDays: 1 + Math.floor(r() * 20), pc: p[0], cc: p[2][Math.floor(r() * p[2].length)], open: false });
    }
    rows.sort((a, b) => b.t - a.t).forEach((x) => {
      seq += 1;
      const p = part(x.pc), c = cause(x.cc);
      list.push({
        ...base,
        no: String(20000000 + ((h + seq * 7919) % 9000000)),
        text: x.text,
        issued: day(x.t),
        done: x.open ? '' : day(Math.min(x.t + x.doneDays * D, NOW)),
        partCode: p[0], partName: p[1],
        causeCode: x.open ? '' : c[0], causeName: x.open ? '' : c[1],
      });
    });
  });

  MP.mock.notifications = list;
})(window.MyPlant);
