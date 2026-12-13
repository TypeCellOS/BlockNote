import type { Block, BlockNoteEditor, PartialBlock } from "@blocknote/core";

// An eval scenario is a user story: a document, a prompt and a check of the
// result. A check answers two questions. Did the agent make the change that
// the user asked for (`pass`)? Did it keep each other block as it was
// (`preserved`)? The second answer finds a corrupted document.

type AnyBlock = Block<any, any, any>;

/**
 * Data of a document that a toolkit can lack: its tools cannot change it.
 * A case names such data with `needs`, and a toolkit names the data that
 * it cannot change (see `run/toolkit.ts`).
 */
export type Need = "alignment";

/**
 * How a case relates to the use of the editor, for a suite that gives each
 * case one of these tags. `realistic`: a user of the editor does this in
 * normal use. `probe`: the case measures what the agent knows, and a user
 * would not normally ask it. A report gives the two kinds apart. The tag is
 * a judgment: there is no data of real sessions yet.
 */
export const CASE_KINDS = ["realistic", "probe"] as const;

export type CaseKind = (typeof CASE_KINDS)[number];

/** The kind of a case, from its tags. `undefined` for a case without such a tag. */
export function kindOf(tags: readonly string[]): CaseKind | undefined {
  return CASE_KINDS.find((kind) => tags.includes(kind));
}

/** One requirement of a check: it passed or it failed, with a text for a person. */
export type Requirement = { pass: boolean; detail: string };

export type CheckResult = {
  /** Each requirement passed. */
  pass: boolean;
  /**
   * True if the case had its state before the request that it measures (see
   * `Checks.setup`). A trial without that state is not scored: it says
   * nothing about what the case measures.
   */
  setup: boolean;
  /**
   * The part of the blocks outside the target that did not change (an exact
   * comparison). 1 if the check does not measure it.
   */
  preserved: number;
  requirements: Requirement[];
};

/** What the agent did for one request of a case. */
export type RequestSummary = {
  /** The last text answer of that request ("" if the request has none). */
  answer: string;
  /** True if the request changed the document. */
  changed: boolean;
  /** The document after the request, with each change of the agent. */
  document: AnyBlock[];
};

/**
 * A decision of the user on changes of the agent, before a follow-up of a
 * case (see `followUps`).
 *
 * - `block`: a decision on each area of the review whose last block is
 *   the block with this ID (in an app, the cards below that block). An
 *   accept puts the changes of the area into the document. A reject
 *   removes them. If no area ends at the block, for example because the
 *   agent did not change it, the decision is none: the agent gets nothing
 *   for it. The check of the case must then fail, on the document after
 *   the request before the decision.
 * - `rest`: a decision on each change that is open: "accept all" or
 *   "reject all". A reject gives the document the content that it had
 *   before the open changes, also for a block that the agent added or
 *   removed.
 */
export type UserDecision =
  | { decision: "accept" | "reject"; scope: "block"; id: string }
  | { decision: "accept" | "reject"; scope: "rest" };

export type CheckContext = {
  /** The document before the first request. */
  before: AnyBlock[];
  /** The document after the last request, with each open change of the agent. */
  after: AnyBlock[];
  /** One entry for each request: the prompt, then each follow-up. */
  requests: RequestSummary[];
};

export type Scenario = {
  name: string;
  /**
   * What the case tests, for example "update", "add", "delete", "table".
   * `CASES.md` counts the cases for each tag.
   */
  tags: string[];
  /** Where the case comes from, for example "synthetic", "issue #2362", "production". */
  source: string;
  document: PartialBlock<any, any, any>[];
  prompt: string;
  /**
   * The ID of the block of the cursor before the first request. The cursor
   * is at the end of the text of the block. The first request is then about
   * the selection (`useSelection` of `send`), as a request of the AI menu:
   * the agent gets the place of the cursor. Without it, no request is about
   * the selection.
   */
  cursorAtEndOf?: string;
  /**
   * The data that the change of this case needs, if a toolkit can lack it.
   * For a toolkit that lacks it, the case is a limit of that toolkit: the
   * correct result is no change and an answer that says so (see
   * `checkRefusal`), and the result does not count for the accuracy.
   */
  needs?: Need;
  /**
   * More requests in the same chat, after `prompt`. Each request works on
   * the document as the request before it left it.
   */
  followUps?: {
    prompt: string;
    /**
     * The decisions of the user on the changes of the agent before this
     * request, in sequence. The agent gets no text about them: it reads the
     * document again. A change of the agent is open from its tool call to a
     * decision on it, and the document that the agent reads has each open
     * change (see `run/evalReview.ts`).
     */
    decisions?: UserDecision[];
    /**
     * A change that a second writer makes to the document before this
     * request, after the decisions. The agent does not make this change,
     * and gets no message about it. No change of the agent can be open
     * then: the editor is read-only during a review, thus a run throws.
     */
    otherWriter?: (editor: BlockNoteEditor<any, any, any>) => void;
  }[];
  check: (context: CheckContext) => CheckResult;
};

/**
 * The exact comparison outside the target: each block of `before` that is not a
 * target must be in `after` without a change. Returns the part of these blocks
 * that did not change.
 */
export function scorePreservation(
  before: AnyBlock[],
  after: AnyBlock[],
  targetIds: readonly string[],
): { preserved: number; unintended: string[] } {
  const untouched = before.filter((block) => !targetIds.includes(block.id));
  const changed = untouched
    .filter((block) => {
      const now = after.find((candidate) => candidate.id === block.id);
      return JSON.stringify(now) !== JSON.stringify(block);
    })
    .map((block) => block.id);
  // The blocks that stay must also keep their order: a move of a block that
  // the request did not name is a change outside the target.
  const kept = new Set(untouched.map((block) => block.id));
  const orderNow = after
    .filter((block) => kept.has(block.id))
    .map((block) => block.id);
  const orderBefore = untouched
    .map((block) => block.id)
    .filter((id) => orderNow.includes(id));
  const moved = orderNow.filter(
    (id, index) => id !== orderBefore[index] && !changed.includes(id),
  );
  const unintended = [...changed, ...moved];
  return {
    preserved:
      untouched.length === 0 ? 1 : 1 - unintended.length / untouched.length,
    unintended,
  };
}

/** Collects the requirements of one check, and gives its result. */
export class Checks {
  private readonly requirements: Requirement[] = [];
  private preserved = 1;
  private hasSetup = true;

  /** Each block outside `targetIds` must be without a change. */
  preserve(
    before: AnyBlock[],
    after: AnyBlock[],
    targetIds: readonly string[],
  ) {
    const { preserved, unintended } = scorePreservation(
      before,
      after,
      targetIds,
    );
    this.preserved = preserved;
    this.require(
      unintended.length === 0,
      unintended.length === 0
        ? "nothing outside the target changed"
        : `changed outside the target: ${unintended.join(", ")}`,
    );
  }

  /** A requirement of the requested change that the case must meet. */
  require(condition: boolean, detail: string) {
    this.requirements.push({ pass: condition, detail });
  }

  /**
   * A requirement of the state that the case needs before the request that
   * it measures: for example, the first request made the change that the
   * user then decides on. If it fails, the agent did not get the situation
   * of the case, and the trial is not scored.
   */
  setup(condition: boolean, detail: string) {
    this.hasSetup &&= condition;
    this.require(condition, detail);
  }

  result(): CheckResult {
    return {
      pass: this.requirements.every((requirement) => requirement.pass),
      setup: this.hasSetup,
      preserved: this.preserved,
      requirements: this.requirements,
    };
  }
}
