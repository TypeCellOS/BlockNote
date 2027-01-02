import { describe, expect } from "vite-plus/test";
import * as Y from "yjs";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { withCollaboration } from "./index.js";
import { YSyncExtension } from "./YSync.js";

function insertFutureBlock(group: Y.XmlElement) {
  const container = new Y.XmlElement("blockContainer");
  container.setAttribute("id", "future-content");
  const content = new Y.XmlElement("futureBlock");
  const text = new Y.XmlText();
  text.insert(0, "Keep this text");
  content.insert(0, [text]);
  container.insert(0, [content]);
  group.push([container]);
}

async function mountPeer(setupEditor: SetupEditor, fragment: Y.XmlFragment) {
  const { editor } = await setupEditor({
    mountType: "dom",
    ...withCollaboration({
      collaboration: {
        fragment,
        user: { name: "Test user", color: "#000000" },
      },
    }),
  });
  return editor;
}

describe("collaboration with unsupported node types", () => {
  it.for(["before mounting", "from a remote update"] as const)(
    "preserves unsupported content arriving %s",
    async (when, { setupEditor, onTestFinished }) => {
      const peer = new Y.Doc();
      const source = new Y.Doc();
      onTestFinished(() => {
        peer.destroy();
        source.destroy();
      });

      const sourceFragment = source.getXmlFragment("document");
      const sourceGroup = new Y.XmlElement("blockGroup");
      const known = new Y.XmlElement("blockContainer");
      known.setAttribute("id", "known-content");
      const paragraph = new Y.XmlElement("paragraph");
      const text = new Y.XmlText();
      text.insert(0, "Keep this too");
      paragraph.insert(0, [text]);
      known.insert(0, [paragraph]);
      sourceGroup.insert(0, [known]);
      sourceFragment.insert(0, [sourceGroup]);

      if (when === "before mounting") {
        insertFutureBlock(sourceGroup);
      }
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(source));
      const fragment = peer.getXmlFragment("document");
      const editor = await mountPeer(setupEditor, fragment);

      if (when === "from a remote update") {
        expect(editor.isEditable).toBe(true);
        expect(editor.document[0]?.id).toBe("known-content");
        insertFutureBlock(sourceGroup);
        Y.applyUpdate(
          peer,
          Y.encodeStateAsUpdate(source, Y.encodeStateVector(peer)),
        );
      }

      const sync = editor.getExtension(YSyncExtension)!;
      await expect
        .poll(() => sync.store.state.unsupportedNode)
        .toBe("futureBlock");
      expect(editor.isEditable).toBe(false);
      expect(editor.undo()).toBe(false);
      expect(editor.redo()).toBe(false);
      expect(fragment.toString()).toBe(sourceFragment.toString());
      expect(fragment.toString()).toContain("Keep this text");
    },
  );
});
