import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getAllTemplateSummariesServer, TemplateSummary } from "@/lib/formSummaries";
import { FORM_CATEGORIES_META } from "@/lib/formLayoutEngine";
import FormCatalogClient from "./FormCatalogClient";
import JsonLd from "@/components/JsonLd";
import { buildFormCatalogJsonLd } from "@/lib/structuredData";
import { buildPageMetadata } from "@/lib/seoMetadata";
import { CONTRACT_VAULT_EVERYCONV_TIPS } from "@/lib/sisterSynergy";

export const revalidate = 3600;

export const metadata: Metadata = buildPageMetadata({
  title: "스마트 무료 서식 센터 (즉시 작성·A4 PDF 인쇄)",
  description:
    "근로계약서, 견적서, 해촉증명서, 전월세 계약서, 차용증, 반성문, 정관 등 480여 종의 실무 비즈니스·법률·부동산·행정 무료 서식을 회원가입 없이 웹에서 작성하고 A4 PDF·한글·워드로 즉시 저장하세요.",
  path: "/form",
  ogTitle: "스마트 무료 서식 센터 | 마음데이타 FORM",
  ogDescription:
    "회원가입 없이 웹에서 바로 입력하고 A4 PDF·인쇄·비대면 전자서명까지 지원하는 480여 종 무료 문서 서식 센터",
});

const INITIAL_CLIENT_SUMMARIES_COUNT = 36;

export default async function DocsPage() {
  const summaries = await getAllTemplateSummariesServer();

  const grouped = new Map<string, TemplateSummary[]>();
  const categoryCounts: Record<string, number> = {};
  for (const cat of FORM_CATEGORIES_META) {
    grouped.set(cat.key, []);
  }
  for (const item of summaries) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
    const bucket = grouped.get(item.category) || grouped.get("행정")!;
    bucket.push(item);
  }

  const initialSummaries = summaries.slice(0, INITIAL_CLIENT_SUMMARIES_COUNT);
  const catalogJsonLd = buildFormCatalogJsonLd(summaries);

  return (
    <>
      <JsonLd data={catalogJsonLd} />
      <FormCatalogClient
        initialSummaries={initialSummaries}
        totalTemplatesCount={summaries.length}
        categoryCounts={categoryCounts}
      />

      <div className="container no-print" style={{ marginBottom: "24px" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            padding: "16px 20px",
            borderRadius: "16px",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--bg-color-card)",
          }}
        >
          <div
            style={{
              fontSize: "0.9rem",
              fontWeight: 800,
              color: "var(--color-text-main)",
              wordBreak: "keep-all",
            }}
          >
            📎 받은 한글(HWP) 서식 열기 · PDF 잠금 · 도장 20KB 압축 (에브리콘브 · 서버 미전송)
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {CONTRACT_VAULT_EVERYCONV_TIPS.map((tip) => (
              <a
                key={tip.href}
                href={tip.href}
                target="_blank"
                rel="noopener"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "7px 13px",
                  borderRadius: "999px",
                  border: "1px solid var(--color-border)",
                  backgroundColor: "var(--bg-color-main)",
                  color: "var(--color-primary)",
                  fontSize: "0.81rem",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                <span>{tip.emoji}</span>
                <span>{tip.label} ↗</span>
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* 검색엔진 크롤러 및 사용자를 위한 전체 무료 서식 표준 <a href> 디렉토리 (CSS 클래스 + content-visibility 최적화) */}
      <section
        id="all-forms-directory"
        aria-label="카테고리별 전체 무료 서식 디렉토리"
        className="no-print"
        style={{
          paddingBottom: "64px",
          contentVisibility: "auto",
          containIntrinsicSize: "0 600px",
        }}
      >
        <div className="container">
        <div className="form-dir-card">
          <div style={{ marginBottom: "24px" }}>
            <h2
              style={{
                fontSize: "1.2rem",
                fontWeight: 800,
                color: "var(--color-text-main)",
                margin: "0 0 6px 0",
              }}
            >
              📚 분야별 전체 무료 서식 디렉토리 ({summaries.length}종)
            </h2>
            <p style={{ fontSize: "0.85rem", color: "var(--color-text-desc)", margin: 0 }}>
              원하시는 문서 양식을 클릭하면 회원가입 없이 즉시 작성 및 A4 PDF 인쇄 페이지로 이동합니다.
            </p>
          </div>

          <div className="form-dir-groups">
            {FORM_CATEGORIES_META.map((cat, idx) => {
              const items = grouped.get(cat.key) || [];
              if (items.length === 0) return null;
              return (
                <details key={cat.key} open={idx < 3} className="form-dir-group">
                  <summary
                    className="form-dir-group-title"
                    style={{ cursor: "pointer", listStylePosition: "inside" }}
                  >
                    {cat.title}{" "}
                    <span className="form-dir-group-cnt">({items.length}종)</span>
                  </summary>
                  <div className="form-dir-links" style={{ marginTop: "10px" }}>
                    {items.map((tpl) => (
                      <Link
                        key={tpl.id}
                        href={`/form/${encodeURIComponent(tpl.id)}`}
                        prefetch={false}
                        className="form-dir-link"
                      >
                        {tpl.title}
                      </Link>
                    ))}
                  </div>
                </details>
              );
            })}
          </div>
        </div>
        </div>
      </section>
    </>
  );
}
