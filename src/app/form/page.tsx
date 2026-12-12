import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getAllTemplateSummariesServer, TemplateSummary } from "@/lib/formSummaries";
import FormCatalogClient from "./FormCatalogClient";
import JsonLd from "@/components/JsonLd";
import { buildFormCatalogJsonLd } from "@/lib/structuredData";
import { buildPageMetadata } from "@/lib/seoMetadata";

export const revalidate = 3600;

export const metadata: Metadata = buildPageMetadata({
  title: "스마트 무료 서식 센터 (즉시 작성·A4 PDF 인쇄)",
  description:
    "근로계약서, 사직서, 견적서, 차용증, 지출결의서 등 300여 종의 실무 비즈니스·법률·행정 무료 서식을 회원가입 없이 웹에서 작성하고 A4 PDF·한글·워드로 즉시 저장하세요.",
  path: "/form",
  ogTitle: "스마트 무료 서식 센터 | 마음데이타 FORM",
  ogDescription:
    "회원가입 없이 웹에서 바로 입력하고 A4 PDF·인쇄·비대면 전자서명까지 지원하는 무료 문서 서식 센터",
});

const INITIAL_CLIENT_SUMMARIES_COUNT = 36;

const DIRECTORY_GROUPS: { key: string; label: string }[] = [
  { key: "노무", label: "📋 인사 · 노무 표준 서식" },
  { key: "행정", label: "📂 기획 · 총무 · 행정 서식" },
  { key: "재무", label: "💰 세무 · 회계 · 경리 서식" },
  { key: "계약", label: "🤝 계약 · 영업 · 구매 서식" },
  { key: "법률", label: "⚖️ 법률 · 민사 · 채권 서식" },
  { key: "정부", label: "🏛️ 정부 · 공공 민원 서식" },
];

export default async function DocsPage() {
  const summaries = await getAllTemplateSummariesServer();

  const grouped = new Map<string, TemplateSummary[]>();
  const categoryCounts: Record<string, number> = {};
  for (const group of DIRECTORY_GROUPS) {
    grouped.set(group.key, []);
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

      {/* 검색엔진 크롤러 및 사용자를 위한 전체 무료 서식 표준 <a href> 디렉토리 (CSS 클래스 + content-visibility 최적화) */}
      <section
        id="all-forms-directory"
        aria-label="카테고리별 전체 무료 서식 디렉토리"
        className="container no-print form-dir-section"
      >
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
            {DIRECTORY_GROUPS.map((group) => {
              const items = grouped.get(group.key) || [];
              if (items.length === 0) return null;
              return (
                <div key={group.key} className="form-dir-group">
                  <h3 className="form-dir-group-title">
                    {group.label}{" "}
                    <span className="form-dir-group-cnt">({items.length})</span>
                  </h3>
                  <div className="form-dir-links">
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
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
