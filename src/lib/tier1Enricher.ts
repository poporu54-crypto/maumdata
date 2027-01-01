import { query, pool } from "@/lib/db";
import { getNtsBatchCompanyStatus } from "@/lib/ntsApi";
import { getCorpBasicOutline, getCorpFinanceInfo } from "@/lib/corpApi";
import { getNpsBplcInfoDetailed } from "@/lib/npsApi";
import {
  resolveRegionHubSlug,
  resolveIndustryHubSlug,
  resolveMarketBoard,
} from "@/lib/directoryConfig";
import { rebuildAndSaveOverviewSnapshot } from "@/lib/directoryApi";
import { submitBizNosToIndexNow } from "@/lib/indexNow";
import { purgeCloudflarePaths } from "@/lib/cloudflare-purge";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface Tier1EnrichBatchOptions {
  limit?: number;
  delayMs?: number;
  timeBudgetMs?: number;
  refreshSnapshots?: boolean;
  pruneViewLogs?: boolean;
  pruneBatchSize?: number;
}

export interface Tier1EnrichBatchReport {
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  candidatesCount: number;
  ntsVerifiedCount: number;
  closedMarkedCount: number;
  financeEnrichedCount: number;
  npsEnrichedCount: number;
  fscRichEnrichedCount: number;
  prunedViewLogsCount: number;
  snapshotsRefreshed: boolean;
  timedOutEarly: boolean;
  indexNowSubmittedCount: number;
  indexNowStatus: number | null;
  samples: Array<{
    bNo: string;
    name: string;
    bStt: string;
    finAdded: boolean;
    npsAdded: boolean;
    employees: number;
    latestRevenue: number | null;
  }>;
}

interface CandidateRow {
  b_no: string;
  b_nm: string;
  b_adr: string | null;
  b_sector: string | null;
  main_biz: string | null;
  listing_status: string | null;
  crno: string | null;
  corp_no: string | null;
  nps_sbscrb_nmps: number | null;
  nps_last_sync_at: string | null;
  latest_fin_year: number | null;
  auditor_name: string | null;
  audit_opinion: string | null;
  main_bank: string | null;
  fsc_avg_salary: string | number | null;
  fsc_avg_tenure: string | null;
  fsc_employees: number | null;
  listing_date: string | null;
}

/**
 * 3단계 부분 B-Tree 인덱스 선조회 (`ORDER BY CASE WHEN` 및 `Seq Scan` 원천 금지):
 * 1순위: KOSPI/KOSDAQ 상장법인 (`idx_businesses_cron_listed_enrich`)
 * 2순위(백필 슬라이스): 상시근로자 50인 이상 유효 법인 중 금융위 5대 지표(auditor_name/fsc_avg_salary) 미적재 기업 (`idx_businesses_dir_emp_top`)
 * 3순위(폴백): 유효 법인등록번호(crno) 보유 일반 비상장 계속법인 (`idx_businesses_cron_corp_enrich`)
 */
async function pickEnrichmentCandidates(limit: number): Promise<CandidateRow[]> {
  const safeLimit = Math.min(100, Math.max(1, limit));
  const fscBackfillQuota = Math.max(1, Math.ceil(safeLimit / 2));
  const listedQuota = Math.max(0, safeLimit - fscBackfillQuota);

  const picked: CandidateRow[] = [];
  const seen = new Set<string>();

  // 1순위: KOSPI/KOSDAQ 상장법인
  if (listedQuota > 0) {
    const listedRes = await query(
      `SELECT b_no, b_nm, b_adr, b_sector, main_biz, listing_status,
              crno, corp_no, nps_sbscrb_nmps, nps_last_sync_at, latest_fin_year,
              auditor_name, audit_opinion, main_bank, fsc_avg_salary, fsc_avg_tenure,
              fsc_employees, listing_date
       FROM public.businesses
       WHERE b_stt_cd = '01'
         AND market_board IN ('KOSPI', 'KOSDAQ')
       ORDER BY fin_last_sync_at ASC NULLS FIRST, view_count DESC NULLS LAST, b_no ASC
       LIMIT $1`,
      [listedQuota]
    );

    for (const r of listedRes.rows) {
      if (picked.length >= safeLimit) break;
      if (!seen.has(r.b_no)) {
        seen.add(r.b_no);
        picked.push(r);
      }
    }
  }

  // 2순위(FSC 5대 지표 자동 백필 패스): idx_businesses_dir_emp_top 전용 인덱스 스캔
  if (picked.length < safeLimit) {
    const fscSlots = Math.min(safeLimit - picked.length, fscBackfillQuota);
    if (fscSlots > 0) {
      const fscBackfillRes = await query(
        `SELECT b_no, b_nm, b_adr, b_sector, main_biz, listing_status,
                crno, corp_no, nps_sbscrb_nmps, nps_last_sync_at, latest_fin_year,
                auditor_name, audit_opinion, main_bank, fsc_avg_salary, fsc_avg_tenure,
                fsc_employees, listing_date
         FROM public.businesses
         WHERE b_stt_cd = '01'
           AND nps_sbscrb_nmps IS NOT NULL
           AND nps_sbscrb_nmps >= 50
           AND b_nm IS NOT NULL
           AND b_nm NOT IN ('', '상호 정보 없음', '상호 미등록 사업자')
           AND crno IS NOT NULL AND crno <> ''
           AND auditor_name IS NULL
           AND fsc_avg_salary IS NULL
           AND (fin_last_sync_at IS NULL OR fin_last_sync_at < NOW() - INTERVAL '30 days')
         ORDER BY nps_sbscrb_nmps DESC NULLS LAST, b_no ASC
         LIMIT $1`,
        [fscSlots + picked.length]
      );

      let fscPicked = 0;
      for (const r of fscBackfillRes.rows) {
        if (fscPicked >= fscSlots || picked.length >= safeLimit) break;
        if (!seen.has(r.b_no)) {
          seen.add(r.b_no);
          picked.push(r);
          fscPicked++;
        }
      }
    }
  }

  // 3순위(폴백): 일반 crno 보유 계속법인
  if (picked.length < safeLimit) {
    const remaining = safeLimit - picked.length;
    const corpRes = await query(
      `SELECT b_no, b_nm, b_adr, b_sector, main_biz, listing_status,
              crno, corp_no, nps_sbscrb_nmps, nps_last_sync_at, latest_fin_year,
              auditor_name, audit_opinion, main_bank, fsc_avg_salary, fsc_avg_tenure,
              fsc_employees, listing_date
       FROM public.businesses
       WHERE b_stt_cd = '01'
         AND crno IS NOT NULL AND crno <> ''
       ORDER BY fin_last_sync_at ASC NULLS FIRST, view_count DESC NULLS LAST, b_no ASC
       LIMIT $1`,
      [remaining + picked.length]
    );

    for (const r of corpRes.rows) {
      if (picked.length >= safeLimit) break;
      if (!seen.has(r.b_no)) {
        seen.add(r.b_no);
        picked.push(r);
      }
    }
  }

  return picked;
}

/**
 * 30일 경과 `business_view_logs` 배치 보존정리 (Retention Pruning — 인덱스 스캔)
 * (실시간 인기 기업 집계는 최근 24시간만 조회하므로 30일 보존으로 DB 비대화 방지)
 */
async function pruneExpiredViewLogs(batchSize: number): Promise<number> {
  const safeBatch = Math.min(25000, Math.max(500, batchSize));
  const res = await query(
    `DELETE FROM public.business_view_logs
     WHERE id IN (
       SELECT id
       FROM public.business_view_logs
       WHERE viewed_at < NOW() - INTERVAL '30 days'
       ORDER BY viewed_at ASC
       LIMIT $1
     )`,
    [safeBatch]
  );
  return res.rowCount || 0;
}

/**
 * 저속·안전 Tier-1 알짜 기업 자동 확충 + 영구 스냅샷 갱신 + 로그 보존정리 통합 배치
 * (가짜/폴백 데이터 전면 금지 원칙 준수: 공식 API 응답이 없으면 빈 상태 유지)
 */
export async function runSafeTier1EnrichmentBatch(
  options: Tier1EnrichBatchOptions = {}
): Promise<Tier1EnrichBatchReport> {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const limit = Math.min(100, Math.max(1, options.limit ?? 10));
  const delayMs = Math.max(200, options.delayMs ?? 350);
  const timeBudgetMs = Math.max(10_000, options.timeBudgetMs ?? 42_000);
  const refreshSnapshots = options.refreshSnapshots ?? false;
  const pruneViewLogs = options.pruneViewLogs ?? true;
  const pruneBatchSize = options.pruneBatchSize ?? 10000;

  const isOverBudget = () => Date.now() - startedMs >= timeBudgetMs;

  const candidates = await pickEnrichmentCandidates(limit);
  let ntsVerifiedCount = 0;
  let closedMarkedCount = 0;
  let financeEnrichedCount = 0;
  let npsEnrichedCount = 0;
  let fscRichEnrichedCount = 0;
  let timedOutEarly = false;
  const updatedBNosForIndexNow: string[] = [];
  const samples: Tier1EnrichBatchReport["samples"] = [];

  const replaceableSectors = new Set([
    "",
    "-",
    "기타 서비스업",
    "기타서비스업",
    "미등록 업종",
    "미등록업종",
    "법인 사업장",
    "상장 법인",
    "상장법인",
    "기타 제조업/금융업",
  ]);

  // 1. 국세청 단 1회 배치 호출로 전체 후보의 최신 납세상태·과세유형 검증
  const ntsList =
    candidates.length > 0
      ? await getNtsBatchCompanyStatus(candidates.map((c) => c.b_no))
      : [];
  const ntsMap = new Map<string, any>();
  for (const item of ntsList || []) {
    const clean = String(item.b_no || "").replace(/[^0-9]/g, "");
    if (clean) ntsMap.set(clean, item);
  }
  ntsVerifiedCount = ntsMap.size;

  // 2. 저속 순차 보강 (외부 공공 API 한도 보호 + 시간 예산 가드)
  for (let i = 0; i < candidates.length; i++) {
    if (isOverBudget()) {
      timedOutEarly = true;
      break;
    }

    const cand = candidates[i];
    if (i > 0) await sleep(delayMs);

    const cleanNtsStr = (v: unknown): string | null => {
      const s = String(v ?? "").trim();
      return !s || s === "-" || s === "해당없음" || s === "없음" ? null : s;
    };

    const nts = ntsMap.get(cand.b_no);
    const hasNts = Boolean(nts);
    const newBStt = nts?.b_stt || null;
    const newBSttCd = nts?.b_stt_cd || null;
    const newTaxType = nts?.tax_type || null;
    const newTaxTypeCd = nts?.tax_type_cd || null;
    const newCloseDate = nts?.end_dt || null;
    const newRbfTaxType = cleanNtsStr(nts?.rbf_tax_type);
    const newTaxTypeChangeDt = cleanNtsStr(nts?.tax_type_change_dt);
    const newNtsCloseDate = cleanNtsStr(nts?.end_dt);

    // 폐업(03) · 휴업(02) 감지 시 즉시 상태 반영 후 재무/연금 보강 생략
    if (hasNts && (newBSttCd === "02" || newBSttCd === "03")) {
      await query(
        `UPDATE public.businesses
         SET b_stt = $2,
             b_stt_cd = $3,
             close_date = COALESCE(NULLIF($6, ''), close_date),
             tax_type = COALESCE($4, tax_type),
             tax_type_cd = COALESCE($5, tax_type_cd),
             rbf_tax_type = COALESCE($7, rbf_tax_type),
             tax_type_change_dt = COALESCE($8, tax_type_change_dt),
             nts_close_date = COALESCE($9, nts_close_date),
             nts_last_sync_at = NOW(),
             fin_last_sync_at = NOW()
         WHERE b_no = $1`,
        [
          cand.b_no,
          newBStt,
          newBSttCd,
          newTaxType,
          newTaxTypeCd,
          newCloseDate,
          newRbfTaxType,
          newTaxTypeChangeDt,
          newNtsCloseDate,
        ]
      );
      closedMarkedCount++;
      updatedBNosForIndexNow.push(cand.b_no);
      samples.push({
        bNo: cand.b_no,
        name: cand.b_nm,
        bStt: newBStt || "폐업/휴업",
        finAdded: false,
        npsAdded: false,
        employees: Number(cand.nps_sbscrb_nmps || 0),
        latestRevenue: null,
      });
      continue;
    }

    let finAdded = false;
    let latestFinYear: number | null = cand.latest_fin_year ? Number(cand.latest_fin_year) : null;
    let latestRevenue: number | null = null;
    let latestOpIncome: number | null = null;
    let fscAuditorName: string | null = null;
    let fscAuditOpinion: string | null = null;
    let fscMainBank: string | null = null;
    let fscAvgSalary: number | null = null;
    let fscAvgTenure: string | null = null;
    let fscEmployees: number | null = null;
    let fscListingDate: string | null = null;

    const needsFscRichFields =
      (!cand.auditor_name && !cand.fsc_avg_salary) ||
      !cand.fsc_employees ||
      (!cand.listing_date &&
        Boolean(cand.listing_status) &&
        !cand.listing_status!.includes("비상장") &&
        cand.listing_status !== "-");
    let fscRichNewlyPopulated = false;

    const rawCrno = (cand.crno || cand.corp_no || "").replace(/[^0-9]/g, "");
    if (rawCrno.length === 13 && !/^0+$/.test(rawCrno) && !isOverBudget()) {
      const [finHistory, corpOutline] = await Promise.all([
        getCorpFinanceInfo(rawCrno),
        needsFscRichFields ? getCorpBasicOutline(cand.b_no, rawCrno) : Promise.resolve(null),
      ]);
      if (corpOutline) {
        fscAuditorName = corpOutline.auditorName ?? null;
        fscAuditOpinion = corpOutline.auditOpinion ?? null;
        fscMainBank = corpOutline.mainBank ?? null;
        fscAvgSalary = corpOutline.fscAvgSalary ?? null;
        fscAvgTenure = corpOutline.fscAvgTenure ?? null;
        fscEmployees = corpOutline.fscEmployees ?? null;
        fscListingDate = corpOutline.listingDate ?? null;

        fscRichNewlyPopulated = Boolean(
          (!cand.auditor_name && fscAuditorName) ||
            (!cand.audit_opinion && fscAuditOpinion) ||
            (!cand.main_bank && fscMainBank) ||
            (!cand.fsc_avg_salary && fscAvgSalary !== null && fscAvgSalary > 0) ||
            (!cand.fsc_avg_tenure && fscAvgTenure) ||
            (!cand.fsc_employees && fscEmployees !== null && fscEmployees > 0) ||
            (!cand.listing_date && fscListingDate)
        );
        if (fscRichNewlyPopulated) {
          fscRichEnrichedCount++;
        }
      }
      if (finHistory.length > 0) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          for (const h of finHistory) {
            await client.query(
              `INSERT INTO public.business_history (
                 b_no, year, revenue, operating_income, net_income,
                 total_assets, total_liabilities, total_equity, employees
               ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
               ON CONFLICT (b_no, year) DO UPDATE SET
                 revenue = EXCLUDED.revenue,
                 operating_income = EXCLUDED.operating_income,
                 net_income = EXCLUDED.net_income,
                 total_assets = EXCLUDED.total_assets,
                 total_liabilities = EXCLUDED.total_liabilities,
                 total_equity = EXCLUDED.total_equity`,
              [
                cand.b_no,
                h.year,
                h.revenue,
                h.operatingIncome,
                h.netIncome,
                h.totalAssets,
                h.totalLiabilities,
                h.totalEquity,
                Number(cand.nps_sbscrb_nmps || 0),
              ]
            );
          }
          await client.query("COMMIT");
          const newest = finHistory[finHistory.length - 1];
          latestFinYear = newest.year;
          latestRevenue = newest.revenue;
          latestOpIncome = newest.operatingIncome;
          finAdded = true;
          financeEnrichedCount++;
        } catch (e) {
          await client.query("ROLLBACK").catch(() => {});
          console.warn("[tier1Enricher] Finance insert failed for", cand.b_no, e);
        } finally {
          client.release();
        }
      }
    }

    // 국민연금 가입자·추정연봉 보강 (미보유이거나 60일 경과 시; 일시적 오류 시 nps_last_sync_at 갱신 금지)
    let npsAdded = false;
    let npsSyncSucceeded = false;
    let employees = Number(cand.nps_sbscrb_nmps || 0);
    let newAcqs: number | null = null;
    let losses: number | null = null;
    let chrgAmt: number | null = null;
    let npsSector: string | null = null;

    const npsLastMs = cand.nps_last_sync_at ? new Date(cand.nps_last_sync_at).getTime() : 0;
    const npsStale = employees === 0 || Date.now() - npsLastMs > 60 * 24 * 60 * 60 * 1000;

    if (npsStale && cand.b_nm && !isOverBudget()) {
      const npsResult = await getNpsBplcInfoDetailed(cand.b_no, cand.b_nm);
      npsSyncSucceeded = npsResult.ok;
      const npsInfo = npsResult.data;
      const isSuspiciousBranchDrop =
        employees >= 50 && npsInfo && npsInfo.npsSbscrbNmps < Math.floor(employees * 0.1);
      if (npsInfo && npsInfo.npsSbscrbNmps > 0 && !isSuspiciousBranchDrop) {
        employees = npsInfo.npsSbscrbNmps;
        newAcqs = npsInfo.newAcqsNmps ?? 0;
        losses = npsInfo.lossSbscrbNmps ?? 0;
        chrgAmt = npsInfo.npsChrgAmt ?? 0;
        npsSector = npsInfo.npsSector || null;
        npsAdded = true;
        npsEnrichedCount++;

        if (Array.isArray(npsInfo.monthlyHistory) && npsInfo.monthlyHistory.length > 0) {
          for (const eh of npsInfo.monthlyHistory.slice(0, 12)) {
            if (!eh.recordMonth) continue;
            await query(
              `INSERT INTO public.business_employment_history (
                 b_no, record_month, employees, new_acquisitions, losses, nps_charge_amount
               ) VALUES ($1, $2, $3, $4, $5, $6)
               ON CONFLICT (b_no, record_month) DO UPDATE SET
                 employees = EXCLUDED.employees,
                 new_acquisitions = EXCLUDED.new_acquisitions,
                 losses = EXCLUDED.losses,
                 nps_charge_amount = EXCLUDED.nps_charge_amount`,
              [
                cand.b_no,
                eh.recordMonth,
                eh.employees || 0,
                eh.newAcquisitions || 0,
                eh.losses || 0,
                eh.npsChargeAmount || 0,
              ]
            ).catch(() => {});
          }
        }

        // 최신 재무 연도의 business_history.employees 동기화 유지
        await query(
          `UPDATE public.business_history
           SET employees = $1
           WHERE b_no = $2
             AND year = (SELECT MAX(year) FROM public.business_history WHERE b_no = $2)`,
          [employees, cand.b_no]
        ).catch(() => {});
      }
    }

    const currentSectorTrim = String(cand.b_sector || "").trim();
    const effectiveSector =
      npsSector && replaceableSectors.has(currentSectorTrim)
        ? npsSector
        : cand.b_sector;

    const regionSlug = resolveRegionHubSlug(cand.b_adr);
    const industrySlug = resolveIndustryHubSlug(effectiveSector, cand.main_biz, cand.b_nm);
    const marketBoard = resolveMarketBoard(cand.listing_status);

    await query(
      `UPDATE public.businesses
       SET
         b_stt = CASE WHEN $19 THEN COALESCE($2, b_stt) ELSE b_stt END,
         b_stt_cd = CASE WHEN $19 THEN COALESCE($3, b_stt_cd) ELSE b_stt_cd END,
         tax_type = CASE WHEN $19 THEN COALESCE($4, tax_type) ELSE tax_type END,
         tax_type_cd = CASE WHEN $19 THEN COALESCE($5, tax_type_cd) ELSE tax_type_cd END,
         rbf_tax_type = CASE WHEN $19 THEN COALESCE($20, rbf_tax_type) ELSE rbf_tax_type END,
         tax_type_change_dt = CASE WHEN $19 THEN COALESCE($21, tax_type_change_dt) ELSE tax_type_change_dt END,
         nts_close_date = CASE WHEN $19 THEN COALESCE($22, nts_close_date) ELSE nts_close_date END,
         auditor_name = COALESCE($23, auditor_name),
         audit_opinion = COALESCE($24, audit_opinion),
         main_bank = COALESCE($25, main_bank),
         fsc_avg_salary = COALESCE($26, fsc_avg_salary),
         fsc_avg_tenure = COALESCE($27, fsc_avg_tenure),
         fsc_employees = COALESCE($28, fsc_employees),
         listing_date = COALESCE($29, listing_date),
         b_sector = COALESCE($6, b_sector),
         nps_sbscrb_nmps = CASE WHEN $7 THEN $8 ELSE nps_sbscrb_nmps END,
         nps_linked = CASE WHEN $7 THEN true ELSE nps_linked END,
         new_acqs_nmps = COALESCE($9, new_acqs_nmps),
         loss_sbscrb_nmps = COALESCE($10, loss_sbscrb_nmps),
         nps_chrg_amt = COALESCE($11, nps_chrg_amt),
         latest_fin_year = COALESCE($12, latest_fin_year),
         latest_revenue = COALESCE($13, latest_revenue),
         latest_operating_income = COALESCE($14, latest_operating_income),
         region_hub_slug = COALESCE($15, region_hub_slug),
         industry_hub_slug = COALESCE($16, industry_hub_slug),
         market_board = COALESCE($17, market_board),
         nts_last_sync_at = CASE WHEN $19 THEN NOW() ELSE nts_last_sync_at END,
         nps_last_sync_at = CASE WHEN $18 THEN NOW() ELSE nps_last_sync_at END,
         fin_last_sync_at = NOW()
       WHERE b_no = $1`,
      [
        cand.b_no,
        newBStt,
        newBSttCd,
        newTaxType,
        newTaxTypeCd,
        effectiveSector,
        npsAdded,
        employees,
        newAcqs,
        losses,
        chrgAmt,
        latestFinYear,
        latestRevenue,
        latestOpIncome,
        regionSlug,
        industrySlug,
        marketBoard,
        npsSyncSucceeded,
        hasNts,
        newRbfTaxType,
        newTaxTypeChangeDt,
        newNtsCloseDate,
        fscAuditorName,
        fscAuditOpinion,
        fscMainBank,
        fscAvgSalary,
        fscAvgTenure,
        fscEmployees,
        fscListingDate,
      ]
    );

    if (finAdded || npsAdded || fscRichNewlyPopulated) {
      updatedBNosForIndexNow.push(cand.b_no);
    }

    if (samples.length < 15) {
      samples.push({
        bNo: cand.b_no,
        name: cand.b_nm,
        bStt: newBStt || "계속사업자",
        finAdded,
        npsAdded,
        employees,
        latestRevenue,
      });
    }
  }

  // 3. 30일 경과 조회 로그 안전 배치 정리
  let prunedViewLogsCount = 0;
  if (pruneViewLogs && !isOverBudget()) {
    prunedViewLogsCount = await pruneExpiredViewLogs(pruneBatchSize).catch(() => 0);
  }

  // 4. 필요 시 영구 디렉토리 스냅샷 원자적 UPSERT 갱신 (DELETE 무중단 공백 방지)
  let snapshotsRefreshed = false;
  if (
    refreshSnapshots &&
    !isOverBudget() &&
    (financeEnrichedCount > 0 || npsEnrichedCount > 0 || closedMarkedCount > 0)
  ) {
    try {
      await rebuildAndSaveOverviewSnapshot();
      snapshotsRefreshed = true;
    } catch (e) {
      console.warn("[tier1Enricher] Snapshot refresh failed:", e);
    }
  }

  let indexNowSubmittedCount = 0;
  let indexNowStatus: number | null = null;
  if (updatedBNosForIndexNow.length > 0 && !isOverBudget()) {
    const uniquePurgePaths = Array.from(new Set(updatedBNosForIndexNow)).map(
      (bNo) => `/biz/${bNo}`
    );
    await purgeCloudflarePaths(uniquePurgePaths, {
      includeCoreHubs:
        financeEnrichedCount > 0 || npsEnrichedCount > 0 || closedMarkedCount > 0,
      includeSitemaps: closedMarkedCount > 0 || financeEnrichedCount > 0,
    }).catch(() => {});
    const idxRes = await submitBizNosToIndexNow(updatedBNosForIndexNow, {
      source: "cron_enrich_tier1",
      timeoutMs: 4000,
    });
    indexNowSubmittedCount = idxRes.submittedCount;
    indexNowStatus = idxRes.status;
  }

  const finishedAt = new Date().toISOString();
  const report: Tier1EnrichBatchReport = {
    startedAt,
    finishedAt,
    durationMs: Date.now() - startedMs,
    candidatesCount: candidates.length,
    ntsVerifiedCount,
    closedMarkedCount,
    financeEnrichedCount,
    npsEnrichedCount,
    fscRichEnrichedCount,
    prunedViewLogsCount,
    snapshotsRefreshed,
    timedOutEarly,
    indexNowSubmittedCount,
    indexNowStatus,
    samples,
  };

  // 실행 이력 영구 기록 (PK 단건 UPSERT)
  await query(
    `INSERT INTO public.system_settings (key, value, updated_at)
     VALUES ('tier1_enrichment_last_run_v1', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET
       value = EXCLUDED.value,
       updated_at = NOW()`,
    [JSON.stringify(report)]
  ).catch(() => {});

  return report;
}
