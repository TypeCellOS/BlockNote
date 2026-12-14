import { codeBlockOptions, syntaxHighlighter } from "@blocknote/code-block";
import {
  BlockNoteEditor,
  BlockNoteSchema,
  createCodeBlockSpec,
  type PartialBlock,
} from "@blocknote/core";
import "@blocknote/core/fonts/inter.css";
import { en } from "@blocknote/core/locales";
import { withCollaboration } from "@blocknote/core/yjs";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import {
  FormattingToolbar,
  FormattingToolbarController,
  BasicTextStyleButton,
  BlockTypeSelect,
  TextAlignButton,
} from "@blocknote/react";
import {
  AIExtension,
  AIMenuController,
  AIToolbarButton,
} from "@blocknote/xl-ai";
import { en as aiEn } from "@blocknote/xl-ai/locales";
import "@blocknote/xl-ai/style.css";
import { DefaultChatTransport, type UIMessage, type UIMessageChunk } from "ai";
import { createRoot } from "react-dom/client";
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
} from "y-protocols/awareness";
import * as Y from "yjs";
import "./recording.css";

const clip = new URLSearchParams(location.search).get("clip");
const hero = clip === "blocknote-explainer";
const root = document.getElementById("root")!;
root.className = clip ?? "";

// Keep the real AI extension, previews and Accept action, with a fixed model
// response so both themes show the same edits and require no API key.
class DemoTransport extends DefaultChatTransport<UIMessage> {
  override async sendMessages() {
    const id = editor.document[0].id + "$";
    const operations = hero
      ? [
          {
            type: "add",
            referenceId: id,
            position: "after",
            blocks: [
              "<p>BlockNote is an <strong>open source block-based editor</strong>:</p>",
              "<ul><li>Built-in UI components for a modern, customizable UX</li></ul>",
              "<ul><li>Intuitive developer experience</li></ul>",
              "<ul><li>...</li></ul>",
            ],
          },
        ]
      : [{ type: "update", id, block: "<p>Bienvenue à BlockNote</p>" }];
    return new ReadableStream<UIMessageChunk>({
      async start(controller) {
        // Hold the response until the recorder has captured the loading pose.
        await new Promise<void>((resolve) => {
          window.finishAI = resolve;
        });
        const call = {
          toolName: "applyDocumentOperations",
          toolCallId: "demo",
        };
        controller.enqueue({ type: "start" });
        controller.enqueue({ type: "start-step" });
        controller.enqueue({ type: "tool-input-start", ...call });
        controller.enqueue({
          type: "tool-input-available",
          ...call,
          input: { operations },
        });
        controller.enqueue({ type: "finish-step" });
        controller.enqueue({ type: "finish", finishReason: "stop" });
        controller.close();
      },
    });
  }
}

function participant(name: string, color: string) {
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  return {
    doc,
    awareness,
    collaboration: {
      fragment: doc.getXmlFragment("document"),
      provider: { awareness },
      user: { name, color },
    },
  };
}

const host = participant("Mila", "#3084cf");
const options = {
  schema: BlockNoteSchema.create().extend({
    blockSpecs: { codeBlock: createCodeBlockSpec(codeBlockOptions) },
  }),
  dictionary: { ...en, ai: aiEn },
  extensions: [
    syntaxHighlighter,
    AIExtension({ transport: new DemoTransport() }),
  ],
};

function initialContent(): PartialBlock[] {
  if (clip === "ai-select")
    return [{ type: "paragraph", content: "Welcome to BlockNote" }];
  if (clip === "dragdrop")
    return [
      {
        type: "paragraph",
        content: "Create structured documents with blocks:",
      },
      ...[
        "Custom blocks",
        "Files, images, and more",
        "Drag and drop",
        "Color highlights",
      ].map((content): PartialBlock => ({ type: "bulletListItem", content })),
      {
        type: "image",
        props: {
          url: new URL(
            "../../docs/public/avatars/avatar12-f.jpg",
            import.meta.url,
          ).href,
          previewWidth: 145,
        },
      },
    ];
  return [{ type: "paragraph" }];
}

const editor = BlockNoteEditor.create(
  hero
    ? withCollaboration({ ...options, collaboration: host.collaboration })
    : { ...options, initialContent: initialContent() },
);

// The second editor is offscreen. Forward its document and cursor updates
// locally instead of relying on a hosted collaboration provider.
function join() {
  const guest = participant("Emile", "#9824df");
  Y.applyUpdate(guest.doc, Y.encodeStateAsUpdate(host.doc));
  guest.doc.on("update", (update: Uint8Array) =>
    Y.applyUpdate(host.doc, update),
  );
  guest.awareness.on("update", () => {
    applyAwarenessUpdate(
      host.awareness,
      encodeAwarenessUpdate(guest.awareness, [guest.doc.clientID]),
      "peer",
    );
  });
  const peer = BlockNoteEditor.create(
    withCollaboration({ ...options, collaboration: guest.collaboration }),
  );
  createRoot(document.getElementById("peer")!).render(
    <BlockNoteView editor={peer} />,
  );
  return peer;
}

function Toolbar() {
  return (
    <FormattingToolbar>
      <BlockTypeSelect />
      {(["bold", "italic", "underline", "strike", "code"] as const).map(
        (style) => (
          <BasicTextStyleButton key={style} basicTextStyle={style} />
        ),
      )}
      {(["left", "center", "right"] as const).map((side) => (
        <TextAlignButton key={side} textAlignment={side} />
      ))}
      <AIToolbarButton />
    </FormattingToolbar>
  );
}

createRoot(root).render(
  <BlockNoteView
    editor={editor}
    theme={
      matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
    }
    formattingToolbar={false}
  >
    <AIMenuController />
    <FormattingToolbarController formattingToolbar={Toolbar} />
  </BlockNoteView>,
);

declare global {
  interface Window {
    editor: typeof editor;
    join: typeof join;
    peer: ReturnType<typeof join>;
    openAI: () => void;
    finishAI?: () => void;
  }
}
window.editor = editor;
window.join = join;
window.openAI = () => {
  editor.updateBlock(editor.document[0], {
    type: "heading",
    props: { level: 2 },
    content: "BlockNote",
  });
  editor.setTextCursorPosition(editor.document[0], "end");
  const ai = editor.getExtension(AIExtension);
  if (!ai) throw new Error("Missing AI extension");
  ai.openAIMenuAtBlock(editor.document[0].id);
};
