"use client";

import { codeBlockOptions } from "@blocknote/code-block";
import {
  BlockNoteSchema,
  combineByGroup,
  createCodeBlockSpec,
  type PartialBlock,
} from "@blocknote/core";
import {
  CommentsExtension,
  DefaultThreadStoreAuth,
} from "@blocknote/core/comments";
import { YjsThreadStore, withCollaboration } from "@blocknote/core/yjs";
import { filterSuggestionItems } from "@blocknote/core/extensions";
import "@blocknote/core/fonts/inter.css";
import * as locales from "@blocknote/core/locales";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import {
  FormattingToolbar,
  FormattingToolbarController,
  RenderInPortalElement,
  SuggestionMenuController,
  getDefaultReactSlashMenuItems,
  getFormattingToolbarItems,
  useCreateBlockNote,
} from "@blocknote/react";
import {
  FloatingComposerController,
  FloatingThreadController,
  ThreadsSidebar,
} from "@blocknote/react/comments";
import {
  AIExtension,
  AIMenuController,
  AIToolbarButton,
  getAISlashMenuItems,
} from "@blocknote/xl-ai";
import { en as aiEnFile } from "@blocknote/xl-ai/locales";
import "@blocknote/xl-ai/style.css";
import {
  DOCXExporter,
  docxDefaultSchemaMappings,
} from "@blocknote/xl-docx-exporter";
import {
  ODTExporter,
  odtDefaultSchemaMappings,
} from "@blocknote/xl-odt-exporter";
import {
  PDFExporter,
  typstDefaultSchemaMappings,
} from "@blocknote/xl-pdf-exporter";
// Bundle the Typst compiler wasm (resolved to a local asset in
// next.config.ts) instead of loading it from a CDN.
import compilerWasmUrl from "@blocknote/xl-typst-compiler/wasm?url";
import { DefaultChatTransport } from "ai";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useState } from "react";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";
import { EditorMenu } from "./EditorMenu";
import { HARDCODED_USERS, resolveUsers, uploadFile } from "./utils";

import "./styles.css";

const BASE_URL =
  process.env.NEXT_PUBLIC_BLOCKNOTE_AI_SERVER_BASE_URL ||
  "https://localhost:3000/ai";

const AI_API_URL = `${BASE_URL}/regular/streamText`;

const YHUB_HOST = "yhub.teleportal.tools";
const YHUB_ORG = "blocknote";

// Formatting toolbar with AI button
function FormattingToolbarWithAI() {
  return (
    <FormattingToolbarController
      formattingToolbar={() => (
        <FormattingToolbar>
          {...getFormattingToolbarItems()}
          <AIToolbarButton />
        </FormattingToolbar>
      )}
    />
  );
}

export function DemoEditor() {
  const [roomId, setRoomId] = useState<string | null>(null);
  const [isNewRoom, setIsNewRoom] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const handleHashChange = () => {
        const hash = window.location.hash.replace("#", "");
        if (hash) {
          setRoomId(hash);
          setIsNewRoom(false); // Manually changed hash -> mostly existing or user choice
        }
      };

      // Initial check
      const hash = window.location.hash.replace("#", "");
      if (hash) {
        // eslint-disable-next-line
        setRoomId(hash);
        setIsNewRoom(false);
      } else {
        const newId = Math.random().toString(36).substring(2, 7);
        window.history.replaceState(null, "", "#" + newId);
        setRoomId(newId);
        setIsNewRoom(true);
      }

      window.addEventListener("hashchange", handleHashChange);
      return () => {
        window.removeEventListener("hashchange", handleHashChange);
      };
    }
  }, []);

  const url =
    typeof window !== "undefined" && roomId
      ? `${window.location.origin}${window.location.pathname}#${roomId}`
      : "";

  const content = !roomId ? (
    <div className="border-fd-border bg-fd-card flex h-[500px] w-full max-w-5xl flex-col overflow-hidden rounded-xl border shadow-xl sm:h-[700px]">
      <EditorMenu
        onExport={() => {}}
        user={HARDCODED_USERS[0]}
        setUser={() => {}}
        sidebarOpen={true}
        onToggleSidebar={() => {}}
        disabled={true}
      />
      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        <div className="text-fd-muted-foreground">Loading...</div>
      </div>
    </div>
  ) : (
    <DemoEditorInner roomId={roomId} isNewRoom={isNewRoom} />
  );

  return (
    <div className="flex w-full max-w-5xl flex-col gap-4">
      <div className="border-fd-border bg-fd-card flex w-full flex-col gap-2 rounded-lg border p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm font-medium text-stone-600 dark:text-stone-300">
          ⚡️ Collaborate live! Share this URL:
        </span>
        <div className="flex flex-1 items-center gap-2 sm:px-4">
          <input
            readOnly
            value={url}
            className="border-fd-border bg-fd-secondary min-w-0 flex-1 rounded-md border px-3 py-1.5 text-sm text-stone-600 outline-none focus:border-stone-400 dark:text-stone-300"
            onClick={(e) => e.currentTarget.select()}
          />
          <button
            className="rounded-md bg-purple-600 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-white transition-colors hover:bg-purple-700"
            onClick={() => {
              navigator.clipboard.writeText(url);
              alert("URL copied to clipboard!");
            }}
          >
            Copy Link
          </button>
        </div>
      </div>

      {content}

      <div className="mt-4 flex justify-center">
        <a
          href="https://blocknotejs.org"
          target="_blank"
          rel="noopener noreferrer"
          className="bg-fd-foreground text-fd-background rounded-full px-8 py-3 text-sm font-semibold transition-all hover:opacity-90 hover:shadow-lg md:text-base"
        >
          Read the Documentation →
        </a>
      </div>
    </div>
  );
}

function DemoEditorInner({
  roomId,
  isNewRoom,
}: {
  roomId: string;
  isNewRoom: boolean;
}) {
  const { resolvedTheme } = useTheme();
  // const [mounted, setMounted] = useState(false);
  const [activeUser, setActiveUser] = useState(HARDCODED_USERS[0]);
  // The editor's scroll column clips the floating UI inside it. The slash
  // menu goes to <body> instead, so it can extend past the demo's edge: it is
  // taller than the room below a block near the bottom. Toolbars and handles
  // stay clipped to the column. (On the server, there is no <body> to use; the
  // menu is closed then.)
  const [slashMenuPortal] = useState(() =>
    typeof document === "undefined" ? undefined : document.body,
  );
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (typeof window === "undefined") {
      return true;
    }
    return window.innerWidth >= 768;
  });
  // The element in the layout that the comments sidebar is rendered into.
  const [threadsElement, setThreadsElement] = useState<HTMLDivElement | null>(
    null,
  );

  const { doc, provider } = useMemo(() => {
    const doc = new Y.Doc();
    const provider = new WebsocketProvider(
      `wss://${YHUB_HOST}/api/ws/v1`,
      `${YHUB_ORG}/demo-${encodeURIComponent(roomId)}`,
      doc,
    );
    return { doc, provider };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  useEffect(() => {
    return () => {
      provider.destroy();
    };
  }, [provider]);
  // Thread Store
  const threadStore = useMemo(() => {
    return new YjsThreadStore(
      activeUser.id,
      doc.getMap("threads"),
      new DefaultThreadStoreAuth(activeUser.id, "editor"),
    );
  }, [activeUser, doc]);

  const fragment = doc.getXmlFragment("blocknote");
  const editor = useCreateBlockNote(
    withCollaboration({
      // Schema with MultiColumn & PageBreak
      // schema: withMultiColumn(withPageBreak(BlockNoteSchema.create())),
      // dropCursor: multiColumnDropCursor,
      schema: BlockNoteSchema.create().extend({
        blockSpecs: {
          codeBlock: createCodeBlockSpec(codeBlockOptions),
        },
      }),

      // Locales
      dictionary: {
        ...locales.en,
        // multi_column: multiColumnLocales.en,
        ai: aiEnFile,
      },

      // Collaboration
      collaboration: {
        provider,
        fragment,
        user: { color: activeUser.color, name: activeUser.username },
      },

      // Extensions: AI, Comments
      extensions: [
        AIExtension({
          transport: new DefaultChatTransport({
            api: AI_API_URL,
          }),
        }),
        CommentsExtension({ threadStore, resolveUsers }),
      ],

      uploadFile,
    }),
    [activeUser, threadStore, provider, doc],
  );

  const getSlashMenuItems = useMemo(
    () => async (query: string) =>
      filterSuggestionItems(
        combineByGroup(
          getDefaultReactSlashMenuItems(editor),
          // getPageBreakReactSlashMenuItems(editor),
          // getMultiColumnSlashMenuItems(editor),
          getAISlashMenuItems(editor),
        ),
        query,
      ),
    [editor],
  );

  useEffect(() => {
    if (editor && isNewRoom && fragment.length === 0) {
      const initialContent: PartialBlock[] = [
        {
          type: "heading",
          content: "Welcome to BlockNote!",
        },
        {
          type: "paragraph",
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "This is a demo of BlockNote with ",
              styles: {},
            },
            {
              type: "text",
              text: "multi-cursor collaboration",
              styles: { bold: true },
            },
            {
              type: "text",
              text: ", ",
              styles: {},
            },
            {
              type: "text",
              text: "live comments",
              styles: { bold: true },
            },
            {
              type: "text",
              text: ", and ",
              styles: {},
            },
            {
              type: "text",
              text: "AI features",
              styles: { bold: true },
            },
            {
              type: "text",
              text: ".",
              styles: {},
            },
          ],
        },
        {
          type: "paragraph",
        },
        {
          type: "paragraph",
          content: "Share the URL above to collaborate with others ⚡️",
        },
        {
          type: "paragraph",
        },
      ];

      editor.transact((tr) => {
        tr.setMeta("addToHistory", false);
        editor.replaceBlocks(editor.document, initialContent);
      });
    }
  }, [editor, fragment, isNewRoom]);

  const handleExport = async (format: "pdf" | "docx" | "odt") => {
    let blob: Blob;
    let filename = `blocknote-export.${format}`;

    if (format === "pdf") {
      // Tagged PDF/UA-1 via the Typst-based exporter; the default fonts
      // (matching the editor) load lazily from the package.
      const exporter = new PDFExporter(
        editor.schema,
        typstDefaultSchemaMappings,
        { wasm: compilerWasmUrl },
      );
      const result = await exporter.toPDF(editor.document, {
        title: "BlockNote demo document",
        lang: "en",
      });
      if (result.error) {
        throw new Error(
          `PDF export failed: ${result.compileErrors
            .map((d) => d.message)
            .join("; ")}`,
        );
      }
      blob = result.blob;
    } else if (format === "docx") {
      const exporter = new DOCXExporter(
        editor.schema,
        docxDefaultSchemaMappings,
      );
      blob = await exporter.toBlob(editor.document);
    } else if (format === "odt") {
      const exporter = new ODTExporter(editor.schema, odtDefaultSchemaMappings);
      blob = await exporter.toODTDocument(editor.document);
    } else {
      return;
    }

    const link = document.createElement("a");
    link.href = window.URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!editor) {
    return null;
  }

  return (
    <div className="border-fd-border bg-fd-card flex h-[500px] w-full max-w-5xl flex-col overflow-hidden rounded-xl border shadow-xl sm:h-[700px]">
      <div className="relative z-30">
        <EditorMenu
          onExport={handleExport}
          user={activeUser}
          setUser={setActiveUser}
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        />
      </div>

      <div className="relative flex flex-1 overflow-hidden">
        <div className="editor-surface relative flex-1 overflow-y-auto pr-4 pb-12 pl-4 transition-all duration-300 ease-in-out">
          <div className="mx-auto min-h-full max-w-[800px] py-4">
            <BlockNoteView
              editor={editor}
              theme={resolvedTheme === "dark" ? "dark" : "light"}
              className="min-h-full"
              formattingToolbar={false}
              slashMenu={false}
              comments={false}
            >
              <AIMenuController />
              <FormattingToolbarWithAI />
              <SuggestionMenuController
                triggerCharacter={"/"}
                getItems={getSlashMenuItems}
                portalElement={slashMenuPortal}
              />
              <FloatingComposerController />
              {!sidebarOpen && <FloatingThreadController />}
              {/* `ThreadsSidebar` needs the editor's context, so it's rendered
                  here, but `RenderInPortalElement` places it in the sidebar
                  panel next to the editor. */}
              {threadsElement && (
                <RenderInPortalElement target={threadsElement}>
                  <ThreadsSidebar filter="all" sort="recent-activity" />
                </RenderInPortalElement>
              )}
            </BlockNoteView>
          </div>
        </div>

        <div
          className={`bg-fd-secondary relative z-10 h-full overflow-y-auto transition-all duration-300 ease-in-out ${
            sidebarOpen
              ? "border-fd-border w-[320px] translate-x-0 border-l opacity-100"
              : "w-0 translate-x-full overflow-hidden opacity-0"
          }`}
        >
          <div className="border-fd-border bg-fd-card/50 text-fd-muted-foreground sticky top-0 z-20 border-b p-4 text-xs font-bold tracking-wider uppercase backdrop-blur-sm">
            Comments
          </div>
          <div className="p-2" ref={setThreadsElement} />
        </div>
      </div>
    </div>
  );
}
