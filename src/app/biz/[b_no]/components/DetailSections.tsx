import React, { cache } from "react";
import Link from "next/link";
import { getRecentBidsByCompany, type BidNotice } from "@/lib/procurementApi";
import { getPatentsByCompany, type PatentInfo } from "@/lib/patentApi";
import { getRecentDisclosures, getRecentKeyDisclosures } from "@/lib/dartApi";
import { getRecommendedBusinesses, query } from "@/lib/db";
import { formatMoney, formatEventDate } from "../utils/helpers";
import EditRequestTrigger from "@/components/EditRequestTrigger";
import AdBanner from "@/components/AdBanner";
import B2BDueDiligenceCard, { type B2BDueDiligenceCardProps } from "./B2BDueDiligenceCard";
import { BusinessData } from "../utils/dataLoader";

export const getCachedBidsByCompany = cache((companyNm: string, bNo: string) =>
  getRecentBidsByCompany(companyNm, bNo)
);

export const getCachedPatentsByCompany = cache((companyNm: string, pNm: string, bNo?: string) =>
  getPatentsByCompany(companyNm, pNm, bNo)
);

export const getCachedPublicContracts = cache(
  async (bNo: string): Promise<PublicContractRecord[]> => {
    try {
      const clean = String(bNo || "").replace(/[^0-9]/g, "");
      if (clean.length !== 10) return [];
      const res = await query(
        `SELECT
           unty_cntrct_no, bsns_div_nm, cntrct_nm, cntrct_cncls_date,
           tot_cntrct_amt, thtm_cntrct_amt, cntrct_instt_nm, dminstt_nm,
           cntrct_prd, cntrct_mthd_nm, detail_url
         FROM public.business_contracts
         WHERE b_no = $1
         ORDER BY cntrct_cncls_date DESC NULLS LAST, tot_cntrct_amt DESC NULLS LAST
         LIMIT 15`,
        [clean]
      );
      return res.rows.map((r: any) => ({
        untyCntrctNo: String(r.unty_cntrct_no || ""),
        bsnsDivNm: r.bsns_div_nm ? String(r.bsns_div_nm).trim() : null,
        cntrctNm: String(r.cntrct_nm || "").trim() || "-",
        cntrctCnclsDate: r.cntrct_cncls_date ? String(r.cntrct_cncls_date).trim() : null,
        totCntrctAmt:
          r.tot_cntrct_amt != null && Number.isFinite(Number(r.tot_cntrct_amt))
            ? Number(r.tot_cntrct_amt)
            : null,
        thtmCntrctAmt:
          r.thtm_cntrct_amt != null && Number.isFinite(Number(r.thtm_cntrct_amt))
            ? Number(r.thtm_cntrct_amt)
            : null,
        cntrctInsttNm: r.cntrct_instt_nm ? String(r.cntrct_instt_nm).trim() : null,
        dminsttNm: r.dminstt_nm ? String(r.dminstt_nm).trim() : null,
        cntrctPrd: r.cntrct_prd ? String(r.cntrct_prd).trim() : null,
        cntrctMthdNm: r.cntrct_mthd_nm ? String(r.cntrct_mthd_nm).trim() : null,
        detailUrl: r.detail_url ? String(r.detail_url).trim() : null,
      }));
    } catch (err) {
      console.warn("[getCachedPublicContracts] Query skipped:", err);
      return [];
    }
  }
);

// 1. 추천 비즈니스 연동용 비동기 컴포넌트
export async function RecommendedSection({
  cleanBNo,
  bAdr,
  bSector,
  isSme
}: {
  cleanBNo: string;
  bAdr: string;
  bSector: string;
  isSme: string;
}) {
  const recommended = await getRecommendedBusinesses(cleanBNo, bAdr, bSector, isSme);
  const relatedList = recommended.map(r => ({
    name: r.b_nm,
    no: r.b_no
  }));

  if (relatedList.length === 0) return null;

  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
      gap: "12px"
    }}>
      {relatedList.map((item) => (
        <Link
          key={item.no}
          href={`/biz/${item.no}`}
          prefetch={false}
          className="related-card"
        >
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", fontWeight: 700, marginBottom: "6px" }}>
            {item.no.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3")}
          </div>
          <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text-main)" }}>
            {item.name}
          </div>
        </Link>
      ))}
    </div>
  );
}

// 2. 조달청 나라장터 입찰공고 컴포넌트
export async function BidsSection({
  companyNm,
  bNo,
  prefetchedBids,
  hideWhenEmpty = false,
}: {
  companyNm: string;
  bNo: string;
  prefetchedBids?: BidNotice[];
  hideWhenEmpty?: boolean;
}) {
  const bids = prefetchedBids ?? (await getCachedBidsByCompany(companyNm, bNo));

  if (bids.length === 0) {
    if (hideWhenEmpty) return null;
    return (
      <div
        style={{
          padding: "14px 18px",
          borderRadius: "12px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-main)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "8px",
          fontSize: "0.84rem",
          color: "var(--color-text-desc)",
        }}
      >
        <span style={{ fontWeight: 700, color: "var(--color-text-sub)" }}>
          🏛️ 조달청 나라장터 입찰공고
        </span>
        <span>최근 매칭된 공공 입찰·낙찰 공고 내역이 없습니다.</span>
      </div>
    );
  }

  const totalAmount = bids.reduce((acc, curr) => acc + (curr.presmptPrce || 0), 0);

  let b2gGrade = "E";
  let b2gGradeDesc = "B2G 실적 없음";
  let gradeColor = "var(--color-text-sub)";
  let gradeBg = "var(--bg-color-card)";
  let gradeBorder = "var(--color-border)";

  if (totalAmount >= 1000000000) {
    b2gGrade = "S";
    b2gGradeDesc = "B2G 선도 명가";
    gradeColor = "var(--color-danger-text)";
    gradeBg = "var(--color-danger-bg)";
    gradeBorder = "var(--color-danger-border)";
  } else if (totalAmount >= 500000000) {
    b2gGrade = "A";
    b2gGradeDesc = "B2G 우수 파트너";
    gradeColor = "var(--color-info-text)";
    gradeBg = "var(--color-info-bg)";
    gradeBorder = "var(--color-info-border)";
  } else if (totalAmount >= 200000000) {
    b2gGrade = "B";
    b2gGradeDesc = "B2G 유망 파트너";
    gradeColor = "var(--color-success-text)";
    gradeBg = "var(--color-success-bg)";
    gradeBorder = "var(--color-success-border)";
  } else if (totalAmount > 0) {
    b2gGrade = "C";
    b2gGradeDesc = "B2G 도약 파트너";
    gradeColor = "var(--color-warning-text)";
    gradeBg = "var(--color-warning-bg)";
    gradeBorder = "var(--color-warning-border)";
  }

  const contractTypes = bids.map(b => b.cntrctCnclMthdNm || "");
  const safeContracts = contractTypes.filter(t => t.includes("수의") || t.includes("제한") || t.includes("적격")).length;
  const safeContractRatio = bids.length > 0 ? (safeContracts / bids.length) : 0;
  
  const cashFlowScore = bids.length > 0 ? Math.min(100, Math.round(60 + (safeContractRatio * 30) + (bids.length * 2.5))) : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: "16px",
        backgroundColor: "var(--bg-color-main)",
        border: "1px solid var(--color-border)",
        borderRadius: "16px",
        padding: "24px",
        boxShadow: "var(--shadow-sm)"
      }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "12px 14px" }}>
          <span style={{ fontSize: "0.82rem", color: "var(--color-text-sub)", fontWeight: 700 }}>B2G 정부 입찰 역량 등급</span>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginTop: "4px" }}>
            <span style={{
              fontSize: "2.4rem",
              fontWeight: 900,
              color: gradeColor,
              backgroundColor: gradeBg,
              width: "60px",
              height: "60px",
              borderRadius: "14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: `1px solid ${gradeBorder}`,
              boxShadow: "var(--shadow-sm)"
            }}>
              {b2gGrade}
            </span>
            <div>
              <div style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--color-text-main)" }}>{b2gGradeDesc}</div>
              <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", marginTop: "2px" }}>최근 나라장터 수주 실적 기반</div>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "12px 14px" }}>
          <span style={{ fontSize: "0.82rem", color: "var(--color-text-sub)", fontWeight: 700 }}>누적 공공 수주 사업 규모</span>
          <div style={{ marginTop: "12px" }}>
            <span style={{ fontSize: "1.7rem", fontWeight: 800, color: "var(--color-primary)" }}>
              {totalAmount >= 100000000 
                ? `${(totalAmount / 100000000).toFixed(1)}억` 
                : `${(totalAmount / 10000).toLocaleString()}만`}
            </span>
            <span style={{ fontSize: "0.9rem", color: "var(--color-text-desc)", fontWeight: 600, marginLeft: "4px" }}>원</span>
            <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", marginTop: "8px" }}>
              총 {bids.length}개 사업 참여 매칭
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "12px 14px" }}>
          <span style={{ fontSize: "0.82rem", color: "var(--color-text-sub)", fontWeight: 700 }}>안정적 현금 흐름 지수</span>
          <div style={{ marginTop: "8px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "6px" }}>
              <span style={{ fontSize: "1.7rem", fontWeight: 800, color: bids.length > 0 ? (cashFlowScore >= 80 ? "var(--color-success-text)" : "var(--color-warning-text)") : "var(--color-text-desc)" }}>
                {bids.length > 0 ? cashFlowScore : "-"}
              </span>
              <span style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 700 }}>/ 100 점</span>
            </div>
            <div style={{ width: "100%", height: "6px", backgroundColor: "var(--color-border)", borderRadius: "3px", overflow: "hidden" }}>
              <div style={{
                width: `${bids.length > 0 ? cashFlowScore : 0}%`,
                height: "100%",
                backgroundColor: bids.length > 0 ? (cashFlowScore >= 80 ? "#10b981" : "#f59e0b") : "var(--color-text-desc)",
                borderRadius: "3px",
                boxShadow: bids.length > 0 ? `0 0 8px ${cashFlowScore >= 80 ? "#10b981" : "#f59e0b"}99` : "none"
              }} />
            </div>
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-desc)", marginTop: "8px" }}>
              대금 조기 회수 및 안정적 매출 기여
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {bids.length > 0 ? (
          bids.map((bid, index) => (
            <div 
              key={`${bid.bidNtceNo}-${bid.bidNtceOrd || index}`} 
              style={{
                padding: "20px",
                border: "1px solid var(--color-border)",
                borderRadius: "14px",
                backgroundColor: "var(--bg-color-card)",
                display: "flex",
                flexDirection: "column",
                gap: "10px"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
                <div>
                  <span style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", fontWeight: 700, display: "inline-block", marginBottom: "4px" }}>
                    공고번호: {bid.bidNtceNo}-{bid.bidNtceOrd} | {bid.cntrctCnclMthdNm}
                  </span>
                  <h3 style={{ fontSize: "1.02rem", fontWeight: 800, color: "var(--color-text-main)", margin: "4px 0 0 0" }}>
                    {bid.bidNtceNm}
                  </h3>
                </div>
                <a 
                  href={bid.detailUrl} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  style={{
                    fontSize: "0.78rem",
                    color: "var(--color-primary)",
                    fontWeight: 700,
                    textDecoration: "underline",
                    whiteSpace: "nowrap"
                  }}
                >
                  공고 원본 보기 ➔
                </a>
              </div>
              
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: "6px 12px",
                padding: "10px 14px",
                backgroundColor: "var(--bg-color-main)",
                borderRadius: "10px",
                fontSize: "0.85rem"
              }}>
                <div style={{ color: "var(--color-text-desc)" }}>
                  수요기관: <strong style={{ color: "var(--color-text-sub)" }}>{bid.dminsttNm}</strong>
                </div>
                <div style={{ color: "var(--color-text-desc)" }}>
                  공고 등록일: <strong style={{ color: "var(--color-text-sub)" }}>{bid.bidNtceDt}</strong>
                </div>
                <div style={{ color: "var(--color-text-desc)", gridColumn: "1 / -1" }}>
                  추정사업금액: <strong style={{ color: "var(--color-primary)" }}>{bid.presmptPrce.toLocaleString()}원</strong>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div style={{
            padding: "24px",
            borderRadius: "14px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-main)",
            textAlign: "center",
            fontSize: "0.88rem",
            color: "var(--color-text-desc)"
          }}>
            최근 등록된 입찰/낙찰 공고 매칭 내역이 존재하지 않습니다.
          </div>
        )}
      </div>
    </div>
  );
}

// 3. 특허 및 지식재산권 컴포넌트
export async function PatentsSection({
  companyNm,
  pNm,
  bNo,
  prefetchedPatents,
  totalPatentCount,
  hideWhenEmpty = false,
}: {
  companyNm: string;
  pNm: string;
  bNo?: string;
  prefetchedPatents?: PatentInfo[];
  totalPatentCount?: number | null;
  hideWhenEmpty?: boolean;
}) {
  const patents = prefetchedPatents ?? (await getCachedPatentsByCompany(companyNm, pNm, bNo));
  const resolvedTotalPatents =
    totalPatentCount && totalPatentCount > patents.length ? totalPatentCount : null;

  if (patents.length === 0) {
    if (hideWhenEmpty) return null;
    return (
      <div
        style={{
          padding: "14px 18px",
          borderRadius: "12px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-main)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "8px",
          fontSize: "0.84rem",
          color: "var(--color-text-desc)",
        }}
      >
        <span style={{ fontWeight: 700, color: "var(--color-text-sub)" }}>
          💡 보유 특허 · 지식재산권(IP)
        </span>
        <span>현재 연동된 공식 출원·등록 특허 내역이 없습니다.</span>
      </div>
    );
  }

  const tagMap: Record<string, string[]> = {
    "#빅데이터": ["데이터", "DB", "분석", "데이터베이스", "통계"],
    "#인공지능": ["인공지능", "AI", "지능형", "머신러닝", "딥러닝", "기계학습", "뉴럴", "분류"],
    "#클라우드": ["클라우드", "분산", "서버", "가상화", "인프라", "마이그레이션"],
    "#정보보안": ["보안", "인증", "암호", "블록체인", "해시", "위변조"],
    "#자동화기술": ["자동", "제어", "로봇", "워크플로우", "트래킹", "추적"],
    "#알고리즘": ["알고리즘", "모델", "학습", "매핑", "필터링"],
    "#플랫폼서비스": ["플랫폼", "포털", "서비스", "통합", "네트워크"]
  };

  const extractedTagsSet = new Set<string>();
  patents.forEach(pat => {
    const title = pat.inventionTitle;
    Object.entries(tagMap).forEach(([tag, keywords]) => {
      if (keywords.some(kw => title.includes(kw))) {
        extractedTagsSet.add(tag);
      }
    });
  });

  if (extractedTagsSet.size === 0 && patents.length > 0) {
    extractedTagsSet.add("#독점기술");
    extractedTagsSet.add("#원천특허");
  }

  const tags = Array.from(extractedTagsSet).slice(0, 5);

  const registeredCount = patents.filter(p => p.patentStatus === "등록").length;
  const publishedCount = patents.filter(p => p.patentStatus === "공개").length;
  
  const rndScore = patents.length > 0 ? Math.min(100, (registeredCount * 25) + (publishedCount * 15)) : 0;

  let rndTier = "Tier 5";
  let rndTierTitle = "R&D 준비 단계";
  let tierColor = "var(--color-text-sub)";
  let tierBg = "var(--bg-color-card)";
  let tierBorder = "var(--color-border)";
  let tierBarColor = "#718096";

  if (patents.length === 0) {
    rndTier = "-";
    rndTierTitle = "평가 보류 (실적 없음)";
  } else if (rndScore >= 80) {
    rndTier = "Tier 1";
    rndTierTitle = "선도 혁신 기업";
    tierColor = "var(--color-accent-text)";
    tierBg = "var(--color-accent-bg)";
    tierBorder = "var(--color-accent-border)";
    tierBarColor = "#a855f7";
  } else if (rndScore >= 60) {
    rndTier = "Tier 2";
    rndTierTitle = "R&D 최우수 기업";
    tierColor = "var(--color-danger-text)";
    tierBg = "var(--color-danger-bg)";
    tierBorder = "var(--color-danger-border)";
    tierBarColor = "#ef4444";
  } else if (rndScore >= 40) {
    rndTier = "Tier 3";
    rndTierTitle = "R&D 유망 기업";
    tierColor = "var(--color-info-text)";
    tierBg = "var(--color-info-bg)";
    tierBorder = "var(--color-info-border)";
    tierBarColor = "#3182f6";
  } else if (rndScore >= 20) {
    rndTier = "Tier 4";
    rndTierTitle = "R&D 성장 기업";
    tierColor = "var(--color-success-text)";
    tierBg = "var(--color-success-bg)";
    tierBorder = "var(--color-success-border)";
    tierBarColor = "#10b981";
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
        gap: "16px",
        backgroundColor: "var(--bg-color-main)",
        border: "1px solid var(--color-border)",
        borderRadius: "16px",
        padding: "24px",
        boxShadow: "var(--shadow-sm)"
      }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "12px 14px" }}>
          <span style={{ fontSize: "0.82rem", color: "var(--color-text-sub)", fontWeight: 700 }}>기술 독점력 & R&D 혁신도</span>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginTop: "4px" }}>
            <span style={{
              fontSize: "1.3rem",
              fontWeight: 800,
              color: tierColor,
              backgroundColor: tierBg,
              width: "75px",
              height: "55px",
              borderRadius: "12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: `1px solid ${tierBorder}`,
              boxShadow: "var(--shadow-sm)",
              textAlign: "center",
              lineHeight: 1.1
            }}>
              {rndTier}
            </span>
            <div>
              <div style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--color-text-main)" }}>{rndTierTitle}</div>
              <div style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", marginTop: "2px" }}>
                {resolvedTotalPatents
                  ? `전체 ${resolvedTotalPatents.toLocaleString("ko-KR")}건 보유 (최근 ${patents.length}건 표시)`
                  : `지식재산권(IP) 보유 규모 분석 (${patents.length}건)`}
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "12px 14px" }}>
          <span style={{ fontSize: "0.82rem", color: "var(--color-text-sub)", fontWeight: 700 }}>원천 기술 가치 스코어</span>
          <div style={{ marginTop: "8px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: "6px" }}>
              <span style={{ fontSize: "1.7rem", fontWeight: 800, color: patents.length > 0 ? tierColor : "var(--color-text-desc)" }}>
                {patents.length > 0 ? rndScore : "-"}
              </span>
              <span style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 700 }}>/ 100 점</span>
            </div>
            <div style={{ width: "100%", height: "6px", backgroundColor: "var(--color-border)", borderRadius: "3px", overflow: "hidden" }}>
              <div style={{
                width: `${patents.length > 0 ? rndScore : 0}%`,
                height: "100%",
                backgroundColor: patents.length > 0 ? tierBarColor : "var(--color-text-desc)",
                borderRadius: "3px",
                boxShadow: patents.length > 0 ? `0 0 8px ${tierBarColor}99` : "none"
              }} />
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "6px", border: "1px solid var(--color-border)", borderRadius: "12px", padding: "12px 14px" }}>
          <span style={{ fontSize: "0.82rem", color: "var(--color-text-sub)", fontWeight: 700 }}>원천 기술 특허 도메인</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" }}>
            {tags.length > 0 ? (
              tags.map(tag => (
                <span key={tag} style={{
                  backgroundColor: "var(--color-accent-bg)",
                  color: "var(--color-accent-text)",
                  border: "1px solid var(--color-accent-border)",
                  padding: "4px 8px",
                  borderRadius: "6px",
                  fontSize: "0.75rem",
                  fontWeight: 700
                }}>
                  {tag}
                </span>
              ))
            ) : (
              <span style={{ fontSize: "0.8rem", color: "var(--color-text-desc)" }}>추출된 기술 도메인 없음</span>
            )}
          </div>
        </div>
      </div>

      {resolvedTotalPatents && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "8px",
            padding: "10px 14px",
            borderRadius: "10px",
            backgroundColor: "var(--color-primary-light)",
            border: "1px solid rgba(49, 130, 246, 0.22)",
            fontSize: "0.82rem",
            fontWeight: 700,
            color: "var(--color-primary)",
          }}
        >
          <span>
            📑 최근 {patents.length.toLocaleString("ko-KR")}건 표시 · 전체{" "}
            {resolvedTotalPatents.toLocaleString("ko-KR")}건
          </span>
          <span style={{ fontSize: "0.75rem", fontWeight: 600, opacity: 0.9 }}>
            특허청 KIPRIS 출원·등록 기준
          </span>
        </div>
      )}

      {patents.length > 0 ? (
        <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch", border: "1px solid var(--color-border)", borderRadius: "14px" }}>
          <table style={{
            width: "100%",
            minWidth: "560px",
            borderCollapse: "collapse",
            textAlign: "left",
            fontSize: "0.88rem",
            backgroundColor: "var(--bg-color-card)"
          }}>
            <thead>
              <tr style={{ backgroundColor: "var(--bg-color-main)", borderBottom: "1px solid var(--color-border)" }}>
                <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>권리 구분 (출원번호)</th>
                <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>발명/상표 명칭</th>
                <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>출원일자</th>
                <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700, textAlign: "right" }}>상태</th>
              </tr>
            </thead>
            <tbody>
              {patents.map((pat) => {
                const statusLabel = (pat.patentStatus || "").trim() || (pat.registerNumber ? "등록" : "공개");
                const ipcRaw =
                  (pat as PatentInfo & { ipcNumber?: string; ipc_number?: string }).ipcNumber ||
                  (pat as PatentInfo & { ipcNumber?: string; ipc_number?: string }).ipc_number ||
                  "";
                const ipcCode = String(ipcRaw).trim().split("|")[0]?.trim() || "";
                const statusStyle =
                  statusLabel === "등록"
                    ? { bg: "var(--color-success-bg)", color: "var(--color-success-text)" }
                    : statusLabel === "공개" || statusLabel === "출원"
                      ? { bg: "var(--color-info-bg)", color: "var(--color-info-text)" }
                      : { bg: "var(--bg-color-main)", color: "var(--color-text-sub)" };

                return (
                  <tr key={pat.applicationNumber} style={{ borderBottom: "1px solid var(--color-border)" }}>
                    <td style={{ padding: "14px 16px" }}>
                      <span style={{ display: "block", fontWeight: 700, color: "var(--color-text-main)" }}>
                        특허권
                      </span>
                      <span style={{ display: "block", fontSize: "0.78rem", color: "var(--color-text-desc)" }}>
                        출원: {pat.applicationNumber}
                      </span>
                      {pat.registerNumber && (
                        <span style={{ display: "block", fontSize: "0.74rem", color: "var(--color-text-sub)", marginTop: "2px" }}>
                          등록: {pat.registerNumber}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "14px 16px", fontWeight: 600, color: "var(--color-text-sub)", maxWidth: "260px", wordBreak: "break-word" }}>
                      <div>
                        {pat.detailUrl ? (
                          <a 
                            href={pat.detailUrl} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="patent-link"
                          >
                            {pat.inventionTitle} ↗
                          </a>
                        ) : (
                          pat.inventionTitle
                        )}
                      </div>
                      {ipcCode && (
                        <span
                          style={{
                            display: "inline-block",
                            marginTop: "6px",
                            padding: "2px 7px",
                            borderRadius: "5px",
                            fontSize: "0.71rem",
                            fontWeight: 700,
                            backgroundColor: "var(--bg-color-main)",
                            border: "1px solid var(--color-border)",
                            color: "var(--color-text-desc)",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          IPC {ipcCode}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "14px 16px", color: "var(--color-text-desc)" }}>
                      {pat.applicationDate}
                    </td>
                    <td style={{ padding: "14px 16px", textAlign: "right" }}>
                      <span style={{
                        backgroundColor: statusStyle.bg,
                        color: statusStyle.color,
                        fontSize: "0.75rem",
                        fontWeight: 700,
                        padding: "4px 8px",
                        borderRadius: "6px",
                        whiteSpace: "nowrap"
                      }}>
                        {statusLabel}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{
          padding: "24px",
          borderRadius: "14px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-main)",
          textAlign: "center",
          fontSize: "0.88rem",
          color: "var(--color-text-desc)"
        }}>
          출원 또는 등록된 공식 특허 지식재산권 정보가 제공되지 않는 기업입니다.
        </div>
      )}
    </div>
  );
}

// 4. DART 실시간 공시 목록 컴포넌트
export async function DartDisclosuresSection({
  dartCode,
  relatedDartBizName,
}: {
  dartCode: string;
  relatedDartBizName?: string | null;
}) {
  const disclosures = await getRecentDisclosures(dartCode);
  if (!disclosures || disclosures.length === 0) return null;
  return (
    <div id="dart-disclosures-section" className="biz-anchor-section" style={{ marginTop: "24px", marginBottom: "12px" }}>
      <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "12px" }}>
        금융감독원 DART 실시간 공시 내역
        {relatedDartBizName && (
          <span style={{ fontSize: "0.85rem", fontWeight: 500, color: "var(--color-text-desc)", marginLeft: "8px" }}>
            - 관련사업자 ({relatedDartBizName}) 기준
          </span>
        )}
      </h2>
      <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch", border: "1px solid var(--color-border)", borderRadius: "14px" }}>
        <table style={{
          width: "100%",
          minWidth: "560px",
          borderCollapse: "collapse",
          textAlign: "left",
          fontSize: "0.88rem",
          backgroundColor: "var(--bg-color-card)"
        }}>
          <thead>
            <tr style={{ backgroundColor: "var(--bg-color-main)", borderBottom: "1px solid var(--color-border)" }}>
              <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>보고서 명칭</th>
              <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>공시 제출인</th>
              <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>접수일자</th>
              <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700, textAlign: "right" }}>원문 보기</th>
            </tr>
          </thead>
          <tbody>
            {disclosures.map((disc) => (
              <tr key={disc.rceptNo} style={{ borderBottom: "1px solid var(--color-border)" }}>
                <td style={{ padding: "14px 16px", fontWeight: 600, color: "var(--color-text-main)", maxWidth: "340px", wordBreak: "break-word" }}>
                  <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px", lineHeight: 1.45 }}>
                    <span>{disc.reportNm}</span>
                    {disc.rm && (
                      <span style={{
                        backgroundColor: "rgba(49, 130, 246, 0.1)",
                        color: "var(--color-primary)",
                        fontSize: "0.72rem",
                        padding: "2px 7px",
                        borderRadius: "4px",
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                      }}>
                        {disc.rm}
                      </span>
                    )}
                  </div>
                </td>
                <td style={{ padding: "14px 16px", color: "var(--color-text-sub)", whiteSpace: "nowrap" }}>
                  {disc.flrNm}
                </td>
                <td style={{ padding: "14px 16px", color: "var(--color-text-desc)", whiteSpace: "nowrap" }}>
                  {disc.rceptDt}
                </td>
                <td style={{ padding: "14px 16px", textAlign: "right", whiteSpace: "nowrap" }}>
                  <a 
                    href={disc.detailUrl} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    style={{
                      color: "var(--color-primary)",
                      fontWeight: 700,
                      textDecoration: "underline"
                    }}
                  >
                    열람 ➔
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 5. DART 주요 실적/정기 보고서 컴포넌트
export async function DartKeyDisclosuresSection({
  dartCode,
  relatedDartBizName,
}: {
  dartCode: string;
  relatedDartBizName?: string | null;
}) {
  const keyDisclosures = await getRecentKeyDisclosures(dartCode);
  if (!keyDisclosures || keyDisclosures.length === 0) return null;
  return (
    <div style={{ marginTop: "16px", marginBottom: "12px" }}>
      <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "12px" }}>
        금융감독원 DART 분기별 실적/정기 보고서
        {relatedDartBizName && (
          <span style={{ fontSize: "0.85rem", fontWeight: 500, color: "var(--color-text-desc)", marginLeft: "8px" }}>
            - 관련사업자 ({relatedDartBizName}) 기준
          </span>
        )}
      </h2>
      <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch", border: "1px solid var(--color-border)", borderRadius: "14px" }}>
        <table style={{
          width: "100%",
          minWidth: "560px",
          borderCollapse: "collapse",
          textAlign: "left",
          fontSize: "0.88rem",
          backgroundColor: "var(--bg-color-card)"
        }}>
          <thead>
            <tr style={{ backgroundColor: "var(--bg-color-main)", borderBottom: "1px solid var(--color-border)" }}>
              <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>보고서 구분</th>
              <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>보고서 명칭</th>
              <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700 }}>접수일자</th>
              <th style={{ padding: "14px 16px", color: "var(--color-text-sub)", fontWeight: 700, textAlign: "right" }}>공시 열람</th>
            </tr>
          </thead>
          <tbody>
            {keyDisclosures.map((disc) => {
              let typeText = "정기공시";
              let typeColor = "var(--color-info-text)";
              let typeBg = "var(--color-info-bg)";
              let typeBorder = "var(--color-info-border)";
              
              if (disc.reportNm.includes("사업보고서")) {
                typeText = "사업보고서 (연간)";
                typeColor = "var(--color-danger-text)";
                typeBg = "var(--color-danger-bg)";
                typeBorder = "var(--color-danger-border)";
              } else if (disc.reportNm.includes("반기보고서")) {
                typeText = "반기보고서";
                typeColor = "var(--color-warning-text)";
                typeBg = "var(--color-warning-bg)";
                typeBorder = "var(--color-warning-border)";
              } else if (disc.reportNm.includes("분기보고서")) {
                typeText = "분기보고서";
                typeColor = "var(--color-success-text)";
                typeBg = "var(--color-success-bg)";
                typeBorder = "var(--color-success-border)";
              }

              return (
                <tr key={disc.rceptNo} style={{ borderBottom: "1px solid var(--color-border)" }}>
                  <td style={{ padding: "14px 16px", whiteSpace: "nowrap" }}>
                    <span style={{
                      display: "inline-block",
                      backgroundColor: typeBg,
                      color: typeColor,
                      fontSize: "0.75rem",
                      padding: "4px 8px",
                      borderRadius: "6px",
                      fontWeight: 700,
                      border: `1px solid ${typeBorder}`,
                      whiteSpace: "nowrap",
                    }}>
                      {typeText}
                    </span>
                  </td>
                  <td style={{ padding: "14px 16px", fontWeight: 700, color: "var(--color-text-main)", maxWidth: "320px", wordBreak: "break-word" }}>
                    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px", lineHeight: 1.45 }}>
                      <span>{disc.reportNm}</span>
                      {disc.rm && (
                        <span style={{
                          backgroundColor: "rgba(49, 130, 246, 0.1)",
                          color: "var(--color-primary)",
                          fontSize: "0.72rem",
                          padding: "2px 7px",
                          borderRadius: "4px",
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                        }}>
                          {disc.rm}
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: "14px 16px", color: "var(--color-text-desc)", fontWeight: 600, whiteSpace: "nowrap" }}>
                    {disc.rceptDt}
                  </td>
                  <td style={{ padding: "14px 16px", textAlign: "right", whiteSpace: "nowrap" }}>
                    <a 
                      href={disc.detailUrl} 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      style={{
                        color: "var(--color-primary)",
                        fontWeight: 700,
                        textDecoration: "underline"
                      }}
                    >
                      원문 보기 ➔
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 6. 주요 연혁 타임라인 UI 컴포넌트
export function TimelineSection({
  timeline,
  bNo,
  currentBusinessName,
  brandName,
  homepage,
  description
}: {
  timeline?: BusinessData["historyTimeline"];
  bNo: string;
  currentBusinessName?: string;
  brandName: string;
  homepage: string;
  description: string;
}) {
  if (!timeline || timeline.length === 0) return null;

  return (
    <>
      <AdBanner />
      <div className="card" style={{ padding: "32px", display: "flex", flexDirection: "column", gap: "20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
          <span style={{ fontSize: "1.3rem" }}>📅</span>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
            주요 연혁 및 기업 히스토리
          </h2>
        </div>
        
        <div style={{
          position: "relative",
          paddingLeft: "24px",
          borderLeft: "2px solid var(--color-border)",
          display: "flex",
          flexDirection: "column",
          gap: "28px",
          marginLeft: "10px"
        }}>
          {timeline.map((event, idx) => (
            <div key={idx} style={{ position: "relative" }}>
              <span style={{
                position: "absolute",
                left: "-31px",
                top: "4px",
                width: "12px",
                height: "12px",
                borderRadius: "50%",
                backgroundColor: "var(--color-primary)",
                border: "3px solid var(--bg-color-card)"
              }} />
              
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <span style={{
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  color: "var(--color-primary)"
                }}>
                  {formatEventDate(event.eventDate)}
                </span>
                <strong style={{
                  fontSize: "1.05rem",
                  fontWeight: 800,
                  color: "var(--color-text-main)"
                }}>
                  {event.eventTitle}
                </strong>
                <p style={{
                  fontSize: "0.92rem",
                  color: "var(--color-text-sub)",
                  lineHeight: 1.5,
                  margin: "4px 0 0 0"
                }}>
                  {event.eventDescription}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "12px", borderTop: "1px solid var(--color-border)", paddingTop: "20px" }}>
          <EditRequestTrigger
            bNo={bNo}
            currentBusinessName={currentBusinessName || brandName}
            currentBrandName={brandName}
            currentHomepage={homepage}
            currentDescription={description}
          />
        </div>
      </div>
    </>
  );
}

export interface PublicContractRecord {
  untyCntrctNo: string;
  bsnsDivNm: string | null;
  cntrctNm: string;
  cntrctCnclsDate: string | null;
  totCntrctAmt: number | null;
  thtmCntrctAmt: number | null;
  cntrctInsttNm: string | null;
  dminsttNm: string | null;
  cntrctPrd: string | null;
  cntrctMthdNm: string | null;
  detailUrl: string | null;
}

function formatContractAmountWon(won: number | null | undefined): string {
  if (won === null || won === undefined || !Number.isFinite(won) || won <= 0) {
    return "-";
  }
  const totalMan = Math.round(won / 10_000);
  if (totalMan >= 10_000) {
    const eok = Math.floor(totalMan / 10_000);
    const remMan = totalMan % 10_000;
    if (eok >= 10_000) {
      const jo = Math.floor(eok / 10_000);
      const remEok = eok % 10_000;
      return remEok > 0
        ? `${jo.toLocaleString("ko-KR")}조 ${remEok.toLocaleString("ko-KR")}억원`
        : `${jo.toLocaleString("ko-KR")}조원`;
    }
    if (eok >= 100 || remMan === 0) {
      return `${eok.toLocaleString("ko-KR")}억원`;
    }
    return `${eok.toLocaleString("ko-KR")}억 ${remMan.toLocaleString("ko-KR")}만원`;
  }
  if (totalMan >= 1) {
    return `${totalMan.toLocaleString("ko-KR")}만원`;
  }
  return `${Math.round(won).toLocaleString("ko-KR")}원`;
}

function formatContractDate(raw: string | null | undefined): string {
  if (!raw) return "-";
  const trimmed = raw.trim();
  if (!trimmed) return "-";
  const digits = trimmed.replace(/[^0-9]/g, "");
  if (digits.length >= 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return trimmed;
}

function getContractDivisionStyle(div: string | null | undefined): {
  bg: string;
  color: string;
  border: string;
} {
  const s = (div || "").trim();
  if (s.includes("물품")) {
    return {
      bg: "var(--color-info-bg)",
      color: "var(--color-info-text)",
      border: "var(--color-info-border)",
    };
  }
  if (s.includes("용역")) {
    return {
      bg: "var(--color-accent-bg)",
      color: "var(--color-accent-text)",
      border: "var(--color-accent-border)",
    };
  }
  if (s.includes("공사")) {
    return {
      bg: "var(--color-warning-bg)",
      color: "var(--color-warning-text)",
      border: "var(--color-warning-border)",
    };
  }
  if (s.includes("외자")) {
    return {
      bg: "var(--color-success-bg)",
      color: "var(--color-success-text)",
      border: "var(--color-success-border)",
    };
  }
  return {
    bg: "var(--bg-color-main)",
    color: "var(--color-text-sub)",
    border: "var(--color-border)",
  };
}

export function PublicContractsSection({
  contracts,
}: {
  contracts: PublicContractRecord[];
}) {
  if (!contracts || contracts.length === 0) return null;

  const totalConfirmedWon = contracts.reduce((acc, item) => {
    const amt =
      item.totCntrctAmt && item.totCntrctAmt > 0
        ? item.totCntrctAmt
        : item.thtmCntrctAmt && item.thtmCntrctAmt > 0
          ? item.thtmCntrctAmt
          : 0;
    return acc + amt;
  }, 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <h2
            style={{
              fontSize: "1.2rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              margin: 0,
            }}
          >
            📜 조달청 나라장터 실제 공공계약 실적
          </h2>
          <span
            style={{
              fontSize: "0.78rem",
              fontWeight: 800,
              color: "var(--color-primary)",
              backgroundColor: "var(--color-primary-light)",
              padding: "3px 10px",
              borderRadius: "999px",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {contracts.length.toLocaleString("ko-KR")}건
          </span>
        </div>

        {totalConfirmedWon > 0 && (
          <span
            style={{
              fontSize: "0.8rem",
              fontWeight: 700,
              color: "var(--color-text-sub)",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              padding: "4px 10px",
              borderRadius: "999px",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            확인 계약 합계{" "}
            <strong style={{ color: "var(--color-primary)" }}>
              {formatContractAmountWon(totalConfirmedWon)}
            </strong>
          </span>
        )}
      </div>

      <div
        style={{
          width: "100%",
          overflowX: "auto",
          WebkitOverflowScrolling: "touch",
          border: "1px solid var(--color-border)",
          borderRadius: "14px",
        }}
      >
        <table
          style={{
            width: "100%",
            minWidth: "600px",
            borderCollapse: "collapse",
            textAlign: "left",
            fontSize: "0.86rem",
            backgroundColor: "var(--bg-color-card)",
          }}
        >
          <thead>
            <tr
              style={{
                backgroundColor: "var(--bg-color-main)",
                borderBottom: "1px solid var(--color-border)",
              }}
            >
              <th style={{ padding: "13px 14px", color: "var(--color-text-sub)", fontWeight: 700, whiteSpace: "nowrap" }}>
                구분 · 계약건명
              </th>
              <th style={{ padding: "13px 14px", color: "var(--color-text-sub)", fontWeight: 700, whiteSpace: "nowrap" }}>
                수요기관 · 계약방법
              </th>
              <th
                style={{
                  padding: "13px 14px",
                  color: "var(--color-text-sub)",
                  fontWeight: 700,
                  textAlign: "right",
                  whiteSpace: "nowrap",
                }}
              >
                총계약금액
              </th>
              <th
                style={{
                  padding: "13px 14px",
                  color: "var(--color-text-sub)",
                  fontWeight: 700,
                  textAlign: "right",
                  whiteSpace: "nowrap",
                }}
              >
                계약체결일
              </th>
            </tr>
          </thead>
          <tbody>
            {contracts.map((item) => {
              const divStyle = getContractDivisionStyle(item.bsnsDivNm);
              const agencyName = item.dminsttNm || item.cntrctInsttNm || "-";
              const primaryAmt =
                item.totCntrctAmt && item.totCntrctAmt > 0
                  ? item.totCntrctAmt
                  : item.thtmCntrctAmt && item.thtmCntrctAmt > 0
                    ? item.thtmCntrctAmt
                    : null;
              const showThtmSub = Boolean(
                item.totCntrctAmt &&
                  item.totCntrctAmt > 0 &&
                  item.thtmCntrctAmt &&
                  item.thtmCntrctAmt > 0 &&
                  item.thtmCntrctAmt !== item.totCntrctAmt
              );
              const validHref =
                item.detailUrl &&
                (item.detailUrl.startsWith("https://") || item.detailUrl.startsWith("http://"))
                  ? item.detailUrl
                  : null;

              return (
                <tr
                  key={item.untyCntrctNo || `${item.cntrctNm}-${item.cntrctCnclsDate || ""}`}
                  style={{ borderBottom: "1px solid var(--color-border)" }}
                >
                  <td
                    style={{
                      padding: "13px 14px",
                      maxWidth: "320px",
                      wordBreak: "keep-all",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "flex-start", gap: "8px", flexWrap: "wrap" }}>
                      {item.bsnsDivNm && (
                        <span
                          style={{
                            display: "inline-block",
                            fontSize: "0.71rem",
                            fontWeight: 800,
                            padding: "2px 7px",
                            borderRadius: "5px",
                            backgroundColor: divStyle.bg,
                            color: divStyle.color,
                            border: `1px solid ${divStyle.border}`,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                            marginTop: "1px",
                          }}
                        >
                          {item.bsnsDivNm}
                        </span>
                      )}
                      <div style={{ minWidth: 0, flex: "1 1 180px" }}>
                        <div style={{ fontWeight: 700, color: "var(--color-text-main)", lineHeight: 1.4 }}>
                          {validHref ? (
                            <a
                              href={validHref}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              style={{
                                color: "var(--color-text-main)",
                                textDecoration: "underline",
                                textUnderlineOffset: "3px",
                              }}
                            >
                              {item.cntrctNm} ↗
                            </a>
                          ) : (
                            item.cntrctNm
                          )}
                        </div>
                        {item.cntrctPrd && (
                          <div style={{ fontSize: "0.73rem", color: "var(--color-text-desc)", marginTop: "3px" }}>
                            계약기간: {item.cntrctPrd}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>

                  <td style={{ padding: "13px 14px", minWidth: "140px", wordBreak: "keep-all" }}>
                    <div style={{ fontWeight: 600, color: "var(--color-text-sub)", lineHeight: 1.35 }}>
                      {agencyName}
                    </div>
                    {item.cntrctMthdNm && (
                      <div style={{ fontSize: "0.74rem", color: "var(--color-text-desc)", marginTop: "3px" }}>
                        {item.cntrctMthdNm}
                      </div>
                    )}
                  </td>

                  <td
                    style={{
                      padding: "13px 14px",
                      textAlign: "right",
                      whiteSpace: "nowrap",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 800,
                        color: primaryAmt ? "var(--color-primary)" : "var(--color-text-desc)",
                      }}
                    >
                      {formatContractAmountWon(primaryAmt)}
                    </div>
                    {showThtmSub && (
                      <div style={{ fontSize: "0.72rem", color: "var(--color-text-desc)", marginTop: "2px" }}>
                        금차 {formatContractAmountWon(item.thtmCntrctAmt)}
                      </div>
                    )}
                  </td>

                  <td
                    style={{
                      padding: "13px 14px",
                      textAlign: "right",
                      whiteSpace: "nowrap",
                      color: "var(--color-text-desc)",
                      fontWeight: 600,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {formatContractDate(item.cntrctCnclsDate)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 6-1. B2B 거래처 실사 카드 비동기 스트리밍 래퍼 (Hero TTFB 블로킹 제거 + React.cache 공유)
export async function B2BDueDiligenceSection({
  bNo,
  companyNm,
  pNm,
  totalPatentCount,
  ...cardProps
}: Omit<B2BDueDiligenceCardProps, "bidsCount" | "publicContractsCount" | "patentsCount"> & {
  bNo: string;
  companyNm: string;
  pNm: string;
}) {
  const [bids, patents, contracts] = await Promise.all([
    getCachedBidsByCompany(companyNm, bNo),
    getCachedPatentsByCompany(companyNm, pNm, bNo),
    getCachedPublicContracts(bNo),
  ]);

  const effectiveTotalPatentCount = Math.max(Number(totalPatentCount || 0), patents.length);

  return (
    <B2BDueDiligenceCard
      {...cardProps}
      bidsCount={bids.length}
      publicContractsCount={contracts.length}
      patentsCount={effectiveTotalPatentCount}
      totalPatentCount={effectiveTotalPatentCount}
    />
  );
}

// 7. 조달청 공공계약·입찰 · 특허(IP) 섹션 + 미제공 공공데이터 통합 컴팩트 요약 카드
export async function PublicRecordsAndSummarySection({
  companyNm,
  pNm,
  bNo,
  hasNpsData,
  hasFinanceData,
  hasDartData,
  totalPatentCount,
  publicContracts,
}: {
  companyNm: string;
  pNm: string;
  bNo: string;
  hasNpsData: boolean;
  hasFinanceData: boolean;
  hasDartData: boolean;
  totalPatentCount?: number | null;
  publicContracts?: PublicContractRecord[];
}) {
  const [bids, patents, resolvedContracts] = await Promise.all([
    getCachedBidsByCompany(companyNm, bNo),
    getCachedPatentsByCompany(companyNm, pNm, bNo),
    publicContracts !== undefined ? Promise.resolve(publicContracts) : getCachedPublicContracts(bNo),
  ]);

  const hasProcurementRecords = resolvedContracts.length > 0 || bids.length > 0;

  const unavailableItems: string[] = [];
  if (!hasNpsData) unavailableItems.push("국민연금(연봉·고용)");
  if (!hasFinanceData) unavailableItems.push("공식 재무제표");
  if (!hasProcurementRecords) unavailableItems.push("조달청 입찰·공공계약");
  if (patents.length === 0 && !(totalPatentCount && totalPatentCount > 0)) unavailableItems.push("보유 특허(IP)");
  if (!hasDartData) unavailableItems.push("DART 전자공시");

  return (
    <>
      {hasProcurementRecords && (
        <div
          id="section-bids"
          className="biz-anchor-section"
          style={{
            marginTop: "24px",
            display: "flex",
            flexDirection: "column",
            gap: "22px",
          }}
        >
          {resolvedContracts.length > 0 && (
            <PublicContractsSection contracts={resolvedContracts} />
          )}

          {bids.length > 0 && (
            <div>
              <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text-main)", marginBottom: "12px" }}>
                🏛️ 조달청 나라장터 입찰공고 매칭 내역
              </h2>
              <BidsSection companyNm={companyNm} bNo={bNo} prefetchedBids={bids} />
            </div>
          )}
        </div>
      )}

      {patents.length > 0 && (
        <div id="section-ip" className="biz-anchor-section" style={{ marginTop: "24px", marginBottom: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
              💡 보유 특허 및 지식재산권(IP) 포트폴리오
            </h2>
            {totalPatentCount && totalPatentCount > patents.length && (
              <span
                style={{
                  fontSize: "0.78rem",
                  fontWeight: 800,
                  color: "var(--color-primary)",
                  backgroundColor: "var(--color-primary-light)",
                  padding: "4px 10px",
                  borderRadius: "999px",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                최근 {patents.length.toLocaleString("ko-KR")}건 표시 · 전체{" "}
                {totalPatentCount.toLocaleString("ko-KR")}건
              </span>
            )}
          </div>
          <PatentsSection
            companyNm={companyNm}
            pNm={pNm}
            bNo={bNo}
            prefetchedPatents={patents}
            totalPatentCount={totalPatentCount}
          />
        </div>
      )}

      {unavailableItems.length > 0 && (
        <div
          style={{
            padding: "16px 20px",
            borderRadius: "14px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--color-text-sub)" }}>
            ℹ️ 현재 공공데이터 미제공 항목:{" "}
            <span style={{ color: "var(--color-text-main)" }}>
              {unavailableItems.join(" · ")}
            </span>
          </div>
          <p style={{ fontSize: "0.78rem", color: "var(--color-text-desc)", margin: 0, lineHeight: 1.5 }}>
            법인 통합신고·미가입 사업장이거나 공시 비대상·미수집 항목은 인위적 추정 없이 생략했습니다.
          </p>
        </div>
      )}
    </>
  );
}
