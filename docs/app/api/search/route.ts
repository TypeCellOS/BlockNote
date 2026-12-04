import { source } from "@/lib/source/docs";
import { createFromSource } from "fumadocs-core/search/server";

export const dynamic = "force-static";

export const { staticGET: GET } = createFromSource(source, {
  // https://docs.orama.com/docs/orama-js/supported-languages
  language: "english",
});
