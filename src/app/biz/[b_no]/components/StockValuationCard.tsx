import React from "react";

export interface StockValuationCardProps {
  companyName: string;
  stockCode?: string | null;
  isinCode?: string | null;
  marketBoard?: string | null;
  stockPrice?: number | null; // 원
  stockPriceChange?: number | null; // 원
  stockPriceChangeRate?: number | null; // %
  marketCap?: number | null; // 원
  stockTradeVolume?: number | null; // 주
  stockListedShares?: number | null; // 주
  stockPriceDate?: string | null; // YYYYMMDD
  latestNetIncomeEok?: number | null; // 억 원 (실제 결산 당기순이익)
  latestEquityEok?: number | null; // 억 원 (실제 결산 자본총계)
  latestFinanceYear?: number | null;
}

function formatMarketCapWon(won: number): string {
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

function formatDotDate(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/[^0-9]/g, "");
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 8)}`;
  }
  return null;
}

function getBoardBadgeStyle(board: string): { color: string; bg: string; border: string } {
  const upper = board.toUpperCase();
  if (upper === "KOSPI") {
    return {
      color: "var(--color-info-text)",
      bg: "var(--color-info-bg)",
      border: "var(--color-info-border)",
    };
  }
  if (upper === "KOSDAQ") {
    return {
      color: "var(--color-success-text)",
      bg: "var(--color-success-bg)",
      border: "var(--color-success-border)",
    };
  }
  return {
    color: "var(--color-text-sub)",
    bg: "var(--bg-color-main)",
    border: "var(--color-border)",
  };
}

export default function StockValuationCard({
  companyName,
  stockCode,
  isinCode,
  marketBoard,
  stockPrice,
  stockPriceChange,
  stockPriceChangeRate,
  marketCap,
  stockTradeVolume,
  stockListedShares,
  stockPriceDate,
  latestNetIncomeEok,
  latestEquityEok,
  latestFinanceYear,
}: StockValuationCardProps) {
  const hasMarketCap = marketCap != null && Number.isFinite(marketCap) && marketCap > 0;
  const hasStockPrice = stockPrice != null && Number.isFinite(stockPrice) && stockPrice > 0;

  if (!hasMarketCap && !hasStockPrice) {
    return null;
  }

  const cleanStockCode = stockCode && stockCode.trim() ? stockCode.trim() : null;
  const cleanIsinCode = isinCode && isinCode.trim() ? isinCode.trim() : null;
  const cleanBoard = marketBoard && marketBoard.trim() ? marketBoard.trim().toUpperCase() : null;
  const priceDateDot = formatDotDate(stockPriceDate);

  const hasChange =
    stockPriceChange != null && Number.isFinite(stockPriceChange);
  const hasChangeRate =
    stockPriceChangeRate != null && Number.isFinite(stockPriceChangeRate);

  const directionValue = hasChange
    ? (stockPriceChange as number)
    : hasChangeRate
      ? (stockPriceChangeRate as number)
      : 0;

  // 한국 KRX 시세 관례: 상승 빨강, 하락 파랑, 보합 중립 회색 (라이트/다크 WCAG AA 대비 보장)
  const changeTone =
    directionValue > 0
      ? {
          icon: "▲",
          color: "var(--color-danger-text)",
          bg: "var(--color-danger-bg)",
          border: "var(--color-danger-border)",
        }
      : directionValue < 0
        ? {
            icon: "▼",
            color: "var(--color-info-text)",
            bg: "var(--color-info-bg)",
            border: "var(--color-info-border)",
          }
        : {
            icon: "-",
            color: "var(--color-text-sub)",
            bg: "var(--bg-color-card)",
            border: "var(--color-border)",
          };

  const changeParts: string[] = [];
  if (hasChange) {
    const absChange = Math.abs(Math.round(stockPriceChange as number));
    changeParts.push(
      directionValue === 0
        ? "0원"
        : `${changeTone.icon} ${absChange.toLocaleString("ko-KR")}원`
    );
  }
  if (hasChangeRate) {
    const rateNum = stockPriceChangeRate as number;
    const rateSign = rateNum > 0 ? "+" : rateNum < 0 ? "-" : "";
    const formattedRate = `${rateSign}${Math.abs(rateNum).toFixed(2)}%`;
    changeParts.push(hasChange ? `(${formattedRate})` : `${directionValue !== 0 ? `${changeTone.icon} ` : ""}${formattedRate}`);
  }
  const changePillLabel = changeParts.join(" ");

  const perValue =
    hasMarketCap &&
    latestNetIncomeEok != null &&
    Number.isFinite(latestNetIncomeEok) &&
    latestNetIncomeEok > 0
      ? (marketCap as number) / (latestNetIncomeEok * 1e8)
      : null;
  const validPer =
    perValue !== null && Number.isFinite(perValue) && perValue > 0 && perValue < 100_000
      ? perValue
      : null;

  const pbrValue =
    hasMarketCap &&
    latestEquityEok != null &&
    Number.isFinite(latestEquityEok) &&
    latestEquityEok > 0
      ? (marketCap as number) / (latestEquityEok * 1e8)
      : null;
  const validPbr =
    pbrValue !== null && Number.isFinite(pbrValue) && pbrValue > 0 && pbrValue < 10_000
      ? pbrValue
      : null;

  const hasTradeVolume =
    stockTradeVolume != null && Number.isFinite(stockTradeVolume) && stockTradeVolume > 0;
  const hasListedShares =
    stockListedShares != null && Number.isFinite(stockListedShares) && stockListedShares > 0;

  const boardStyle = cleanBoard ? getBoardBadgeStyle(cleanBoard) : null;

  return (
    <section
      id="section-stock-valuation"
      aria-label={`${companyName} KRX 주가 시가총액 밸류에이션`}
      className="card"
      style={{
        padding: "26px 28px",
        display: "flex",
        flexDirection: "column",
        gap: "18px",
        scrollMarginTop: "136px",
        border: "1px solid var(--color-border)",
      }}
    >
      {/* 헤더 영역 (시맨틱 <header>) */}
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <h2
            style={{
              fontSize: "1.12rem",
              fontWeight: 850,
              color: "var(--color-text-main)",
              margin: 0,
              letterSpacing: "-0.015em",
            }}
          >
            📈 KRX 주가 · 시가총액 · 밸류에이션
          </h2>
          {cleanBoard && boardStyle && (
            <span
              style={{
                fontSize: "0.72rem",
                fontWeight: 800,
                padding: "3px 8px",
                borderRadius: "6px",
                color: boardStyle.color,
                backgroundColor: boardStyle.bg,
                border: `1px solid ${boardStyle.border}`,
                letterSpacing: "0.02em",
              }}
            >
              {cleanBoard}
            </span>
          )}
          {cleanStockCode && (
            <span
              style={{
                fontSize: "0.73rem",
                fontWeight: 800,
                padding: "3px 8px",
                borderRadius: "6px",
                color: "var(--color-text-main)",
                backgroundColor: "var(--bg-color-main)",
                border: "1px solid var(--color-border)",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              종목코드 {cleanStockCode}
            </span>
          )}
        </div>

        {priceDateDot && (
          <span
            style={{
              fontSize: "0.75rem",
              fontWeight: 700,
              color: "var(--color-text-sub)",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              padding: "4px 10px",
              borderRadius: "999px",
              fontVariantNumeric: "tabular-nums",
              whiteSpace: "nowrap",
            }}
          >
            {priceDateDot} 장마감 기준
          </span>
        )}
      </header>

      {/* 메인 KPI 그리드 (시맨틱 <dl>/<dt>/<dd>로 자동 광고 카드 침투 방지) */}
      <dl
        style={{
          margin: 0,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "12px",
        }}
      >
        {hasStockPrice && (
          <div
            style={{
              padding: "16px",
              borderRadius: "14px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <dt style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              기준 종가
            </dt>
            <dd
              style={{
                margin: 0,
                fontSize: "1.32rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                letterSpacing: "-0.02em",
                fontVariantNumeric: "tabular-nums",
                lineHeight: 1.2,
              }}
            >
              {Math.round(stockPrice as number).toLocaleString("ko-KR")}
              <span style={{ fontSize: "0.86rem", fontWeight: 700, marginLeft: "2px" }}>원</span>
            </dd>
            {changePillLabel && (
              <dd style={{ margin: 0 }}>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "3px 8px",
                    borderRadius: "6px",
                    fontSize: "0.74rem",
                    fontWeight: 800,
                    color: changeTone.color,
                    backgroundColor: changeTone.bg,
                    border: `1px solid ${changeTone.border}`,
                    fontVariantNumeric: "tabular-nums",
                    whiteSpace: "nowrap",
                  }}
                >
                  {changePillLabel}
                </span>
              </dd>
            )}
          </div>
        )}

        {hasMarketCap && (
          <div
            style={{
              padding: "16px",
              borderRadius: "14px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <dt style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              시가총액
            </dt>
            <dd
              style={{
                margin: 0,
                fontSize: "1.24rem",
                fontWeight: 850,
                color: "var(--color-primary)",
                letterSpacing: "-0.02em",
                fontVariantNumeric: "tabular-nums",
                lineHeight: 1.25,
                wordBreak: "keep-all",
              }}
            >
              {formatMarketCapWon(marketCap as number)}
            </dd>
            <dd style={{ margin: 0, fontSize: "0.73rem", fontWeight: 600, color: "var(--color-text-desc)" }}>
              KRX 보통주 종가 기준
            </dd>
          </div>
        )}

        {validPer !== null && (
          <div
            style={{
              padding: "16px",
              borderRadius: "14px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <dt style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              PER (주가수익비율)
            </dt>
            <dd
              style={{
                margin: 0,
                fontSize: "1.32rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                letterSpacing: "-0.02em",
                fontVariantNumeric: "tabular-nums",
                lineHeight: 1.2,
              }}
            >
              {validPer.toLocaleString("ko-KR", {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              })}
              <span style={{ fontSize: "0.86rem", fontWeight: 700, marginLeft: "2px" }}>배</span>
            </dd>
            <dd style={{ margin: 0, fontSize: "0.73rem", fontWeight: 600, color: "var(--color-text-desc)" }}>
              {latestFinanceYear ? `${latestFinanceYear}년 순이익 기준` : "최근 결산 순이익 기준"}
            </dd>
          </div>
        )}

        {validPbr !== null && (
          <div
            style={{
              padding: "16px",
              borderRadius: "14px",
              backgroundColor: "var(--bg-color-main)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: "8px",
            }}
          >
            <dt style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--color-text-desc)" }}>
              PBR (주가순자산비율)
            </dt>
            <dd
              style={{
                margin: 0,
                fontSize: "1.32rem",
                fontWeight: 850,
                color: "var(--color-text-main)",
                letterSpacing: "-0.02em",
                fontVariantNumeric: "tabular-nums",
                lineHeight: 1.2,
              }}
            >
              {validPbr.toLocaleString("ko-KR", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
              <span style={{ fontSize: "0.86rem", fontWeight: 700, marginLeft: "2px" }}>배</span>
            </dd>
            <dd style={{ margin: 0, fontSize: "0.73rem", fontWeight: 600, color: "var(--color-text-desc)" }}>
              {latestFinanceYear ? `${latestFinanceYear}년 자본총계 기준` : "최근 결산 자본총계 기준"}
            </dd>
          </div>
        )}
      </dl>

      {/* 하단 컴팩트 거래량·상장주식수·ISIN 및 출처 안내 바 */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px 16px",
          paddingTop: "12px",
          borderTop: "1px solid var(--color-border)",
          fontSize: "0.76rem",
          color: "var(--color-text-desc)",
        }}
      >
        {(hasTradeVolume || hasListedShares || cleanIsinCode) && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "6px 14px",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {hasTradeVolume && (
              <span>
                거래량{" "}
                <strong style={{ color: "var(--color-text-sub)", fontWeight: 700 }}>
                  {Math.round(stockTradeVolume as number).toLocaleString("ko-KR")}주
                </strong>
              </span>
            )}
            {hasListedShares && (
              <span>
                상장주식수{" "}
                <strong style={{ color: "var(--color-text-sub)", fontWeight: 700 }}>
                  {Math.round(stockListedShares as number).toLocaleString("ko-KR")}주
                </strong>
              </span>
            )}
            {cleanIsinCode && (
              <span>
                ISIN{" "}
                <strong style={{ color: "var(--color-text-sub)", fontWeight: 700 }}>
                  {cleanIsinCode}
                </strong>
              </span>
            )}
          </div>
        )}

        <span style={{ fontSize: "0.73rem", color: "var(--color-text-desc)" }}>
          금융위원회 주식시세정보(KRX 일별 종가 통계 기준, 실시간 체결가 아님)
        </span>
      </div>
    </section>
  );
}
