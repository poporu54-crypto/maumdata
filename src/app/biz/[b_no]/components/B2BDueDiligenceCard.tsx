import React from "react";
import { formatMoney } from "../utils/helpers";
import { estimateAnnualSalaryManwon } from "@/lib/directoryConfig";

export type CheckStatus = "pass" | "warn" | "danger" | "info";

export interface B2BDueDiligenceFinance {
  year: number;
  revenue: number;
  operatingIncome: number;
  netIncome?: number;
  totalAssets?: number;
  totalLiabilities?: number;
  totalEquity?: number;
}

export interface B2BDueDiligenceCardProps {
  companyName: string;
  bStt?: string | null;
  bSttCd?: string | null;
  ntsCloseDate?: string | null;
  taxType?: string | null;
  rbfTaxType?: string | null;
  taxTypeChangeDt?: string | null;
  auditOpinion?: string | null;
  auditorName?: string | null;
  dataSource?: "public" | "local" | "estimated";
  latestFinance?: B2BDueDiligenceFinance | null;
  npsLinked?: boolean;
  npsSbscrbNmps?: number | null;
  newAcqsNmps?: number | null;
  lossSbscrbNmps?: number | null;
  npsChrgAmt?: number | null;
  fscAvgSalaryLabel?: string | null;
  fscEmployees?: number | null;
  bidsCount?: number;
  publicContractsCount?: number;
  patentsCount?: number;
  totalPatentCount?: number | null;
  marketCap?: number | null;
}

interface ChecklistItem {
  id: string;
  dimension: string;
  status: CheckStatus;
  badgeLabel: string;
  headline: string;
  detail: string;
}

const STATUS_STYLE: Record<
  CheckStatus,
  { icon: string; color: string; bg: string; border: string }
> = {
  pass: {
    icon: "✓",
    color: "var(--color-success-text)",
    bg: "var(--color-success-bg)",
    border: "var(--color-success-border)",
  },
  warn: {
    icon: "!",
    color: "var(--color-warning-text)",
    bg: "var(--color-warning-bg)",
    border: "var(--color-warning-border)",
  },
  danger: {
    icon: "✕",
    color: "var(--color-danger-text)",
    bg: "var(--color-danger-bg)",
    border: "var(--color-danger-border)",
  },
  info: {
    icon: "i",
    color: "var(--color-info-text)",
    bg: "var(--color-info-bg)",
    border: "var(--color-info-border)",
  },
};

function formatDotDate(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return null;
}

function formatMarketCapWon(won?: number | null): string | null {
  if (won === null || won === undefined || !Number.isFinite(won) || won <= 0) {
    return null;
  }
  const totalEok = Math.round(won / 1e8);
  if (totalEok >= 10_000) {
    const jo = Math.floor(totalEok / 10_000);
    const remEok = totalEok % 10_000;
    return remEok > 0
      ? `${jo.toLocaleString("ko-KR")}조 ${remEok.toLocaleString("ko-KR")}억원`
      : `${jo.toLocaleString("ko-KR")}조원`;
  }
  if (totalEok >= 1) {
    return `${totalEok.toLocaleString("ko-KR")}억원`;
  }
  const man = Math.round(won / 1e4);
  if (man >= 1) {
    return `${man.toLocaleString("ko-KR")}만원`;
  }
  return `${Math.round(won).toLocaleString("ko-KR")}원`;
}

function isMeaningful(val?: string | null): val is string {
  if (!val) return false;
  const t = val.trim();
  return Boolean(
    t &&
      t !== "-" &&
      t !== "해당없음" &&
      t !== "없음" &&
      t !== "확인 불가" &&
      t !== "불러오는 중..." &&
      t !== "정보 조회 중..." &&
      !t.includes("등록되지 않은")
  );
}

export default function B2BDueDiligenceCard({
  companyName,
  bStt,
  bSttCd,
  ntsCloseDate,
  taxType,
  rbfTaxType,
  taxTypeChangeDt,
  auditOpinion,
  auditorName,
  dataSource,
  latestFinance,
  npsLinked,
  npsSbscrbNmps,
  newAcqsNmps,
  lossSbscrbNmps,
  npsChrgAmt,
  fscAvgSalaryLabel,
  fscEmployees,
  bidsCount = 0,
  publicContractsCount = 0,
  patentsCount = 0,
  totalPatentCount,
  marketCap,
}: B2BDueDiligenceCardProps) {
  const items: ChecklistItem[] = [];

  // 1. 국세청 사업자 상태 (폐업·휴업 판정을 과세유형 섹션에서도 참조하기 위해 상단 승격)
  const cleanStt = isMeaningful(bStt) ? bStt.trim() : null;
  const cleanSttCd = (bSttCd || "").trim();
  const formattedCloseDt = formatDotDate(ntsCloseDate);
  const isClosed = cleanSttCd === "03" || Boolean(cleanStt?.includes("폐업"));
  const isSuspended = cleanSttCd === "02" || Boolean(cleanStt?.includes("휴업"));
  const isActive = cleanSttCd === "01" || Boolean(cleanStt?.includes("계속"));
  const isClosedOrSuspended = isClosed || isSuspended;

  if (cleanStt || cleanSttCd) {
    if (isClosed) {
      items.push({
        id: "nts-status",
        dimension: "국세청 사업자 상태",
        status: "danger",
        badgeLabel: "폐업 위험",
        headline: `${cleanStt || "폐업자"}${formattedCloseDt ? ` (${formattedCloseDt} 폐업)` : ""}`,
        detail: "폐업 처리된 사업자입니다. 세금계산서 수취 및 거래 진행 전 반드시 확인하세요.",
      });
    } else if (isSuspended) {
      items.push({
        id: "nts-status",
        dimension: "국세청 사업자 상태",
        status: "danger",
        badgeLabel: "휴업 주의",
        headline: cleanStt || "휴업자",
        detail: "현재 휴업 상태입니다. 영업 재개 여부와 거래 적격성을 사전 확인하세요.",
      });
    } else if (isActive) {
      items.push({
        id: "nts-status",
        dimension: "국세청 사업자 상태",
        status: "pass",
        badgeLabel: "정상 영업",
        headline: cleanStt || "계속사업자",
        detail: "국세청 조회 기준 정상 영업 중인 계속사업자로 확인됩니다.",
      });
    } else if (cleanStt) {
      items.push({
        id: "nts-status",
        dimension: "국세청 사업자 상태",
        status: "info",
        badgeLabel: "상태 확인",
        headline: cleanStt,
        detail: "국세청 실시간 사업자등록 상태 기준입니다.",
      });
    }
  }

  // 2. 과세유형 · 세금계산서
  const cleanTax = isMeaningful(taxType) ? taxType.trim() : null;
  const cleanRbfTax = isMeaningful(rbfTaxType) ? rbfTaxType.trim() : null;
  const formattedTaxChangeDt = formatDotDate(taxTypeChangeDt);
  const taxHistoryNote = cleanRbfTax
    ? ` (직전 과세유형: ${cleanRbfTax}${formattedTaxChangeDt ? `, ${formattedTaxChangeDt} 전환` : ""})`
    : formattedTaxChangeDt
      ? ` (과세유형 전환일: ${formattedTaxChangeDt})`
      : "";

  if (cleanTax) {
    if (isClosedOrSuspended) {
      items.push({
        id: "tax-type",
        dimension: "과세유형 · 세금계산서",
        status: "danger",
        badgeLabel: isClosed ? "세금계산서 불가 (폐업)" : "발행 중단 주의 (휴업)",
        headline: isClosed ? `${cleanTax} (폐업 전 과세유형)` : `${cleanTax} (휴업 중)`,
        detail: isClosed
          ? `폐업일${formattedCloseDt ? `(${formattedCloseDt})` : ""} 이후 발행·수취된 세금계산서는 매입세액 공제가 불가능하며 가산세 위험이 있습니다.${taxHistoryNote}`
          : `휴업 기간 중 세금계산서 수취 시 매입세액 불공제 위험이 있으니 실제 영업 재개 여부를 반드시 확인하세요.${taxHistoryNote}`,
      });
    } else if (cleanTax.includes("일반과세자")) {
      items.push({
        id: "tax-type",
        dimension: "과세유형 · 세금계산서",
        status: "pass",
        badgeLabel: "세금계산서 가능",
        headline: cleanTax,
        detail: `세금계산서 정상 발행 및 매입세액공제 가능 대상입니다.${taxHistoryNote}`,
      });
    } else if (cleanTax.includes("간이과세자") || cleanTax.includes("면세")) {
      items.push({
        id: "tax-type",
        dimension: "과세유형 · 세금계산서",
        status: "warn",
        badgeLabel: "증빙 확인 필요",
        headline: cleanTax,
        detail: `세금계산서 발급 가능 여부 및 직전 과세유형 전환일을 거래 전 확인하세요.${taxHistoryNote}`,
      });
    } else {
      items.push({
        id: "tax-type",
        dimension: "과세유형 · 세금계산서",
        status: "info",
        badgeLabel: "유형 확인",
        headline: cleanTax,
        detail: `적격증빙(세금계산서·계산서) 발급 요건을 거래 전 확인하세요.${taxHistoryNote}`,
      });
    }
  }

  // 3. 금융위 외부감사 의견 (실제 공시 데이터 존재 시에만)
  const cleanOpinion = isMeaningful(auditOpinion) ? auditOpinion.trim() : null;
  const cleanAuditor = isMeaningful(auditorName) ? auditorName.trim() : null;
  if (cleanOpinion || cleanAuditor) {
    if (cleanOpinion) {
      const isAdverse =
        cleanOpinion.includes("부적정") ||
        cleanOpinion.includes("한정") ||
        cleanOpinion.includes("거절");
      const isUnqualified = !isAdverse && cleanOpinion.includes("적정");

      items.push({
        id: "fsc-audit",
        dimension: "금융위 외부감사 의견",
        status: isAdverse ? "danger" : isUnqualified ? "pass" : "info",
        badgeLabel: isAdverse ? "비적정 주의" : isUnqualified ? "적정 확인" : "공시 확인",
        headline: `감사의견 '${cleanOpinion}'`,
        detail: cleanAuditor
          ? `외부감사인: ${cleanAuditor}${isAdverse ? " · 비적정 감사의견으로 재무 리스크 정밀 검토가 필요합니다." : isUnqualified ? " · 재무제표 적정 의견 공시 확인" : ""}`
          : isAdverse
            ? "금융위 공시 기준 비적정 감사의견으로 재무·계약 리스크 정밀 검토가 필요합니다."
            : "금융위원회 기업기본정보 공식 공시 기준입니다.",
      });
    } else if (cleanAuditor) {
      items.push({
        id: "fsc-audit",
        dimension: "금융위 외부감사 의견",
        status: "info",
        badgeLabel: "외감 법인",
        headline: `외부감사인 ${cleanAuditor}`,
        detail: "금융위원회 기업기본정보 공시 기준 외부감사 대상 법인으로 등록되어 있습니다.",
      });
    }
  }

  // 4. 재무 수익성·안정성 및 KRX 시장가치 (추정치 제외, 실제 결산 재무제표 또는 시가총액 존재 시에만)
  const marketCapLabel = formatMarketCapWon(marketCap);
  const hasRealFinance =
    dataSource !== "estimated" &&
    latestFinance &&
    (Number(latestFinance.revenue || 0) > 0 || Number(latestFinance.totalEquity || 0) !== 0);

  if (hasRealFinance && latestFinance) {
    const rev = Number(latestFinance.revenue || 0);
    const op = Number(latestFinance.operatingIncome || 0);
    const assets = Number(latestFinance.totalAssets || 0);
    const liab = Number(latestFinance.totalLiabilities || 0);
    const equity = Number(latestFinance.totalEquity || 0);

    const hasBalanceSheet = assets > 0 || liab > 0 || equity !== 0;
    const isCapitalImpaired = hasBalanceSheet && equity <= 0;
    const debtRatio =
      hasBalanceSheet && equity > 0 ? Math.round((liab / equity) * 100) : null;

    let finStatus: CheckStatus = "info";
    let finBadge = "결산 공시";
    if (isCapitalImpaired) {
      finStatus = "danger";
      finBadge = "완전자본잠식";
    } else if (debtRatio !== null && debtRatio > 200) {
      finStatus = "warn";
      finBadge = "부채비율 유의";
    } else if (op < 0) {
      finStatus = "warn";
      finBadge = "영업적자 유의";
    } else if (op > 0) {
      finStatus = "pass";
      finBadge = debtRatio !== null ? "흑자 · 재무양호" : "영업흑자";
    } else if (debtRatio !== null && debtRatio <= 200) {
      finStatus = "pass";
      finBadge = "부채비율 안정";
    }

    const headline =
      rev > 0
        ? `${latestFinance.year}년 매출 ${formatMoney(rev)}`
        : `${latestFinance.year}년 자본총계 ${formatMoney(equity)}`;

    const detailParts: string[] = [];
    if (marketCapLabel) {
      detailParts.push(`KRX 시가총액 ${marketCapLabel}`);
    }
    if (rev > 0 || op !== 0) {
      detailParts.push(
        `영업이익 ${formatMoney(op)}${op > 0 ? " (흑자)" : op < 0 ? " (적자)" : ""}`
      );
    }
    if (isCapitalImpaired) {
      detailParts.push(`자본총계 ${formatMoney(equity)} · 완전자본잠식 주의`);
    } else if (debtRatio !== null) {
      detailParts.push(
        `부채비율 ${debtRatio.toLocaleString("ko-KR")}%${debtRatio > 200 ? " (200% 초과)" : ""}`
      );
    }

    items.push({
      id: "financial-health",
      dimension: marketCapLabel ? "재무 · KRX 시장가치" : "재무 수익성 · 안정성",
      status: finStatus,
      badgeLabel: finBadge,
      headline,
      detail: detailParts.join(" · "),
    });
  } else if (marketCapLabel) {
    items.push({
      id: "krx-market-cap",
      dimension: "KRX 상장 · 시장가치",
      status: "pass",
      badgeLabel: "상장 확인",
      headline: `시가총액 ${marketCapLabel}`,
      detail: "금융위원회 주식시세정보(KRX 종가 통계) 기준 시가총액이 확인되는 상장법인입니다.",
    });
  }

  // 5. 국민연금 또는 금융위 공시 고용·급여 시그널 (실제 데이터 존재 시에만)
  const emps = Number(npsSbscrbNmps || 0);
  const fscEmps = Number(fscEmployees || 0);
  if (npsLinked && emps > 0) {
    const hires = Number(newAcqsNmps || 0);
    const exits = Number(lossSbscrbNmps || 0);
    const hasMonthlyFlow = newAcqsNmps != null || lossSbscrbNmps != null;
    const netChange = hires - exits;
    const isSharpDrop =
      hasMonthlyFlow && netChange < 0 && Math.abs(netChange) >= Math.max(5, Math.ceil(emps * 0.1));

    const npsSalaryInfo = estimateAnnualSalaryManwon(npsChrgAmt, emps);
    const detailParts: string[] = [];
    if (hasMonthlyFlow) {
      const netLabel = netChange > 0 ? `+${netChange}` : `${netChange}`;
      detailParts.push(
        `당월 순증감 ${netLabel}명 (취득 +${hires.toLocaleString("ko-KR")} / 상실 -${exits.toLocaleString("ko-KR")})`
      );
    }
    if (fscAvgSalaryLabel) {
      detailParts.push(`공시 연봉 ${fscAvgSalaryLabel}`);
    } else if (npsSalaryInfo) {
      detailParts.push(`추정 연봉 ${npsSalaryInfo.label}`);
    }

    items.push({
      id: "nps-employment",
      dimension: "국민연금 고용 · 급여 시그널",
      status: isSharpDrop ? "warn" : "pass",
      badgeLabel: isSharpDrop ? "인원 감소 유의" : "고용 확인",
      headline: `상시근로자 ${emps.toLocaleString("ko-KR")}명`,
      detail:
        detailParts.length > 0
          ? detailParts.join(" · ")
          : "국민연금 사업장 가입 기준 정상 고용이 확인됩니다.",
    });
  } else if (fscEmps > 0) {
    items.push({
      id: "fsc-employment",
      dimension: "금융위 공시 고용 · 급여 시그널",
      status: "pass",
      badgeLabel: "공시 확인",
      headline: `공시 임직원 ${fscEmps.toLocaleString("ko-KR")}명`,
      detail: fscAvgSalaryLabel
        ? `금융위원회 기업기본정보 공식 공시 기준 · 공시 1인 평균급여 ${fscAvgSalaryLabel}`
        : "금융위원회 기업기본정보 공식 공시 기준 등록 임직원 수입니다.",
    });
  }

  // 6. 공공조달 · 지식재산 신뢰 시그널 (실제 실적 존재 시에만)
  const effectivePatents = Math.max(Number(totalPatentCount || 0), Number(patentsCount || 0));
  const hasPublicContracts = publicContractsCount > 0;
  const hasBids = bidsCount > 0;
  const hasPatents = effectivePatents > 0;

  if (hasPublicContracts || hasBids || hasPatents) {
    const signalParts: string[] = [];
    if (hasPublicContracts) {
      signalParts.push(`조달청 공공계약 ${publicContractsCount.toLocaleString("ko-KR")}건`);
    }
    if (hasBids) {
      signalParts.push(
        hasPublicContracts
          ? `낙찰 실적 ${bidsCount.toLocaleString("ko-KR")}건`
          : `조달청 낙찰 실적 ${bidsCount.toLocaleString("ko-KR")}건`
      );
    }
    if (hasPatents) {
      signalParts.push(`특허 ${effectivePatents.toLocaleString("ko-KR")}건 보유`);
    }

    const hasProcurement = hasPublicContracts || hasBids;
    const sourceLabel =
      hasProcurement && hasPatents
        ? "조달청 나라장터 및 특허청 KIPRIS 공식 기록"
        : hasPublicContracts && hasBids
          ? "조달청 나라장터 공식 공공계약·낙찰 기록"
          : hasPublicContracts
            ? "조달청 나라장터 공식 공공계약 실적 기록"
            : hasBids
              ? "조달청 나라장터 공식 낙찰 기록"
              : "특허청 KIPRIS 공식 지식재산권 기록";

    items.push({
      id: "public-ip-signals",
      dimension: "공공조달 · 지식재산 신뢰 시그널",
      status: "pass",
      badgeLabel: "실적 검증",
      headline: signalParts.join(" · "),
      detail: `${sourceLabel}에서 확인된 대외 수행·기술 보유 이력입니다.`,
    });
  }

  if (items.length === 0) return null;

  return (
    <section
      id="section-due-diligence"
      aria-label={`${companyName} B2B 거래처 실사 체크리스트`}
      className="card"
      style={{
        padding: "28px",
        display: "flex",
        flexDirection: "column",
        gap: "18px",
        scrollMarginTop: "136px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "1.2rem" }}>🛡️</span>
          <h2
            style={{
              fontSize: "1.15rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: 0,
            }}
          >
            B2B 거래처 실사 (Due Diligence) 체크리스트
          </h2>
        </div>
        <span
          style={{
            fontSize: "0.75rem",
            fontWeight: 700,
            color: "var(--color-text-sub)",
            backgroundColor: "var(--bg-color-main)",
            border: "1px solid var(--color-border)",
            padding: "4px 10px",
            borderRadius: "999px",
          }}
        >
          공공기관 확인 항목 {items.length}건
        </span>
      </div>

      <div className="biz-dd-grid">
        {items.map((item) => {
          const tone = STATUS_STYLE[item.status];
          return (
            <div
              key={item.id}
              style={{
                padding: "16px",
                borderRadius: "12px",
                backgroundColor: "var(--bg-color-main)",
                border: `1px solid ${tone.border}`,
                display: "flex",
                flexDirection: "column",
                gap: "8px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <span
                  style={{
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    color: "var(--color-text-desc)",
                  }}
                >
                  {item.dimension}
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                    padding: "2px 8px",
                    borderRadius: "999px",
                    fontSize: "0.72rem",
                    fontWeight: 800,
                    color: tone.color,
                    backgroundColor: tone.bg,
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  <span aria-hidden="true">{tone.icon}</span>
                  <span>{item.badgeLabel}</span>
                </span>
              </div>

              <div
                style={{
                  fontSize: "0.98rem",
                  fontWeight: 800,
                  color: "var(--color-text-main)",
                  lineHeight: 1.35,
                  wordBreak: "keep-all",
                }}
              >
                {item.headline}
              </div>

              <p
                style={{
                  margin: 0,
                  fontSize: "0.82rem",
                  color: "var(--color-text-sub)",
                  lineHeight: 1.5,
                  wordBreak: "keep-all",
                }}
              >
                {item.detail}
              </p>
            </div>
          );
        })}
      </div>

      {isClosedOrSuspended && (
        <div
          role="alert"
          style={{
            padding: "16px 18px",
            borderRadius: "12px",
            border: "1.5px solid var(--color-danger-border)",
            backgroundColor: "var(--color-danger-bg)",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div
            style={{
              fontSize: "0.9rem",
              fontWeight: 850,
              color: "var(--color-danger-text)",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <span aria-hidden="true">🚨</span>
            <span>{isClosed ? "폐업" : "휴업"} 거래처 실무 대응 체크리스트</span>
          </div>
          <ul
            style={{
              margin: 0,
              paddingLeft: "18px",
              fontSize: "0.81rem",
              color: "var(--color-text-main)",
              lineHeight: 1.65,
              wordBreak: "keep-all",
            }}
          >
            <li>
              <strong>매입세액 불공제 예방:</strong> {isClosed ? "폐업일 이후" : "휴업 기간 중"} 세금계산서 수취·대금 선지급을 즉시 중단하세요.
            </li>
            <li>
              <strong>기거래 미수금 · 채권 확인:</strong> 기존 계약 잔금이나 파산·회생 채권신고 기한이 있는 경우 내용증명 및 증빙을 확보하세요.
            </li>
            <li>
              <strong>대체 계속사업자 재선정:</strong> 신규 발주·용역 계약은 아래 추천된 동일 업종·지역 정상 영업 기업으로 전환하세요.
            </li>
          </ul>
        </div>
      )}

      <p
        style={{
          margin: 0,
          fontSize: "0.76rem",
          color: "var(--color-text-desc)",
          lineHeight: 1.5,
          wordBreak: "keep-all",
        }}
      >
        ※ 공공기관(국세청·금융위·국민연금·DART·조달청·특허청) 공식 조회 팩트 기준 요약이며, 거래 최종 판단은 최신 증빙을 함께 확인하세요.
      </p>
    </section>
  );
}
