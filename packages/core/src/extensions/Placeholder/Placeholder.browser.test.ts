import { afterEach, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
} from "y-protocols/awareness";
import {
  absolutePositionToRelativePosition,
  ySyncPluginKey,
} from "y-prosemirror";
import * as Y from "yjs";

import "../../style.css";
import { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import { en } from "../../i18n/locales/en.js";
import { withCollaboration } from "../../yjs/extensions/index.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    cleanup();
  }
});

function mount(editor: BlockNoteEditor) {
  const host = document.createElement("div");
  document.body.append(host);
  cleanups.push(() => {
    editor.unmount();
    host.remove();
  });
  editor.mount(host);
  return host;
}

it.each(["bulletListItem", "numberedListItem", "checkListItem"] as const)(
  "clears %s placeholders when a collaborator types beside a remote cursor (#3245)",
  async (type) => {
    const writerDoc = new Y.Doc();
    const observerDoc = new Y.Doc();
    const writerAwareness = new Awareness(writerDoc);
    const observerAwareness = new Awareness(observerDoc);
    cleanups.push(() => {
      writerAwareness.destroy();
      observerAwareness.destroy();
      writerDoc.destroy();
      observerDoc.destroy();
    });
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
    function mountPeer(doc: Y.Doc, awareness: Awareness, name: string) {
      const editor = BlockNoteEditor.create(
        withCollaboration({
          collaboration: {
            fragment: doc.getXmlFragment("document"),
            provider: { awareness },
            user: { name, color: "#ff0000" },
          },
        }),
      );
      return { editor, host: mount(editor) };
    }
    const writer = mountPeer(writerDoc, writerAwareness, "Writer");
    const observer = mountPeer(observerDoc, observerAwareness, "Observer");
    writer.editor.replaceBlocks(writer.editor.document, [
      { type, content: "Seed" },
    ]);
    writer.editor.setTextCursorPosition(writer.editor.document[0], "end");
    writer.editor.focus();
    function lastBlock() {
      return Array.from(observer.host.querySelectorAll(".bn-block-content")).at(
        -1,
      )!;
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
        .poll(() => observer.editor.prosemirrorState.doc.textContent)
        .toBe(`Seed${"Remote".repeat(i + 1)}`);
      await expect.poll(content).toBe("none");
    }
  },
);

it("keeps per-editor placeholder text literal and preserves other inline styles", () => {
  function mountWithOverrides(overrides: Record<string, string>) {
    const editor = BlockNoteEditor.create({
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
      mount(editor).querySelector<HTMLElement>(".bn-block-content")!;
    return {
      editor,
      block,
      content: () => getComputedStyle(block, "::after").content,
    };
  }
  const first = mountWithOverrides({});
  const second = mountWithOverrides({ paragraph: "" });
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

it("clears empty-document and default placeholders after typing (#2881)", async () => {
  const editor = BlockNoteEditor.create({
    placeholders: { emptyDocument: "Empty document", default: "Empty block" },
  });
  const host = mount(editor);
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

it("keeps the empty-document placeholder visible with a remote cursor (#2118)", async () => {
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment("document");
  const awareness = new Awareness(doc);
  const editor = BlockNoteEditor.create(
    withCollaboration({
      placeholders: { emptyDocument: "Empty document", default: "Empty block" },
      collaboration: {
        fragment,
        provider: { awareness },
        user: { name: "Local", color: "#0000ff" },
      },
    }),
  );
  cleanups.push(() => {
    awareness.destroy();
    doc.destroy();
  });
  const host = mount(editor);
  // Commit the initial paragraph to Yjs before publishing a remote position.
  editor.replaceBlocks(editor.document, [{ type: "paragraph", content: [] }]);
  const block = host.querySelector(".bn-block-content")!;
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
  const state = editor.prosemirrorState;
  const sync = ySyncPluginKey.getState(state);
  const cursor = absolutePositionToRelativePosition(
    state.selection.from,
    fragment,
    sync.binding.mapping,
  );
  const remoteID = awareness.clientID + 1;
  awareness.getStates().set(remoteID, {
    user: { name: "Remote", color: "#ff0000" },
    cursor: { anchor: cursor, head: cursor },
  });
  awareness.emit("change", [
    { added: [remoteID], updated: [], removed: [] },
    "test",
  ]);
  await expect
    .poll(() => block.querySelector(".bn-collaboration-cursor__base"))
    .not.toBeNull();
  expect(editor.prosemirrorState.doc.textContent).toBe("");
  expect(placeholder()).toEqual(before);

  editor.updateBlock(editor.document[0], { content: "Typed text" });
  await expect.poll(() => placeholder().content).toBe("none");
});
