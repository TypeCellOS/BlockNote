import * as Y from "@y/y";
import { describe, expect } from "vite-plus/test";

import type { SetupEditor } from "../../../../../tests/src/commands/browser/setupEditor.js";
import { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import { blocksToYDoc } from "../utils.js";
import { SuggestionsExtension, withCollaboration } from "./index.js";

// The custom attributions of a change of the suggestion document (for
// example `insert:source` of YHub) go to the DOM of its mark, as
// `data-attribution-<name>`: the CSS of an app can style the marks of one
// source.

/** The Y node of the first block of a fragment, a heading. */
function firstBlock(fragment: Y.Node): Y.Node {
  const blockGroup = fragment.toArray()[0] as Y.Node;
  const blockContainer = blockGroup.toArray()[0] as Y.Node;
  return blockContainer.toArray()[0] as Y.Node;
}

/**
 * An editor that shows the suggestion document of a heading "Hello" and a
 * paragraph "World". `change` changes the suggestion document, and the
 * change gets the attributions `attributes` (for example
 * `["insert", "user-1"]`, `["insert:source", "ai"]`).
 */
async function editorWithChange(
  setupEditor: SetupEditor,
  onTestFinished: (fn: () => void) => void,
  change: (fragment: Y.Node) => void,
  attributes: { insert: [string, string][]; delete: [string, string][] },
) {
  const main = blocksToYDoc(
    BlockNoteEditor.create(),
    [
      { type: "heading", props: { level: 1 }, content: "Hello" },
      { type: "paragraph", content: "World" },
    ],
    "doc",
  );
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(main));
  const updates: Uint8Array[] = [];
  suggestionDoc.on("updateV2", (update: Uint8Array) => updates.push(update));
  suggestionDoc.transact(() => change(suggestionDoc.get("doc")));
  const { inserts, deletes } = Y.createContentIdsFromUpdateV2(
    Y.mergeUpdatesV2(updates.map((update) => new Uint8Array(update))),
  );
  const attributions = Y.createContentMap();
  Y.insertIntoIdMap(
    attributions.inserts,
    Y.createIdMapFromIdSet(
      inserts,
      attributes.insert.map(([name, value]) =>
        Y.createContentAttribute(name, value),
      ),
    ),
  );
  Y.insertIntoIdMap(
    attributions.deletes,
    Y.createIdMapFromIdSet(
      deletes,
      attributes.delete.map(([name, value]) =>
        Y.createContentAttribute(name, value),
      ),
    ),
  );
  const renderer = Y.createDiffRenderer(main, suggestionDoc, { attributions });
  onTestFinished(() => {
    renderer.destroy();
    suggestionDoc.destroy();
    main.destroy();
  });
  const { editor } = await setupEditor({
    mountType: "dom",
    ...withCollaboration({
      extensions: [],
      collaboration: {
        fragment: main.get("doc"),
        suggestionDoc,
        renderer,
        provider: undefined,
        user: { name: "Test User", color: "#FF0000" },
      },
    }),
  });
  editor.getExtension(SuggestionsExtension)!.viewSuggestions();
  return editor;
}

const BY_AI = {
  insert: [
    ["insert", "user-1"],
    ["insert:source", "ai"],
  ],
  delete: [
    ["delete", "user-1"],
    ["delete:source", "ai"],
  ],
} satisfies Parameters<typeof editorWithChange>[3];

describe("YAttributionMarks custom attributions", () => {
  it("puts the custom attributions of an insertion and of a deletion on their marks", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const editor = await editorWithChange(
      setupEditor,
      onTestFinished,
      (fragment) => {
        firstBlock(fragment).delete(0, 5);
        firstBlock(fragment).insert(0, "Hi");
      },
      BY_AI,
    );

    const root = editor.domElement!;
    await expect.poll(() => root.querySelector("ins")?.textContent).toBe("Hi");
    expect(root.querySelector("ins")!.dataset["attributionSource"]).toBe("ai");
    expect(root.querySelector("del")!.textContent).toBe("Hello");
    expect(root.querySelector("del")!.dataset["attributionSource"]).toBe("ai");
    // The look of core stays: the content span has the classes of core.
    expect(root.querySelector("ins > span")!.className).toBe(
      "bn-suggestion-mark",
    );
  });

  it("puts the custom attributions of a changed node attribute on its mark", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const editor = await editorWithChange(
      setupEditor,
      onTestFinished,
      (fragment) => firstBlock(fragment).setAttr("level", 2),
      BY_AI,
    );

    const root = editor.domElement!;
    await expect
      .poll(() => root.querySelector("[data-type='attributes']"))
      .not.toBeNull();
    expect(
      root.querySelector<HTMLElement>("[data-type='attributes']")!.dataset[
        "attributionSource"
      ],
    ).toBe("ai");
  });

  it("puts no custom attribution on the mark of a change without one", async ({
    setupEditor,
    onTestFinished,
  }) => {
    const editor = await editorWithChange(
      setupEditor,
      onTestFinished,
      (fragment) => firstBlock(fragment).insert(0, "Hi "),
      { insert: [["insert", "user-1"]], delete: [] },
    );

    const root = editor.domElement!;
    await expect.poll(() => root.querySelector("ins")?.textContent).toBe("Hi ");
    expect(
      root
        .querySelector("ins")!
        .getAttributeNames()
        .filter((name) => name.startsWith("data-attribution-")),
    ).toEqual([]);
  });
});
