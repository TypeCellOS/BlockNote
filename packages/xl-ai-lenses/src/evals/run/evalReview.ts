import type { Block, BlockNoteEditor } from "@blocknote/core";

import type { Scenario, UserDecision } from "../scenario/scenario.js";
import { documentAgentOf } from "./evalChat.js";

// The user of a case in the review of the package: the decisions of the
// user, and the change of a second writer. They go through the document
// agent extension of the editor of the case, as the actions of a user of
// an app. The user decides on the areas of the review, as with the cards
// of an app: a card shows below the last block of its area.

type AnyBlock = Block<any, any, any>;
type AnyEditor = BlockNoteEditor<any, any, any>;

/** What the user of a case does before a follow-up (see `Scenario.followUps`). */
type BeforeRequest = Pick<
  NonNullable<Scenario["followUps"]>[number],
  "decisions" | "otherWriter"
>;

/**
 * The review of the changes of the agent in the editor of a case (see
 * `evalEditorOptions`).
 */
export function createEvalReview(editor: AnyEditor) {
  const agent = documentAgentOf(editor);

  function reviewing(): boolean {
    return agent.store.state.status === "reviewing";
  }

  /** The areas of the open review whose last block is the block with the ID. */
  function areasOfBlock(id: string) {
    const { state } = agent.store;
    if (state.status !== "reviewing") {
      return [];
    }
    return state.areas.filter(({ lastBlockId }) => lastBlockId === id);
  }

  function decide({ decision, ...scope }: UserDecision): void {
    if (scope.scope === "rest") {
      // No change is open: the user has nothing to decide on.
      if (reviewing()) {
        check(decision === "accept" ? agent.acceptAll() : agent.rejectAll());
      }
      return;
    }
    // Each decision gives new areas: the next area comes from the new
    // state. A decision ends its area, thus the count of the start is the
    // limit.
    const count = areasOfBlock(scope.id).length;
    for (let decided = 0; decided < count; decided += 1) {
      const area = areasOfBlock(scope.id)[0];
      if (area === undefined) {
        return;
      }
      check(decision === "accept" ? agent.accept(area) : agent.reject(area));
    }
  }

  return {
    /**
     * Makes the decisions of the user, in sequence, and then the change of
     * the second writer. A decision on a block is a decision on each area
     * whose last block it is. A decision with no such area, or on the rest
     * when no change is open, does nothing.
     *
     * Throws for a change of a second writer during a review: the editor
     * is read-only from the first change of the agent to the last
     * decision, thus a case cannot have it.
     */
    beforeRequest({ decisions, otherWriter }: BeforeRequest): void {
      for (const each of decisions ?? []) {
        decide(each);
      }
      if (otherWriter === undefined) {
        return;
      }
      if (reviewing()) {
        throw new Error(
          "The case has a change of a second writer during a review: the editor is read-only from the first change of the agent to the last decision",
        );
      }
      otherWriter(editor);
    },
    /**
     * The document that the agent reads: the document of the editor with
     * each open change of the agent. It is the read of a tool call, on the
     * target of the extension.
     */
    document(): Promise<AnyBlock[]> {
      return agent.target.step(
        (document) => ({ output: document.document }),
        "eval-read",
      );
    },
  };
}

/** Throws for a decision on an area that the review no longer has: the review changed during the decisions. */
function check(result: { error?: string }): void {
  if (result.error !== undefined) {
    throw new Error(`A decision of the case failed: ${result.error}`);
  }
}
