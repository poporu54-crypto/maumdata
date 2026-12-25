/**
 * 2026년 4대보험 근로자 부담률 기준 예상 세후 월 실수령액 근사 계산기
 * - 국민연금: 4.75% (기준소득월액 하한 40만원 ~ 상한 637만원 반영)
 * - 건강보험: 3.595%
 * - 장기요양보험: 건강보험료의 13.14% (전체 13.14% 중 노사 절반 -> 근로자 건강보험료 × 6.57%... 즉 근로자 건보료 × 13.14%)
 * - 고용보험(실업급여): 0.9%
 * - 근로소득세 + 지방소득세(10%): 부양가족 1인(본인) 기본 간이 누진 근사
 */
export interface NetMonthlySalaryEstimate {
  annualManwon: number;
  grossMonthlyWon: number;
  nationalPensionWon: number;
  healthInsuranceWon: number;
  longTermCareWon: number;
  employmentInsuranceWon: number;
  incomeTaxWon: number;
  localIncomeTaxWon: number;
  totalDeductionWon: number;
  netMonthlyWon: number;
  netMonthlyManwon: number;
}

const NPS_EMPLOYEE_RATE_2026 = 0.0475;
const NPS_BASE_MIN_WON = 400_000;
const NPS_BASE_MAX_WON = 6_370_000;
const HEALTH_EMPLOYEE_RATE_2026 = 0.03595;
const LTC_RATIO_OF_HEALTH_2026 = 0.1314; // 근로자 건보료 × 13.14% (= 전체 건보료 × 6.57%)
const EMPLOYMENT_EMPLOYEE_RATE_2026 = 0.009;
const NON_TAXABLE_MEAL_WON = 200_000;

function floor10(won: number): number {
  return Math.floor(Math.max(0, won) / 10) * 10;
}

function approximateAnnualIncomeTaxWon(taxableAnnualWon: number): number {
  if (taxableAnnualWon <= 0) return 0;

  // 근로소득공제 (소득세법 제47조)
  let earnedDeduction = 0;
  if (taxableAnnualWon <= 5_000_000) {
    earnedDeduction = taxableAnnualWon * 0.7;
  } else if (taxableAnnualWon <= 15_000_000) {
    earnedDeduction = 3_500_000 + (taxableAnnualWon - 5_000_000) * 0.4;
  } else if (taxableAnnualWon <= 45_000_000) {
    earnedDeduction = 7_500_000 + (taxableAnnualWon - 15_000_000) * 0.15;
  } else if (taxableAnnualWon <= 100_000_000) {
    earnedDeduction = 12_000_000 + (taxableAnnualWon - 45_000_000) * 0.05;
  } else {
    earnedDeduction = Math.min(20_000_000, 14_750_000 + (taxableAnnualWon - 100_000_000) * 0.02);
  }

  // 기본공제(본인 1인 150만원) + 국민연금 소득공제 근사 + 표준세액공제 등 반영
  const baseDeduction = 1_500_000;
  const approxSocialDeduction = Math.min(3_600_000, taxableAnnualWon * 0.0475);
  const taxBase = Math.max(0, taxableAnnualWon - earnedDeduction - baseDeduction - approxSocialDeduction);

  // 종합소득 과세표준 누진세율표
  let calculatedTax = 0;
  if (taxBase <= 14_000_000) {
    calculatedTax = taxBase * 0.06;
  } else if (taxBase <= 50_000_000) {
    calculatedTax = 840_000 + (taxBase - 14_000_000) * 0.15;
  } else if (taxBase <= 88_000_000) {
    calculatedTax = 6_240_000 + (taxBase - 50_000_000) * 0.24;
  } else if (taxBase <= 150_000_000) {
    calculatedTax = 15_360_000 + (taxBase - 88_000_000) * 0.35;
  } else if (taxBase <= 300_000_000) {
    calculatedTax = 37_060_000 + (taxBase - 150_000_000) * 0.38;
  } else {
    calculatedTax = 94_060_000 + (taxBase - 300_000_000) * 0.4;
  }

  // 근로소득세액공제 (간이 근사)
  const rawCredit =
    calculatedTax <= 1_300_000
      ? calculatedTax * 0.55
      : 715_000 + (calculatedTax - 1_300_000) * 0.3;
  const creditCap = taxableAnnualWon <= 33_000_000 ? 740_000 : taxableAnnualWon <= 70_000_000 ? 660_000 : 500_000;
  const taxCredit = Math.min(rawCredit, creditCap);

  return Math.max(0, calculatedTax - taxCredit);
}

export function estimateNetMonthlySalary2026(annualManwon: number): NetMonthlySalaryEstimate | null {
  if (!Number.isFinite(annualManwon) || annualManwon <= 0) return null;

  const grossMonthlyWon = Math.round((annualManwon * 10_000) / 12);
  const taxableMonthlyWon = Math.max(0, grossMonthlyWon - NON_TAXABLE_MEAL_WON);

  const npsBase = Math.min(NPS_BASE_MAX_WON, Math.max(NPS_BASE_MIN_WON, taxableMonthlyWon));
  const nationalPensionWon = floor10(npsBase * NPS_EMPLOYEE_RATE_2026);
  const healthInsuranceWon = floor10(taxableMonthlyWon * HEALTH_EMPLOYEE_RATE_2026);
  const longTermCareWon = floor10(healthInsuranceWon * LTC_RATIO_OF_HEALTH_2026);
  const employmentInsuranceWon = floor10(taxableMonthlyWon * EMPLOYMENT_EMPLOYEE_RATE_2026);

  const incomeTaxWon = floor10(approximateAnnualIncomeTaxWon(taxableMonthlyWon * 12) / 12);
  const localIncomeTaxWon = floor10(incomeTaxWon * 0.1);

  const totalDeductionWon =
    nationalPensionWon +
    healthInsuranceWon +
    longTermCareWon +
    employmentInsuranceWon +
    incomeTaxWon +
    localIncomeTaxWon;
  const netMonthlyWon = Math.max(0, grossMonthlyWon - totalDeductionWon);

  return {
    annualManwon,
    grossMonthlyWon,
    nationalPensionWon,
    healthInsuranceWon,
    longTermCareWon,
    employmentInsuranceWon,
    incomeTaxWon,
    localIncomeTaxWon,
    totalDeductionWon,
    netMonthlyWon,
    netMonthlyManwon: Math.round(netMonthlyWon / 10_000),
  };
}
