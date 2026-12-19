/* 가상 데이터: 경보·이벤트. 이상 사례(mock/equipment.js SCENARIO)가 있는 기기마다 1건씩 자동 생성
   level: 'alarm'(조치) | 'caution'(주의) — 기기 상태와 같음 · source: 'daily' | 'quarterly' */
(function (MP) {
  const MSG = {
    pump: {
      both: '상시감시: 토출압력 하한·구동측 진동 상한 2σ 이탈 (60일째 악화)',
      daily: '상시감시: 구동측 진동·베어링 온도 급상승 (3시간 전부터 3σ 초과)',
      dcaution: '상시감시: 펌프 베어링 온도 상승 (2σ 초과, 3시간 전부터)',
      qtrend: '분기감시: 구동측 진동·베어링 온도 증가 추세 (R² 약한 상관)',
      qfreq: '분기감시: 펌프 베어링 진동 간헐 경보 30일 초과 (현재는 정상)',
    },
    motor: {
      both: '상시감시: 권선·베어링 온도 상한 2σ 이탈 (60일째 악화)',
      daily: '상시감시: 구동측 베어링 진동 급상승 (3시간 전부터 3σ 초과)',
      dcaution: '상시감시: 구동측 베어링 온도 상승 (2σ 초과, 3시간 전부터)',
      qtrend: '분기감시: 구동측 베어링 진동·권선 온도 증가 추세 (R² 약한 상관)',
      qfreq: '분기감시: 구동측 베어링 진동 간헐 경보 30일 초과 (현재는 정상)',
    },
  };
  const TIME = { both: '06:10', daily: '10:05', dcaution: '10:20', qtrend: '00:30', qfreq: '00:30' }; // 분기감시는 매일 0시 30분 일괄 판정 (가정)
  let n = 0;
  // 'gpr' 사례는 상시·분기감시가 정상이라 경보 없음 (예측감시 참고 판정만) → 경보 문구가 있는 사례만 만듦
  MP.mock.alarms = MP.mock.equipment
    .filter((e) => e.scenario && TIME[e.scenario])
    .map((e) => {
      n += 1;
      const kind = MP.config.equipmentClasses[e.classCode].kind;
      return {
        id: `AL-${String(n).padStart(4, '0')}`,
        plantId: e.plantId,
        equipmentId: e.id,
        level: e.status,
        source: e.scenario.startsWith('q') ? 'quarterly' : 'daily',
        time: `2026-12-17T${TIME[e.scenario]}:00+09:00`,
        message: (MSG[kind] || MSG.pump)[e.scenario],
        acknowledged: false,
      };
    })
    .sort((a, b) => (a.time < b.time ? 1 : -1));
})(window.MyPlant);
