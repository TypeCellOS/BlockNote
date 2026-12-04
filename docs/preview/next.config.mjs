import { createMDX } from "fumadocs-mdx/next";
import { fileURLToPath } from "node:url";

export default createMDX()({
  output: "export",
  basePath: process.env.NEXT_PUBLIC_DOCS_PREVIEW_BASE_PATH,
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  reactCompiler: true,
  experimental: { useTypeScriptCli: true },
  turbopack: { root: fileURLToPath(new URL("../", import.meta.url)) },
});
