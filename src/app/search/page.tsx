import React, { Suspense } from "react";
import { Metadata } from "next";
import Link from "next/link";
import SearchForm from "@/components/SearchForm";
import { searchCorpOutline, getCorpBasicOutline, CorpBasicOutline } from "@/lib/corpApi";
import { searchBusinesses, getPopularQuickLinks } from "@/lib/db";
import { isBotOrPrefetchRequest } from "@/lib/botRequestUtils";

export const dynamic = "force-dynamic";

interface SearchPageProps {
  searchParams: Promise<{ query?: string; q?: string }>;
}

function safeDecodeQuery(raw?: string): string {
  if (!raw) return "";
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({ searchParams }: SearchPageProps): Promise<Metadata> {
  const resolved = await searchParams;
  const rawQuery = resolved.q ?? resolved.query ?? "";
  const decodedQuery = safeDecodeQuery(rawQuery).trim().slice(0, 80);
  return {
    title: decodedQuery
      ? `"${decodedQuery}" 기업 검색 결과`
      : "기업 및 사업자등록번호 검색",
    description: decodedQuery
      ? `마음데이타 포털에서 "${decodedQuery}"에 부합하는 실시간 기업 상태 및 3개년 종합 재무 분석 이력을 조회해보세요.`
      : "대한민국 기업명, 브랜드명, 사업자등록번호, 법인등록번호로 실시간 납세 상태와 재무·고용 분석 정보를 검색하세요.",
    alternates: {
      canonical: "/search",
    },
    robots: {
      index: false,
      follow: true,
    },
  };
}

interface UnifiedSearchResult {
  b_no: string;          // 사업자번호 (10자리)
  b_nm: string;          // 상호명
  p_nm: string;          // 대표자명
  b_adr: string;         // 주소
  b_sector: string;      // 주업종
  dataSource: "local" | "public";
  is_sme?: string;
  listing_status?: string;
}

// 검색결과 로딩 시 시각적 CLS 및 체감 로딩 속도 완화를 위한 스켈레톤 로더 UI
function SearchResultsSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px", width: "100%" }}>
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes pulse-custom {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 0.3; }
        }
        .skeleton-item {
          animation: pulse-custom 1.5s infinite ease-in-out;
        }
      `}} />
      <div className="skeleton-item" style={{ width: "130px", height: "14px", borderRadius: "4px", backgroundColor: "var(--color-border)" }} />
      {[1, 2, 3].map((i) => (
        <div key={i} style={{
          padding: "24px",
          borderRadius: "18px",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--bg-color-card)",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          boxShadow: "var(--shadow-sm)",
          boxSizing: "border-box"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", width: "60%" }}>
              <div className="skeleton-item" style={{ width: "80%", height: "20px", borderRadius: "6px", backgroundColor: "var(--color-border)" }} />
              <div className="skeleton-item" style={{ width: "50%", height: "12px", borderRadius: "4px", backgroundColor: "var(--color-border)" }} />
            </div>
            <div className="skeleton-item" style={{ width: "95px", height: "22px", borderRadius: "20px", backgroundColor: "var(--color-border)" }} />
          </div>
          <div className="skeleton-item" style={{ width: "75%", height: "14px", borderRadius: "4px", backgroundColor: "var(--color-border)" }} />
          <div className="skeleton-item" style={{ width: "45%", height: "14px", borderRadius: "4px", backgroundColor: "var(--color-border)" }} />
        </div>
      ))}
    </div>
  );
}

// 검색 결과가 존재하지 않을 때 추천 링크 목록과 함께 오류 메시지를 띄우는 비동기 컴포넌트
async function NoSearchResultSection({ searchQuery }: { searchQuery: string }) {
  const quickLinks = await getPopularQuickLinks(4);
  
  return (
    <div style={{
      textAlign: "center",
      padding: "80px 24px",
      border: "1px dashed var(--color-border)",
      borderRadius: "20px",
      backgroundColor: "var(--bg-color-main)"
    }}>
      <div style={{ fontSize: "2.5rem", marginBottom: "16px" }}>🔍</div>
      <h2 style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--color-text-main)", marginBottom: "8px", wordBreak: "keep-all" }}>
        &ldquo;{searchQuery}&rdquo; 검색 결과가 없습니다
      </h2>
      <p style={{ fontSize: "0.9rem", color: "var(--color-text-desc)", maxWidth: "400px", margin: "0 auto 24px auto", wordBreak: "keep-all" }}>
        사업자등록번호(10자리), 법인등록번호(13자리), 법인 상호명 또는 대표자명을 다시 한 번 정확히 확인해 주세요.<br />
        <span style={{ display: "inline-block", marginTop: "10px", padding: "10px 14px", borderRadius: "10px", backgroundColor: "rgba(49, 130, 246, 0.06)", border: "1px solid rgba(49, 130, 246, 0.2)", fontSize: "0.82rem", color: "var(--color-text-sub)", lineHeight: 1.5 }}>
          💡 <strong style={{ color: "var(--color-primary)" }}>개인사업자(일반상사 등)를 찾으시나요?</strong> 정부 공공데이터 정책상 미등록 개인사업자는 한글 상호명만으로 사업자번호를 역조회할 수 없습니다. <strong>사업자등록번호 10자리 숫자</strong>로 검색하시거나 <strong>📷 스캔</strong>을 이용하시면 즉시 조회·등록됩니다.
        </span>
      </p>
      
      {quickLinks.length > 0 && (
        <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
          <span style={{ fontSize: "0.82rem", color: "var(--color-text-desc)", fontWeight: 600 }}>추천 인기 키워드 검색:</span>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
            {quickLinks.map(link => (
              <Link 
                key={link.no}
                href={`/search?q=${encodeURIComponent(link.name)}`}
                prefetch={false}
                rel="nofollow"
                style={{
                  padding: "6px 12px",
                  borderRadius: "30px",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  backgroundColor: "var(--bg-color-card)",
                  color: "var(--color-text-sub)"
                }}
              >
                {link.name}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// 실질적인 데이터 로드 및 중복 제거 처리를 담당하는 비동기 서브 컴포넌트
async function SearchResultList({ searchQuery }: { searchQuery: string }) {
  const safeQuery = searchQuery.trim().slice(0, 80);
  let results: UnifiedSearchResult[] = [];

  if (safeQuery.length >= 2) {
    const cleanDigits = safeQuery.replace(/[^0-9]/g, "");
    const isNumericSearch = /^[0-9-\s]+$/.test(safeQuery) && (cleanDigits.length === 10 || cleanDigits.length === 13);
    const effectiveDbQuery = isNumericSearch ? cleanDigits : safeQuery;

    let localMatches: UnifiedSearchResult[] = [];
    try {
      const list = await searchBusinesses(effectiveDbQuery);
      localMatches = list.map((item: any) => ({
        b_no: item.b_no,
        b_nm: item.b_nm,
        p_nm: item.p_nm,
        b_adr: item.b_adr || "-",
        b_sector: item.b_sector || "-",
        dataSource: "local",
        is_sme: item.is_sme,
        listing_status: item.listing_status
      }));
    } catch (err) {
      console.error("Failed to read Neon DB for search:", err);
    }

    let publicMatches: CorpBasicOutline[] = [];
    const isBotOrPrefetch = await isBotOrPrefetchRequest();
    // 봇/크롤러/프리패치 요청 시 금융위 외부 공공 API 소모 원천 차단 (실사용자 + 로컬 3건 미만일 때만 보충)
    if (!isBotOrPrefetch && localMatches.length < 3) {
      try {
        if (isNumericSearch && cleanDigits.length === 13) {
          const outlineByCrno = await getCorpBasicOutline("", cleanDigits);
          if (outlineByCrno) {
            publicMatches = [outlineByCrno];
          }
        } else if (!isNumericSearch) {
          publicMatches = await searchCorpOutline(safeQuery);
        }
      } catch (err) {
        console.error("Failed to fetch public api for search:", err);
      }
    }

    const mergeMap = new Map<string, UnifiedSearchResult>();

    localMatches.forEach(item => {
      const key = item.b_no.replace(/[^0-9]/g, "");
      if (key && key.length === 10) {
        mergeMap.set(key, item);
      }
    });

    publicMatches.forEach(item => {
      const key = item.bizrNo ? item.bizrNo.replace(/[^0-9]/g, "") : "";
      if (key && key.length === 10 && !mergeMap.has(key)) {
        mergeMap.set(key, {
          b_no: key,
          b_nm: item.corpNm,
          p_nm: item.enpRprFnm,
          b_adr: item.enpBsadr || "-",
          b_sector: item.enpIndyNm || "-",
          dataSource: "public",
          is_sme: item.enpEntprScaleNm || "일반기업",
          listing_status: "비상장"
        });
      }
    });

    results = Array.from(mergeMap.values());
  }

  if (results.length > 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        <span style={{ fontSize: "0.9rem", color: "var(--color-text-desc)", fontWeight: 600 }}>
          검색 완료 ({results.length}건의 기업 매칭)
        </span>
        {results.map((item) => (
          <Link 
            href={`/biz/${item.b_no}`} 
            key={item.b_no}
            prefetch={false}
            style={{
              display: "block",
              padding: "24px",
              borderRadius: "18px",
              border: "1px solid var(--color-border)",
              backgroundColor: "var(--bg-color-card)",
              boxShadow: "var(--shadow-sm)",
              transition: "var(--transition-smooth)",
              wordBreak: "keep-all",
            }}
            className="related-card"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px", flexWrap: "wrap", gap: "8px" }}>
              <div>
                <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0, wordBreak: "keep-all" }}>
                  {item.b_nm}
                </h2>
                <span style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", fontWeight: 500 }}>
                  대표자: {item.p_nm} | 사업자번호: {item.b_no.replace(/(\d{3})(\d{2})(\d{5})/, "$1-$2-$3")}
                </span>
              </div>
              
              {item.dataSource === "local" ? (
                <span style={{
                  backgroundColor: "var(--color-success-bg)",
                  color: "var(--color-success-text)",
                  border: "1px solid var(--color-success-border)",
                  fontSize: "0.75rem",
                  padding: "4px 10px",
                  borderRadius: "20px",
                  fontWeight: 700
                }}>
                  상세 분석 정보 제공
                </span>
              ) : (
                <span style={{
                  backgroundColor: "var(--bg-color-main)",
                  color: "var(--color-text-desc)",
                  fontSize: "0.75rem",
                  padding: "4px 10px",
                  borderRadius: "20px",
                  fontWeight: 600
                }}>
                  공공 기본 정보
                </span>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.88rem", color: "var(--color-text-sub)", wordBreak: "keep-all" }}>
              {item.b_adr && item.b_adr.trim() !== "" && item.b_adr.trim() !== "-" && (
                <div style={{ display: "flex", alignItems: "flex-start", gap: "6px" }}>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    style={{ flexShrink: 0, marginTop: "4px", color: "var(--color-text-desc)" }}
                  >
                    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  <span>{item.b_adr}</span>
                </div>
              )}
              <div style={{ display: "flex", alignItems: "flex-start", gap: "6px" }}>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ flexShrink: 0, marginTop: "4px", color: "var(--color-text-desc)" }}
                >
                  <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
                  <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
                  <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
                  <path d="M10 6h4" />
                  <path d="M10 10h4" />
                  <path d="M10 14h4" />
                  <path d="M10 18h4" />
                </svg>
                <span>
                  {[
                    item.b_sector && item.b_sector.trim() !== "" && item.b_sector.trim() !== "-"
                      ? item.b_sector.trim()
                      : "업종 정보 확인 중",
                    item.is_sme && item.is_sme.trim() !== "" && item.is_sme.trim() !== "-"
                      ? item.is_sme.trim()
                      : null,
                    item.listing_status &&
                    item.listing_status.trim() !== "" &&
                    item.listing_status.trim() !== "-"
                      ? item.listing_status.trim()
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" | ")}
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    );
  }

  return <NoSearchResultSection searchQuery={searchQuery} />;
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const resolvedParams = await searchParams;
  const rawQuery = resolvedParams.q ?? resolvedParams.query ?? "";
  const searchQuery = safeDecodeQuery(rawQuery).trim().slice(0, 80);

  return (
    <div className="animate-fade-in" style={{ padding: "32px 0 80px 0" }}>
      <div className="container">

        <div style={{ marginBottom: "32px" }}>
          <span
            style={{
              display: "inline-block",
              fontSize: "0.78rem",
              fontWeight: 800,
              color: "var(--color-primary)",
              backgroundColor: "var(--color-primary-light)",
              padding: "5px 13px",
              borderRadius: "999px",
              marginBottom: "10px",
            }}
          >
            통합 기업 검색 결과
          </span>
          <h1 style={{
            fontSize: "1.8rem",
            fontWeight: 800,
            letterSpacing: "-0.02em",
            color: "var(--color-text-main)",
            marginBottom: "8px",
            wordBreak: "keep-all"
          }}>
            {searchQuery ? <>&ldquo;{searchQuery}&rdquo; 검색 결과</> : "기업 · 사업자 통합 검색"}
          </h1>
          <p style={{ fontSize: "0.9rem", color: "var(--color-text-desc)", wordBreak: "keep-all" }}>
            로컬 검증 기업 DB 및 대한민국 금융위원회 법인공시 DB를 통합 검색한 결과입니다.
          </p>
        </div>

        {/* 재검색 폼 */}
        <div style={{ marginBottom: "40px" }}>
          <SearchForm initialQuery={searchQuery} />
        </div>

        {searchQuery ? (
          <Suspense fallback={<SearchResultsSkeleton />}>
            <SearchResultList searchQuery={searchQuery} />
          </Suspense>
        ) : (
          <div style={{
            textAlign: "center",
            padding: "80px 24px",
            border: "1px dashed var(--color-border)",
            borderRadius: "20px",
            backgroundColor: "var(--bg-color-main)"
          }}>
            <div style={{ fontSize: "2.5rem", marginBottom: "16px" }}>🔍</div>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--color-text-main)", marginBottom: "8px", wordBreak: "keep-all" }}>
              검색어를 입력해 주세요
            </h2>
            <p style={{ fontSize: "0.9rem", color: "var(--color-text-desc)", maxWidth: "400px", margin: "0 auto 0 auto", wordBreak: "keep-all" }}>
              사업자등록번호(10자리), 법인등록번호(13자리), 상호명, 대표자명 또는 지역명을 입력하여 조회할 수 있습니다.
            </p>
          </div>
        )}

      </div>
    </div>
  );
}
