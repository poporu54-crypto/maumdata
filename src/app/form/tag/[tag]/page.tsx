import React, { cache } from "react";
import Link from "next/link";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTagTemplateSummariesServer } from "@/lib/formSummaries";
import AdSpace from "@/components/AdSpace";
import JsonLd from "@/components/JsonLd";
import { CANONICAL_FORM_TAGS, buildFormTagJsonLd } from "@/lib/structuredData";
import { buildPageMetadata } from "@/lib/seoMetadata";

export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

function safeDecodeTag(rawTag: string): string {
  try {
    return decodeURIComponent(rawTag);
  } catch {
    return rawTag;
  }
}

const loadTagSummariesCached = cache(async (decodedTag: string) => {
  return getTagTemplateSummariesServer(decodedTag);
});

interface TagPageProps {
  params: Promise<{ tag: string }>;
}

export async function generateMetadata(props: TagPageProps): Promise<Metadata> {
  const { tag } = await props.params;
  const decodedTag = safeDecodeTag(tag);
  const canonicalPath = `/form/tag/${encodeURIComponent(decodedTag)}`;
  const matched = await loadTagSummariesCached(decodedTag);
  const isCanonicalTag = CANONICAL_FORM_TAGS.includes(decodedTag);
  if (!isCanonicalTag && matched.length === 0) {
    notFound();
  }
  const shouldNoIndex = matched.length === 0 || !isCanonicalTag;

  return buildPageMetadata({
    title: `무료 ${decodedTag} 서식 양식 모음`,
    description: `${decodedTag} 관련 추천 표준 문서 양식들을 모았습니다. 회원가입이나 설치 없이 웹에서 바로 내용을 기입하고 깔끔한 A4 PDF로 다운로드 및 즉시 인쇄를 진행해보세요.`,
    path: canonicalPath,
    ogTitle: `무료 ${decodedTag} 서식 양식 모음 | 마음데이타 FORM`,
    ogDescription: `${decodedTag} 관련 행정/법률/노무 서식을 웹에서 직접 작성하고 출력해보세요.`,
    keywords: [decodedTag, `${decodedTag} 양식`, `${decodedTag} 서식`, "무료서식", "마음데이타"],
    ...(shouldNoIndex
      ? {
          robots: {
            index: false,
            follow: true,
          },
        }
      : {}),
  });
}

export default async function TagPage(props: TagPageProps) {
  const { tag } = await props.params;
  const decodedTag = safeDecodeTag(tag);
  const matchedTemplates = await loadTagSummariesCached(decodedTag);
  const isCanonicalTag = CANONICAL_FORM_TAGS.includes(decodedTag);
  if (!isCanonicalTag && matchedTemplates.length === 0) {
    notFound();
  }
  const tagJsonLd = buildFormTagJsonLd(decodedTag, matchedTemplates);

  return (
    <div className="animate-fade-in" style={{ padding: "36px 0 64px 0" }}>
      <div className="container">
      <JsonLd data={tagJsonLd} />

      <div style={{ marginBottom: "28px" }}>
        <div>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              backgroundColor: "var(--color-primary-light)",
              color: "var(--color-primary)",
              padding: "5px 13px",
              borderRadius: "999px",
              fontSize: "0.8rem",
              fontWeight: 800,
              marginBottom: "12px",
            }}
          >
            테마별 무료 서식 큐레이션
          </span>
        </div>

        <h1
          style={{
            fontSize: "2.1rem",
            fontWeight: 850,
            color: "var(--color-text-main)",
            letterSpacing: "-0.03em",
            margin: "0 0 10px 0",
            wordBreak: "keep-all",
          }}
        >
          &apos;{decodedTag}&apos; 관련 추천 서식
        </h1>
        <p
          style={{
            fontSize: "1rem",
            color: "var(--color-text-sub)",
            lineHeight: 1.6,
            margin: 0,
            maxWidth: "700px",
            wordBreak: "keep-all",
          }}
        >
          {decodedTag} 키워드와 관련된 표준 행정, 민원, 법률 및 노무 서식들입니다. 필요한 서식을 클릭하여 실시간으로 내용을 기입해보세요.
        </p>
      </div>

      <AdSpace format="auto" minHeight={100} style={{ width: "100%", margin: "0 auto 32px auto" }} />

      <div style={{ marginBottom: "56px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
          <h2 style={{ fontSize: "1.25rem", fontWeight: 800, color: "var(--color-text-main)", margin: 0 }}>
            📄 서식 검색 결과 ({matchedTemplates.length}개)
          </h2>
        </div>

        {matchedTemplates.length > 0 ? (
          <div className="docs-grid">
            {matchedTemplates.map((tpl) => {
              const categoryBadge =
                tpl.category === "노무"
                  ? "📋 노무"
                  : tpl.category === "행정"
                    ? "📂 행정"
                    : tpl.category === "재무"
                      ? "💰 재무"
                      : tpl.category === "법률"
                        ? "⚖️ 법률"
                        : tpl.category === "정부"
                          ? "🏛️ 정부"
                          : "🤝 계약";

              return (
                <div
                  key={tpl.id}
                  className="doc-card"
                  style={{ position: "relative", display: "flex", flexDirection: "column" }}
                >
                  {tpl.popular && (
                    <span
                      style={{
                        position: "absolute",
                        top: "16px",
                        right: "16px",
                        backgroundColor: "var(--color-warning)",
                        color: "#ffffff",
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "4px",
                      }}
                    >
                      인기
                    </span>
                  )}

                  <span
                    style={{
                      fontSize: "0.75rem",
                      color: "var(--color-primary)",
                      fontWeight: 700,
                      marginBottom: "6px",
                      display: "inline-block",
                    }}
                  >
                    {categoryBadge}
                  </span>

                  <Link
                    href={`/form/${tpl.id}`}
                    prefetch={false}
                    className="doc-card-title"
                    style={{
                      fontSize: "1.1rem",
                      textDecoration: "none",
                      display: "block",
                      color: "var(--color-text-main)",
                    }}
                  >
                    {tpl.title}
                  </Link>
                  <div className="doc-card-desc" style={{ minHeight: "60px", marginBottom: "16px" }}>
                    {tpl.desc}
                  </div>

                  {tpl.fieldLabels.length > 0 && (
                    <div style={{ marginBottom: "20px" }}>
                      <div
                        style={{
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          color: "var(--color-text-desc)",
                          marginBottom: "6px",
                        }}
                      >
                        포함되는 표준 항목:
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                        {tpl.fieldLabels.map((label, i) => (
                          <span
                            key={i}
                            style={{
                              backgroundColor: "var(--bg-color-main)",
                              border: "1px solid var(--color-border)",
                              color: "var(--color-text-sub)",
                              fontSize: "0.7rem",
                              padding: "1px 6px",
                              borderRadius: "4px",
                            }}
                          >
                            {label}
                          </span>
                        ))}
                        {tpl.totalFields > 4 && (
                          <span style={{ fontSize: "0.7rem", color: "var(--color-text-desc)", padding: "1px 4px" }}>
                            외 {tpl.totalFields - 4}개
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="doc-card-actions" style={{ marginTop: "auto" }}>
                    <Link
                      href={`/form/${tpl.id}`}
                      prefetch={false}
                      className="btn-card-action primary"
                      style={{ display: "block" }}
                    >
                      ✍️ 웹에서 작성 &amp; PDF 저장
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              textAlign: "center",
              padding: "60px 24px",
              backgroundColor: "var(--bg-color-card)",
              borderRadius: "16px",
              border: "1.5px dashed var(--color-border)",
            }}
          >
            <p style={{ color: "var(--color-text-sub)", fontSize: "1rem", marginBottom: "16px" }}>
              현재 &apos;{decodedTag}&apos; 관련 등록된 서식이 없거나 제작 중입니다.
            </p>
            <Link
              href="/form"
              prefetch={false}
              className="btn-primary"
              style={{
                display: "inline-block",
                fontSize: "0.9rem",
                padding: "10px 24px",
                textDecoration: "none",
              }}
            >
              ← 전체 무료 서식 센터에서 검색하기
            </Link>
          </div>
        )}
      </div>

      <AdSpace format="auto" minHeight={250} style={{ width: "100%", marginTop: "32px" }} />
      </div>
    </div>
  );
}
