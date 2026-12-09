import CTAButton from "@/components/CTAButton";
import MDXExample from "@/components/MDXExample";
import ThemedImage from "@/components/ThemedImage";
import { docsAsset, websiteLink } from "@/lib/preview";
import * as Twoslash from "fumadocs-twoslash/ui";
import {
  createFileSystemGeneratorCache,
  createGenerator,
} from "fumadocs-typescript";
import { AutoTypeTable } from "fumadocs-typescript/ui";
import * as TabsComponents from "fumadocs-ui/components/tabs";
import { TypeTable } from "fumadocs-ui/components/type-table";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ComponentProps } from "react";
import GitHubButton from "./components/GitHubButton";

const generator = createGenerator({
  // set a cache, necessary for serverless platform like Vercel
  cache: createFileSystemGeneratorCache(".next/fumadocs-typescript"),
});

export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...defaultMdxComponents,
    ...Twoslash,
    Example: MDXExample,
    ...TabsComponents,
    ThemedImage: ThemedImage,
    TypeTable: TypeTable,
    AutoTypeTable: (props) => (
      <AutoTypeTable {...props} generator={generator} />
    ),
    CTAButton,
    GitHubButton,
    img: ({ src, ...props }) => (
      <defaultMdxComponents.img
        src={typeof src === "string" ? docsAsset(src) : src}
        {...props}
      />
    ),
    Video: ({ src, ...props }) => (
      <video src={typeof src === "string" ? docsAsset(src) : src} {...props} />
    ),
    ...components,
  };
}

export function MDXLink({ href, ...props }: ComponentProps<"a">) {
  const Link = defaultMdxComponents.a;
  return <Link href={href && websiteLink(href)} {...props} />;
}
