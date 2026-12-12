import { after } from "next/server";
import { query } from "./db";
import { INDUSTRY_HUBS } from "./directoryConfig";

function scheduleBackgroundRefresh(task: () => Promise<unknown>) {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  try {
    after(async () => {
      await task();
    });
  } catch {
    void task();
  }
}

export interface IndustryHubStatsBucket {
  slug: string;
  groupTitle: string;
  totalCompanies: number;
  closeRate: number;
  avgRevenue: number;
  avgDebtRatio: number;
  avgOperatingMargin: number;
  leaders: Array<{ b_no: string; b_nm: string; revenue: number }>;
  // 101-포인트 백분위 곡선(P0..P100, 지표당 최대 101개 숫자) — 레거시 원시 정렬 배열과 100% 호환
  revenuesAsc: number[];
  marginsAsc: number[];
  debtRatiosAsc: number[]; // 부채비율은 낮을수록 상위 백분위
  employeesAsc: number[];
  // 압축 전 실제 표본 수(압축 곡선에서 실제 순위 환산용; 레거시 스냅샷에는 미존재하므로 배열 길이로 자동 폴백)
  sampleCounts?: {
    revenues: number;
    margins: number;
    debtRatios: number;
    employees: number;
  };
  isPercentileCurve?: boolean;
}

export interface IndustryStatsSnapshotPayload {
  updatedAt: string;
  hubs: Record<string, IndustryHubStatsBucket>;
}

const SNAPSHOT_KEY = "industry_stats_v1";
const SNAPSHOT_STALE_MS = 24 * 60 * 60 * 1000; // 24시간 SWR
const MEMORY_TTL_MS = 60 * 60 * 1000; // 1시간 메모리 캐시

let memSnapshot: { data: IndustryStatsSnapshotPayload; expiresAt: number } | null = null;
let refreshInFlight = false;

/**
 * 오름차순 정렬 원시 숫자 배열을 고정 크기 101-포인트 백분위 곡선(P0..P100)으로 압축합니다.
 * - 표본이 101개 이하이면 손실 없이 원시 배열 그대로 보존
 * - P0(최솟값), P50(중앙값), P100(최댓값)을 정확히 보존하고 JSONB 크기를 ~98% 절감
 */
export function compressToPercentileCurve(
  sortedAsc: number[],
  decimals: number = 2
): number[] {
  const n = sortedAsc.length;
  if (n <= 101) {
    return sortedAsc;
  }

  const factor = Math.pow(10, decimals);
  const maxIdx = n - 1;
  const curve: number[] = new Array(101);
  for (let p = 0; p <= 100; p++) {
    const pos = (p / 100) * maxIdx;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    const frac = pos - lo;
    const raw = sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * frac;
    curve[p] = decimals === 0 ? Math.round(raw) : Math.round(raw * factor) / factor;
  }
  return curve;
}

export async function rebuildAndSaveIndustryStatsSnapshot(): Promise<IndustryStatsSnapshotPayload> {
  // Neon 0.25 CU 메모리 피크 방어를 위해 3개 집계 쿼리를 순차 실행
  const aggRes = await query(`
    SELECT
      industry_hub_slug AS slug,
      COUNT(*)::int AS total_companies,
      COALESCE(
        SUM(CASE WHEN b_stt_cd = '03' THEN 1 ELSE 0 END)::float / NULLIF(COUNT(*), 0)::float * 100,
        0
      ) AS close_rate
    FROM public.businesses
    WHERE industry_hub_slug IS NOT NULL
      AND b_nm IS NOT NULL
      AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
    GROUP BY industry_hub_slug
  `);

  const finRes = await query(`
    WITH latest_h AS (
      SELECT DISTINCT ON (b_no)
        b_no, revenue, operating_income, total_liabilities, total_equity
      FROM public.business_history
      WHERE revenue > 0
      ORDER BY b_no, year DESC
    )
    SELECT
      b.industry_hub_slug AS slug,
      b.b_no,
      b.b_nm,
      b.b_stt_cd,
      h.revenue::float AS revenue,
      h.operating_income::float AS operating_income,
      h.total_liabilities::float AS total_liabilities,
      h.total_equity::float AS total_equity
    FROM public.businesses b
    JOIN latest_h h ON b.b_no = h.b_no
    WHERE b.industry_hub_slug IS NOT NULL
      AND b.b_nm IS NOT NULL
      AND b.b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
  `);

  const empRes = await query(`
    SELECT
      industry_hub_slug AS slug,
      nps_sbscrb_nmps::int AS emp
    FROM public.businesses
    WHERE industry_hub_slug IS NOT NULL
      AND b_stt_cd = '01'
      AND nps_sbscrb_nmps > 0
      AND b_nm IS NOT NULL
      AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
  `);

  const titleBySlug = new Map<string, string>(
    INDUSTRY_HUBS.map((h) => [h.slug, h.shortTitle])
  );

  const aggMap = new Map<string, { totalCompanies: number; closeRate: number }>();
  for (const r of aggRes.rows) {
    aggMap.set(r.slug, {
      totalCompanies: Number(r.total_companies || 0),
      closeRate: Number(Number(r.close_rate || 0).toFixed(2)),
    });
  }

  const finBySlug = new Map<
    string,
    Array<{
      b_no: string;
      b_nm: string;
      b_stt_cd: string;
      revenue: number;
      margin: number;
      debtRatio: number | null;
    }>
  >();

  for (const r of finRes.rows) {
    const rev = Number(r.revenue || 0);
    if (rev <= 0) continue;
    const op = Number(r.operating_income || 0);
    const liab = Number(r.total_liabilities || 0);
    const eq = Number(r.total_equity || 0);
    const margin = Math.round((op / rev) * 10000) / 100; // % 소수점 2자리
    const debtRatio = eq > 0 ? Math.round((liab / eq) * 1000) / 10 : null;

    const list = finBySlug.get(r.slug) || [];
    list.push({
      b_no: r.b_no,
      b_nm: r.b_nm,
      b_stt_cd: r.b_stt_cd || "01",
      revenue: Math.round(rev * 10) / 10,
      margin,
      debtRatio,
    });
    finBySlug.set(r.slug, list);
  }

  const empBySlug = new Map<string, number[]>();
  for (const r of empRes.rows) {
    const list = empBySlug.get(r.slug) || [];
    list.push(Number(r.emp || 0));
    empBySlug.set(r.slug, list);
  }

  const hubs: Record<string, IndustryHubStatsBucket> = {};

  for (const hub of INDUSTRY_HUBS) {
    const slug = hub.slug;
    const agg = aggMap.get(slug) || { totalCompanies: 0, closeRate: 0 };
    const fins = finBySlug.get(slug) || [];
    const emps = (empBySlug.get(slug) || []).sort((a, b) => a - b);

    const revenuesAsc = fins.map((f) => f.revenue).sort((a, b) => a - b);
    const marginsAsc = fins.map((f) => f.margin).sort((a, b) => a - b);
    const debtRatiosAsc = fins
      .filter((f) => f.debtRatio !== null && Number.isFinite(f.debtRatio))
      .map((f) => f.debtRatio as number)
      .sort((a, b) => a - b);

    const avgRevenue =
      revenuesAsc.length > 0
        ? Math.round(revenuesAsc.reduce((a, b) => a + b, 0) / revenuesAsc.length)
        : 0;
    const avgOperatingMargin =
      marginsAsc.length > 0
        ? Number((marginsAsc.reduce((a, b) => a + b, 0) / marginsAsc.length).toFixed(2))
        : 0;
    const avgDebtRatio =
      debtRatiosAsc.length > 0
        ? Math.round(debtRatiosAsc.reduce((a, b) => a + b, 0) / debtRatiosAsc.length)
        : 0;

    const leaders = [...fins]
      .filter((f) => f.b_stt_cd === "01")
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 3)
      .map((f) => ({
        b_no: f.b_no,
        b_nm: f.b_nm,
        revenue: f.revenue,
      }));

    hubs[slug] = {
      slug,
      groupTitle: titleBySlug.get(slug) || hub.shortTitle,
      totalCompanies: agg.totalCompanies,
      closeRate: agg.closeRate,
      avgRevenue,
      avgDebtRatio,
      avgOperatingMargin,
      leaders,
      revenuesAsc: compressToPercentileCurve(revenuesAsc, 1),
      marginsAsc: compressToPercentileCurve(marginsAsc, 2),
      debtRatiosAsc: compressToPercentileCurve(debtRatiosAsc, 1),
      employeesAsc: compressToPercentileCurve(emps, 0),
      sampleCounts: {
        revenues: revenuesAsc.length,
        margins: marginsAsc.length,
        debtRatios: debtRatiosAsc.length,
        employees: emps.length,
      },
      isPercentileCurve: true,
    };
  }

  const payload: IndustryStatsSnapshotPayload = {
    updatedAt: new Date().toISOString(),
    hubs,
  };

  try {
    await query(
      `INSERT INTO public.system_settings (key, value, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET
         value = EXCLUDED.value,
         updated_at = NOW()`,
      [SNAPSHOT_KEY, JSON.stringify(payload)]
    );
  } catch (err) {
    console.warn("[industryStatsSnapshot] Failed to save snapshot:", err);
  }

  memSnapshot = { data: payload, expiresAt: Date.now() + MEMORY_TTL_MS };
  return payload;
}

export async function getIndustryStatsSnapshot(): Promise<IndustryStatsSnapshotPayload> {
  const now = Date.now();
  if (memSnapshot && memSnapshot.expiresAt > now) {
    return memSnapshot.data;
  }

  try {
    const res = await query(
      `SELECT value, updated_at FROM public.system_settings WHERE key = $1 LIMIT 1`,
      [SNAPSHOT_KEY]
    );
    const row = res.rows[0];
    if (row && row.value && row.value.hubs) {
      const payload = row.value as IndustryStatsSnapshotPayload;
      memSnapshot = { data: payload, expiresAt: now + MEMORY_TTL_MS };

      const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : 0;
      if (now - updatedMs > SNAPSHOT_STALE_MS && !refreshInFlight) {
        refreshInFlight = true;
        scheduleBackgroundRefresh(async () => {
          try {
            await rebuildAndSaveIndustryStatsSnapshot();
          } catch (e) {
            console.warn("[industryStatsSnapshot] SWR refresh failed:", e);
          } finally {
            refreshInFlight = false;
          }
        });
      }
      return payload;
    }
  } catch (err) {
    console.warn("[industryStatsSnapshot] Snapshot lookup fallback:", err);
  }

  return rebuildAndSaveIndustryStatsSnapshot();
}

/**
 * 오름차순 정렬 배열(레거시 원시 배열 및 101-포인트 백분위 곡선 모두 호환)에서
 * 선형 보간(piecewise linear interpolation)으로 정확한 백분위 비율(0..1)을 계산합니다.
 */
export function computePercentile(
  sortedAsc: number[],
  value: number,
  lowerIsBetter: boolean = false
): number {
  const n = sortedAsc.length;
  if (n === 0) return 0.5;
  if (n === 1) {
    if (lowerIsBetter) {
      return value <= sortedAsc[0] ? 1 : 0.01;
    }
    return value >= sortedAsc[0] ? 1 : 0.01;
  }

  // lower_bound: sortedAsc[lo] >= value 인 첫 위치
  let lo = 0;
  let hiBound = n;
  while (lo < hiBound) {
    const mid = (lo + hiBound) >>> 1;
    if (sortedAsc[mid] < value) lo = mid + 1;
    else hiBound = mid;
  }

  // upper_bound: sortedAsc[hi] > value 인 첫 위치
  let hi = lo;
  let hiEnd = n;
  while (hi < hiEnd) {
    const mid = (hi + hiEnd) >>> 1;
    if (sortedAsc[mid] <= value) hi = mid + 1;
    else hiEnd = mid;
  }

  if (!lowerIsBetter) {
    if (value < sortedAsc[0]) return 1 / n;
    if (value >= sortedAsc[n - 1]) return 1;
    if (hi > lo) {
      return Math.min(1, Math.max(1 / n, (hi - 1) / (n - 1)));
    }
    const prev = sortedAsc[lo - 1];
    const next = sortedAsc[lo];
    const span = next - prev;
    const frac = span > 0 ? (value - prev) / span : 0;
    const interpIndex = (lo - 1) + frac;
    return Math.min(1, Math.max(1 / n, interpIndex / (n - 1)));
  }

  // lowerIsBetter: 낮을수록 상위(우수) 백분위 (예: 부채비율)
  if (value <= sortedAsc[0]) return 1;
  if (value > sortedAsc[n - 1]) return 1 / n;
  if (hi > lo) {
    return Math.min(1, Math.max(1 / n, (n - 1 - lo) / (n - 1)));
  }
  const prev = sortedAsc[lo - 1];
  const next = sortedAsc[lo];
  const span = next - prev;
  const frac = span > 0 ? (value - prev) / span : 0;
  const interpIndex = (lo - 1) + frac;
  return Math.min(1, Math.max(1 / n, 1 - interpIndex / (n - 1)));
}

/**
 * 오름차순 정렬 배열 / 101-포인트 곡선에서 `cume_dist()`(<= target 비율) 계산 (O(log N))
 */
export function computeCumeDistAsc(sortedAsc: number[], value: number): number {
  return computePercentile(sortedAsc, value, false);
}

/**
 * 오름차순 정렬 배열 / 101-포인트 곡선에서 내림차순 순위(`RANK() OVER (ORDER BY val DESC)`) 계산 (O(log N))
 * - 압축된 101-포인트 곡선일 때는 `totalCount`(원래 표본 수)를 기준으로 실제 순위로 보간 환산
 */
export function computeRankDescFromAsc(
  sortedAsc: number[],
  value: number,
  totalCount?: number
): number {
  const n = sortedAsc.length;
  if (n === 0) return 1;

  if (totalCount && totalCount > n) {
    if (value >= sortedAsc[n - 1]) return 1;
    if (value < sortedAsc[0]) return totalCount;
    const pct = computePercentile(sortedAsc, value, false);
    const estimatedGreater = Math.round((1 - pct) * (totalCount - 1));
    return Math.min(totalCount, Math.max(1, estimatedGreater + 1));
  }

  // 레거시 원시 배열 또는 소규모 표본(<=101): value보다 큰 첫 원소 위치 (upper_bound)
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sortedAsc[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  const strictlyGreaterCount = n - lo;
  return strictlyGreaterCount + 1;
}

/**
 * 부채비율처럼 "낮을수록 우수(DESC cume_dist)"한 지표의 상위 백분위 계산
 */
export function computeCumeDistLowerIsBetter(sortedAsc: number[], value: number): number {
  return computePercentile(sortedAsc, value, true);
}
