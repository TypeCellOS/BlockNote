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

/** One requirement of a check: it passed or it failed, with a text for a person. */
export type Requirement = { pass: boolean; detail: string };

export type CheckResult = {
  /** Each requirement passed. */
  pass: boolean;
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
};

export type CheckContext = {
  /** The document before the first request. */
  before: AnyBlock[];
  /** The document after the last request. */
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
     * A change that a second writer makes to the document before this
     * request. The agent does not make this change, and gets no message
     * about it.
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

  result(): CheckResult {
    return {
      pass: this.requirements.every((requirement) => requirement.pass),
      preserved: this.preserved,
      requirements: this.requirements,
    };
  }
}
