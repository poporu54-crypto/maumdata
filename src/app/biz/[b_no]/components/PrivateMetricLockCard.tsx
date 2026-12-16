import React from "react";

export type PrivateMetricKind = "salary" | "financials" | "valuation";

interface PrivateMetricLockCardProps {
  kind: PrivateMetricKind;
  companyName: string;
}

const KIND_COPY: Record<
  PrivateMetricKind,
  { badge: string; title: string; sectionLabel: string }
> = {
  salary: {
    badge: "급여·연봉 비공개",
    title: "평균 연봉 · 급여 정보 비공개",
    sectionLabel: "평균 연봉 및 급여 지표 비공개 안내",
  },
  financials: {
    badge: "재무실적 비공개",
    title: "상세 재무실적 · 손익 지표 비공개",
    sectionLabel: "상세 재무실적 및 손익 지표 비공개 안내",
  },
  valuation: {
    badge: "밸류에이션 비공개",
    title: "주가 · 시가총액 밸류에이션 비공개",
    sectionLabel: "주가 및 시가총액 밸류에이션 비공개 안내",
  },
};

export default function PrivateMetricLockCard({
  kind,
  companyName,
}: PrivateMetricLockCardProps) {
  const copy = KIND_COPY[kind];

  return (
    <section
      aria-label={`${companyName} ${copy.sectionLabel}`}
      className="card"
      style={{
        padding: "26px 28px",
        border: "1px solid var(--color-border)",
        backgroundColor: "var(--bg-color-card)",
        display: "flex",
        alignItems: "flex-start",
        gap: "16px",
      }}
    >
      <div
        aria-hidden="true"
        style={{
          width: "44px",
          height: "44px",
          borderRadius: "12px",
          backgroundColor: "var(--bg-color-main)",
          border: "1px solid var(--color-border)",
          color: "var(--color-text-sub)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M12 2.5L5 5.6V11.3C5 15.8 8 19.9 12 21.2C16 19.9 19 15.8 19 11.3V5.6L12 2.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <rect
            x="9.2"
            y="11"
            width="5.6"
            height="4.4"
            rx="1.1"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path
            d="M10.4 11V9.7C10.4 8.8 11.1 8.1 12 8.1C12.9 8.1 13.6 8.8 13.6 9.7V11"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: "0.72rem",
              fontWeight: 800,
              padding: "3px 9px",
              borderRadius: "999px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              color: "var(--color-text-sub)",
            }}
          >
            {copy.badge}
          </span>
          <span
            style={{
              fontSize: "0.74rem",
              fontWeight: 700,
              color: "var(--color-info-text)",
            }}
          >
            ✓ 기업 공식 인증 비공개 설정
          </span>
        </div>

        <h2
          style={{
            margin: 0,
            fontSize: "1.08rem",
            fontWeight: 800,
            color: "var(--color-text-main)",
            lineHeight: 1.35,
            wordBreak: "keep-all",
          }}
        >
          {copy.title}
        </h2>

        <p
          style={{
            margin: 0,
            fontSize: "0.86rem",
            color: "var(--color-text-sub)",
            lineHeight: 1.62,
            wordBreak: "keep-all",
          }}
        >
          기업 공식 인증 관리자의 요청에 따라 해당 금액 지표는 비공개 처리되었습니다. 마음데이타는
          공공데이터 원천 정보의 임의 수정을 허용하지 않으며, 투명한 비공개 전환 기능만 제공합니다.
        </p>
      </div>
    </section>
  );
}
