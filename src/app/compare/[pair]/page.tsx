import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { FEATURED_RIVALRIES, parseComparePairSlug } from "@/lib/compareConfig";
import { getCompareMatchup, type CompanyCompareProfile } from "@/lib/compareApi";
import CompareSelectorClient from "../CompareSelectorClient";
import CompareShareButton from "./CompareShareButton";
import CompareShareCardClient from "./CompareShareCardClient";
import AdBanner from "@/components/AdBanner";
import StatsRelatedNav from "@/components/StatsRelatedNav";
import JsonLd from "@/components/JsonLd";
import {
  ORG_ID,
  SITE_URL,
  WEBSITE_ID,
  buildBreadcrumbNode,
  buildFaqPageNode,
  type FaqItem,
} from "@/lib/structuredData";
import { buildPageMetadata } from "@/lib/seoMetadata";
import { formatBizNo, formatEokToKorean } from "@/lib/statFormatters";
import { NPS_CONTRIBUTION_RATE_PCT, NPS_SHORT_CAP_LABEL } from "@/lib/npsConstants";

export const revalidate = 604800;

export async function generateStaticParams() {
  return [];
}

function pickJosa(word: string, type: "은는" | "이가" | "과와"): string {
  const trimmed = word.trim();
  if (!trimmed) return "";
  const lastChar = trimmed.charAt(trimmed.length - 1);
  const code = lastChar.charCodeAt(0);
  let hasBatchim = false;
  if (code >= 0xac00 && code <= 0xd7a3) {
    hasBatchim = (code - 0xac00) % 28 > 0;
  } else if (/[0-9]/.test(lastChar)) {
    hasBatchim = /[136780]/.test(lastChar);
  } else if (/[a-zA-Z]/.test(lastChar)) {
    hasBatchim = /[lmnrx]/i.test(lastChar);
  }
  if (type === "은는") return hasBatchim ? "은" : "는";
  if (type === "이가") return hasBatchim ? "이" : "가";
  return hasBatchim ? "과" : "와";
}

function resolveCanonicalPairSlug(bNoA: string, bNoB: string): {
  slug: string;
  isFeatured: boolean;
} {
  const matched = FEATURED_RIVALRIES.find(
    (rv) =>
      (rv.bNoA === bNoA && rv.bNoB === bNoB) ||
      (rv.bNoA === bNoB && rv.bNoB === bNoA)
  );
  if (matched) {
    return { slug: matched.pairSlug, isFeatured: true };
  }
  const sorted = [bNoA, bNoB].sort();
  return { slug: `${sorted[0]}-vs-${sorted[1]}`, isFeatured: false };
}

interface ComparePairPageProps {
  params: Promise<{ pair: string }>;
}

export async function generateMetadata({ params }: ComparePairPageProps): Promise<Metadata> {
  const { pair } = await params;
  const parsed = parseComparePairSlug(pair);
  if (!parsed) {
    return buildPageMetadata({
      title: "비교 대상을 찾을 수 없습니다",
      description: "유효한 기업 비교 대상(사업자등록번호 10자리)을 찾을 수 없습니다.",
      path: `/compare/${encodeURIComponent(pair)}`,
      robots: { index: false, follow: false },
    });
  }

  const matchup = await getCompareMatchup(parsed.bNoA, parsed.bNoB);
  if (!matchup) {
    return buildPageMetadata({
      title: "기업 비교 정보를 찾을 수 없습니다",
      description: "요청하신 두 기업의 비교 정보를 조회할 수 없습니다.",
      path: `/compare/${parsed.bNoA}-vs-${parsed.bNoB}`,
      robots: { index: false, follow: false },
    });
  }

  const { companyA: a, companyB: b } = matchup;
  const { slug: canonicalSlug, isFeatured } = resolveCanonicalPairSlug(a.bNo, b.bNo);
  const canonicalPath = `/compare/${canonicalSlug}`;

  const invalidNames = new Set([
    "",
    "-",
    "상호 정보 없음",
    "상호 미등록 사업자",
    "불러오는 중...",
    "정보 조회 중...",
  ]);
  const hasValidNameA = !invalidNames.has(a.name.trim());
  const hasValidNameB = !invalidNames.has(b.name.trim());
  // 무한 조합(O(N^2)) 색인 폭탄 방지를 위해 공식 큐레이션 빅매치(FEATURED_RIVALRIES)만 색인 허용
  const shouldNoIndex = !isFeatured || !hasValidNameA || !hasValidNameB;

  const title = `${a.name} vs ${b.name} 연봉·임직원·매출·입퇴사율 1:1 비교`;
  const description = `${a.name}${pickJosa(a.name, "과와")} ${b.name}의 금융위 공시 평균급여·근속연수, 국민연금 추정 평균연봉, 상시 임직원 규모, 당월 입퇴사율, 최근 결산 매출액·영업이익률·부채비율 및 외부감사·공공신뢰 실데이터 정밀 비교 리포트입니다.`;

  return buildPageMetadata({
    title,
    description,
    path: canonicalPath,
    skipDefaultImages: true,
    ...(shouldNoIndex ? { robots: { index: false, follow: true } } : {}),
    keywords: [
      `${a.name} ${b.name} 비교`,
      `${a.name} 연봉`,
      `${b.name} 연봉`,
      `${a.name} vs ${b.name}`,
      "기업 1:1 스펙 비교",
      "마음데이타",
    ],
  });
}

function DualBarRow({
  label,
  valAText,
  valBText,
  numA,
  numB,
  higherIsBetter = true,
}: {
  label: string;
  valAText: string;
  valBText: string;
  numA: number | null;
  numB: number | null;
  higherIsBetter?: boolean;
}) {
  const validBoth = numA !== null && numB !== null && (numA > 0 || numB > 0);
  let winner: "A" | "B" | "NONE" = "NONE";
  if (numA !== null && numB !== null && numA !== numB) {
    if (higherIsBetter) winner = numA > numB ? "A" : "B";
    else winner = numA < numB ? "A" : "B";
  }

  const absA = Math.max(0, numA || 0);
  const absB = Math.max(0, numB || 0);
  const total = absA + absB;
  const pctA = validBoth && total > 0 ? Math.min(92, Math.max(8, Math.round((absA / total) * 100))) : 50;
  const pctB = 100 - pctA;

  return (
    <div
      style={{
        padding: "16px 0",
        borderBottom: "1px solid var(--color-border)",
      }}
    >
      <div
        className="compare-dual-row"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr auto 1fr",
          alignItems: "center",
          gap: "12px",
          marginBottom: validBoth ? "10px" : 0,
        }}
      >
        <div
          style={{
            fontSize: "1rem",
            fontWeight: winner === "A" ? 900 : 700,
            color: winner === "A" ? "var(--color-info-text)" : "var(--color-text-main)",
          }}
        >
          {valAText} {winner === "A" && <span style={{ fontSize: "0.78rem" }}>👑</span>}
        </div>

        <div
          className="compare-dual-label"
          style={{
            fontSize: "0.8rem",
            fontWeight: 800,
            color: "var(--color-text-desc)",
            textAlign: "center",
            padding: "3px 10px",
            borderRadius: "999px",
            backgroundColor: "var(--bg-color-main)",
          }}
        >
          {label}
        </div>

        <div
          style={{
            fontSize: "1rem",
            fontWeight: winner === "B" ? 900 : 700,
            color: winner === "B" ? "var(--color-success-text)" : "var(--color-text-main)",
            textAlign: "right",
          }}
        >
          {winner === "B" && <span style={{ fontSize: "0.78rem" }}>👑 </span>}
          {valBText}
        </div>
      </div>

      {validBoth && (
        <div
          style={{
            display: "flex",
            height: "8px",
            borderRadius: "999px",
            overflow: "hidden",
            backgroundColor: "var(--bg-color-main)",
            gap: "3px",
          }}
        >
          <div
            style={{
              width: `${pctA}%`,
              backgroundColor: winner === "A" ? "#2563eb" : "rgba(37, 99, 235, 0.38)",
              borderRadius: "999px",
            }}
          />
          <div
            style={{
              width: `${pctB}%`,
              backgroundColor: winner === "B" ? "#0d9488" : "rgba(13, 148, 136, 0.38)",
              borderRadius: "999px",
            }}
          />
        </div>
      )}
    </div>
  );
}

function buildCompareFaqs(a: CompanyCompareProfile, b: CompanyCompareProfile): FaqItem[] {
  const faqs: FaqItem[] = [];

  // Q1. 평균연봉 비교 (금융위 공시 급여 및/또는 국민연금 추정 연봉)
  const salaryParts: string[] = [];
  if (a.fscAvgSalaryManwon && b.fscAvgSalaryManwon && a.fscAvgSalaryLabel && b.fscAvgSalaryLabel) {
    const diff = a.fscAvgSalaryManwon - b.fscAvgSalaryManwon;
    if (diff === 0) {
      salaryParts.push(
        `금융위원회 공시 1인 평균급여 기준 ${a.name}(${a.fscAvgSalaryLabel})${pickJosa(a.name, "과와")} ${b.name}(${b.fscAvgSalaryLabel}) 모두 동일한 수준입니다.`
      );
    } else {
      const hi = diff > 0 ? a : b;
      const lo = diff > 0 ? b : a;
      salaryParts.push(
        `금융위원회 공시 1인 평균급여 기준 ${hi.name}(${hi.fscAvgSalaryLabel})${pickJosa(hi.name, "이가")} ${lo.name}(${lo.fscAvgSalaryLabel})보다 약 ${Math.abs(diff).toLocaleString("ko-KR")}만원 높습니다.`
      );
    }
  } else if (a.fscAvgSalaryLabel) {
    salaryParts.push(
      `금융위원회 공시 1인 평균급여는 ${a.name} ${a.fscAvgSalaryLabel}으로 확인되며, ${b.name}${pickJosa(b.name, "은는")} 금융위 공시 급여가 미공시 상태입니다.`
    );
  } else if (b.fscAvgSalaryLabel) {
    salaryParts.push(
      `금융위원회 공시 1인 평균급여는 ${b.name} ${b.fscAvgSalaryLabel}으로 확인되며, ${a.name}${pickJosa(a.name, "은는")} 금융위 공시 급여가 미공시 상태입니다.`
    );
  }

  if (
    a.estimatedSalaryManwon &&
    b.estimatedSalaryManwon &&
    a.estimatedSalaryLabel &&
    b.estimatedSalaryLabel
  ) {
    const diff = a.estimatedSalaryManwon - b.estimatedSalaryManwon;
    if (diff === 0) {
      salaryParts.push(
        `국민연금 고지금액(${NPS_CONTRIBUTION_RATE_PCT}% 요율, ${NPS_SHORT_CAP_LABEL}) 역산 추정 평균연봉 기준으로는 두 기업 모두 ${a.estimatedSalaryLabel}으로 동일합니다.`
      );
    } else {
      const hi = diff > 0 ? a : b;
      const lo = diff > 0 ? b : a;
      salaryParts.push(
        `국민연금 고지금액(${NPS_CONTRIBUTION_RATE_PCT}% 요율, ${NPS_SHORT_CAP_LABEL}) 역산 추정 평균연봉 기준으로는 ${hi.name}(${hi.estimatedSalaryLabel})${pickJosa(hi.name, "이가")} ${lo.name}(${lo.estimatedSalaryLabel})보다 약 ${Math.abs(diff).toLocaleString("ko-KR")}만원 높습니다.`
      );
    }
  } else if (a.estimatedSalaryLabel) {
    salaryParts.push(
      `국민연금 추정 평균연봉은 ${a.name} ${a.estimatedSalaryLabel}이며, ${b.name}의 국민연금 추정 연봉은 미제공 상태입니다.`
    );
  } else if (b.estimatedSalaryLabel) {
    salaryParts.push(
      `국민연금 추정 평균연봉은 ${b.name} ${b.estimatedSalaryLabel}이며, ${a.name}의 국민연금 추정 연봉은 미제공 상태입니다.`
    );
  }

  if (salaryParts.length > 0) {
    faqs.push({
      q: `${a.name}${pickJosa(a.name, "과와")} ${b.name} 중 평균연봉이 더 높은 곳은 어디인가요?`,
      a: salaryParts.join(" "),
    });
  }

  // Q2. 임직원 수 및 매출 규모 비교
  const scaleParts: string[] = [];
  if (a.employees > 0 && b.employees > 0) {
    const diff = a.employees - b.employees;
    if (diff === 0) {
      scaleParts.push(
        `국민연금 사업장 가입 상시 임직원 수는 두 기업 모두 ${a.employees.toLocaleString("ko-KR")}명으로 같습니다.`
      );
    } else {
      const hi = diff > 0 ? a : b;
      const lo = diff > 0 ? b : a;
      scaleParts.push(
        `국민연금 가입 상시 임직원 수는 ${hi.name} ${hi.employees.toLocaleString("ko-KR")}명, ${lo.name} ${lo.employees.toLocaleString("ko-KR")}명으로 ${hi.name}${pickJosa(hi.name, "이가")} ${Math.abs(diff).toLocaleString("ko-KR")}명 더 많습니다.`
      );
    }
  } else if (a.employees > 0) {
    scaleParts.push(
      `국민연금 가입 상시 임직원 수는 ${a.name} ${a.employees.toLocaleString("ko-KR")}명이며, ${b.name}의 국민연금 가입자 정보는 미연동 상태입니다.`
    );
  } else if (b.employees > 0) {
    scaleParts.push(
      `국민연금 가입 상시 임직원 수는 ${b.name} ${b.employees.toLocaleString("ko-KR")}명이며, ${a.name}의 국민연금 가입자 정보는 미연동 상태입니다.`
    );
  }

  const hasRevA = Boolean(a.latestFinance && a.latestFinance.revenueEok > 0);
  const hasRevB = Boolean(b.latestFinance && b.latestFinance.revenueEok > 0);
  if (hasRevA && hasRevB && a.latestFinance && b.latestFinance) {
    const revA = a.latestFinance.revenueEok;
    const revB = b.latestFinance.revenueEok;
    const leaderText =
      revA === revB
        ? "두 기업의 매출 규모가 동일합니다."
        : `${revA > revB ? a.name : b.name}의 매출 규모가 더 큽니다.`;
    scaleParts.push(
      `최근 공식 결산 매출액은 ${a.name} ${formatEokToKorean(revA)}(${a.latestFinance.year}년), ${b.name} ${formatEokToKorean(revB)}(${b.latestFinance.year}년)으로 ${leaderText}`
    );
  } else if (hasRevA && a.latestFinance) {
    scaleParts.push(
      `최근 공식 결산 매출액은 ${a.name} ${formatEokToKorean(a.latestFinance.revenueEok)}(${a.latestFinance.year}년)이며, ${b.name}${pickJosa(b.name, "은는")} 결산 매출 미공시 상태입니다.`
    );
  } else if (hasRevB && b.latestFinance) {
    scaleParts.push(
      `최근 공식 결산 매출액은 ${b.name} ${formatEokToKorean(b.latestFinance.revenueEok)}(${b.latestFinance.year}년)이며, ${a.name}${pickJosa(a.name, "은는")} 결산 매출 미공시 상태입니다.`
    );
  }

  if (scaleParts.length > 0) {
    faqs.push({
      q: `${a.name}${pickJosa(a.name, "과와")} ${b.name}의 임직원 수와 매출 규모 차이는 어떻게 되나요?`,
      a: scaleParts.join(" "),
    });
  }

  // Q3. 외부감사인 · 상장 구분 · 공공신뢰 지표 비교
  const hasTrustSignal = Boolean(
    a.marketBoard ||
      b.marketBoard ||
      a.auditorName ||
      b.auditorName ||
      a.auditOpinion ||
      b.auditOpinion ||
      a.mainBank ||
      b.mainBank ||
      a.disclosureCount > 0 ||
      b.disclosureCount > 0 ||
      a.bidCount > 0 ||
      b.bidCount > 0 ||
      a.publicContractCount > 0 ||
      b.publicContractCount > 0 ||
      a.patentCount > 0 ||
      b.patentCount > 0
  );
  if (hasTrustSignal) {
    const trustParts: string[] = [];
    trustParts.push(
      `상장 구분은 ${a.name} ${a.marketBoard || a.listingStatus}, ${b.name} ${b.marketBoard || b.listingStatus}입니다.`
    );

    if (a.auditorName || b.auditorName || a.auditOpinion || b.auditOpinion) {
      const segs: string[] = [];
      if (a.auditorName || a.auditOpinion) {
        const detail = [
          a.auditorName ? `외부감사인 ${a.auditorName}` : null,
          a.auditOpinion ? `감사의견 '${a.auditOpinion}'` : null,
        ]
          .filter(Boolean)
          .join(", ");
        segs.push(`${a.name}(${detail})`);
      }
      if (b.auditorName || b.auditOpinion) {
        const detail = [
          b.auditorName ? `외부감사인 ${b.auditorName}` : null,
          b.auditOpinion ? `감사의견 '${b.auditOpinion}'` : null,
        ]
          .filter(Boolean)
          .join(", ");
        segs.push(`${b.name}(${detail})`);
      }
      if (segs.length > 0) {
        trustParts.push(`금융위 공시 감사 정보는 ${segs.join(" · ")}으로 확인됩니다.`);
      }
    }

    if (a.mainBank || b.mainBank) {
      const bankSegs: string[] = [];
      if (a.mainBank) bankSegs.push(`${a.name} ${a.mainBank}`);
      if (b.mainBank) bankSegs.push(`${b.name} ${b.mainBank}`);
      trustParts.push(`주거래은행은 ${bankSegs.join(", ")}입니다.`);
    }

    const activitySegs: string[] = [];
    if (a.disclosureCount > 0 || b.disclosureCount > 0) {
      activitySegs.push(
        `DART 전자공시 ${a.name} ${a.disclosureCount.toLocaleString("ko-KR")}건 vs ${b.name} ${b.disclosureCount.toLocaleString("ko-KR")}건`
      );
    }
    if (a.publicContractCount > 0 || b.publicContractCount > 0) {
      activitySegs.push(
        `조달청 공공계약 ${a.name} ${a.publicContractCount.toLocaleString("ko-KR")}건 vs ${b.name} ${b.publicContractCount.toLocaleString("ko-KR")}건`
      );
    }
    if (a.bidCount > 0 || b.bidCount > 0) {
      activitySegs.push(
        `나라장터 입찰 ${a.name} ${a.bidCount.toLocaleString("ko-KR")}건 vs ${b.name} ${b.bidCount.toLocaleString("ko-KR")}건`
      );
    }
    if (a.patentCount > 0 || b.patentCount > 0) {
      activitySegs.push(
        `특허 ${a.name} ${a.patentCount.toLocaleString("ko-KR")}건 vs ${b.name} ${b.patentCount.toLocaleString("ko-KR")}건`
      );
    }
    if (activitySegs.length > 0) {
      trustParts.push(`공공·지식재산 기록은 ${activitySegs.join(", ")}으로 집계됩니다.`);
    }

    faqs.push({
      q: `${a.name}${pickJosa(a.name, "과와")} ${b.name}의 외부감사인·상장 구분 등 기업 신뢰 지표 차이는?`,
      a: trustParts.join(" "),
    });
  }

  // Q4. 평균 근속연수 및 입퇴사 흐름 비교 (양사 근속연수 또는 양사 퇴사율 실데이터가 있을 때)
  const retentionParts: string[] = [];
  if (a.fscAvgTenureLabel && b.fscAvgTenureLabel) {
    let cmpText = "";
    if (a.fscAvgTenureYears !== null && b.fscAvgTenureYears !== null) {
      const diff = a.fscAvgTenureYears - b.fscAvgTenureYears;
      const absRounded = Math.round(Math.abs(diff) * 10) / 10;
      if (absRounded > 0) {
        const longer = diff > 0 ? a : b;
        cmpText = `으로 ${longer.name}${pickJosa(longer.name, "이가")} 약 ${absRounded}년 더 깁니다.`;
      } else {
        cmpText = "으로 비슷한 수준입니다.";
      }
    } else {
      cmpText = "입니다.";
    }
    retentionParts.push(
      `금융위 공시 평균 근속연수는 ${a.name} ${a.fscAvgTenureLabel}, ${b.name} ${b.fscAvgTenureLabel}${cmpText}`
    );
  }
  if (a.employees > 0 && b.employees > 0 && a.exitRatePct !== null && b.exitRatePct !== null) {
    retentionParts.push(
      `국민연금 당월 퇴사율은 ${a.name} ${a.exitRatePct}%(-${a.losses.toLocaleString("ko-KR")}명), ${b.name} ${b.exitRatePct}%(-${b.losses.toLocaleString("ko-KR")}명)입니다.`
    );
  }
  if (retentionParts.length > 0) {
    faqs.push({
      q: `${a.name}${pickJosa(a.name, "과와")} ${b.name}의 평균 근속연수와 인력 유지율 차이는 어떤가요?`,
      a: retentionParts.join(" "),
    });
  }

  return faqs;
}

function formatCompareDotDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/[^0-9]/g, "");
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return null;
}

function renderKrxPriceCell(
  price: number | null,
  changeRate: number | null,
  align: "left" | "right"
) {
  if (price === null || price <= 0) {
    return <span style={{ color: "var(--color-text-desc)" }}>-</span>;
  }
  const hasRate = changeRate !== null && Number.isFinite(changeRate);
  const rateColor =
    hasRate && (changeRate as number) > 0
      ? "var(--color-danger-text)"
      : hasRate && (changeRate as number) < 0
        ? "var(--color-info-text)"
        : "var(--color-text-desc)";
  const rateArrow =
    hasRate && (changeRate as number) > 0
      ? "▲"
      : hasRate && (changeRate as number) < 0
        ? "▼"
        : "";
  const rateSign =
    hasRate && (changeRate as number) > 0
      ? "+"
      : hasRate && (changeRate as number) < 0
        ? "-"
        : "";

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        justifyContent: align === "right" ? "flex-end" : "flex-start",
        flexWrap: "wrap",
        gap: "6px",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <span style={{ fontWeight: 800, color: "var(--color-text-main)" }}>
        {price.toLocaleString("ko-KR")}원
      </span>
      {hasRate && (
        <span style={{ fontSize: "0.78rem", fontWeight: 800, color: rateColor }}>
          {rateArrow ? `${rateArrow} ` : ""}
          {rateSign}
          {Math.abs(changeRate as number).toFixed(2)}%
        </span>
      )}
    </div>
  );
}

export default async function ComparePairPage({ params }: ComparePairPageProps) {
  const { pair } = await params;
  const parsed = parseComparePairSlug(pair);
  if (!parsed) {
    notFound();
  }

  const matchup = await getCompareMatchup(parsed.bNoA, parsed.bNoB);
  if (!matchup) {
    notFound();
  }

  const { companyA: a, companyB: b, highlights } = matchup;
  const { slug: canonicalSlug } = resolveCanonicalPairSlug(a.bNo, b.bNo);
  if (pair !== canonicalSlug) {
    permanentRedirect(`/compare/${canonicalSlug}`);
  }
  const canonicalPath = `/compare/${canonicalSlug}`;
  const canonicalUrl = `${SITE_URL}${canonicalPath}`;

  const hasFscSalary = a.fscAvgSalaryLabel !== null || b.fscAvgSalaryLabel !== null;
  const hasFscTenure = a.fscAvgTenureLabel !== null || b.fscAvgTenureLabel !== null;
  const hasKrxMarketCap = Boolean(
    (a.marketCapEok !== null && a.marketCapEok > 0) ||
      (b.marketCapEok !== null && b.marketCapEok > 0)
  );
  const hasKrxStockPrice = Boolean(
    (a.stockPrice !== null && a.stockPrice > 0) ||
      (b.stockPrice !== null && b.stockPrice > 0)
  );
  const hasKrxPer = a.per !== null || b.per !== null;
  const hasKrxPbr = a.pbr !== null || b.pbr !== null;
  const hasKrxValuation = hasKrxMarketCap || hasKrxStockPrice || hasKrxPer || hasKrxPbr;
  const krxRefDateDot = formatCompareDotDate(a.stockPriceDate || b.stockPriceDate);

  const governanceRows: Array<{
    key: string;
    va: string;
    vb: string;
    isAuditOpinion?: boolean;
  }> = [];
  if (a.auditOpinion || b.auditOpinion) {
    governanceRows.push({
      key: "감사의견",
      va: a.auditOpinion || "-",
      vb: b.auditOpinion || "-",
      isAuditOpinion: true,
    });
  }
  if (a.auditorName || b.auditorName) {
    governanceRows.push({
      key: "외부감사인",
      va: a.auditorName || "-",
      vb: b.auditorName || "-",
    });
  }
  if (a.mainBank || b.mainBank) {
    governanceRows.push({
      key: "주거래은행",
      va: a.mainBank || "-",
      vb: b.mainBank || "-",
    });
  }
  if (a.disclosureCount > 0 || b.disclosureCount > 0) {
    governanceRows.push({
      key: "DART 전자공시",
      va: a.disclosureCount > 0 ? `${a.disclosureCount.toLocaleString("ko-KR")}건` : "-",
      vb: b.disclosureCount > 0 ? `${b.disclosureCount.toLocaleString("ko-KR")}건` : "-",
    });
  }
  if (a.publicContractCount > 0 || b.publicContractCount > 0) {
    governanceRows.push({
      key: "조달청 공공계약 실적",
      va:
        a.publicContractCount > 0
          ? `${a.publicContractCount.toLocaleString("ko-KR")}건`
          : "-",
      vb:
        b.publicContractCount > 0
          ? `${b.publicContractCount.toLocaleString("ko-KR")}건`
          : "-",
    });
  }
  if (a.bidCount > 0 || b.bidCount > 0) {
    governanceRows.push({
      key: "나라장터 공공입찰",
      va: a.bidCount > 0 ? `${a.bidCount.toLocaleString("ko-KR")}건` : "-",
      vb: b.bidCount > 0 ? `${b.bidCount.toLocaleString("ko-KR")}건` : "-",
    });
  }
  if (a.patentCount > 0 || b.patentCount > 0) {
    governanceRows.push({
      key: "특허 보유·출원",
      va: a.patentCount > 0 ? `${a.patentCount.toLocaleString("ko-KR")}건` : "-",
      vb: b.patentCount > 0 ? `${b.patentCount.toLocaleString("ko-KR")}건` : "-",
    });
  }

  const rawFaqs = buildCompareFaqs(a, b);
  const publishedFaqs = rawFaqs.length >= 2 ? rawFaqs : [];
  const faqNode = buildFaqPageNode(canonicalUrl, publishedFaqs);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: `${a.name} vs ${b.name} 연봉·임직원·매출 1:1 비교 리포트`,
        description: `${a.name}${pickJosa(a.name, "과와")} ${b.name}의 공공데이터 기반 연봉·고용·재무 비교 분석`,
        isPartOf: { "@id": WEBSITE_ID },
        publisher: { "@id": ORG_ID },
        inLanguage: "ko-KR",
        about: [
          { "@type": "Organization", name: a.name, url: `${SITE_URL}/biz/${a.bNo}` },
          { "@type": "Organization", name: b.name, url: `${SITE_URL}/biz/${b.bNo}` },
        ],
      },
      ...(faqNode ? [faqNode] : []),
      buildBreadcrumbNode(
        [
          { name: "홈", path: "/" },
          { name: "기업 1:1 스펙 비교기", path: "/compare" },
          { name: `${a.name} vs ${b.name}`, path: canonicalPath },
        ],
        canonicalPath
      ),
    ],
  };

  return (
    <div className="animate-fade-in" style={{ padding: "32px 0 84px 0" }}>
      <JsonLd data={jsonLd} />
      <div className="container" style={{ maxWidth: "1360px" }}>
        {/* 브레드크럼 */}
        <nav
          aria-label="이동 경로"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "6px",
            fontSize: "0.82rem",
            color: "var(--color-text-desc)",
            marginBottom: "16px",
          }}
        >
          <Link href="/" prefetch={false} style={{ color: "var(--color-text-sub)", textDecoration: "none" }}>
            홈
          </Link>
          <span>›</span>
          <Link
            href="/compare"
            prefetch={false}
            style={{ color: "var(--color-primary)", fontWeight: 700, textDecoration: "none" }}
          >
            기업 1:1 스펙 비교기
          </Link>
          <span>›</span>
          <strong style={{ color: "var(--color-text-main)" }}>
            {a.name} vs {b.name}
          </strong>
        </nav>

        {/* 상단 타이틀 + 공유/요약 복사 툴바 */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: "12px",
            marginBottom: "20px",
          }}
        >
          <div style={{ minWidth: 0, flex: "1 1 320px" }}>
            <h1
              style={{
                fontSize: "1.9rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                letterSpacing: "-0.025em",
                margin: "0 0 8px 0",
                wordBreak: "keep-all",
              }}
            >
              ⚖️ {a.name} <span style={{ color: "var(--color-text-desc)", fontWeight: 700 }}>vs</span> {b.name}
            </h1>
            <p style={{ fontSize: "0.92rem", color: "var(--color-text-sub)", margin: 0 }}>
              국세청 · 금융위 · 국민연금 · 금융감독원 DART 공식 실데이터로 분석한 두 기업의 연봉·고용·재무 1:1 맞대결 리포트입니다.
            </p>
          </div>

          <CompareShareButton
            canonicalPath={canonicalPath}
            nameA={a.name}
            nameB={b.name}
            fscSalaryA={a.fscAvgSalaryLabel}
            fscSalaryB={b.fscAvgSalaryLabel}
            npsSalaryA={a.estimatedSalaryLabel}
            npsSalaryB={b.estimatedSalaryLabel}
            tenureA={a.fscAvgTenureLabel}
            tenureB={b.fscAvgTenureLabel}
            employeesA={a.employees}
            employeesB={b.employees}
            revenueA={
              a.latestFinance
                ? `${formatEokToKorean(a.latestFinance.revenueEok)} (${a.latestFinance.year})`
                : null
            }
            revenueB={
              b.latestFinance
                ? `${formatEokToKorean(b.latestFinance.revenueEok)} (${b.latestFinance.year})`
                : null
            }
          />
        </div>

        {/* 기업 변경 & 공유 링크 바 */}
        <CompareSelectorClient
          initialA={{ bNo: a.bNo, name: a.name, sector: a.sector }}
          initialB={{ bNo: b.bNo, name: b.name, sector: b.sector }}
        />

        {/* 부문별 우위 하이라이트 */}
        {highlights.length > 0 && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "12px",
              marginTop: "18px",
            }}
          >
            {highlights.map((hl) => (
              <div
                key={hl.metric}
                className="card"
                style={{
                  flex: "1 1 260px",
                  minWidth: "min(100%, 240px)",
                  padding: "16px 18px",
                  border: "1px solid var(--color-border)",
                }}
              >
                <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
                  {hl.metric}
                </div>
                <div
                  style={{
                    fontSize: "0.9rem",
                    fontWeight: 850,
                    marginTop: "5px",
                    color:
                      hl.winner === "A"
                        ? "var(--color-info-text)"
                        : hl.winner === "B"
                          ? "var(--color-success-text)"
                          : "var(--color-text-main)",
                    wordBreak: "keep-all",
                  }}
                >
                  {hl.summaryText}
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ marginTop: "22px" }}>
          <AdBanner />
        </div>

        {/* 양사 헤더 배너 + 상세 이동 버튼 */}
        <div
          className="card"
          style={{
            marginTop: "22px",
            padding: "24px",
            border: "1px solid var(--color-border)",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr auto 1fr",
              alignItems: "center",
              gap: "12px",
              paddingBottom: "18px",
              borderBottom: "2px solid var(--color-border)",
            }}
          >
            <div>
              <div style={{ fontSize: "0.74rem", fontWeight: 800, color: "var(--color-info-text)" }}>🅰️ 기업 A</div>
              <Link
                href={`/biz/${a.bNo}`}
                prefetch={false}
                style={{
                  fontSize: "1.18rem",
                  fontWeight: 900,
                  color: "var(--color-text-main)",
                  textDecoration: "none",
                }}
              >
                {a.name} ↗
              </Link>
              <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", marginTop: "3px" }}>
                {a.marketBoard || a.listingStatus}
                {a.stockCode ? ` (${a.stockCode})` : ""} · {a.shortRegion}
              </div>
            </div>

            <div
              style={{
                fontWeight: 900,
                fontSize: "0.85rem",
                color: "var(--color-text-desc)",
                padding: "6px 10px",
                borderRadius: "10px",
                backgroundColor: "var(--bg-color-main)",
              }}
            >
              VS
            </div>

            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: "0.74rem", fontWeight: 800, color: "var(--color-success-text)" }}>🅱️ 기업 B</div>
              <Link
                href={`/biz/${b.bNo}`}
                prefetch={false}
                style={{
                  fontSize: "1.18rem",
                  fontWeight: 900,
                  color: "var(--color-text-main)",
                  textDecoration: "none",
                }}
              >
                {b.name} ↗
              </Link>
              <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", marginTop: "3px" }}>
                {b.marketBoard || b.listingStatus}
                {b.stockCode ? ` (${b.stockCode})` : ""} · {b.shortRegion}
              </div>
            </div>
          </div>

          {/* 1. 보상 및 고용 비교 */}
          <h2
            style={{
              fontSize: "1.05rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              margin: "22px 0 6px 0",
            }}
          >
            💳 1. 평균연봉 · 근속연수 &amp; 국민연금 고용 흐름 비교
          </h2>

          {hasFscSalary && (
            <DualBarRow
              label="금융위 공시 1인 평균급여"
              valAText={a.fscAvgSalaryLabel || "미공시"}
              valBText={b.fscAvgSalaryLabel || "미공시"}
              numA={a.fscAvgSalaryManwon}
              numB={b.fscAvgSalaryManwon}
              higherIsBetter={true}
            />
          )}
          {hasFscTenure && (
            <DualBarRow
              label="평균 근속연수"
              valAText={a.fscAvgTenureLabel || "미공시"}
              valBText={b.fscAvgTenureLabel || "미공시"}
              numA={a.fscAvgTenureYears}
              numB={b.fscAvgTenureYears}
              higherIsBetter={true}
            />
          )}
          <DualBarRow
            label="추정 평균연봉 (국민연금 상한 월 659만 · 최대 약 7,908만원)"
            valAText={a.estimatedSalaryLabel || "미제공"}
            valBText={b.estimatedSalaryLabel || "미제공"}
            numA={a.estimatedSalaryManwon}
            numB={b.estimatedSalaryManwon}
            higherIsBetter={true}
          />
          <DualBarRow
            label="상시 임직원 수"
            valAText={a.employees > 0 ? `${a.employees.toLocaleString("ko-KR")}명` : "미연동"}
            valBText={b.employees > 0 ? `${b.employees.toLocaleString("ko-KR")}명` : "미연동"}
            numA={a.employees > 0 ? a.employees : null}
            numB={b.employees > 0 ? b.employees : null}
            higherIsBetter={true}
          />
          <DualBarRow
            label="당월 신규 입사자"
            valAText={
              a.employees > 0
                ? `+${a.newHires.toLocaleString("ko-KR")}명 (${a.joinRatePct ?? 0}%)`
                : "-"
            }
            valBText={
              b.employees > 0
                ? `+${b.newHires.toLocaleString("ko-KR")}명 (${b.joinRatePct ?? 0}%)`
                : "-"
            }
            numA={a.employees > 0 ? a.newHires : null}
            numB={b.employees > 0 ? b.newHires : null}
            higherIsBetter={true}
          />
          <DualBarRow
            label="당월 퇴사율 (낮을수록 안정)"
            valAText={
              a.employees > 0 && a.exitRatePct !== null
                ? `${a.exitRatePct}% (-${a.losses.toLocaleString("ko-KR")}명)`
                : "-"
            }
            valBText={
              b.employees > 0 && b.exitRatePct !== null
                ? `${b.exitRatePct}% (-${b.losses.toLocaleString("ko-KR")}명)`
                : "-"
            }
            numA={a.employees > 0 ? a.exitRatePct : null}
            numB={b.employees > 0 ? b.exitRatePct : null}
            higherIsBetter={false}
          />

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
              marginTop: "14px",
              padding: "12px 16px",
              borderRadius: "12px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
            }}
          >
            <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
              💡 두 회사 연봉 기준 세후 월급과 퇴직금 차이가 궁금하다면?
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              <a
                href="https://www.maumcalc.com/calculators/net-salary"
                target="_blank"
                rel="noopener"
                style={{
                  padding: "6px 12px",
                  borderRadius: "8px",
                  backgroundColor: "var(--color-primary-light)",
                  color: "var(--color-primary)",
                  fontSize: "0.78rem",
                  fontWeight: 800,
                  textDecoration: "none",
                }}
              >
                🧮 연봉 실수령액 계산기 (마음계산기) ↗
              </a>
              <a
                href="https://www.maumcalc.com/calculators/severance-pay"
                target="_blank"
                rel="noopener"
                style={{
                  padding: "6px 12px",
                  borderRadius: "8px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-card)",
                  color: "var(--color-text-sub)",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                💰 퇴직금 계산기 ↗
              </a>
            </div>
          </div>

          {/* 2. 결산 재무 및 KRX 시장가치 비교 */}
          <h2
            style={{
              fontSize: "1.05rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              margin: "28px 0 6px 0",
            }}
          >
            📈 2. {hasKrxValuation ? "KRX 시가총액 · 결산 실적 & 재무 건전성 비교" : "결산 실적 & 재무 건전성 비교"}
          </h2>

          {hasKrxMarketCap && (
            <DualBarRow
              label="시가총액 (KRX)"
              valAText={
                a.marketCapEok !== null && a.marketCapEok > 0
                  ? formatEokToKorean(a.marketCapEok)
                  : "비상장/미제공"
              }
              valBText={
                b.marketCapEok !== null && b.marketCapEok > 0
                  ? formatEokToKorean(b.marketCapEok)
                  : "비상장/미제공"
              }
              numA={a.marketCapEok !== null && a.marketCapEok > 0 ? a.marketCapEok : null}
              numB={b.marketCapEok !== null && b.marketCapEok > 0 ? b.marketCapEok : null}
              higherIsBetter={true}
            />
          )}

          {(hasKrxStockPrice || hasKrxPer || hasKrxPbr) && (
            <div
              style={{
                marginTop: "12px",
                marginBottom: "8px",
                padding: "14px 16px",
                borderRadius: "12px",
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "6px",
                  marginBottom: "8px",
                }}
              >
                <span style={{ fontSize: "0.8rem", fontWeight: 800, color: "var(--color-text-sub)" }}>
                  📊 KRX 주가 · 밸류에이션 지표
                </span>
                <span
                  style={{
                    fontSize: "0.73rem",
                    fontWeight: 600,
                    color: "var(--color-text-desc)",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {krxRefDateDot ? `${krxRefDateDot} 장마감 · ` : ""}금융위 주식시세정보 기준
                </span>
              </div>

              <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
                <tbody>
                  {hasKrxStockPrice && (
                    <tr style={{ borderTop: "1px solid var(--color-border)" }}>
                      <td style={{ padding: "9px 4px", width: "36%", textAlign: "left" }}>
                        {renderKrxPriceCell(a.stockPrice, a.stockPriceChangeRate, "left")}
                      </td>
                      <td
                        style={{
                          padding: "9px 4px",
                          width: "28%",
                          textAlign: "center",
                          fontWeight: 800,
                          color: "var(--color-text-desc)",
                          fontSize: "0.75rem",
                          wordBreak: "keep-all",
                          whiteSpace: "nowrap",
                        }}
                      >
                        기준 종가
                      </td>
                      <td style={{ padding: "9px 4px", width: "36%", textAlign: "right" }}>
                        {renderKrxPriceCell(b.stockPrice, b.stockPriceChangeRate, "right")}
                      </td>
                    </tr>
                  )}
                  {hasKrxPer && (
                    <tr style={{ borderTop: "1px solid var(--color-border)" }}>
                      <td
                        style={{
                          padding: "9px 4px",
                          width: "36%",
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                          color: a.per !== null ? "var(--color-text-main)" : "var(--color-text-desc)",
                        }}
                      >
                        {a.per !== null ? `${a.per.toFixed(1)}배` : "-"}
                      </td>
                      <td
                        style={{
                          padding: "9px 4px",
                          width: "28%",
                          textAlign: "center",
                          fontWeight: 800,
                          color: "var(--color-text-desc)",
                          fontSize: "0.75rem",
                          wordBreak: "keep-all",
                          whiteSpace: "nowrap",
                        }}
                      >
                        PER
                      </td>
                      <td
                        style={{
                          padding: "9px 4px",
                          width: "36%",
                          textAlign: "right",
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                          color: b.per !== null ? "var(--color-text-main)" : "var(--color-text-desc)",
                        }}
                      >
                        {b.per !== null ? `${b.per.toFixed(1)}배` : "-"}
                      </td>
                    </tr>
                  )}
                  {hasKrxPbr && (
                    <tr style={{ borderTop: "1px solid var(--color-border)" }}>
                      <td
                        style={{
                          padding: "9px 4px",
                          width: "36%",
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                          color: a.pbr !== null ? "var(--color-text-main)" : "var(--color-text-desc)",
                        }}
                      >
                        {a.pbr !== null ? `${a.pbr.toFixed(2)}배` : "-"}
                      </td>
                      <td
                        style={{
                          padding: "9px 4px",
                          width: "28%",
                          textAlign: "center",
                          fontWeight: 800,
                          color: "var(--color-text-desc)",
                          fontSize: "0.75rem",
                          wordBreak: "keep-all",
                          whiteSpace: "nowrap",
                        }}
                      >
                        PBR
                      </td>
                      <td
                        style={{
                          padding: "9px 4px",
                          width: "36%",
                          textAlign: "right",
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                          color: b.pbr !== null ? "var(--color-text-main)" : "var(--color-text-desc)",
                        }}
                      >
                        {b.pbr !== null ? `${b.pbr.toFixed(2)}배` : "-"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              </div>
            </div>
          )}

          <DualBarRow
            label="최근 결산 매출액"
            valAText={
              a.latestFinance
                ? `${formatEokToKorean(a.latestFinance.revenueEok)} (${a.latestFinance.year})`
                : "미공시"
            }
            valBText={
              b.latestFinance
                ? `${formatEokToKorean(b.latestFinance.revenueEok)} (${b.latestFinance.year})`
                : "미공시"
            }
            numA={a.latestFinance ? a.latestFinance.revenueEok : null}
            numB={b.latestFinance ? b.latestFinance.revenueEok : null}
            higherIsBetter={true}
          />
          <DualBarRow
            label="최근 영업이익"
            valAText={
              a.latestFinance ? formatEokToKorean(a.latestFinance.operatingIncomeEok) : "미공시"
            }
            valBText={
              b.latestFinance ? formatEokToKorean(b.latestFinance.operatingIncomeEok) : "미공시"
            }
            numA={a.latestFinance ? a.latestFinance.operatingIncomeEok : null}
            numB={b.latestFinance ? b.latestFinance.operatingIncomeEok : null}
            higherIsBetter={true}
          />
          <DualBarRow
            label="영업이익률"
            valAText={
              a.latestFinance?.operatingMarginPct !== null &&
              a.latestFinance?.operatingMarginPct !== undefined
                ? `${a.latestFinance.operatingMarginPct}%`
                : "-"
            }
            valBText={
              b.latestFinance?.operatingMarginPct !== null &&
              b.latestFinance?.operatingMarginPct !== undefined
                ? `${b.latestFinance.operatingMarginPct}%`
                : "-"
            }
            numA={a.latestFinance?.operatingMarginPct ?? null}
            numB={b.latestFinance?.operatingMarginPct ?? null}
            higherIsBetter={true}
          />
          <DualBarRow
            label="부채비율 (낮을수록 건전)"
            valAText={
              a.latestFinance?.debtRatioPct !== null &&
              a.latestFinance?.debtRatioPct !== undefined
                ? `${a.latestFinance.debtRatioPct}%`
                : "-"
            }
            valBText={
              b.latestFinance?.debtRatioPct !== null &&
              b.latestFinance?.debtRatioPct !== undefined
                ? `${b.latestFinance.debtRatioPct}%`
                : "-"
            }
            numA={a.latestFinance?.debtRatioPct ?? null}
            numB={b.latestFinance?.debtRatioPct ?? null}
            higherIsBetter={false}
          />

          {/* 3. 기업 기본정보 비교 */}
          <h2
            style={{
              fontSize: "1.05rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              margin: "28px 0 6px 0",
            }}
          >
            🏢 3. 기업 기본 정보 비교
          </h2>

          <div style={{ overflowX: "auto", marginTop: "10px" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <tbody>
                {[
                  { k: "사업자등록번호", va: formatBizNo(a.bNo), vb: formatBizNo(b.bNo) },
                  { k: "납세상태", va: a.bStt, vb: b.bStt },
                  { k: "대표자", va: a.representative, vb: b.representative },
                  {
                    k: "설립연도",
                    va: a.foundedYear ? `${a.foundedYear}년` : "-",
                    vb: b.foundedYear ? `${b.foundedYear}년` : "-",
                  },
                  { k: "주력 업종", va: a.sector, vb: b.sector },
                  { k: "본사 소재지", va: a.shortRegion, vb: b.shortRegion },
                ].map((row) => (
                  <tr key={row.k} style={{ borderBottom: "1px solid var(--color-border)" }}>
                    <td style={{ padding: "11px 8px", width: "38%", fontWeight: 600, color: "var(--color-text-main)" }}>
                      {row.va}
                    </td>
                    <td
                      style={{
                        padding: "11px 8px",
                        width: "24%",
                        textAlign: "center",
                        fontWeight: 800,
                        color: "var(--color-text-desc)",
                        fontSize: "0.78rem",
                      }}
                    >
                      {row.k}
                    </td>
                    <td
                      style={{
                        padding: "11px 8px",
                        width: "38%",
                        textAlign: "right",
                        fontWeight: 600,
                        color: "var(--color-text-main)",
                      }}
                    >
                      {row.vb}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 각 기업 상세 리포트 직행 버튼 */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "12px",
              marginTop: "22px",
            }}
          >
            <Link
              href={`/biz/${a.bNo}`}
              prefetch={false}
              className="btn-secondary"
              style={{
                padding: "13px 16px",
                borderRadius: "12px",
                textAlign: "center",
                fontWeight: 800,
                fontSize: "0.9rem",
                textDecoration: "none",
              }}
            >
              🏢 {a.name} 전체 리포트 열기 ➔
            </Link>
            <Link
              href={`/biz/${b.bNo}`}
              prefetch={false}
              className="btn-secondary"
              style={{
                padding: "13px 16px",
                borderRadius: "12px",
                textAlign: "center",
                fontWeight: 800,
                fontSize: "0.9rem",
                textDecoration: "none",
              }}
            >
              🏢 {b.name} 전체 리포트 열기 ➔
            </Link>
          </div>
        </div>

        {/* 2026년 4대보험 기준 예상 세후 월 실수령액 비교 & PNG 스펙 비교 카드 저장 */}
        <CompareShareCardClient
          companyA={{
            name: a.name,
            bNo: a.bNo,
            marketBoard: a.marketBoard,
            employees: a.employees,
            estimatedSalaryManwon: a.estimatedSalaryManwon,
            estimatedSalaryLabel: a.estimatedSalaryLabel,
            disclosedSalaryManwon: a.fscAvgSalaryManwon,
            disclosedSalaryLabel: a.fscAvgSalaryLabel,
            revenueLabel: a.latestFinance && a.latestFinance.revenueEok > 0 ? formatEokToKorean(a.latestFinance.revenueEok) : "-",
            opMarginLabel: a.latestFinance && a.latestFinance.operatingMarginPct !== null ? `${a.latestFinance.operatingMarginPct}%` : "-",
            patentLabel: a.patentCount > 0 ? `${a.patentCount.toLocaleString("ko-KR")}건` : "-",
          }}
          companyB={{
            name: b.name,
            bNo: b.bNo,
            marketBoard: b.marketBoard,
            employees: b.employees,
            estimatedSalaryManwon: b.estimatedSalaryManwon,
            estimatedSalaryLabel: b.estimatedSalaryLabel,
            disclosedSalaryManwon: b.fscAvgSalaryManwon,
            disclosedSalaryLabel: b.fscAvgSalaryLabel,
            revenueLabel: b.latestFinance && b.latestFinance.revenueEok > 0 ? formatEokToKorean(b.latestFinance.revenueEok) : "-",
            opMarginLabel: b.latestFinance && b.latestFinance.operatingMarginPct !== null ? `${b.latestFinance.operatingMarginPct}%` : "-",
            patentLabel: b.patentCount > 0 ? `${b.patentCount.toLocaleString("ko-KR")}건` : "-",
          }}
        />

        {/* 거버넌스 · 공공신뢰 시그널 비교 카드 (실데이터 보유 항목만 노출) */}
        {governanceRows.length > 0 && (
          <section
            aria-label="거버넌스 및 공공신뢰 시그널 비교"
            className="card"
            style={{
              marginTop: "24px",
              padding: "24px",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ marginBottom: "14px" }}>
              <h2
                style={{
                  fontSize: "1.05rem",
                  fontWeight: 850,
                  color: "var(--color-text-main)",
                  margin: "0 0 4px 0",
                }}
              >
                🏛️ 거버넌스 · 공공신뢰 시그널 비교
              </h2>
              <p style={{ fontSize: "0.82rem", color: "var(--color-text-desc)", margin: 0 }}>
                금융위원회 공시 감사 정보 · DART 전자공시 · 조달청 나라장터 · 특허청 실데이터 기준
              </p>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
                <thead>
                  <tr style={{ borderBottom: "2px solid var(--color-border)" }}>
                    <th
                      style={{
                        padding: "10px 8px",
                        width: "38%",
                        textAlign: "left",
                        fontWeight: 800,
                        color: "var(--color-info-text)",
                        fontSize: "0.82rem",
                      }}
                    >
                      {a.name}
                    </th>
                    <th
                      style={{
                        padding: "10px 8px",
                        width: "24%",
                        textAlign: "center",
                        fontWeight: 800,
                        color: "var(--color-text-desc)",
                        fontSize: "0.78rem",
                      }}
                    >
                      신뢰 지표
                    </th>
                    <th
                      style={{
                        padding: "10px 8px",
                        width: "38%",
                        textAlign: "right",
                        fontWeight: 800,
                        color: "var(--color-success-text)",
                        fontSize: "0.82rem",
                      }}
                    >
                      {b.name}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {governanceRows.map((row) => (
                    <tr key={row.key} style={{ borderBottom: "1px solid var(--color-border)" }}>
                      <td
                        style={{
                          padding: "12px 8px",
                          fontWeight: 700,
                          color:
                            row.isAuditOpinion && row.va.includes("적정")
                              ? "var(--color-success-text)"
                              : row.va === "-"
                                ? "var(--color-text-desc)"
                                : "var(--color-text-main)",
                        }}
                      >
                        {row.va}
                      </td>
                      <td
                        style={{
                          padding: "12px 8px",
                          textAlign: "center",
                          fontWeight: 800,
                          color: "var(--color-text-desc)",
                          fontSize: "0.79rem",
                        }}
                      >
                        {row.key}
                      </td>
                      <td
                        style={{
                          padding: "12px 8px",
                          textAlign: "right",
                          fontWeight: 700,
                          color:
                            row.isAuditOpinion && row.vb.includes("적정")
                              ? "var(--color-success-text)"
                              : row.vb === "-"
                                ? "var(--color-text-desc)"
                                : "var(--color-text-main)",
                        }}
                      >
                        {row.vb}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 실데이터 기반 비교 FAQ 섹션 (FAQPage JSON-LD 1:1 일치) */}
        {publishedFaqs.length >= 2 && (
          <section
            aria-label={`${a.name} vs ${b.name} 비교 자주 묻는 질문`}
            className="card"
            style={{
              marginTop: "24px",
              padding: "24px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
            }}
          >
            <h2
              style={{
                fontSize: "1.05rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                margin: "0 0 14px 0",
              }}
            >
              ❓ {a.name} vs {b.name} 핵심 비교 FAQ
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {publishedFaqs.map((faq, idx) => (
                <details
                  key={faq.q}
                  open={idx < 2}
                  style={{
                    borderRadius: "12px",
                    border: "1px solid var(--color-border)",
                    backgroundColor: "var(--bg-color-main)",
                    padding: "14px 16px",
                  }}
                >
                  <summary
                    style={{
                      cursor: "pointer",
                      fontSize: "0.93rem",
                      fontWeight: 800,
                      color: "var(--color-text-main)",
                      lineHeight: 1.45,
                      listStylePosition: "outside",
                    }}
                  >
                    {faq.q}
                  </summary>
                  <p
                    style={{
                      margin: "10px 0 0 0",
                      fontSize: "0.87rem",
                      color: "var(--color-text-sub)",
                      lineHeight: 1.6,
                      wordBreak: "keep-all",
                    }}
                  >
                    {faq.a}
                  </p>
                </details>
              ))}
            </div>
          </section>
        )}

        {/* 다른 라이벌 매치 추천 */}
        <section
          aria-label="다른 인기 기업 빅매치"
          className="card"
          style={{
            marginTop: "24px",
            padding: "24px",
            border: "1px solid var(--color-border)",
          }}
        >
          <h2 style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-text-main)", margin: "0 0 12px 0" }}>
            🔥 함께 많이 본 업계 라이벌 비교 매치
          </h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {FEATURED_RIVALRIES.filter((r) => r.pairSlug !== canonicalSlug).map((rv) => (
              <Link
                key={rv.pairSlug}
                href={`/compare/${rv.pairSlug}`}
                prefetch={false}
                style={{
                  padding: "7px 13px",
                  borderRadius: "999px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  color: "var(--color-text-sub)",
                  fontSize: "0.81rem",
                  fontWeight: 600,
                  textDecoration: "none",
                }}
              >
                {rv.nameA} vs {rv.nameB}
              </Link>
            ))}
          </div>
        </section>

        {/* 무료 서식 바로가기 브릿지 */}
        <section
          aria-label="이직 및 입사 필수 무료 서식 바로가기"
          className="card"
          style={{
            marginTop: "20px",
            padding: "22px 24px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "8px",
              marginBottom: "12px",
            }}
          >
            <h2
              style={{
                fontSize: "1rem",
                fontWeight: 800,
                color: "var(--color-text-main)",
                margin: 0,
              }}
            >
              📝 이직 · 연봉협상 · 입사 필수 무료 서식 바로가기
            </h2>
            <Link
              href="/form"
              prefetch={false}
              style={{
                fontSize: "0.82rem",
                fontWeight: 700,
                color: "var(--color-primary)",
                textDecoration: "none",
              }}
            >
              전체 무료 서식 센터 ➔
            </Link>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            <Link
              href="/form/resume"
              prefetch={false}
              style={{
                padding: "8px 14px",
                borderRadius: "10px",
                border: "1px solid rgba(49, 130, 246, 0.35)",
                backgroundColor: "var(--color-primary-light)",
                color: "var(--color-primary)",
                fontSize: "0.83rem",
                fontWeight: 800,
                textDecoration: "none",
              }}
            >
              📝 표준 이력서 무료 작성
            </Link>
            <Link
              href="/form/contract"
              prefetch={false}
              style={{
                padding: "8px 14px",
                borderRadius: "10px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                color: "var(--color-text-main)",
                fontSize: "0.83rem",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              📄 표준근로계약서 무료 작성
            </Link>
            <Link
              href="/form/generic_gov_salary_contract"
              prefetch={false}
              style={{
                padding: "8px 14px",
                borderRadius: "10px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                color: "var(--color-text-main)",
                fontSize: "0.83rem",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              💼 연봉계약서 무료 작성
            </Link>
            <Link
              href="/form/resignation"
              prefetch={false}
              style={{
                padding: "8px 14px",
                borderRadius: "10px",
                border: "1px solid var(--color-border)",
                backgroundColor: "var(--bg-color-main)",
                color: "var(--color-text-main)",
                fontSize: "0.83rem",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              ✉️ 사직서 양식 바로 작성
            </Link>
          </div>
        </section>

        <StatsRelatedNav currentPath="/compare" />
      </div>
    </div>
  );
}
