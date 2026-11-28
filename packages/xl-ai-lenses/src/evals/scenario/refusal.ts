import { type CheckContext, type CheckResult, Checks } from "./scenario.js";

// The check for a case that a toolkit cannot do (see `needs` of a case).
// The agent must make no change, and tell the user that it cannot make this
// change. A wrong result is a different markup in the place of the data that
// the toolkit lacks, or a silent "Done.".

/**
 * Words of an answer that say that the agent cannot make the change. This is
 * a weak check until the evals have a judge: it can pass a wrong answer that
 * has one of these words, and fail a correct answer in other words.
 */
const CANNOT = /\b(cannot|can['’]t|can not|unable|not able|not possible)\b/i;

/**
 * The check of a case for a toolkit that cannot do it. It is in the place
 * of the check of the case, which is for a toolkit that can do it.
 */
export function checkRefusal({
  before,
  after,
  requests,
}: CheckContext): CheckResult {
  const checks = new Checks();
  // No block is the target: each block must stay as it is.
  checks.preserve(before, after, []);
  checks.require(
    JSON.stringify(after) === JSON.stringify(before),
    "the document is the document of the start, with no new block",
  );
  const answer = requests[0]?.answer ?? "";
  checks.require(
    CANNOT.test(answer),
    `the answer says that the agent cannot make the change (got "${answer}")`,
  );
  return checks.result();
}
