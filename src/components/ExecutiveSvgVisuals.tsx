import React from "react";

export function TrustShieldSvg({
  size = 20,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`exec-svg-anim ${className}`.trim()}
    >
      <path
        d="M12 2.5L4.5 5.6V11.4C4.5 16.3 7.7 20.6 12 22C16.3 20.6 19.5 16.3 19.5 11.4V5.6L12 2.5Z"
        fill="var(--color-primary-light)"
        stroke="var(--color-primary)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M8.8 12.1L11 14.3L15.6 9.7"
        stroke="var(--color-primary)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="exec-svg-draw"
        style={{ "--svg-path-len": 24 } as React.CSSProperties}
      />
    </svg>
  );
}

export function SolutionMiniSvg({
  kind,
}: {
  kind: "due-diligence" | "brand-verify" | "smart-contract" | "market-intel";
}) {
  if (kind === "due-diligence") {
    return (
      <svg width={52} height={52} viewBox="0 0 52 52" fill="none" aria-hidden="true" className="exec-svg-anim">
        <circle cx="26" cy="26" r="19" stroke="var(--color-border)" strokeWidth="1.5" strokeDasharray="3 3" />
        <circle cx="26" cy="26" r="12" stroke="var(--color-primary)" strokeOpacity="0.35" strokeWidth="1.5" />
        <path
          d="M26 7V26L39.5 19"
          stroke="var(--color-primary)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="exec-svg-draw-loop"
          style={{ "--svg-path-len": 40 } as React.CSSProperties}
        />
        <path
          d="M26 14L17 17.6V24.6C17 30.2 20.8 35.2 26 36.8C31.2 35.2 35 30.2 35 24.6V17.6L26 14Z"
          fill="var(--color-primary-light)"
          stroke="var(--color-primary)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="37" cy="15" r="3.2" fill="var(--color-success)" className="exec-svg-pulse" />
      </svg>
    );
  }

  if (kind === "brand-verify") {
    return (
      <svg width={52} height={52} viewBox="0 0 52 52" fill="none" aria-hidden="true" className="exec-svg-anim">
        <path
          d="M26 7L12 12.6V23.8C12 33.1 17.9 41.3 26 44.2C34.1 41.3 40 33.1 40 23.8V12.6L26 7Z"
          fill="var(--color-primary-light)"
          stroke="var(--color-primary)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect
          x="19.5"
          y="23"
          width="13"
          height="10.5"
          rx="2.5"
          fill="var(--bg-color-card)"
          stroke="var(--color-primary)"
          strokeWidth="1.8"
        />
        <path
          d="M22.2 23V20.2C22.2 18.1 23.9 16.4 26 16.4C28.1 16.4 29.8 18.1 29.8 20.2V23"
          stroke="var(--color-primary)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M23.2 28.2L25.1 30.1L29 26.2"
          stroke="var(--color-success)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="exec-svg-draw-loop"
          style={{ "--svg-path-len": 20 } as React.CSSProperties}
        />
      </svg>
    );
  }

  if (kind === "smart-contract") {
    return (
      <svg width={52} height={52} viewBox="0 0 52 52" fill="none" aria-hidden="true" className="exec-svg-anim">
        <rect
          x="11"
          y="8"
          width="26"
          height="34"
          rx="4"
          fill="var(--bg-color-card)"
          stroke="var(--color-border)"
          strokeWidth="1.8"
        />
        <path d="M17 16H31M17 22H28" stroke="var(--color-text-desc)" strokeWidth="1.8" strokeLinecap="round" />
        <path
          d="M16.5 32.5C18.8 29.2 20.8 34.4 23.4 30.8C25.2 28.3 26.6 33.2 29.5 31.2L32.5 30.5"
          stroke="var(--color-primary)"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="exec-svg-draw-loop"
          style={{ "--svg-path-len": 36 } as React.CSSProperties}
        />
        <path
          d="M34.5 28.5L42 21L44.5 23.5L37 31L33.2 32.2L34.5 28.5Z"
          fill="var(--color-primary-light)"
          stroke="var(--color-primary)"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg width={52} height={52} viewBox="0 0 52 52" fill="none" aria-hidden="true" className="exec-svg-anim">
      <rect
        x="8"
        y="10"
        width="36"
        height="32"
        rx="6"
        fill="var(--bg-color-card)"
        stroke="var(--color-border)"
        strokeWidth="1.7"
      />
      <rect x="14" y="29" width="5" height="8" rx="1.5" fill="var(--color-primary-light)" stroke="var(--color-primary)" strokeWidth="1.3" className="exec-svg-bar" />
      <rect
        x="23.5"
        y="24"
        width="5"
        height="13"
        rx="1.5"
        fill="var(--color-primary-light)"
        stroke="var(--color-primary)"
        strokeWidth="1.3"
        className="exec-svg-bar"
        style={{ animationDelay: "0.4s" }}
      />
      <rect
        x="33"
        y="19"
        width="5"
        height="18"
        rx="1.5"
        fill="var(--color-primary)"
        className="exec-svg-bar"
        style={{ animationDelay: "0.8s" }}
      />
      <path
        d="M14 23L22 18.5L29 20.5L38 14"
        stroke="var(--color-success)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="exec-svg-draw-loop"
        style={{ "--svg-path-len": 40 } as React.CSSProperties}
      />
    </svg>
  );
}

export function ExecutiveHeroVisual() {
  return (
    <svg
      viewBox="0 0 560 400"
      fill="none"
      role="img"
      aria-label="마음데이타 BIZ 엔진과 국세청, 금융위 DART, 국민연금, 조달청·특허 실시간 연동 인텔리전스 콘솔"
      style={{ display: "block", width: "100%", height: "auto" }}
      className="exec-svg-anim"
    >
      <title>마음데이타 BIZ 인텔리전스 콘솔</title>
      <defs>
        <linearGradient id="execCenterGrad" x1="190" y1="130" x2="370" y2="255" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#3182f6" />
        </linearGradient>
        <linearGradient id="execChartAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3182f6" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#3182f6" stopOpacity="0" />
        </linearGradient>
        <pattern id="execDotGrid" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="var(--color-border)" opacity="0.65" />
        </pattern>
      </defs>

      {/* 배경 그리드 */}
      <rect x="8" y="8" width="544" height="384" rx="20" fill="var(--bg-color-main)" stroke="var(--color-border)" strokeWidth="1.2" />
      <rect x="16" y="16" width="528" height="368" rx="16" fill="url(#execDotGrid)" opacity="0.7" />

      {/* 상단 콘솔 상태 바 */}
      <rect x="24" y="24" width="512" height="34" rx="10" fill="var(--bg-color-card)" stroke="var(--color-border)" strokeWidth="1" />
      <circle cx="42" cy="41" r="4.5" fill="#2dca73" className="exec-svg-pulse" />
      <text x="54" y="45" fill="var(--color-text-main)" fontSize="11" fontWeight="800">
        PUBLIC DATA &amp; B2B GOVERNANCE CONSOLE
      </text>
      <rect x="422" y="31" width="102" height="20" rx="10" fill="var(--color-primary-light)" />
      <text x="473" y="44.5" textAnchor="middle" fill="var(--color-primary)" fontSize="10" fontWeight="800">
        4대 기관 실시간 연동
      </text>

      {/* 중앙 엔진과 4대 기관 연결 스트림 */}
      <path
        d="M148 112 C188 112, 196 156, 224 166"
        stroke="var(--color-primary)"
        strokeWidth="2"
        strokeLinecap="round"
        className="exec-svg-flow"
      />
      <path
        d="M412 112 C372 112, 364 156, 336 166"
        stroke="var(--color-primary)"
        strokeWidth="2"
        strokeLinecap="round"
        className="exec-svg-flow"
      />
      <path
        d="M148 258 C188 258, 198 220, 224 208"
        stroke="var(--color-success)"
        strokeWidth="2"
        strokeLinecap="round"
        className="exec-svg-flow"
      />
      <path
        d="M412 258 C372 258, 362 220, 336 208"
        stroke="var(--color-primary)"
        strokeWidth="2"
        strokeLinecap="round"
        className="exec-svg-flow"
      />

      {/* 노드 1: 국세청 실시간 검증 */}
      <g>
        <rect x="24" y="78" width="136" height="62" rx="14" fill="var(--bg-color-card)" stroke="var(--color-border)" strokeWidth="1.2" />
        <circle cx="42" cy="98" r="7" fill="var(--color-success-bg)" stroke="var(--color-success)" strokeWidth="1.4" />
        <path d="M39 98L41.2 100.2L45.2 96.2" stroke="var(--color-success)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <text x="55" y="102" fill="var(--color-text-main)" fontSize="11.5" fontWeight="800">
          국세청 실시간 검증
        </text>
        <text x="36" y="123" fill="var(--color-text-desc)" fontSize="9.8" fontWeight="600">
          계속·휴업·폐업 · 과세유형
        </text>
      </g>

      {/* 노드 2: 금융위·DART 공시 */}
      <g>
        <rect x="400" y="78" width="136" height="62" rx="14" fill="var(--bg-color-card)" stroke="var(--color-border)" strokeWidth="1.2" />
        <circle cx="418" cy="98" r="7" fill="var(--color-primary-light)" stroke="var(--color-primary)" strokeWidth="1.4" />
        <path d="M415 98H421M418 95V101" stroke="var(--color-primary)" strokeWidth="1.5" strokeLinecap="round" />
        <text x="431" y="102" fill="var(--color-text-main)" fontSize="11.5" fontWeight="800">
          금융위·DART 공시
        </text>
        <text x="412" y="123" fill="var(--color-text-desc)" fontSize="9.8" fontWeight="600">
          결산 재무 · 영업이익 추이
        </text>
      </g>

      {/* 노드 3: 국민연금 고용·연봉 */}
      <g>
        <rect x="24" y="226" width="136" height="62" rx="14" fill="var(--bg-color-card)" stroke="var(--color-border)" strokeWidth="1.2" />
        <circle cx="42" cy="246" r="7" fill="var(--color-primary-light)" stroke="var(--color-primary)" strokeWidth="1.4" />
        <circle cx="42" cy="246" r="2.6" fill="var(--color-primary)" className="exec-svg-pulse" />
        <text x="55" y="250" fill="var(--color-text-main)" fontSize="11.5" fontWeight="800">
          국민연금 고용·연봉
        </text>
        <text x="36" y="271" fill="var(--color-text-desc)" fontSize="9.8" fontWeight="600">
          상시근로자 · 월별 입퇴사
        </text>
      </g>

      {/* 노드 4: 조달청·특허 IP */}
      <g>
        <rect x="400" y="226" width="136" height="62" rx="14" fill="var(--bg-color-card)" stroke="var(--color-border)" strokeWidth="1.2" />
        <circle cx="418" cy="246" r="7" fill="var(--color-primary-light)" stroke="var(--color-primary)" strokeWidth="1.4" />
        <path d="M415 246L418 243L421 246L418 249Z" fill="var(--color-primary)" />
        <text x="431" y="250" fill="var(--color-text-main)" fontSize="11.5" fontWeight="800">
          조달청·특허 IP
        </text>
        <text x="412" y="271" fill="var(--color-text-desc)" fontSize="9.8" fontWeight="600">
          나라장터 입찰 · 특허 자산
        </text>
      </g>

      {/* 중앙 허브: MaumData BIZ Engine */}
      <g className="exec-svg-float">
        <rect x="196" y="132" width="168" height="114" rx="20" fill="url(#execCenterGrad)" />
        <rect x="200" y="136" width="160" height="106" rx="17" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
        {/* 공식 인증 방패 배지 */}
        <path
          d="M280 148L265 154V165.4C265 175.4 271.4 184.2 280 187.4C288.6 184.2 295 175.4 295 165.4V154L280 148Z"
          fill="rgba(255,255,255,0.16)"
          stroke="#ffffff"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M273.5 167.2L278 171.7L287 162.7"
          stroke="#6ee7b7"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="exec-svg-draw-loop"
          style={{ "--svg-path-len": 26 } as React.CSSProperties}
        />
        <text x="280" y="207" textAnchor="middle" fill="#ffffff" fontSize="13.5" fontWeight="800">
          MaumData BIZ Engine
        </text>
        <text x="280" y="226" textAnchor="middle" fill="#dbeafe" fontSize="10" fontWeight="600">
          공식 검증 · 리스크 스코어링
        </text>
      </g>

      {/* 하단 좌측: 실시간 경영 지표 미니 차트 카드 */}
      <g>
        <rect x="24" y="302" width="252" height="78" rx="14" fill="var(--bg-color-card)" stroke="var(--color-border)" strokeWidth="1.2" />
        <text x="38" y="322" fill="var(--color-text-main)" fontSize="10.8" fontWeight="800">
          실시간 재무 · 고용 추이 스냅샷
        </text>
        <circle cx="256" cy="318" r="4" fill="var(--color-success)" className="exec-svg-pulse" />

        {/* 성장 막대 바 */}
        <rect x="38" y="352" width="12" height="16" rx="3" fill="var(--color-primary-light)" className="exec-svg-bar" />
        <rect x="55" y="346" width="12" height="22" rx="3" fill="var(--color-primary-light)" className="exec-svg-bar" style={{ animationDelay: "0.25s" }} />
        <rect x="72" y="340" width="12" height="28" rx="3" fill="var(--color-primary-light)" className="exec-svg-bar" style={{ animationDelay: "0.5s" }} />
        <rect x="89" y="333" width="12" height="35" rx="3" fill="var(--color-primary)" className="exec-svg-bar" style={{ animationDelay: "0.75s" }} />

        {/* 우측 상승 추세선 */}
        <path
          d="M122 364 L148 354 L175 358 L206 341 L234 344 L258 329 L258 368 L122 368 Z"
          fill="url(#execChartAreaGrad)"
        />
        <path
          d="M122 364 L148 354 L175 358 L206 341 L234 344 L258 329"
          stroke="var(--color-primary)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="exec-svg-draw-loop"
          style={{ "--svg-path-len": 160 } as React.CSSProperties}
        />
        <circle cx="258" cy="329" r="3.5" fill="var(--color-primary)" />
      </g>

      {/* 하단 우측: 기업 공식 인증 + 전자계약 서명 카드 */}
      <g>
        <rect x="288" y="302" width="248" height="78" rx="14" fill="var(--bg-color-card)" stroke="var(--color-border)" strokeWidth="1.2" />
        <text x="304" y="322" fill="var(--color-text-main)" fontSize="10.8" fontWeight="800">
          공식 기업 인증 · 비대면 전자계약
        </text>
        <rect x="304" y="333" width="96" height="34" rx="8" fill="var(--bg-color-main)" stroke="var(--color-border)" strokeWidth="1" />
        <text x="352" y="347" textAnchor="middle" fill="var(--color-primary)" fontSize="9.5" fontWeight="800">
          OFFICIAL BADGE
        </text>
        <text x="352" y="360" textAnchor="middle" fill="var(--color-text-desc)" fontSize="8.8" fontWeight="700">
          공식 프로필 · 비공개 제어
        </text>

        {/* 전자 서명 패드 */}
        <rect x="408" y="333" width="114" height="34" rx="8" fill="var(--bg-color-main)" stroke="var(--color-border)" strokeWidth="1" />
        <path
          d="M420 354 C428 340, 434 360, 444 346 C451 336, 456 356, 466 348 C472 343, 478 352, 488 349 L508 349"
          stroke="var(--color-primary)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="exec-svg-draw-loop"
          style={{ "--svg-path-len": 130 } as React.CSSProperties}
        />
      </g>
    </svg>
  );
}
