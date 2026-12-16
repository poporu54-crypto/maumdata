import React from "react";
import JsonLd from "@/components/JsonLd";
import { buildMarketAreaHubJsonLd } from "@/lib/structuredData";
import MarketAreaHubClient, { type MarketAreaRegionInfo } from "./MarketAreaHubClient";

export const revalidate = 86400;

const MARKET_AREA_REGIONS: MarketAreaRegionInfo[] = [
  {
    id: "seoul",
    name: "서울",
    fullName: "서울특별시",
    centerLat: 37.525,
    centerLng: 126.985,
    zoom: 11,
    dongs: [
      {
        cd: "1168064000",
        name: "역삼1동",
        gu: "강남구",
        desc: "테헤란로 IT/금융 오피스 밀집 대한민국 최대 상권",
        lat: 37.4979,
        lng: 127.0276,
      },
      {
        cd: "1168065000",
        name: "역삼2동",
        gu: "강남구",
        desc: "역삼역 오피스 배후 고밀도 주상복합 혼합형 상권",
        lat: 37.5008,
        lng: 127.0365,
      },
      {
        cd: "1159062000",
        name: "사당1동",
        gu: "동작구",
        desc: "지하철 2·4호선 교통 허브 기반 남부 유동 밀집지",
        lat: 37.4765,
        lng: 126.9815,
      },
      {
        cd: "1111061500",
        name: "종로1.2.3.4가동",
        gu: "종로구",
        desc: "대기업 본사 및 역사적 전통 상업지구가 공존하는 핵심 상권",
        lat: 37.5704,
        lng: 126.9922,
      },
    ],
  },
  {
    id: "gyeonggi",
    name: "경기/인천",
    fullName: "경기도 & 인천광역시",
    centerLat: 37.425,
    centerLng: 126.95,
    zoom: 9,
    dongs: [
      {
        cd: "4113565500",
        name: "삼평동",
        gu: "성남시 분당구",
        desc: "판교테크노밸리 심장부, 국내 IT 인재들이 집결하는 상권",
        lat: 37.4021,
        lng: 127.1105,
      },
      {
        cd: "2820051000",
        name: "구월1동",
        gu: "인천 남동구",
        desc: "인천광역시청 중심의 행정·대규모 백화점 연동 상권",
        lat: 37.4475,
        lng: 126.7006,
      },
    ],
  },
  {
    id: "gangwon",
    name: "강원",
    fullName: "강원특별자치도",
    centerLat: 37.8228,
    centerLng: 128.1555,
    zoom: 8,
    dongs: [
      {
        cd: "5111066000",
        name: "퇴계동",
        gu: "춘천시",
        desc: "남춘천역세권 기반 춘천 남부 핵심 신흥 주거/상업 복합지",
        lat: 37.8596,
        lng: 127.7285,
      },
    ],
  },
  {
    id: "chungcheong",
    name: "충청",
    fullName: "대전·세종·충청도",
    centerLat: 36.5184,
    centerLng: 127.2341,
    zoom: 9,
    dongs: [
      {
        cd: "3017064000",
        name: "둔산2동",
        gu: "대전 서구",
        desc: "정부대전청사 및 행정·학원·금융가가 집약된 대전 대표 상권",
        lat: 36.3551,
        lng: 127.3838,
      },
      {
        cd: "3611056000",
        name: "보람동",
        gu: "세종특별자치시",
        desc: "세종시청 인근 금강 보행교 연동 중심상가 및 행정지구",
        lat: 36.4795,
        lng: 127.2885,
      },
      {
        cd: "4413356600",
        name: "불당1동",
        gu: "천안시 서북구",
        desc: "KTX 천안아산역 중심 불당신도시 명품 신흥 아파트 배후 상권",
        lat: 36.8095,
        lng: 127.1075,
      },
      {
        cd: "4311154500",
        name: "성안동",
        gu: "청주시 상당구",
        desc: "청주 성안길 중심 청주 전통 최대 패션 및 뷰티 번화가",
        lat: 36.6325,
        lng: 127.4895,
      },
    ],
  },
  {
    id: "gyeongsang",
    name: "경상",
    fullName: "대구·부산·울산·경상도",
    centerLat: 35.5389,
    centerLng: 128.6,
    zoom: 8,
    dongs: [
      {
        cd: "2635051000",
        name: "우1동",
        gu: "부산 해운대구",
        desc: "해운대 벡스코, 센텀·마린시티 초고층 랜드마크 부촌 상권",
        lat: 35.1631,
        lng: 129.1635,
      },
      {
        cd: "2726051000",
        name: "범어1동",
        gu: "대구 수성구",
        desc: "대구 최고의 명문 학군 및 수성구 금융·법조 오피스 중심가",
        lat: 35.8585,
        lng: 128.6285,
      },
      {
        cd: "4812353000",
        name: "상남동",
        gu: "창원시 성산구",
        desc: "창원 최고 밀집도를 지닌 대규모 엔터테인먼트 상업 타운",
        lat: 35.2215,
        lng: 128.6875,
      },
      {
        cd: "3114057000",
        name: "삼산동",
        gu: "울산 남구",
        desc: "백화점 2곳 및 아울렛이 인접한 울산 최대 교통·패션 중심지",
        lat: 35.5395,
        lng: 129.3395,
      },
      {
        cd: "4711157000",
        name: "제철동",
        gu: "포항시 남구",
        desc: "포스코 포항제철소 배후 대규모 근로자 복합 생활 상권",
        lat: 35.9895,
        lng: 129.3885,
      },
    ],
  },
  {
    id: "jeolla",
    name: "전라",
    fullName: "광주·전라도",
    centerLat: 35.1557,
    centerLng: 126.8533,
    zoom: 8,
    dongs: [
      {
        cd: "1224074500",
        name: "치평동",
        gu: "광주 서구",
        desc: "광주시청 및 상무지구 중심의 광주광역시 핵심 비즈니스 벨트",
        lat: 35.1537,
        lng: 126.8485,
      },
      {
        cd: "5211173000",
        name: "효자5동",
        gu: "전주시 완산구",
        desc: "전북도청 신시가지 인근 먹거리 쇼핑 타운 및 트렌디 소비 중심",
        lat: 35.8155,
        lng: 127.1085,
      },
      {
        cd: "1213080000",
        name: "여천동",
        gu: "여수시",
        desc: "여천역 배후 석유화학단지 초입 주거/행정 믹스 상권",
        lat: 34.7705,
        lng: 127.6885,
      },
    ],
  },
  {
    id: "jeju",
    name: "제주",
    fullName: "제주특별자치도",
    centerLat: 33.389,
    centerLng: 126.5583,
    zoom: 10,
    dongs: [
      {
        cd: "5011066000",
        name: "노형동",
        gu: "제주시",
        desc: "제주 드림타워 신흥 번화가 및 노형오거리 중심 생활 밀접 상권",
        lat: 33.4839,
        lng: 126.4781,
      },
    ],
  },
];

export default function MarketAreaHubPage() {
  const marketHubJsonLd = buildMarketAreaHubJsonLd(
    MARKET_AREA_REGIONS.flatMap((r) =>
      r.dongs.map((d) => ({ cd: d.cd, name: d.name, gu: d.gu }))
    )
  );

  return (
    <div className="animate-fade-in" style={{ padding: "36px 0 80px 0" }}>
      <JsonLd data={marketHubJsonLd} />
      <div className="container">
        {/* 타이틀 및 소개글 (Executive Hero) */}
        <div style={{ marginBottom: "28px" }}>
          <span
            style={{
              backgroundColor: "var(--color-primary-light)",
              color: "var(--color-primary)",
              fontSize: "0.8rem",
              fontWeight: 800,
              padding: "5px 13px",
              borderRadius: "999px",
              display: "inline-flex",
              alignItems: "center",
              marginBottom: "12px",
            }}
          >
            대한민국 상권 빅데이터 디렉토리
          </span>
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
            전국 상권 분석 메인 허브
          </h1>
          <p
            style={{
              fontSize: "1rem",
              color: "var(--color-text-sub)",
              maxWidth: "740px",
              margin: 0,
              lineHeight: 1.6,
              wordBreak: "keep-all",
            }}
          >
            소상공인시장진흥공단의 빅데이터와 국세청 실시간 계속/휴폐업 가동률 지표를 결합하여, 전국 시도별 주요 행정동의 상권 과밀도와 업종 구성을 진단합니다.
          </p>
        </div>

        <MarketAreaHubClient regions={MARKET_AREA_REGIONS} />
      </div>
    </div>
  );
}
