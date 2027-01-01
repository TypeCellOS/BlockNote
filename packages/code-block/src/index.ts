import type { CodeBlockOptions } from "@blocknote/core";
import { SyntaxHighlightingExtension } from "@blocknote/core/extensions";
import { createHighlighter } from "./shiki.bundle.js";

// Keep the emitted declaration from referencing core's ProseMirror dependencies directly.
/**
 * A ready-to-use syntax highlighting extension, pre-configured with this
 * package's bundled Shiki highlighter (the languages in `codeBlockOptions` and
 * the `github-dark` / `github-light` themes). Add it to the editor's
 * `extensions` to enable syntax highlighting for code blocks (and any other
 * block that declares a language, such as the math block):
 *
 * @example
 * ```ts
 * useCreateBlockNote({ extensions: [syntaxHighlighter] });
 * ```
 */
export const syntaxHighlighter: ReturnType<typeof SyntaxHighlightingExtension> =
  SyntaxHighlightingExtension({
    createHighlighter: () =>
      createHighlighter({
        themes: ["github-dark", "github-light"],
        langs: [],
      }),
  });

export const codeBlockOptions = {
  defaultLanguage: "javascript",
  // The language picker displays these in order, so sort by display name.
  supportedLanguages: {
    c: {
      name: "C",
      aliases: ["c"],
    },
    csharp: {
      name: "C#",
      aliases: ["c#", "csharp", "cs"],
    },
    cpp: {
      name: "C++",
      aliases: ["cpp", "c++"],
    },
    css: {
      name: "CSS",
      aliases: ["css"],
    },
    glsl: {
      name: "GLSL",
      aliases: ["glsl"],
    },
    graphql: {
      name: "GraphQL",
      aliases: ["graphql", "gql"],
    },
    haskell: {
      name: "Haskell",
      aliases: ["haskell", "hs"],
    },
    html: {
      name: "HTML",
      aliases: ["html"],
    },
    java: {
      name: "Java",
      aliases: ["java"],
    },
    javascript: {
      name: "JavaScript",
      aliases: ["javascript", "js"],
    },
    json: {
      name: "JSON",
      aliases: ["json"],
    },
    jsonl: {
      name: "JSON Lines",
      aliases: ["jsonl"],
    },
    jsonc: {
      name: "JSON with Comments",
      aliases: ["jsonc"],
    },
    jsx: {
      name: "JSX",
      aliases: ["jsx"],
    },
    julia: {
      name: "Julia",
      aliases: ["julia", "jl"],
    },
    kotlin: {
      name: "Kotlin",
      aliases: ["kotlin", "kt", "kts"],
    },
    latex: {
      name: "LaTeX",
      aliases: ["latex"],
    },
    less: {
      name: "Less",
      aliases: ["less"],
    },
    lua: {
      name: "Lua",
      aliases: ["lua"],
    },
    markdown: {
      name: "Markdown",
      aliases: ["markdown", "md"],
    },
    mdx: {
      name: "MDX",
      aliases: ["mdx"],
    },
    mermaid: {
      name: "Mermaid",
      aliases: ["mermaid", "mmd"],
    },
    "objective-c": {
      name: "Objective C",
      aliases: ["objective-c", "objc"],
    },
    php: {
      name: "PHP",
      aliases: ["php"],
    },
    text: {
      name: "Plain Text",
      aliases: ["text", "txt", "plain"],
    },
    postcss: {
      name: "PostCSS",
      aliases: ["postcss"],
    },
    pug: {
      name: "Pug",
      aliases: ["pug", "jade"],
    },
    python: {
      name: "Python",
      aliases: ["python", "py"],
    },
    r: {
      name: "R",
      aliases: ["r"],
    },
    regexp: {
      name: "RegExp",
      aliases: ["regexp", "regex"],
    },
    ruby: {
      name: "Ruby",
      aliases: ["ruby", "rb"],
    },
    haml: {
      name: "Ruby Haml",
      aliases: ["haml"],
    },
    rust: {
      name: "Rust",
      aliases: ["rust", "rs"],
    },
    sass: {
      name: "Sass",
      aliases: ["sass"],
    },
    scala: {
      name: "Scala",
      aliases: ["scala"],
    },
    scss: {
      name: "SCSS",
      aliases: ["scss"],
    },
    shellscript: {
      name: "Shell",
      aliases: ["shellscript", "bash", "sh", "shell", "zsh"],
    },
    sql: {
      name: "SQL",
      aliases: ["sql"],
    },
    svelte: {
      name: "Svelte",
      aliases: ["svelte"],
    },
    swift: {
      name: "Swift",
      aliases: ["swift"],
    },
    tsx: {
      name: "TSX",
      aliases: ["tsx", "typescriptreact"],
    },
    typescript: {
      name: "TypeScript",
      aliases: ["typescript", "ts"],
    },
    vue: {
      name: "Vue",
      aliases: ["vue"],
    },
    "vue-html": {
      name: "Vue HTML",
      aliases: ["vue-html"],
    },
    wasm: {
      name: "WebAssembly",
      aliases: ["wasm"],
    },
    wgsl: {
      name: "WGSL",
      aliases: ["wgsl"],
    },
    xml: {
      name: "XML",
      aliases: ["xml"],
    },
    yaml: {
      name: "YAML",
      aliases: ["yaml", "yml"],
    },
  },
} satisfies CodeBlockOptions;
