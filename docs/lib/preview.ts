export const docsPreviewBasePath =
  process.env.NEXT_PUBLIC_DOCS_PREVIEW_BASE_PATH ?? "";

export function docsAsset(path: string) {
  return path.startsWith("/") && !path.startsWith("//")
    ? `${docsPreviewBasePath}${path}`
    : path;
}

export function websiteLink(href: string) {
  const isDocsPage = /^\/docs(?:[/?#]|$)/.test(href);
  if (docsPreviewBasePath && !isDocsPage && /^\/(?!\/)/.test(href)) {
    return `https://www.blocknotejs.org${href}`;
  }
  return href;
}
