/* =========================================================
   config.js — 앱 전체 설정. 가장 먼저 불러오는 스크립트.
   * 메뉴 순서·이름, 상태 표시명, 데이터 모드를 여기서 바꿉니다.
   * 코드에 익숙하지 않은 팀원도 이 파일은 고칠 수 있도록 단순하게 유지.
   ========================================================= */
window.MyPlant = window.MyPlant || { core: {}, components: {}, pages: {}, mock: {}, statusTabs: {} };

MyPlant.config = {
  appName: 'My 발전소',
  version: '0.1.0',

  // 'mock' : mock/ 폴더의 가짜 데이터 사용 (현재)
  // 'api'  : 백엔드 연동 후 전환 (js/core/api.js 참고)
  dataMode: 'mock',
  apiBaseUrl: '/api',

  // 첫 화면
  defaultRoute: '/dashboard',

  // 상단 주 메뉴 (2026-12-18 개편). path 는 js/pages/*.js 의 path 와 같아야 함
  //  icon  = js/components/icons.js 의 이름
  //  match = 이 메뉴를 켜 둘 주소들 (하위 화면 포함)
  //  badge = 'todo'(내가 처리할 이력 건 수) | 'alarms'(내 기기 진행 중 경보 수)
  menu: [
    { path: '/dashboard', label: 'Dashboard', icon: 'dashboard', match: ['/dashboard'] },
    { path: '/status', label: '상태감시', icon: 'monitor', match: ['/status', '/equipment', '/performance'] },
    { path: '/alarms', label: '경보기록', icon: 'alarms', match: ['/alarms'], badge: 'alarms' },
    { path: '/cases', label: '이력관리', icon: 'cases', match: ['/cases', '/cases-summary'], badge: 'todo' },
    { path: '/ai', label: 'AI검색', icon: 'sparkles', match: ['/ai'], accent: true },
  ],
  // 오른쪽 위 담당자 메뉴 (자주 쓰지 않는 개인·관리 화면). dev: true = 개발 모드에서만 보임
  userMenu: [ // 상단 오른쪽 설정(⚙) 버튼 메뉴 (2026-12-21: 담당자 메뉴에서 분리)
    { path: '/my-equipment', label: '내 기기 설정', icon: 'star' },
    { path: '/settings', label: '설정', icon: 'settings' },
    // 예측감시 모델 전체 관리 (관리자·파트장용, 2026-12-19 결정: 상단 메뉴가 아닌 설정 아래)
    { path: '/prediction-models', label: '예측 모델 관리', icon: 'model', group: '설정' },
    { path: '/styleguide', label: '스타일 가이드', icon: 'palette', dev: true },
  ],
  devMode: true, // true: 스타일 가이드 등 개발용 메뉴 표시 (운영 배포 시 false)

  // 이력관리 메뉴 안의 탭 (각 탭 = 기존 화면 주소)
  caseSections: [
    { id: 'todo', label: '처리할 일', href: '#/cases' },
    { id: 'all', label: '전체 이력', href: '#/cases?scope=all&status=all' },
    { id: 'report', label: '보고서', href: '#/cases-summary' },
  ],

  // 경보기록: 기본 조회 기간(일), 한 번에 조회할 수 있는 최대 기간(일)
  alarmLog: { defaultDays: 7, maxDays: 92 },

  // 운전 상태 (모든 기기). 감시 판정과 별개로 표시만 함
  opStates: {
    run:   { label: '운전중', icon: 'op-run' },
    stop:  { label: '정지',   icon: 'op-stop' },
    maint: { label: '정비중', icon: 'op-maint' },
  },

  // 기기 상태 코드 → 화면 표시 (색은 assets/css/tokens.css 의 --status-*)
  status: {
    // desc = 기기 상태 판정 정의 (2026-12-17): 경보 = 상시감시 이상, 주의 = 분기감시만 이상
    normal: { label: '정상', desc: '상시·분기감시 모두 정상' },
    // 기기 상태 = 상시감시·분기감시 판정 중 높은 단계 (2026-12-18). 'alarm' 코드는 그대로, 화면 이름만 '조치'
    caution: { label: '주의', desc: '살펴볼 필요 — 상시 2σ 초과 또는 분기 추세 약한 상관(R² 0.09~0.49)' },
    alarm: { label: '조치', desc: '즉시 확인·조치 필요 — 상시 3σ 초과, 분기 경보 일수 초과 또는 강한 상관(R² ≥ 0.49)' },
    unknown: { label: '데이터 없음', desc: '대기 기기 등 최근 데이터 없음' },
  },

  // 상태감시 화면의 탭 (순서 = 화면 표시 순서). 파일: js/pages/equipment-status/tab-*.js · 'cases' = 이 기기의 이력
  statusTabs: ['all', 'overview', 'daily', 'quarterly', 'predict', 'performance', 'cases'], // predict = 예측감시 (분기감시 옆, 2026-12-19)
  statusDefaultTab: 'all', // 기기 상태를 처음 열 때 보여줄 탭

  // 계측 태그(PI 신호) 경보 범위 = 기준기간 평균 μ ± k·σ  (2026-12-17 결정: k = 2)
  // 상시감시 3단계: |z| ≤ 2σ 정상 · 2σ 초과 주의 · 3σ 초과 조치   (3σ 는 Claude 제안, 확인 필요)
  tagAlarm: {
    sigma: 2,
    actionSigma: 3,
    onDelayHours: 3,   // 경보 발생 인정: 경보범위 밖이 이 시간(1시간 값 기준) 이상 계속될 때 (순간 튐 제외, Claude 가정)
    offDelayHours: 12, // 해제 인정: 범위 안이 이 시간 이상 계속될 때. 그 전에 다시 벗어나면 같은 건 (깜빡임 방지, 2026-12-21 Claude 가정)
    eventDays: 3,      // 상시감시 '경보 발생 이력'에 보여줄 기간 (오늘 포함 최근 3일)
    // 기준기간: 정상운전 이력 구간 (오늘 기준 며칠 전 ~ 며칠 전). 분기감시 대상 기간(최근 90일)과 겹치지 않게 함
    baselineFromDaysAgo: 365,
    baselineToDaysAgo: 91,
  },

  // 분기감시 판정 3단계 (정상·주의·조치) — 태그별로 ①②중 높은 단계  (2026-12-17·18 결정)
  quarterly: {
    // ① 다빈도·지속 경보: 일별 값이 경보범위 밖인 날이 분기(90일) 중 이 값 '초과'이면 freqLevel (반기 180일은 60일)
    alarmDaysPerQuarter: 30,
    freqLevel: 'alarm', // 다빈도 경보의 단계 — '조치' (Claude 가정, 확인 필요)
    // ② 추세: 선형회귀(값 vs 시간) 결정계수 R² 구간별 단계
    r2Threshold: 0.09,
    r2Bands: [
      { min: 0, label: '상관 거의 없음', level: 'normal' },
      { min: 0.09, label: '약한 상관', level: 'caution' },
      { min: 0.49, label: '강한 상관', level: 'alarm' },
    ],
  },

  // 예측감시 (GPR, 가우시안 프로세스 회귀) — 2026-12-19 사용자 결정: 탭 이름 '예측감시', 분기감시 옆, 검증 기간 동안 참고 표시만
  //  · 태그마다 모델 1개: 입력 = 외부환경 5개 → 출력 = 예측값 μ(x) 와 예측 폭 σ(x)
  //  · 잔차 z = (실측 − μ) ÷ σ. 판정 기준은 상시감시와 같은 2σ 주의 · 3σ 조치, 지속 조건 onDelayHours
  //  · reference: true = 참고 판정. 기기 상태(정상·주의·조치)와 Dashboard 타일 색에는 넣지 않음
  //  · 아래 숫자 중 커널·학습기간·지속시간·적중률 기준은 Claude 가정 (docs/backlog.md)
  predict: {
    reference: true,
    cautionSigma: 2,
    actionSigma: 3,
    onDelayHours: 3,
    eventDays: 3,           // 탭의 '예측 경보 발생'에 보여줄 기간
    kernel: '거리 기반(RBF) + 입력별 길이(ARD) + 측정 잡음',
    trainMonths: 6,         // 최근 정상운전 6개월로 학습 (정비 직후 7일·정지·기동 구간 제외)
    hitTarget: 95,          // 95% 예측 범위 적중률 목표 (%)
    retrainBelow: 90,       // 적중률이 이 값 아래면 재학습 권장
    outOfRangeRatio: 2,     // σ(x) 가 학습 평균의 이 배수를 넘으면 '학습 범위 밖 · 판정 보류'
    inputs: [
      { key: 'sea', label: '해수온도', unit: '°C', digits: 1 },
      { key: 'rx', label: '원자로 출력', unit: '%', digits: 1 },
      { key: 'tg', label: '터빈 출력', unit: 'MWe', digits: 0 },
      { key: 'tavg', label: 'T_avg', unit: '°C', digits: 1, html: 'T<sub>avg</sub>' },
      { key: 'ms', label: '주증기(MS) 유량', unit: 't/h', digits: 0 },
    ],
  },

  // 펌프 성능 판정 기준 ※ 예시값 (연구·현장 협의 후 확정 필요)
  perfCriteria: {
    headRatio: { caution: 0.97, alarm: 0.95, dir: 'low' },   // 양정비: 낮을수록 나쁨
    effDiff: { caution: -3, alarm: -5, dir: 'low' },         // 효율차 %p
    powerRatio: { caution: 1.04, alarm: 1.07, dir: 'high' }, // 동력비: 높을수록 나쁨
    opPoint: { min: 0.7, max: 1.2 },                          // 운전점 Q/Q_BEP 권장 범위
    // 진단 지도(양정비×동력비) 구간 경계
    mapHead: { low: 0.97, high: 1.03 },
    mapPower: { low: 0.96, high: 1.04 },
  },

  // 이력관리 (주의·조치 발생 → 검토 → 판단 → 조치 → 종결). 2026-12-18 사용자 결정
  //  · 이력 건은 주의·조치가 뜨면 자동 생성, 같은 기기·같은 태그는 한 건 (상시·분기 함께)
  //  · 조치 계획과 종결은 파트장 승인
  //  · 지속 모니터링은 'N일째 무경보'만 보여주고, 종결은 담당자가 판단해 요청
  cases: {
    statuses: {
      new:           { label: '검토 대기',      tone: 'alarm',   desc: '자동 생성됨, 담당자 검토 전' },
      review:        { label: '검토 중',        tone: 'caution', desc: '담당자가 근거를 보고 분석 중' },
      monitor:       { label: '지속 모니터링',  tone: 'info',    desc: '조치 없이 지켜봄 (무경보 일수 표시)' },
      planApproval:  { label: '계획 승인 대기', tone: 'approve', desc: '조치 계획 — 파트장 승인 필요' },
      inProgress:    { label: '조치 진행',      tone: 'info',    desc: '승인된 계획대로 조치 중, 완료 후 결과 입력' },
      closeApproval: { label: '종결 승인 대기', tone: 'approve', desc: '종결 — 파트장 승인 필요' },
      closed:        { label: '종결',           tone: 'done',    desc: '처리 완료' },
    },
    open: ['new', 'review', 'monitor', 'planApproval', 'inProgress', 'closeApproval'],
    // 판단 3가지
    decisions: {
      close:   { label: '조치 불요 — 종결', desc: '오경보·일시 현상 등. 사유를 적고 파트장 승인 후 종결' },
      monitor: { label: '지속 모니터링',    desc: '당장 조치 없이 지켜봄. 무경보 일수를 보고 담당자가 종결' },
      plan:    { label: '조치 계획 수립',   desc: '점검·정비 등 조치. 파트장 승인 후 진행' },
    },
    actionTypes: ['점검', '분해 정비', '부품 교체', '윤활 (급유·교체)', '정렬·밸런싱', '운전조건 조정', '계기 점검·교정', '기준값 재설정', '기타'],
    approverRole: '파트장',
  },

  // 위험도 순서 (대시보드 정렬·요약에 사용, 위험한 것부터)
  statusOrder: ['alarm', 'caution', 'unknown', 'normal'],

  // 설비유형 (기기 계층 2단계). kind: 화면 분기용 대분류 (pump → 성능 분석 가능)
  // ※ 설명(label)은 가정임. 실제 설비유형 코드 정의 확인 후 수정
  equipmentClasses: {
    // diagram: 기본 개요에 표시할 도면 파일 (assets/img/diagrams/). 실제 도면(svg/png)으로 교체 가능
    PPHC: { label: '수평 원심펌프', kind: 'pump', diagram: 'pump-horizontal.svg' },
    PPVT: { label: '수직 터빈펌프', kind: 'pump', diagram: 'pump-vertical.svg' },
    MTMV: { label: '고압 전동기', kind: 'motor', diagram: 'motor-horizontal.svg' },
    MTRC: { label: '원자로냉각재펌프 전동기', kind: 'motor', diagram: 'motor-vertical-rcp.svg' },
  },
};
