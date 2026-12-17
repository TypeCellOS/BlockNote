import { expect, type TestContext } from "vite-plus/test";
import * as YV14 from "@y/y";
import {
  applyAwarenessUpdate as applyAwarenessUpdateV14,
  Awareness as AwarenessV14,
  encodeAwarenessUpdate as encodeAwarenessUpdateV14,
} from "@y/protocols/awareness";
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
} from "y-protocols/awareness";
import * as Y from "yjs";

import { MOD } from "../../../../../tests/src/commands/browser/keyboard.js";
import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import "../../style.css";
import { withCollaboration as withCollaborationV14 } from "../../y/extensions/index.js";
import { withCollaboration } from "./index.js";

async function setupYjsPeers(
  setupEditor: SetupEditor,
  onTestFinished: TestContext["onTestFinished"],
) {
  const writerDoc = new Y.Doc();
  onTestFinished(() => writerDoc.destroy());
  const observerDoc = new Y.Doc();
  onTestFinished(() => observerDoc.destroy());
  const writerAwareness = new Awareness(writerDoc);
  const observerAwareness = new Awareness(observerDoc);
  for (const [from, to] of [
    [writerDoc, observerDoc],
    [observerDoc, writerDoc],
  ]) {
    from.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin !== "relay") {
        Y.applyUpdate(to, update, "relay");
      }
    });
  }
  writerAwareness.on("update", () => {
    applyAwarenessUpdate(
      observerAwareness,
      encodeAwarenessUpdate(writerAwareness, [writerAwareness.clientID]),
      "relay",
    );
  });
  async function mountPeer(doc: Y.Doc, awareness: Awareness, name: string) {
    const { editor } = await setupEditor({
      mountType: "dom",
      ...withCollaboration({
        extensions: [],
        collaboration: {
          fragment: doc.getXmlFragment("document"),
          provider: { awareness },
          user: { name, color: "#ff0000" },
        },
      }),
    });
    return editor;
  }
  return {
    writer: await mountPeer(writerDoc, writerAwareness, "Writer"),
    observer: await mountPeer(observerDoc, observerAwareness, "Observer"),
  };
}

async function setupYV14Peers(
  setupEditor: SetupEditor,
  onTestFinished: TestContext["onTestFinished"],
) {
  const writerDoc = new YV14.Doc();
  onTestFinished(() => writerDoc.destroy());
  const observerDoc = new YV14.Doc();
  onTestFinished(() => observerDoc.destroy());
  const writerAwareness = new AwarenessV14(writerDoc);
  const observerAwareness = new AwarenessV14(observerDoc);
  for (const [from, to] of [
    [writerDoc, observerDoc],
    [observerDoc, writerDoc],
  ]) {
    from.on("updateV2", (update: Uint8Array, origin: unknown) => {
      if (origin !== "relay") {
        YV14.applyUpdateV2(to, update, "relay");
      }
    });
  }
  writerAwareness.on("update", () => {
    applyAwarenessUpdateV14(
      observerAwareness,
      encodeAwarenessUpdateV14(writerAwareness, [writerAwareness.clientID]),
      "relay",
    );
  });
  async function mountPeer(
    doc: YV14.Doc,
    awareness: AwarenessV14,
    name: string,
  ) {
    const { editor } = await setupEditor({
      mountType: "dom",
      ...withCollaborationV14({
        extensions: [],
        collaboration: {
          fragment: doc.get("document"),
          provider: { awareness },
          user: { name, color: "#ff0000" },
        },
      }),
    });
    return editor;
  }
  return {
    writer: await mountPeer(writerDoc, writerAwareness, "Writer"),
    observer: await mountPeer(observerDoc, observerAwareness, "Observer"),
  };
}

const bindings = [
  { binding: "y-prosemirror", setupPeers: setupYjsPeers },
  { binding: "@y/prosemirror", setupPeers: setupYV14Peers },
];

it.for(bindings)(
  "keeps a divider's height when a remote cursor selects it with $binding (#3482)",
  async ({ setupPeers }, { setupEditor, onTestFinished }) => {
    const { writer, observer } = await setupPeers(setupEditor, onTestFinished);
    writer.replaceBlocks(writer.document, [
      { type: "paragraph", content: "Before" },
      { id: "divider", type: "divider" },
      { type: "paragraph", content: "After" },
    ]);
    await expect.poll(() => observer.getBlock("divider")).toBeDefined();
    const block = observer.domElement!.querySelector<HTMLElement>(
      '[data-id="divider"]',
    )!;
    const height = block.getBoundingClientRect().height;

    writer.setTextCursorPosition("divider");
    writer.focus();

    await expect
      .poll(() => block.querySelector(".bn-collaboration-cursor__caret"))
      .not.toBeNull();
    const blockRect = block.getBoundingClientRect();
    const caretRect = block
      .querySelector(".bn-collaboration-cursor__caret")!
      .getBoundingClientRect();
    expect(blockRect.height).toBe(height);
    // The caret stays visible at the block's top start corner.
    expect(caretRect.height).toBeGreaterThan(0);
    expect(caretRect.top).toBeGreaterThanOrEqual(blockRect.top);
    expect(caretRect.top).toBeLessThan(blockRect.top + blockRect.height / 2);
    expect(caretRect.left).toBeLessThan(blockRect.left + 10);
  },
);

it.for(bindings)(
  "keeps the document's height when a remote cursor selects every block with $binding (#3482)",
  async ({ setupPeers }, { setupEditor, onTestFinished, userEvent }) => {
    const { writer, observer } = await setupPeers(setupEditor, onTestFinished);
    writer.replaceBlocks(writer.document, [
      { id: "first", type: "paragraph", content: "First" },
      { type: "paragraph", content: "Second" },
    ]);
    await expect.poll(() => observer.document).toHaveLength(2);
    const host = observer.domElement!;
    const height = host.getBoundingClientRect().height;

    writer.setTextCursorPosition("first");
    writer.focus();
    // No editor API selects the whole document as blocks. Pressing select all
    // twice does, and puts the cursor after the last block.
    await userEvent.keyboard(`{${MOD}>}a{/${MOD}}`);
    await userEvent.keyboard(`{${MOD}>}a{/${MOD}}`);

    await expect
      .poll(() =>
        host.querySelector(".bn-block-group > .bn-collaboration-cursor__base"),
      )
      .not.toBeNull();
    expect(host.getBoundingClientRect().height).toBe(height);
  },
);
