import { docsAsset, docsPreviewBasePath } from "@/lib/preview";
import { Metadata } from "next";

export const getFullMetadata = (metadata: {
  title: string;
  description?: string;
  path?: string;
  openGraphImages?: Exclude<Metadata["openGraph"], null | undefined>["images"];
}): Metadata => ({
  metadataBase: "https://www.blocknotejs.org",
  title: `BlockNote - ${metadata.title}`,
  description: metadata.description,
  icons: {
    icon: [
      { url: docsAsset("/favicon.ico"), sizes: "any", type: "image/x-icon" },
      { url: docsAsset("/favicon.svg"), sizes: "any", type: "image/svg+xml" },
      { url: docsAsset("/favicon.png"), type: "image/png" },
    ],
    apple: { url: docsAsset("/apple-touch-icon.png"), type: "image/png" },
  },
  manifest: docsPreviewBasePath ? undefined : "/site.webmanifest",
  openGraph: {
    images: metadata.openGraphImages || "/og/image.png",
    locale: "en_US",
    siteName: "BlockNote",
    type: "website",
    url: metadata.path || "/",
  },
  robots: {
    follow: !docsPreviewBasePath,
    index: !docsPreviewBasePath,
  },
  twitter: {
    card: "summary_large_image",
    creator: "@TypeCellOS",
    site: "@TypeCellOS",
  },
});
