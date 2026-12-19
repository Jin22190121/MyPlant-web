/* =========================================================
   가상 데이터: 발전소 기기 목록 (화면 확인용으로 지어낸 값)
   ---------------------------------------------------------
   계층 구조
     1) 호기      plantId     예: 2135 (새울 1호기)          ← mock/plants.js
     2) 설비유형  classCode   예: PPHC, PPVT, MTMV, MTRC     ← js/config.js equipmentClasses
     3) 계통      systemCode  예: 431, 461                   ← 아래 SYSTEMS
     4) 기능위치  id          예: 2135-431-M-PP01 / Component Cooling Water Pump 1A

   기능위치 형식: {호기}-{계통}-{분야}-{기기번호}
     분야: M(기계), E(전기)  /  기기번호: PP(펌프), MO(전동기) + 일련번호

   indicators (펌프 성능지표, 정격회전수 환산 기준)
     headRatio  : 양정비 H/Href(Q) [-]    effDiff : 효율차 η − ηref(Q) [%p]
     powerRatio : 동력비 P/Pref(Q) [-]    opPoint : 운전점 Q/Q_BEP [-]
   ========================================================= */
(function (MP) {
  // 계통 (번호 → 이름). 실제 번호 체계 확인 후 교체
  const SYSTEMS = {
    411: '원자로냉각재계통',
    421: '보조급수계통',
    431: '기기냉각수계통',
    441: '안전주입계통',
    461: '필수용수계통',
    465: '순환수계통',
  };
  MP.mock.systems = SYSTEMS;

  // 호기마다 같은 구성으로 기기를 만듦: [설비유형, 계통, 분야-번호, 영문 명칭, 정격]
  const TEMPLATE = [
    // 원자로냉각재펌프 전동기
    ['MTRC', 411, 'E-MO01', 'Reactor Coolant Pump Motor 1A', { power: 9000, speed: 1190 }],
    ['MTRC', 411, 'E-MO02', 'Reactor Coolant Pump Motor 1B', { power: 9000, speed: 1190 }],
    ['MTRC', 411, 'E-MO03', 'Reactor Coolant Pump Motor 2A', { power: 9000, speed: 1190 }],
    ['MTRC', 411, 'E-MO04', 'Reactor Coolant Pump Motor 2B', { power: 9000, speed: 1190 }],
    // 보조급수
    ['PPHC', 421, 'M-PP01', 'Auxiliary Feedwater Pump A', { flow: 150, head: 900, speed: 3570, power: 520 }],
    ['PPHC', 421, 'M-PP02', 'Auxiliary Feedwater Pump B', { flow: 150, head: 900, speed: 3570, power: 520 }],
    ['MTMV', 421, 'E-MO01', 'Auxiliary Feedwater Pump Motor A', { power: 600, speed: 3570 }],
    ['MTMV', 421, 'E-MO02', 'Auxiliary Feedwater Pump Motor B', { power: 600, speed: 3570 }],
    // 기기냉각수
    ['PPHC', 431, 'M-PP01', 'Component Cooling Water Pump 1A', { flow: 2500, head: 60, speed: 1780, power: 520 }],
    ['PPHC', 431, 'M-PP02', 'Component Cooling Water Pump 1B', { flow: 2500, head: 60, speed: 1780, power: 520 }],
    ['PPHC', 431, 'M-PP03', 'Component Cooling Water Pump 2A', { flow: 2500, head: 60, speed: 1780, power: 520 }],
    ['PPHC', 431, 'M-PP04', 'Component Cooling Water Pump 2B', { flow: 2500, head: 60, speed: 1780, power: 520 }],
    ['MTMV', 431, 'E-MO01', 'Component Cooling Water Pump Motor 1A', { power: 600, speed: 1780 }],
    ['MTMV', 431, 'E-MO02', 'Component Cooling Water Pump Motor 1B', { power: 600, speed: 1780 }],
    ['MTMV', 431, 'E-MO03', 'Component Cooling Water Pump Motor 2A', { power: 600, speed: 1780 }],
    ['MTMV', 431, 'E-MO04', 'Component Cooling Water Pump Motor 2B', { power: 600, speed: 1780 }],
    // 안전주입
    ['PPHC', 441, 'M-PP01', 'Safety Injection Pump 1', { flow: 300, head: 1500, speed: 3580, power: 1800 }],
    ['PPHC', 441, 'M-PP02', 'Safety Injection Pump 2', { flow: 300, head: 1500, speed: 3580, power: 1800 }],
    ['PPHC', 441, 'M-PP03', 'Safety Injection Pump 3', { flow: 300, head: 1500, speed: 3580, power: 1800 }],
    ['PPHC', 441, 'M-PP04', 'Safety Injection Pump 4', { flow: 300, head: 1500, speed: 3580, power: 1800 }],
    // 필수용수
    ['PPVT', 461, 'M-PP01', 'Essential Service Water Pump 1A', { flow: 4000, head: 45, speed: 1185, power: 700 }],
    ['PPVT', 461, 'M-PP02', 'Essential Service Water Pump 1B', { flow: 4000, head: 45, speed: 1185, power: 700 }],
    ['PPVT', 461, 'M-PP03', 'Essential Service Water Pump 2A', { flow: 4000, head: 45, speed: 1185, power: 700 }],
    ['PPVT', 461, 'M-PP04', 'Essential Service Water Pump 2B', { flow: 4000, head: 45, speed: 1185, power: 700 }],
    ['MTMV', 461, 'E-MO01', 'Essential Service Water Pump Motor 1A', { power: 800, speed: 1185 }],
    ['MTMV', 461, 'E-MO02', 'Essential Service Water Pump Motor 1B', { power: 800, speed: 1185 }],
    // 순환수
    ['PPVT', 465, 'M-PP01', 'Circulating Water Pump 1', { flow: 90000, head: 20, speed: 295, power: 6500 }],
    ['PPVT', 465, 'M-PP02', 'Circulating Water Pump 2', { flow: 90000, head: 20, speed: 295, power: 6500 }],
    ['PPVT', 465, 'M-PP03', 'Circulating Water Pump 3', { flow: 90000, head: 20, speed: 295, power: 6500 }],
    ['PPVT', 465, 'M-PP04', 'Circulating Water Pump 4', { flow: 90000, head: 20, speed: 295, power: 6500 }],
  ];

  /*
   * 이상 사례를 일부러 넣은 기기 (나머지는 정상). 모든 기기는 데이터가 있다고 가정 (2026-12-18)
   * 기기 상태(대시보드 타일 색) = 상시감시·분기감시 판정 중 높은 단계 (정상·주의·조치, 코드 normal·caution·alarm)
   *   상시감시: 2σ 초과 주의, 3σ(또는 설계범위) 초과 조치
   *   분기감시: R² 0.09~0.49 주의, R² ≥ 0.49 또는 경보 일수 분기 30일 초과 조치
   * 사례: both(상시+분기 모두 조치), daily(상시만 조치), dcaution(상시만 주의),
   *       qtrend(분기만 주의·약한 추세), qfreq(분기만 조치·다빈도), gpr(예측감시만 이상 — 기기 상태는 정상) — 계측값 변화는 mock/measurements.js EFFECTS
   */
  const SCENARIO = {
    '2135-431-M-PP02': 'both',
    '2135-465-M-PP04': 'daily',
    '2135-461-E-MO02': 'both',
    '2135-461-E-MO01': 'daily',
    '2135-421-M-PP02': 'qtrend',
    '2135-411-E-MO03': 'qtrend',
    '2135-461-M-PP03': 'qfreq',
    '2235-431-E-MO04': 'qfreq',
    '2235-461-M-PP01': 'both',
    '2235-431-M-PP02': 'daily',
    '2235-411-E-MO02': 'qtrend',
    '2135-431-M-PP04': 'dcaution',
    '2235-461-E-MO01': 'dcaution',
    '2135-431-M-PP01': 'gpr', // 예측감시만 이상 (2026-12-19): 상시감시는 정상인데 운전조건 대비로는 높음
  };
  const SCENARIO_STATUS = { both: 'alarm', daily: 'alarm', dcaution: 'caution', qtrend: 'caution', qfreq: 'alarm', gpr: 'normal' };
  const STATUS = Object.fromEntries(Object.entries(SCENARIO).map(([id, sc]) => [id, SCENARIO_STATUS[sc]]));
  // 데이터 없는 대기 기기(441 안전주입, 2호기 421 보조급수)는 목록에서 제외 — 모든 기기는 데이터가 있다고 가정 (2026-12-18 사용자 결정)
  const STANDBY_SYSTEMS = [441, 421];

  // 운전 상태 (운전중 run / 정지 stop / 정비중 maint). 적지 않은 기기는 운전중. 이상 사례 기기는 모두 운전중
  //  ※ 화면 확인용 가정. 실제로는 운전 신호(차단기 투입·회전수)나 작업 지시(정비 중)로 정해짐
  const OP_STATE = {
    '2135-421-M-PP01': 'stop', '2135-421-E-MO01': 'stop',      // 보조급수 A 대기
    '2135-431-M-PP03': 'stop', '2135-431-E-MO03': 'stop',      // 기기냉각수 2A 대기
    '2135-461-M-PP04': 'stop',                                 // 필수용수 2B 대기
    '2235-431-M-PP03': 'stop',
    '2135-465-M-PP02': 'maint',                                // 순환수 2 계획 정비
    '2235-461-M-PP04': 'maint', '2235-461-E-MO02': 'maint',
  };

  // 상태별 대표 성능지표 (화면 확인용)
  const INDICATORS = {
    normal: { headRatio: 0.99, effDiff: -0.6, powerRatio: 1.01, opPoint: 0.98 },
    caution: { headRatio: 0.98, effDiff: -3.3, powerRatio: 1.02, opPoint: 0.94 }, // 효율비 ≈ 양정비/동력비 = 0.96 → 효율차 약 −3%p (주의)
    alarm: { headRatio: 0.94, effDiff: -5.6, powerRatio: 1.08, opPoint: 1.05 },
  };

  const list = [];
  MP.mock.plants.forEach((plant) => {
    TEMPLATE.forEach(([classCode, sys, no, name, rated]) => {
      const id = `${plant.code}-${sys}-${no}`;
      let status = STATUS[id] || 'normal';
      const standby = STANDBY_SYSTEMS.includes(sys) && !(plant.code === '2135' && sys === 421);
      if (standby && !STATUS[id]) return; // 제외
      const isPump = MP.config.equipmentClasses[classCode].kind === 'pump';
      list.push({
        id,
        tag: id,
        name,
        plantId: plant.id,
        classCode,
        systemCode: String(sys),
        system: SYSTEMS[sys],
        status,
        opState: OP_STATE[id] || 'run', // 운전 상태 (js/config.js opStates)
        scenario: SCENARIO[id] || null, // 이상 사례 (화면 확인용 가상 정보)
        updatedAt: status === 'unknown' ? '2026-12-10T09:00:00+09:00' : '2026-12-17T13:00:00+09:00',
        rated,
        indicators: isPump && INDICATORS[status] ? { ...INDICATORS[status] } : null,
      });
    });
  });

  MP.mock.equipment = list;
})(window.MyPlant);
