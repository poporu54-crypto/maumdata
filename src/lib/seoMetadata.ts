import type { Metadata } from "next";

export const SITE_URL = "https://www.maumdata.com";

export type PageMetadataTitle = NonNullable<Metadata["title"]>;

export interface BuildPageMetadataOptions {
  title: PageMetadataTitle;
  description: string;
  path: string;
  ogTitle?: string;
  ogDescription?: string;
  type?: "website" | "article";
  robots?: Metadata["robots"];
  keywords?: string[];
  skipDefaultImages?: boolean;
}

function extractPlainTitle(title: PageMetadataTitle): string {
  if (typeof title === "string") return title;
  if ("absolute" in title && typeof title.absolute === "string") {
    return title.absolute;
  }
  if ("default" in title && typeof title.default === "string") {
    return title.default;
  }
  return "마음데이타";
}

export function buildPageMetadata({
  title,
  description,
  path,
  ogTitle,
  ogDescription,
  type = "website",
  robots,
  keywords,
  skipDefaultImages = false,
}: BuildPageMetadataOptions): Metadata {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const resolvedOgTitle = ogTitle || `${extractPlainTitle(title)} | 마음데이타`;
  const resolvedOgDescription = ogDescription || description;
  const fullUrl =
    normalizedPath === "/" ? SITE_URL : `${SITE_URL}${normalizedPath}`;

  return {
    title,
    description,
    ...(keywords && keywords.length > 0 ? { keywords } : {}),
    ...(robots ? { robots } : {}),
    alternates: {
      canonical: normalizedPath,
    },
    openGraph: {
      title: resolvedOgTitle,
      description: resolvedOgDescription,
      url: fullUrl,
      siteName: "마음데이타",
      locale: "ko_KR",
      type,
      ...(skipDefaultImages
        ? {}
        : {
            images: [
              {
                url: "/og-image.png",
                width: 1200,
                height: 630,
                alt: resolvedOgTitle,
              },
            ],
          }),
    },
    twitter: {
      card: "summary_large_image",
      title: resolvedOgTitle,
      description: resolvedOgDescription,
      ...(skipDefaultImages ? {} : { images: ["/og-image.png"] }),
    },
  };
}
