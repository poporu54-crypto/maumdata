import { cache } from "react";
import { query } from "@/lib/db";
import { estimateAnnualSalaryManwon, resolveMarketBoard } from "@/lib/directoryConfig";
import { extractShortRegion, formatEokToKorean, sanitizeSectorLabel } from "@/lib/statFormatters";

export interface CompareYearlyFinance {
  year: number;
  revenueEok: number;
  operatingIncomeEok: number;
  netIncomeEok: number;
  totalAssetsEok: number;
  totalLiabilitiesEok: number;
  totalEquityEok: number;
  operatingMarginPct: number | null;
  debtRatioPct: number | null;
}

export interface CompanyCompareProfile {
  bNo: string;
  name: string;
  representative: string;
  sector: string;
  shortRegion: string;
  address: string;
  startDt: string;
  foundedYear: number | null;
  bStt: string;
  taxType: string;
  marketBoard: "KOSPI" | "KOSDAQ" | null;
  listingStatus: string;
  homepage: string;
  employees: number;
  newHires: number;
  losses: number;
  netEmpChange: number;
  joinRatePct: number | null;
  exitRatePct: number | null;
  estimatedSalaryManwon: number | null;
  estimatedSalaryLabel: string | null;
  salaryCapped: boolean;
  latestFinance: CompareYearlyFinance | null;
  financeHistory: CompareYearlyFinance[];
  disclosureCount: number;
  patentCount: number;
  bidCount: number;
  publicContractCount: number;
  stockCode: string | null;
  marketCapEok: number | null;
  stockPrice: number | null;
  stockPriceChangeRate: number | null;
  stockPriceDate: string | null;
  per: number | null;
  pbr: number | null;
  auditorName: string | null;
  auditOpinion: string | null;
  mainBank: string | null;
  fscAvgSalaryWon: number | null;
  fscAvgSalaryManwon: number | null;
  fscAvgSalaryLabel: string | null;
  fscAvgTenureRaw: string | null;
  fscAvgTenureYears: number | null;
  fscAvgTenureLabel: string | null;
}

export interface CompareMatchupPayload {
  companyA: CompanyCompareProfile;
  companyB: CompanyCompareProfile;
  highlights: Array<{
    metric: string;
    winner: "A" | "B" | "TIE";
    summaryText: string;
  }>;
}

function parseFoundedYear(startDt: string | null | undefined): number | null {
  if (!startDt) return null;
  const digits = String(startDt).replace(/[^0-9]/g, "");
  if (digits.length >= 4) {
    const yr = Number(digits.slice(0, 4));
    if (yr >= 1900 && yr <= 2100) return yr;
  }
  return null;
}

const INVALID_FSC_TOKENS = new Set([
  "-",
  "N/A",
  "NULL",
  "null",
  "해당없음",
  "없음",
  "미상",
  "미공시",
  "비공개",
]);

function cleanFscTextValue(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s || INVALID_FSC_TOKENS.has(s)) return null;
  return s;
}

function parseFscAvgSalary(raw: unknown): {
  won: number | null;
  manwon: number | null;
  label: string | null;
} {
  if (raw === null || raw === undefined) {
    return { won: null, manwon: null, label: null };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return { won: null, manwon: null, label: null };
  }
  const won = Math.round(num);
  if (won < 10_000) {
    return {
      won,
      manwon: null,
      label: `${won.toLocaleString("ko-KR")}원`,
    };
  }
  const manwon = Math.round(won / 10_000);
  if (manwon >= 10_000) {
    const eok = Math.floor(manwon / 10_000);
    const rem = manwon % 10_000;
    return {
      won,
      manwon,
      label: rem > 0 ? `${eok}억 ${rem.toLocaleString("ko-KR")}만원` : `${eok}억원`,
    };
  }
  return {
    won,
    manwon,
    label: `${manwon.toLocaleString("ko-KR")}만원`,
  };
}

function parseFscAvgTenure(raw: unknown): {
  raw: string | null;
  years: number | null;
  label: string | null;
} {
  const cleaned = cleanFscTextValue(raw);
  if (!cleaned) {
    return { raw: null, years: null, label: null };
  }
  if (/^0+(?:\.0+)?(?:\s*년(?:\s*0+(?:\.0+)?\s*(?:개월|월))?)?$/.test(cleaned)) {
    return { raw: null, years: null, label: null };
  }

  let years: number | null = null;
  let label = cleaned;

  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Number(cleaned);
    if (Number.isFinite(n) && n > 0 && n <= 100) {
      years = Math.round(n * 100) / 100;
      label = `${cleaned}년`;
    }
  } else {
    const ymMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*년(?:\s*(\d+(?:\.\d+)?)\s*(?:개월|월))?/);
    if (ymMatch) {
      const y = Number(ymMatch[1]);
      const m = ymMatch[2] ? Number(ymMatch[2]) : 0;
      if (Number.isFinite(y) && Number.isFinite(m)) {
        const total = y + m / 12;
        if (total > 0 && total <= 100) {
          years = Math.round(total * 100) / 100;
        }
      }
    } else {
      const mOnly = cleaned.match(/(\d+(?:\.\d+)?)\s*개월/);
      if (mOnly) {
        const m = Number(mOnly[1]);
        if (Number.isFinite(m) && m > 0 && m <= 1200) {
          years = Math.round((m / 12) * 100) / 100;
        }
      }
    }
  }

  return {
    raw: cleaned,
    years,
    label,
  };
}

function buildFinanceRow(r: any): CompareYearlyFinance {
  const rev = Math.round(Number(r.revenue || 0) * 10) / 10;
  const op = Math.round(Number(r.operating_income || 0) * 10) / 10;
  const net = Math.round(Number(r.net_income || 0) * 10) / 10;
  const assets = Math.round(Number(r.total_assets || 0) * 10) / 10;
  const liab = Math.round(Number(r.total_liabilities || 0) * 10) / 10;
  const eq = Math.round(Number(r.total_equity || 0) * 10) / 10;

  let operatingMarginPct: number | null = null;
  if (rev > 0) {
    const pct = (op / rev) * 100;
    if (Number.isFinite(pct) && Math.abs(pct) <= 999) {
      operatingMarginPct = Math.round(pct * 10) / 10;
    }
  }

  let debtRatioPct: number | null = null;
  if (eq > 0 && liab >= 0) {
    const dr = (liab / eq) * 100;
    if (Number.isFinite(dr) && dr <= 99999) {
      debtRatioPct = Math.round(dr * 10) / 10;
    }
  }

  return {
    year: Number(r.year),
    revenueEok: rev,
    operatingIncomeEok: op,
    netIncomeEok: net,
    totalAssetsEok: assets,
    totalLiabilitiesEok: liab,
    totalEquityEok: eq,
    operatingMarginPct,
    debtRatioPct,
  };
}

/**
 * 두 기업의 PK(`b_no = ANY($1)`) 및 인덱스를 병렬 조회하여 풀스캔 없이(`~2ms`) 1:1 스펙 비교 데이터를 생성합니다.
 */
export const getCompareMatchup = cache(
  async (rawBNoA: string, rawBNoB: string): Promise<CompareMatchupPayload | null> => {
    const bNoA = String(rawBNoA || "").replace(/[^0-9]/g, "");
    const bNoB = String(rawBNoB || "").replace(/[^0-9]/g, "");
    if (bNoA.length !== 10 || bNoB.length !== 10 || bNoA === bNoB) {
      return null;
    }

    const pair = [bNoA, bNoB];

    const [bizRes, histRes, discRes, patRes, bidRes, contractRes] = await Promise.all([
      query(
        `SELECT
           b_no, b_nm, p_nm, start_dt, b_adr, b_sector, b_stt, tax_type,
           listing_status, market_board, homepage,
           nps_sbscrb_nmps, new_acqs_nmps, loss_sbscrb_nmps, nps_chrg_amt,
           auditor_name, audit_opinion, main_bank, fsc_avg_salary, fsc_avg_tenure,
           stock_code, market_cap, stock_price, stock_price_change_rate, stock_price_date,
           total_patent_count
         FROM public.businesses
         WHERE b_no = ANY($1::varchar[])`,
        [pair]
      ),
      query(
        `SELECT b_no, year, revenue, operating_income, net_income, total_assets, total_liabilities, total_equity
         FROM public.business_history
         WHERE b_no = ANY($1::varchar[])
         ORDER BY year DESC`,
        [pair]
      ),
      query(
        `SELECT b_no, COUNT(*)::int AS cnt
         FROM public.business_disclosures
         WHERE b_no = ANY($1::varchar[])
         GROUP BY b_no`,
        [pair]
      ),
      query(
        `SELECT b_no, COUNT(*)::int AS cnt
         FROM public.business_patents
         WHERE b_no = ANY($1::varchar[])
         GROUP BY b_no`,
        [pair]
      ).catch(() => ({ rows: [] as any[] })),
      query(
        `SELECT b_no, COUNT(*)::int AS cnt
         FROM public.business_bids
         WHERE b_no = ANY($1::varchar[])
         GROUP BY b_no`,
        [pair]
      ).catch(() => ({ rows: [] as any[] })),
      query(
        `SELECT b_no, COUNT(*)::int AS cnt
         FROM public.business_contracts
         WHERE b_no = ANY($1::varchar[])
         GROUP BY b_no`,
        [pair]
      ).catch(() => ({ rows: [] as any[] })),
    ]);

    const bizMap = new Map<string, any>();
    for (const r of bizRes.rows) bizMap.set(String(r.b_no), r);

    const rowA = bizMap.get(bNoA);
    const rowB = bizMap.get(bNoB);
    if (!rowA || !rowB) {
      return null;
    }

    const histMap = new Map<string, CompareYearlyFinance[]>();
    for (const r of histRes.rows) {
      const k = String(r.b_no);
      const list = histMap.get(k) || [];
      if (list.length < 3) {
        list.push(buildFinanceRow(r));
      }
      histMap.set(k, list);
    }

    const discMap = new Map<string, number>();
    for (const r of discRes.rows) discMap.set(String(r.b_no), Number(r.cnt || 0));

    const patMap = new Map<string, number>();
    for (const r of patRes.rows) patMap.set(String(r.b_no), Number(r.cnt || 0));

    const bidMap = new Map<string, number>();
    for (const r of bidRes.rows) bidMap.set(String(r.b_no), Number(r.cnt || 0));

    const contractMap = new Map<string, number>();
    for (const r of contractRes.rows) contractMap.set(String(r.b_no), Number(r.cnt || 0));

    const buildProfile = (bNo: string, row: any): CompanyCompareProfile => {
      const employees = Number(row.nps_sbscrb_nmps || 0);
      const newHires = Number(row.new_acqs_nmps || 0);
      const losses = Number(row.loss_sbscrb_nmps || 0);
      const chrg = Number(row.nps_chrg_amt || 0);
      const sal = estimateAnnualSalaryManwon(chrg, employees);
      const fscSalary = parseFscAvgSalary(row.fsc_avg_salary);
      const fscTenure = parseFscAvgTenure(row.fsc_avg_tenure);
      const finList = histMap.get(bNo) || [];
      const latestFin = finList[0] || null;

      const joinRatePct =
        employees > 0 ? Math.round((newHires / employees) * 1000) / 10 : null;
      const exitRatePct =
        employees > 0 ? Math.round((losses / employees) * 1000) / 10 : null;

      const rawStockCode = row.stock_code ? String(row.stock_code).trim() : "";
      const stockCode = /^\d{6}$/.test(rawStockCode) ? rawStockCode : null;

      const rawMarketCapWon =
        row.market_cap !== null &&
        row.market_cap !== undefined &&
        row.market_cap !== "" &&
        Number.isFinite(Number(row.market_cap)) &&
        Number(row.market_cap) > 0
          ? Number(row.market_cap)
          : null;
      const marketCapEok =
        rawMarketCapWon !== null
          ? Math.round((rawMarketCapWon / 1e8) * 10) / 10
          : null;

      const stockPrice =
        row.stock_price !== null &&
        row.stock_price !== undefined &&
        row.stock_price !== "" &&
        Number.isFinite(Number(row.stock_price)) &&
        Number(row.stock_price) > 0
          ? Math.round(Number(row.stock_price))
          : null;

      const stockPriceChangeRate =
        row.stock_price_change_rate !== null &&
        row.stock_price_change_rate !== undefined &&
        row.stock_price_change_rate !== "" &&
        Number.isFinite(Number(row.stock_price_change_rate))
          ? Math.round(Number(row.stock_price_change_rate) * 100) / 100
          : null;

      const stockPriceDate = row.stock_price_date
        ? String(row.stock_price_date).trim() || null
        : null;

      let per: number | null = null;
      if (rawMarketCapWon !== null && latestFin && latestFin.netIncomeEok > 0) {
        const rawPer = rawMarketCapWon / (latestFin.netIncomeEok * 1e8);
        if (Number.isFinite(rawPer) && rawPer > 0 && rawPer < 100_000) {
          per = Math.round(rawPer * 10) / 10;
        }
      }

      let pbr: number | null = null;
      if (rawMarketCapWon !== null && latestFin && latestFin.totalEquityEok > 0) {
        const rawPbr = rawMarketCapWon / (latestFin.totalEquityEok * 1e8);
        if (Number.isFinite(rawPbr) && rawPbr > 0 && rawPbr < 10_000) {
          pbr = Math.round(rawPbr * 100) / 100;
        }
      }

      return {
        bNo,
        name: String(row.b_nm || "").trim(),
        representative: row.p_nm && row.p_nm !== "-" ? String(row.p_nm).trim() : "-",
        sector: sanitizeSectorLabel(row.b_sector),
        shortRegion: extractShortRegion(row.b_adr),
        address: row.b_adr && row.b_adr !== "-" ? String(row.b_adr).trim() : "-",
        startDt: row.start_dt ? String(row.start_dt).trim() : "",
        foundedYear: parseFoundedYear(row.start_dt),
        bStt: row.b_stt || "계속사업자",
        taxType: row.tax_type || "-",
        marketBoard:
          (row.market_board as "KOSPI" | "KOSDAQ" | null) ||
          resolveMarketBoard(row.listing_status),
        listingStatus: row.listing_status || "비상장",
        homepage: row.homepage && row.homepage !== "-" ? String(row.homepage).trim() : "",
        employees,
        newHires,
        losses,
        netEmpChange: newHires - losses,
        joinRatePct,
        exitRatePct,
        estimatedSalaryManwon: sal ? sal.yearlyManwon : null,
        estimatedSalaryLabel: sal ? sal.label : null,
        salaryCapped: sal ? sal.isCapped : false,
        latestFinance: latestFin,
        financeHistory: finList,
        disclosureCount: discMap.get(bNo) || 0,
        patentCount: Math.max(Number(row.total_patent_count || 0), patMap.get(bNo) || 0),
        bidCount: bidMap.get(bNo) || 0,
        publicContractCount: contractMap.get(bNo) || 0,
        stockCode,
        marketCapEok,
        stockPrice,
        stockPriceChangeRate,
        stockPriceDate,
        per,
        pbr,
        auditorName: cleanFscTextValue(row.auditor_name),
        auditOpinion: cleanFscTextValue(row.audit_opinion),
        mainBank: cleanFscTextValue(row.main_bank),
        fscAvgSalaryWon: fscSalary.won,
        fscAvgSalaryManwon: fscSalary.manwon,
        fscAvgSalaryLabel: fscSalary.label,
        fscAvgTenureRaw: fscTenure.raw,
        fscAvgTenureYears: fscTenure.years,
        fscAvgTenureLabel: fscTenure.label,
      };
    };

    const companyA = buildProfile(bNoA, rowA);
    const companyB = buildProfile(bNoB, rowB);

    const highlights: CompareMatchupPayload["highlights"] = [];

    if (
      companyA.marketCapEok !== null &&
      companyA.marketCapEok > 0 &&
      companyB.marketCapEok !== null &&
      companyB.marketCapEok > 0
    ) {
      const capA = companyA.marketCapEok;
      const capB = companyB.marketCapEok;
      const diff = capA - capB;
      const winner: "A" | "B" | "TIE" = diff > 0 ? "A" : diff < 0 ? "B" : "TIE";
      highlights.push({
        metric: "시가총액 (KRX)",
        winner,
        summaryText:
          winner === "TIE"
            ? "양사 KRX 시가총액 동일 수준"
            : `${winner === "A" ? companyA.name : companyB.name} +${formatEokToKorean(Math.abs(diff))} 우위`,
      });
    }

    if (companyA.fscAvgSalaryManwon && companyB.fscAvgSalaryManwon) {
      const diff = companyA.fscAvgSalaryManwon - companyB.fscAvgSalaryManwon;
      highlights.push({
        metric: "금융위 공시 평균급여",
        winner: diff > 0 ? "A" : diff < 0 ? "B" : "TIE",
        summaryText:
          diff === 0
            ? "금융위 공시 1인 평균급여 동일"
            : `${diff > 0 ? companyA.name : companyB.name} +${Math.abs(diff).toLocaleString("ko-KR")}만원 우위`,
      });
    }

    if (companyA.estimatedSalaryManwon && companyB.estimatedSalaryManwon) {
      const diff = companyA.estimatedSalaryManwon - companyB.estimatedSalaryManwon;
      highlights.push({
        metric: "추정 평균연봉",
        winner: diff > 0 ? "A" : diff < 0 ? "B" : "TIE",
        summaryText:
          diff === 0
            ? "국민연금 상한 기준 동일 수준"
            : `${diff > 0 ? companyA.name : companyB.name} +${Math.abs(diff).toLocaleString("ko-KR")}만원 우위`,
      });
    }

    if (companyA.fscAvgTenureYears !== null && companyB.fscAvgTenureYears !== null) {
      const rawDiff = companyA.fscAvgTenureYears - companyB.fscAvgTenureYears;
      const roundedDiff = Math.round(Math.abs(rawDiff) * 10) / 10;
      const isTie = Math.abs(rawDiff) < 0.05 || roundedDiff === 0;
      highlights.push({
        metric: "평균 근속연수",
        winner: isTie ? "TIE" : rawDiff > 0 ? "A" : "B",
        summaryText: isTie
          ? "평균 근속연수 동일 수준"
          : `${rawDiff > 0 ? companyA.name : companyB.name} +${roundedDiff}년 더 김`,
      });
    }

    if (companyA.employees > 0 && companyB.employees > 0) {
      const diff = companyA.employees - companyB.employees;
      highlights.push({
        metric: "고용 규모(임직원)",
        winner: diff > 0 ? "A" : diff < 0 ? "B" : "TIE",
        summaryText:
          diff === 0
            ? "임직원 수 동일"
            : `${diff > 0 ? companyA.name : companyB.name} +${Math.abs(diff).toLocaleString("ko-KR")}명 더 많음`,
      });
    }

    if (companyA.latestFinance?.revenueEok && companyB.latestFinance?.revenueEok) {
      const revA = companyA.latestFinance.revenueEok;
      const revB = companyB.latestFinance.revenueEok;
      const winner: "A" | "B" | "TIE" = revA > revB ? "A" : revA < revB ? "B" : "TIE";
      highlights.push({
        metric: "최근 결산 매출액",
        winner,
        summaryText:
          winner === "TIE"
            ? "양사 최근 결산 매출 동률"
            : `${winner === "A" ? companyA.name : companyB.name} 매출 우위`,
      });
    }

    if (
      companyA.latestFinance?.operatingMarginPct !== null &&
      companyA.latestFinance?.operatingMarginPct !== undefined &&
      companyB.latestFinance?.operatingMarginPct !== null &&
      companyB.latestFinance?.operatingMarginPct !== undefined
    ) {
      const mA = companyA.latestFinance.operatingMarginPct;
      const mB = companyB.latestFinance.operatingMarginPct;
      const diff = Math.round((mA - mB) * 10) / 10;
      highlights.push({
        metric: "영업이익률(수익성)",
        winner: diff > 0 ? "A" : diff < 0 ? "B" : "TIE",
        summaryText:
          diff === 0
            ? "영업이익률 동일"
            : `${diff > 0 ? companyA.name : companyB.name} +${Math.abs(diff)}%p 우위`,
      });
    }

    return { companyA, companyB, highlights };
  }
);
