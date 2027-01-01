import { expect, type TestContext } from "vite-plus/test";
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
} from "y-protocols/awareness";
import * as Y from "yjs";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import "../../style.css";
import { en } from "../../i18n/locales/en.js";
import { withCollaboration } from "../../yjs/extensions/index.js";

async function setupPeers(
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
        placeholders: {
          emptyDocument: "Empty document",
          default: "Empty block",
        },
        collaboration: {
          fragment: doc.getXmlFragment("document"),
          provider: { awareness },
          user: { name, color: "#ff0000" },
        },
      }),
    });
    return editor;
  }
  const writer = await mountPeer(writerDoc, writerAwareness, "Writer");
  const observer = await mountPeer(observerDoc, observerAwareness, "Observer");
  return { writer, observer };
}

it.for(["bulletListItem", "numberedListItem", "checkListItem"] as const)(
  "clears %s placeholders when a collaborator types beside a remote cursor (#3245)",
  async (type, { setupEditor, onTestFinished, userEvent }) => {
    const { writer, observer } = await setupPeers(setupEditor, onTestFinished);
    writer.replaceBlocks(writer.document, [{ type, content: "Seed" }]);
    writer.setTextCursorPosition(writer.document[0], "end");
    writer.focus();
    function lastBlock() {
      return Array.from(
        observer.domElement!.querySelectorAll(".bn-block-content"),
      ).at(-1)!;
    }
    function content() {
      return getComputedStyle(lastBlock(), "::after").content;
    }
    for (let i = 0; i < 3; i++) {
      await userEvent.keyboard("{Enter}");
      await expect
        .poll(() => lastBlock().querySelector(".bn-collaboration-cursor__base"))
        .not.toBeNull();
      await expect.poll(content).toBe('"List"');
      await userEvent.keyboard("Remote");
      await expect
        .poll(() => observer.document[i + 1]?.content)
        .toMatchObject([{ type: "text", text: "Remote" }]);
      await expect.poll(content).toBe("none");
    }
  },
);

it("keeps per-editor placeholder text literal and preserves other inline styles", async ({
  setupEditor,
}) => {
  async function mountWithOverrides(overrides: Record<string, string>) {
    const { editor } = await setupEditor({
      mountType: "dom",
      dictionary: {
        ...en,
        placeholders: {
          ...en.placeholders,
          paragraph: '"; color: red; --keep: bad; \\\n\t🚀 漢字',
        },
      },
      placeholders: {
        emptyDocument: "Empty",
        default: "Default",
        ...overrides,
      },
      domAttributes: { blockContent: { style: "color: blue; --keep: safe" } },
    });
    const block =
      editor.domElement!.querySelector<HTMLElement>(".bn-block-content")!;
    return {
      editor,
      block,
      content: () => getComputedStyle(block, "::after").content,
    };
  }
  const first = await mountWithOverrides({});
  const second = await mountWithOverrides({ paragraph: "" });
  expect(second.content()).toBe('""');
  expect(first.content()).toBe(
    String.raw`"\"; color: red; --keep: bad; \\\a \9 🚀 漢字"`,
  );
  expect(first.block.style.color).toBe("blue");
  first.editor.updateBlock(first.editor.document[0], { content: "Typed" });
  expect(first.content()).toBe("none");
  expect(first.block.style.color).toBe("blue");
  expect(first.block.style.getPropertyValue("--keep").trim()).toBe("safe");
});

it("clears empty-document and default placeholders after typing (#2881)", async ({
  setupEditor,
  userEvent,
}) => {
  const { editor } = await setupEditor({
    mountType: "dom",
    placeholders: { emptyDocument: "Empty document", default: "Empty block" },
  });
  const host = editor.domElement!;
  function placeholder() {
    const blocks = host.querySelectorAll(".bn-block-content");
    return getComputedStyle(blocks[blocks.length - 1], "::after").content;
  }
  expect(placeholder()).toBe('"Empty document"');
  editor.isEditable = false;
  expect(placeholder()).toBe("none");
  editor.isEditable = true;
  editor.focus();
  await userEvent.keyboard("hello");
  await expect.poll(placeholder).toBe("none");
  for (let i = 0; i < 3; i++) {
    await userEvent.keyboard("{Enter}");
    expect(placeholder()).toBe('"Empty block"');
    await userEvent.keyboard("world");
    expect(
      host.querySelectorAll(".bn-block-content").item(i + 1).textContent,
    ).toBe("world");
    await expect.poll(placeholder).toBe("none");
  }
});

it("keeps the empty-document placeholder visible with a remote cursor (#2118)", async ({
  setupEditor,
  onTestFinished,
}) => {
  const { writer, observer } = await setupPeers(setupEditor, onTestFinished);
  const host = observer.domElement!;
  // Commit the initial paragraph to Yjs before publishing a remote position.
  writer.replaceBlocks(writer.document, [{ type: "paragraph", content: [] }]);
  function placeholder() {
    const style = getComputedStyle(
      host.querySelector(".bn-block-content")!,
      "::after",
    );
    return {
      content: style.content,
      fontStyle: style.fontStyle,
      marginInlineStart: style.marginInlineStart,
      pointerEvents: style.pointerEvents,
      maxWidth: style.maxWidth,
    };
  }
  const before = placeholder();
  expect(before).toEqual({
    content: '"Empty document"',
    fontStyle: "italic",
    marginInlineStart: "-2px",
    pointerEvents: "none",
    maxWidth: "100%",
  });
  writer.focus();
  await expect
    .poll(() => host.querySelector(".bn-collaboration-cursor__base"))
    .not.toBeNull();
  expect(observer.isEmpty).toBe(true);
  expect(placeholder()).toEqual(before);

  observer.updateBlock(observer.document[0], { content: "Typed text" });
  await expect.poll(() => placeholder().content).toBe("none");
});
