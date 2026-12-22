import { BlockNoteEditor } from "@blocknote/core";
import { blocksToYDoc, yfragmentToBlocks } from "@blocknote/core/y";
import * as Y from "@y/y";
import { describe, expect } from "vite-plus/test";

import { operationsForTexts, testDocument, textsOf } from "../../testUtil.js";
import type { ToolResult } from "../../tools/index.js";
import { type AgentChanges, localAgentChanges } from "./agentChanges.js";
import { agentReasons } from "./reasons.js";
import { createSuggestionTarget } from "./target.js";

// The target of the tool calls in the Yjs 14 mode: the change of each tool
// call goes through the changes of the agent (`AgentChanges`), which the
// app gives.

const FRAGMENT = "doc";

/**
 * A suggestion document with the test document, and the changes of the
 * agent in attributions that the test keeps.
 */
function documents() {
  const editor = BlockNoteEditor.create();
  const main = blocksToYDoc(editor, testDocument, FRAGMENT);
  const suggestionDoc = new Y.Doc({ isSuggestionDoc: true });
  Y.applyUpdateV2(suggestionDoc, Y.encodeStateAsUpdateV2(main));
  const local = localAgentChanges(suggestionDoc, Y.createContentMap(), "agent");
  const texts = () =>
    textsOf(yfragmentToBlocks(editor, suggestionDoc.get(FRAGMENT)));
  return { editor, suggestionDoc, local, texts };
}

/** A tool call that writes `texts` into the blocks, with `reason`, and gives the texts that it read. */
function writeTexts(texts: string[], reason: string) {
  return (working: BlockNoteEditor<any, any, any>): ToolResult<string[]> => {
    const read = textsOf(working.document);
    return {
      change: { operations: operationsForTexts(working, texts), reason },
      output: () => read,
    };
  };
}

describe("createSuggestionTarget", () => {
  it("does not write into the suggestion document itself: the change gets there only through the write of the agent changes, with its reason", async () => {
    const { editor, suggestionDoc, local, texts } = documents();
    const writes: Uint8Array[] = [];
    const recordOnly: AgentChanges = {
      ...local,
      async write(updateV2) {
        writes.push(updateV2);
      },
    };
    const target = createSuggestionTarget(
      editor,
      suggestionDoc.get(FRAGMENT),
      recordOnly,
    );

    await target.step(
      writeTexts(
        ["New title", "First paragraph.", "Second paragraph."],
        "A clearer title.",
      ),
      "call-1",
    );

    expect(writes).toHaveLength(1);
    expect(texts()).toEqual(["Title", "First paragraph.", "Second paragraph."]);
    // The written update has the reason of the tool call for its content
    // (the entry of the reason is in the update too, without a reason).
    const replica = new Y.Doc({ isSuggestionDoc: true });
    Y.applyUpdateV2(replica, Y.encodeStateAsUpdateV2(suggestionDoc));
    Y.applyUpdateV2(replica, writes[0]);
    const reasonsOf = agentReasons(replica);
    const { inserts } = Y.createContentIdsFromUpdateV2(writes[0]);
    const reasons = [...inserts.clients].flatMap(([client, ranges]) =>
      ranges
        .getIds()
        .flatMap(({ clock }: { clock: number }) =>
          reasonsOf(Y.createID(client, clock)),
        ),
    );
    expect(new Set(reasons)).toEqual(new Set(["A clearer title."]));
  });

  it("runs two tool calls that come at the same time one after the other: the second reads the change of the first, also if the write waits", async () => {
    const { editor, suggestionDoc, local, texts } = documents();
    const slow: AgentChanges = {
      ...local,
      async write(change) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        await local.write(change);
      },
    };
    const target = createSuggestionTarget(
      editor,
      suggestionDoc.get(FRAGMENT),
      slow,
    );

    const [first, second] = await Promise.all([
      target.step(
        writeTexts(
          ["New title", "First paragraph.", "Second paragraph."],
          "A clearer title.",
        ),
        "call-1",
      ),
      target.step(
        writeTexts(
          ["New title", "First.", "Second paragraph."],
          "One word is enough.",
        ),
        "call-2",
      ),
    ]);

    expect(first).toEqual(["Title", "First paragraph.", "Second paragraph."]);
    expect(second).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(texts()).toEqual(["New title", "First.", "Second paragraph."]);
  });

  it("writes only the changes of its tool call: the update of a write has no deletion of an earlier write", async () => {
    const { editor, suggestionDoc, local } = documents();
    const updates: Uint8Array[] = [];
    const recording: AgentChanges = {
      ...local,
      async write(change) {
        updates.push(change);
        await local.write(change);
      },
    };
    const target = createSuggestionTarget(
      editor,
      suggestionDoc.get(FRAGMENT),
      recording,
    );

    await target.step(
      writeTexts(
        ["New title", "First paragraph.", "Second paragraph."],
        "A clearer title.",
      ),
      "call-1",
    );
    await target.step(
      writeTexts(["New title", "First.", "Second paragraph."], "Shorter."),
      "call-2",
    );

    const [first, second] = updates.map(
      (update) => Y.createContentIdsFromUpdateV2(update).deletes,
    );
    expect(first.isEmpty()).toBe(false);
    expect(second.isEmpty()).toBe(false);
    expect(Y.intersectSets(first, second).isEmpty()).toBe(true);
  });

  it("gives the error of a failed write to its tool call, and runs the next tool call", async () => {
    const { editor, suggestionDoc, local, texts } = documents();
    let calls = 0;
    const failsOneTime: AgentChanges = {
      ...local,
      async write(change) {
        calls++;
        if (calls === 1) {
          throw new Error("The write did not arrive");
        }
        await local.write(change);
      },
    };
    const target = createSuggestionTarget(
      editor,
      suggestionDoc.get(FRAGMENT),
      failsOneTime,
    );

    const failed = target.step(
      writeTexts(
        ["New title", "First paragraph.", "Second paragraph."],
        "A clearer title.",
      ),
      "call-1",
    );
    const next = target.step(
      writeTexts(
        ["Title", "First.", "Second paragraph."],
        "One word is enough.",
      ),
      "call-2",
    );

    await expect(failed).rejects.toThrow("The write did not arrive");
    await next;
    expect(texts()).toEqual(["Title", "First.", "Second paragraph."]);
  });

  it("writes nothing for a tool call without a change", async () => {
    const { editor, suggestionDoc, local, texts } = documents();
    let writes = 0;
    const counted: AgentChanges = {
      ...local,
      async write() {
        writes++;
      },
    };
    const target = createSuggestionTarget(
      editor,
      suggestionDoc.get(FRAGMENT),
      counted,
    );

    const output = await target.step(
      (working) => ({ output: textsOf(working.document) }),
      "call-1",
    );

    expect(output).toEqual(["Title", "First paragraph.", "Second paragraph."]);
    expect(writes).toBe(0);
    expect(texts()).toEqual(["Title", "First paragraph.", "Second paragraph."]);
  });
});
