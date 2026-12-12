/**
 * 2026년 대한민국 국민연금공단(NPS) 공식 보험료율 및 기준소득월액 상·하한 상수 (단일 출처)
 *
 * - 2026년 1월 국민연금법 개정 시행: 총 보험료율 9.5% (사업주 4.75% + 근로자 4.75%)
 * - 2026년 7월 ~ 2027년 6월 기준소득월액 상한: 월 659만원 / 하한: 월 41만원
 */

export const NPS_CONTRIBUTION_RATE = 0.095;
export const NPS_CONTRIBUTION_RATE_PCT = 9.5;
export const NPS_MONTHLY_CAP_KRW = 6_590_000;
export const NPS_MONTHLY_FLOOR_KRW = 410_000;
export const NPS_ANNUAL_CAP_MANWON = Math.round((NPS_MONTHLY_CAP_KRW * 12) / 10_000);

export const NPS_STANDARD_LABEL =
  "2026년 국민연금 기준(보험료율 9.5%, 기준소득월액 상한 월 659만원)";
export const NPS_SHORT_CAP_LABEL = "월 659만원 상한";

/**
 * PostgreSQL 집계 쿼리용 국민연금 역산 연봉(만원) 단일 표현식 (TypeScript 계산식과 100% 일치)
 */
export const NPS_SQL_AVG_SALARY_MANWON_EXPR = `LEAST(${NPS_MONTHLY_CAP_KRW}, GREATEST(${NPS_MONTHLY_FLOOR_KRW}, (nps_chrg_amt::numeric / nps_sbscrb_nmps) / ${NPS_CONTRIBUTION_RATE})) * 12 / 10000`;

export interface EstimatedSalaryInfo {
  yearlyManwon: number;
  isCapped: boolean;
  isMinified: boolean;
  label: string;
  shortLabel: string;
}

/**
 * 국민연금 당월 고지총액(`npsChrgAmt`)과 가입자 수(`npsSbscrbNmps`)로부터
 * 2026년 공식 요율(9.5%) 및 기준소득월액 상·하한(월 659만원 / 41만원)을 적용해
 * 추정 평균연봉(만원)을 역산합니다.
 */
export function estimateAnnualSalaryManwonFromNps(
  npsChrgAmt: number | null | undefined,
  npsSbscrbNmps: number | null | undefined,
  minEmployees = 3
): EstimatedSalaryInfo | null {
  const emps = Number(npsSbscrbNmps || 0);
  const chrg = Number(npsChrgAmt || 0);
  if (emps < minEmployees || chrg <= 0) return null;

  let avgMonthly = chrg / emps / NPS_CONTRIBUTION_RATE;
  let isCapped = false;
  let isMinified = false;

  if (avgMonthly >= NPS_MONTHLY_CAP_KRW) {
    isCapped = true;
    avgMonthly = NPS_MONTHLY_CAP_KRW;
  } else if (avgMonthly <= NPS_MONTHLY_FLOOR_KRW) {
    isMinified = true;
    avgMonthly = NPS_MONTHLY_FLOOR_KRW;
  }

  const yearlyManwon = Math.min(
    NPS_ANNUAL_CAP_MANWON,
    Math.round((avgMonthly * 12) / 10_000)
  );
  const capLabel = NPS_ANNUAL_CAP_MANWON.toLocaleString("ko-KR");

  const label = isCapped
    ? `${capLabel}만원 이상 (상한)`
    : isMinified
      ? "2,400만원 미만"
      : `${yearlyManwon.toLocaleString("ko-KR")}만원`;

  const shortLabel = isCapped
    ? `${capLabel}만원+`
    : isMinified
      ? "2,400만원-"
      : `${yearlyManwon.toLocaleString("ko-KR")}만원`;

  return { yearlyManwon, isCapped, isMinified, label, shortLabel };
}
