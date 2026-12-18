/* utils.js — 여러 곳에서 쓰는 작은 도우미 함수 (화면과 무관한 순수 함수만) */
(function (MP) {
  const utils = {};

  /** HTML 특수문자 이스케이프. 데이터 값을 화면에 넣을 때 항상 사용 */
  utils.esc = function (value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  /** 숫자 서식: fmt(1234.5, 1) → "1,234.5", 값이 없으면 "-" */
  utils.fmt = function (n, digits = 0) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
    return Number(n).toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };

  /** 날짜 서식: "2026-12-17 13:05" */
  utils.fmtDate = function (value) {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return '-';
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  /** 상태 코드 → 표시 이름 */
  utils.statusLabel = function (code) {
    return (MP.config.status[code] || MP.config.status.unknown).label;
  };

  /** 설비유형 코드 → "PPHC 수평 원심펌프" */
  utils.classLabel = function (code) {
    const c = MP.config.equipmentClasses[code];
    return c ? `${code} ${c.label}` : code;
  };

  /** 설비유형 코드 → 대분류 ('pump' | 'motor' …) */
  utils.classKind = function (code) {
    return (MP.config.equipmentClasses[code] || {}).kind || '';
  };

  /** 상태 위험도 순위 (작을수록 위험) */
  utils.statusRank = function (code) {
    const i = MP.config.statusOrder.indexOf(code);
    return i < 0 ? 99 : i;
  };

  MP.core.utils = utils;
})(window.MyPlant);
