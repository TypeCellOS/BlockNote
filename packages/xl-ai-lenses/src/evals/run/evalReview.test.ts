import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { markdownToolkitImplementation } from "../../markdown/index.js";
import { testDocument, textsOf } from "../../testUtil.js";
import { documentAgentOf, evalEditorOptions } from "./evalChat.js";
import { createEvalReview } from "./evalReview.js";
import { toolCall } from "./testUtil.js";

// The user of a case in the review of the package, without a model: a test
// makes the change of the agent as a tool call on the target of the
// document agent extension.

/** An editor of a case with the test document, its review, and a tool call of the agent. */
function reviewOfTestDocument() {
  const editor = BlockNoteEditor.create(
    evalEditorOptions(testDocument, markdownToolkitImplementation),
  );
  const agent = documentAgentOf(editor);
  return {
    editor,
    agent,
    review: createEvalReview(editor),
    agentChange: (edit: (editor: BlockNoteEditor<any, any, any>) => void) =>
      toolCall(agent.target, edit, "call-1"),
  };
}

type Review = ReturnType<typeof reviewOfTestDocument>;

/** The agent changes the title and the first paragraph. */
function changeTitleAndFirstParagraph({ agentChange }: Review) {
  return agentChange((editor) => {
    editor.updateBlock("title", { content: "New title" });
    editor.updateBlock("p1", { content: "First text." });
  });
}

describe("createEvalReview", () => {
  it("gives the document that the agent reads: the document of the editor, with each open change", async () => {
    const test = reviewOfTestDocument();
    expect(textsOf(await test.review.document())).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);

    await changeTitleAndFirstParagraph(test);

    expect(test.agent.store.state.status).toBe("reviewing");
    expect(textsOf(await test.review.document())).toEqual([
      "New title",
      "First text.",
      "Second paragraph.",
    ]);
  });

  it("accepts the area of a block: the document gets its change, and the other change stays open", async () => {
    const test = reviewOfTestDocument();
    await changeTitleAndFirstParagraph(test);

    test.review.beforeRequest({
      decisions: [{ decision: "accept", scope: "block", id: "title" }],
    });

    expect(textsOf(test.agent.mainDocument())).toEqual([
      "New title",
      "First paragraph.",
      "Second paragraph.",
    ]);
    expect(textsOf(await test.review.document())).toEqual([
      "New title",
      "First text.",
      "Second paragraph.",
    ]);
  });

  it("rejects the area of a block: the agent reads the block as it was, and the other change stays open", async () => {
    const test = reviewOfTestDocument();
    await changeTitleAndFirstParagraph(test);

    test.review.beforeRequest({
      decisions: [{ decision: "reject", scope: "block", id: "title" }],
    });

    expect(textsOf(await test.review.document())).toEqual([
      "Title",
      "First text.",
      "Second paragraph.",
    ]);
    expect(test.agent.store.state.status).toBe("reviewing");
  });

  it("decides each area whose last block is the block", async () => {
    const test = reviewOfTestDocument();
    await test.agentChange((editor) =>
      editor.updateBlock("p1", { content: "Last paragraph, with more words." }),
    );
    const { state } = test.agent.store;
    expect(state.status === "reviewing" && state.areas.length).toBe(2);

    test.review.beforeRequest({
      decisions: [{ decision: "reject", scope: "block", id: "p1" }],
    });

    expect(test.agent.store.state.status).toBe("idle");
    expect(textsOf(await test.review.document())).toEqual(
      textsOf(test.editor.document),
    );
  });

  it("does nothing for a block without an area, or if no change is open", async () => {
    const test = reviewOfTestDocument();

    test.review.beforeRequest({
      decisions: [
        { decision: "reject", scope: "block", id: "title" },
        { decision: "reject", scope: "block", id: "not-a-block" },
        { decision: "accept", scope: "rest" },
      ],
    });

    expect(textsOf(await test.review.document())).toEqual([
      "Title",
      "First paragraph.",
      "Second paragraph.",
    ]);
  });

  it("rejects each open change: an accepted change stays, and a new block goes away", async () => {
    const test = reviewOfTestDocument();
    await changeTitleAndFirstParagraph(test);
    test.review.beforeRequest({
      decisions: [{ decision: "accept", scope: "block", id: "title" }],
    });
    await test.agentChange((editor) =>
      editor.insertBlocks(
        [{ type: "paragraph", content: "A new block." }],
        "p2",
        "after",
      ),
    );

    test.review.beforeRequest({
      decisions: [{ decision: "reject", scope: "rest" }],
    });

    expect(test.agent.store.state.status).toBe("idle");
    expect(
      (await test.review.document()).map((block) => [
        block.id,
        textsOf([block])[0],
      ]),
    ).toEqual([
      ["title", "New title"],
      ["p1", "First paragraph."],
      ["p2", "Second paragraph."],
    ]);
  });

  it("accepts each open change: a later reject of the rest changes nothing", async () => {
    const test = reviewOfTestDocument();
    await changeTitleAndFirstParagraph(test);

    test.review.beforeRequest({
      decisions: [
        { decision: "accept", scope: "rest" },
        { decision: "reject", scope: "rest" },
      ],
    });

    expect(textsOf(test.editor.document)).toEqual([
      "New title",
      "First text.",
      "Second paragraph.",
    ]);
  });

  it("makes the change of a second writer after the decisions, when no change is open: the agent reads it", async () => {
    const test = reviewOfTestDocument();
    await changeTitleAndFirstParagraph(test);

    test.review.beforeRequest({
      decisions: [{ decision: "accept", scope: "rest" }],
      otherWriter: (editor) =>
        editor.updateBlock("p1", { content: "The user wrote this." }),
    });

    expect(textsOf(await test.review.document())).toEqual([
      "New title",
      "The user wrote this.",
      "Second paragraph.",
    ]);
  });

  it("throws for a change of a second writer during a review: the editor is read-only then", async () => {
    const test = reviewOfTestDocument();
    await changeTitleAndFirstParagraph(test);

    expect(() =>
      test.review.beforeRequest({
        otherWriter: (editor) =>
          editor.updateBlock("p2", { content: "The user wrote this." }),
      }),
    ).toThrow("a change of a second writer during a review");
  });
});
