/**
 * 2026년 고용노동부 확정 고시 최저임금 · 주휴수당 실시간 검증 유틸
 * - 시간급: 10,320원 (2026.01.01 ~ 2026.12.31)
 * - 월 환산액(주 40시간, 유급 주휴 포함 월 209시간): 2,156,880원
 */
export const MIN_HOURLY_WAGE_2026 = 10_320;
export const MIN_MONTHLY_WAGE_2026 = 2_156_880;
export const STANDARD_MONTHLY_HOURS_2026 = 209;

export interface LaborWageValidationResult {
  applicable: boolean;
  salaryType: "월급" | "시급" | "일급";
  inputAmount: number;
  dailyWorkHours: number;
  breakMinutes: number;
  weeklyDays: number;
  weeklyWorkHours: number;
  hasWeeklyHolidayAllowance: boolean;
  weeklyPaidHolidayHours: number;
  monthlyPaidHours: number;
  effectiveHourlyWage: number;
  requiredMinAmount: number;
  diffAmount: number; // 양수: 여유, 음수: 미달
  isCompliant: boolean;
  breakRuleOk: boolean;
  requiredBreakMinutes: number;
  statusMessage: string;
}

function parseTimeMinutes(raw: unknown, fallbackMin: number): number {
  const s = String(raw || "").trim();
  const m = s.match(/(\d{1,2})\s*[:시]\s*(\d{0,2})/);
  if (!m) return fallbackMin;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 24 || min < 0 || min > 59) {
    return fallbackMin;
  }
  return h * 60 + min;
}

function parseWorkingDaysPerWeek(raw: unknown): number {
  const s = String(raw || "").trim();
  const m = s.match(/주\s*(\d+(?:\.\d+)?)\s*일/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 7) return n;
  }
  const dayChars = ["월", "화", "수", "목", "금", "토", "일"];
  if (s.includes("월요일부터") && s.includes("금요일")) return 5;
  if (s.includes("월요일부터") && s.includes("토요일")) return 6;
  const matched = dayChars.filter((d) => s.includes(d));
  if (matched.length >= 1 && matched.length <= 7) return matched.length;
  return 5;
}

function parseWonAmount(raw: unknown): number {
  const digits = String(raw || "").replace(/[^0-9]/g, "");
  if (!digits) return 0;
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

export function validateContractWage2026(data: Record<string, any>): LaborWageValidationResult {
  const rawType = String(data.salaryType || "월급").trim();
  const salaryType: "월급" | "시급" | "일급" =
    rawType.includes("시급") ? "시급" : rawType.includes("일급") ? "일급" : "월급";

  const inputAmount = parseWonAmount(data.salaryAmt);

  const startMin = parseTimeMinutes(data.workTimeStart, 9 * 60);
  const endMin = parseTimeMinutes(data.workTimeEnd, 18 * 60);
  let grossMin = endMin - startMin;
  if (grossMin <= 0) grossMin += 24 * 60;

  const breakStartMin = parseTimeMinutes(data.breakTimeStart, 12 * 60);
  const breakEndMin = parseTimeMinutes(data.breakTimeEnd, 13 * 60);
  let breakMinutes = breakEndMin - breakStartMin;
  if (breakMinutes < 0 || breakMinutes > 360) breakMinutes = 60;

  const netDailyMin = Math.max(0, grossMin - breakMinutes);
  const dailyWorkHours = Math.round((netDailyMin / 60) * 100) / 100;
  const weeklyDays = parseWorkingDaysPerWeek(data.workingDays);
  const weeklyWorkHours = Math.round(dailyWorkHours * weeklyDays * 100) / 100;

  // 근로기준법 제54조: 4시간 근로 시 30분 이상, 8시간 근로 시 1시간(60분) 이상 휴게시간 부여
  const requiredBreakMinutes = dailyWorkHours >= 8 ? 60 : dailyWorkHours >= 4 ? 30 : 0;
  const breakRuleOk = breakMinutes >= requiredBreakMinutes;

  // 주 15시간 이상 근로 시 유급 주휴시간 발생 (주 40시간 상한 8시간)
  const hasWeeklyHolidayAllowance = weeklyWorkHours >= 15;
  const weeklyPaidHolidayHours = hasWeeklyHolidayAllowance
    ? Math.min(8, Math.round((weeklyWorkHours / 5) * 100) / 100)
    : 0;
  const monthlyPaidHours =
    weeklyWorkHours === 40 && weeklyDays === 5
      ? STANDARD_MONTHLY_HOURS_2026
      : Math.max(1, Math.ceil(((weeklyWorkHours + weeklyPaidHolidayHours) * 365) / 7 / 12));

  let effectiveHourlyWage = 0;
  let requiredMinAmount = MIN_MONTHLY_WAGE_2026;

  if (salaryType === "시급") {
    effectiveHourlyWage = inputAmount;
    requiredMinAmount = MIN_HOURLY_WAGE_2026;
  } else if (salaryType === "일급") {
    const hrs = Math.max(0.5, dailyWorkHours || 8);
    effectiveHourlyWage = Math.round(inputAmount / hrs);
    requiredMinAmount = Math.ceil(MIN_HOURLY_WAGE_2026 * hrs);
  } else {
    effectiveHourlyWage = Math.round(inputAmount / monthlyPaidHours);
    requiredMinAmount = Math.ceil(MIN_HOURLY_WAGE_2026 * monthlyPaidHours);
  }

  const diffAmount = inputAmount - requiredMinAmount;
  const applicable = inputAmount > 0 && dailyWorkHours > 0;
  const isCompliant = applicable && diffAmount >= 0;

  const statusMessage = !applicable
    ? "임금 액수와 근로시간을 입력하면 2026년 최저임금(10,320원) 충족 여부를 즉시 계산합니다."
    : isCompliant
      ? `2026년 법정 최저임금 기준 충족 (환산 시급 ${effectiveHourlyWage.toLocaleString("ko-KR")}원)`
      : `2026년 법정 최저임금 미달 — 최소 ${Math.abs(diffAmount).toLocaleString("ko-KR")}원 이상 증액 필요`;

  return {
    applicable,
    salaryType,
    inputAmount,
    dailyWorkHours,
    breakMinutes,
    weeklyDays,
    weeklyWorkHours,
    hasWeeklyHolidayAllowance,
    weeklyPaidHolidayHours,
    monthlyPaidHours,
    effectiveHourlyWage,
    requiredMinAmount,
    diffAmount,
    isCompliant,
    breakRuleOk,
    requiredBreakMinutes,
    statusMessage,
  };
}
