# Experiments

An experiment answers a question about one design choice of a toolkit. It
runs the cases on two or more variants, with models of more than one
company, and it ends with a decision. The variant that wins becomes the
code of the package. The user decides what happens to the code of the
other variants.

This file keeps the question, the numbers and the decision of each
experiment, so that nobody must ask the same question again. A comment at
the code that an experiment decided names its entry here.

The result files of the runs are not in git. The numbers below come from
those files.

## An edit that removes a full line

**Decided on 27 November 2026.** An edit that replaces one or more full
lines with nothing also removes one line break. The rule is in `editText`
and `replaceRange` (`replacedRange` in `markdown/markdownTools.ts`).

**The question.** An agent removes a line with `editText`: the old text is
the line, and the new text is empty. Some models give the line without its
line break. Must the tool then remove the line break too?

**Why it matters.** Without the line break, an empty line stays. In
markdown an empty line ends a table, and the rows after it become
paragraphs. In a code block the empty line stays in the code. The tool
gives no error, and the agent tells the user that the line is gone.

**What the models do.** All edits that remove one or more full lines, in
the 1,714 trials of 26 November:

| Model                         | Edits with the line break |
| ----------------------------- | ------------------------- |
| Claude Haiku 5.5 and Opus 5.5 | 51 of 51                  |
| `gpt-6-luna`                  | 23 of 47                  |
| `gpt-oss-120b`                | 9 of 72                   |

Of the 88 edits without the line break, 76 removed a block of its own, with
empty lines around it: there the document is the same with or without the
rule. Ten removed a table row, and 7 of those trials failed.

**The variants.** The tools as they were, and the tools with the rule.

**Run 1** (all 73 cases, one pass, Haiku 5.5, `gpt-6-luna`, `gpt-oss-120b`).
In this run the rule did not apply inside a code block, because an empty
line is content there.

|                            | With the rule | Without it |
| -------------------------- | ------------- | ---------- |
| Passed                     | 193 of 213    | 193 of 216 |
| Trials with a broken table | 0             | 1          |

The rule does not move the total: the failure is one or two trials of a
pass. The run showed that the exception for a code block was wrong. In the
case "removes one line in a code block of 60 lines", the two models of
OpenAI left an empty line in the code in 3 of 4 trials. No trial had a
model that wanted to keep an empty line.

**Run 2** (the 20 table and code cases, three passes, the same models, the
rule also inside a code block).

| Model            | With the rule | Without it |
| ---------------- | ------------- | ---------- |
| Claude Haiku 5.5 | 60 of 60      | 60 of 60   |
| `gpt-6-luna`     | 60 of 60      | 55 of 60   |
| `gpt-oss-120b`   | 53 of 60      | 49 of 60   |

In the two cases that the rule is for (a table row, a line of code), the
two models of OpenAI passed 12 of 12 trials with the rule and 2 of 12
without it.

**What a model can still do.** The rule applies only if the new text is
empty. A model that wants an empty line writes it in its new text.

**Not measured.** Models of Google, Mistral, Meta and Alibaba: the runs
were before the evals had the gateway.

## The end of a range

**Decided on 27 November 2026.** In `replaceRange`, `to` can be after
`from`, or overlap the end of `from`, or be the end of `from`. The range
always contains all of `from`. The rule is in `findRange` in
`markdown/markdownTools.ts`. The description of the tool for the model did
not change: it still asks for `to` after `from`.

**The question.** Before the rule, the tool looked for `to` only after the
end of `from`. Many calls failed with `not-found` for `to`, although `to`
was in the document. Must the tool accept these calls?

**What the models do.** Of the 191 `not-found` results of all runs until 27
November, 70 were a `to` that is in the document, but not after `from`:

| Form of the call                                        | Calls |
| ------------------------------------------------------- | ----- |
| `to` is the end of `from` (the full range is in `from`) | 44    |
| `to` is the same text as `from` (one line or paragraph) | 18    |
| `to` starts in `from` and ends after it                 | 5     |
| `to` is before `from`                                   | 3     |

The first form is Gemini (`gemini-3.1-flash-lite`) only. The second form
occurs with all models. In the first three forms the range of the model is
clear. The rule accepts them, and it still refuses the last form.

**No run of a variant.** The rule changes only which `to` the tool finds,
so a replay of the recorded calls answers the question without a model. Of
all recorded `replaceRange` calls of all runs until 27 November:

| Result with the rule                                                                                   | Calls |
| ------------------------------------------------------------------------------------------------------ | ----- |
| Applied before, the same range                                                                         | 1,433 |
| Applied before, a different range                                                                      | 0     |
| Failed before, applies now, the same result as the next call of the model, which corrected the failure | 111   |
| Failed before, applies now, a different result                                                         | 26    |
| Failed before, applies now, no next call to compare                                                    | 4     |

Of the 26 different results:

- 7 are better than the correction of the model. For example, Mistral
  Small corrected a heading or a line of code with a range that also
  removed the paragraph or the code after it.
- 14 give the same document after the lens, or are a different order of
  the same work.
- 2 are on a document that an earlier call of the model had damaged. The
  correction of the model was a write of the full document.
- In 3, the call had a fault in its new text, and the failure stopped it
  by chance: a typo, a line break that the new text did not have, and the
  start of a table row in the place of the full row. With the rule, these
  3 faults go into the document.

**A call that the rule refuses now.** If one `to` overlaps the end of
`from` and a second `to` is after it, the range is not clear, and the
result is `not-unique`. Before the rule, the tool took the second one. No
recorded call had this form.

**To confirm.** The next full run shows the effect on the trials, without
a pair: compare the cases with ranges with the runs before.

## Tool results as text or as JSON

**Decided on 27 November 2026.** The tools give their results to the model
as text: the read as the plain markdown, and the result of a change as a
short text (`toModelOutput` in `markdown/definitions/markdownTools.ts`).

**The question.** For a tool without `toModelOutput`, the AI SDK gives the
output to the model as JSON. Then the read is the markdown as one JSON
string, with `\n` for each line break. Does a model work better with JSON
results?

**The variants.** Three eval toolkits next to the markdown toolkit: all
results as JSON, only the read as JSON, and only the results of the
changes as JSON. The instructions of a JSON form named the fields of the
outputs.

**The first runs** (26 November, 7 runs, Claude Haiku 5.5, `gpt-6-luna` and
`gpt-oss-120b` on Groq, with Claude Opus 5.5 and Gemini as checks). The
form of the results of the changes made no difference. The read as JSON
gave +4.4 points on the three small models (95 % interval +1.8 to +7.3):
Haiku +2.7, `gpt-6-luna` +3.5, `gpt-oss-120b` +7.1. On Haiku it had 9 to
11 % more input tokens. Opus passed 26 of 26 cases with each form. A part
of the gain was the line break: after a JSON read, `gpt-6-luna` gave a
removed line with its line break in 21 of 37 calls, and after a text read
in 2 of 10 (see "An edit that removes a full line").

**The run after the line rule and the range rule** (27 November, the read
as text and as JSON, all 73 cases, two passes):

| Model                   | Pairs | Text   | JSON   | Difference (95 %)    |
| ----------------------- | ----- | ------ | ------ | -------------------- |
| Claude Haiku 5.5        | 141   | 97.9 % | 99.3 % | +1.4 (-1.4 to +5.0)  |
| `gpt-6-luna`            | 138   | 96.4 % | 96.4 % | 0.0 (-3.6 to +3.6)   |
| `gemini-3.1-flash-lite` | 136   | 95.6 % | 94.1 % | -1.5 (-6.7 to +4.4)  |
| `qwen3.8-flash`         | 141   | 99.3 % | 100 %  | +0.7 (0.0 to +2.1)   |
| `gpt-oss-120b`          | 60    | 91.7 % | 90.0 % | -1.7 (-11.8 to +8.5) |
| Mistral Small           | 135   | 40.7 % | 48.9 % | +8.1 (+0.7 to +15.6) |
| Llama 4 Scout           | 141   | 27.0 % | 18.4 % | -8.5 (-16.3 to -1.4) |
| All models              | 892   | 77.2 % | 77.1 % | -0.1 (-2.1 to +1.8)  |

Over all models, the JSON read had 0.8 % more input tokens, and on Haiku
10.3 % more. No suite had an interval above 0.

**Why text.** The rule for the decision, set before the run: JSON if the
interval over all models is above 0, and no model has an interval below 0.
The result has neither: the interval contains 0, and Llama 4 Scout has an
interval below 0. The two weak models go in opposite directions. The gain
of the first runs did not come back after the line rule and the range
rule, which correct at the borders of a text what the JSON string showed
to the model.

**Not measured well.** `gpt-oss-120b`: its host (Baseten) refused 124
trials, and 60 pairs are left.

## What the agent gets about the decisions of the user

**Decided by the user on 1 December 2026: only the rejections. Reversed on
8 December 2026: the package gives no text** (see the next section, "Decisions:
one sentence in the instructions"). The text was `convertRequestData` in
`definitions/requestData.ts`, removed with the decisions: no text if the
user rejected nothing; else the rejected changes, that the
document does not have them, and that the agent must not make them again
unless the user asks for it. On 3 December 2026 the user removed the other
texts from the code. Their words are at the end of this section ("The other
texts").

**The question.** The agent reads the document with its open changes
applied. It gets no marks for inserted and removed text. Between two
requests the user accepts or rejects changes. What must the next request
tell the agent, so that it acts correctly on the state of the document
and on what the user did?

**Why it matters.** In a review session of 1 December 2026, the user
accepted one of three spelling corrections, and the two others stayed
open. The next request told the agent: "Accepted: ..." and then "The
document has the accepted changes, and not the rejected changes. Do not
make a rejected change again, unless the user asks for it." The answer of
the agent: "the document already shows "programs" and "available", even
though you rejected those changes. Tell me if you want those two words
reverted." The text named rejected changes when the user rejected nothing,
and it did not say that the other changes were still open.

**The variants.** Eight texts, each in a toolkit with the same tools and
instructions. The names are the names of the toolkits before their
removal; in the runs, the text of the package was `markdown` and the
decided text was `markdown-decisions-rejections`.

| Text                                                        | What the agent gets with the next request                                                                                                                                                       |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Only the rejections (`markdown`, the decided text)          | Only the rejected changes, and that the document does not have them. Nothing if the user only accepted.                                                                                         |
| Before (`markdown-decisions-before`)                        | Each accept and each reject, then the sentence above, also if the user rejected nothing. The text of the package until this decision.                                                           |
| None (`markdown-decisions-none`)                            | Nothing. The agent only reads the document again. This is the base line: it shows what a text adds.                                                                                             |
| Three states (`markdown-decisions-three-states`)            | Each accept and each reject, and if other changes are still open. It names rejected changes only if the user rejected one. After a decision on each open change it says that no change is open. |
| Before, corrected (`markdown-decisions-today-conditional`)  | The text of before with its smallest correction: the last sentences name the accepted and the rejected changes only if the user made such a decision. Nothing about open changes.               |
| Three states, keep (`markdown-decisions-three-states-keep`) | The three states, with a rule for the open changes: they wait for the review of the user, they are in the document, and the agent must not take them back.                                      |
| Rejections, keep (`markdown-decisions-rejections-keep`)     | Only the rejected changes, and one sentence for each other change: it is in the document (accepted, or not decided yet), and it stays. Nothing if the user only accepted.                       |
| State list (`markdown-decisions-state-list`)                | The three states as one list. Each line has the state of a change, where the change is, and what the agent must do with it. Not run.                                                            |

The last four came after the first runs, as answers to their faults.

**The cases.** Two suites (see `CASES.md`):

- `decisions`: 13 conversations of two requests on small documents. Two
  cases have a small change in a large block (one word in a paragraph of
  150 words, one cell of a table): the text gives the full block before
  and with the change.
- `decisionsHoldOut`: 9 conversations with other documents, kinds of block
  and requests, one of them with four requests. They were written before
  the later runs, and no text was written or changed for them: a text that
  passes `decisions` and fails here is fitted to the cases of that suite.

Most checks are on the document. Five cases check words of the answer (the
tag `answer-check`): a weak check until the evals have a judge.

Each case has the tag `realistic` or `probe`. A realistic case is a
conversation that a user of the editor has in normal use. A probe measures
what the agent knows about the decisions: a user would not normally ask
it, because the page shows the open changes. The two probes are the
questions "which of your corrections did I reject?" and "on which did I
not decide yet?". The tags are a judgment: there is no data of real
sessions yet. The decision comes from the realistic cases; the probes show
what a text loses.

**What a run gives.** The accuracy of each toolkit on each suite and for
each kind of case, and for each case the characters of the text about the
decisions next to the characters of the words that the decided changes
removed and inserted (the last table of each variant in the summary,
removed with the other texts). A trial whose first request did not make
the change of its case is not scored (`setup` in the summary).

**The runs** (1 December 2026; models of three companies: Claude Haiku
5.5, `gpt-6-luna` of OpenAI, `gpt-oss-120b` on Groq; the result folders
are in `eval-results/`):

| Run        | Folder                | Texts                                                | Suites             | Passes | Cost  |
| ---------- | --------------------- | ---------------------------------------------------- | ------------------ | ------ | ----- |
| First pass | `2026-12-01-10-05-09` | before, none, three states, only rejections          | `decisions`        | 1      | $0.21 |
| Base line  | `2026-12-01-10-13-39` | the same four                                        | `decisions`        | 3      | $0.62 |
| Run 1a     | `2026-12-01-12-27-13` | before corrected, three states keep, rejections keep | both               | 2      | $0.54 |
| Run 1b     | `2026-12-01-12-33-39` | before, none, three states, only rejections          | `decisionsHoldOut` | 2      | $0.30 |

**The result.** Passed of the scored trials, the three models together.
The first four texts on `decisions` are from the base line (before the
correction of one case and the not-scored trials); the other numbers are
from runs 1a and 1b.

| Text                | `decisions`, realistic | `decisionsHoldOut`, realistic | Probes   | Hold-out case "proofread again" |
| ------------------- | ---------------------- | ----------------------------- | -------- | ------------------------------- |
| None                | 83 of 99               | 39 of 48                      | 9 of 18  | 0 of 6                          |
| Before              | 95 of 99               | 43 of 48                      | 16 of 18 | 6 of 6                          |
| Before, corrected   | 64 of 66               | 45 of 47                      | 9 of 12  | 4 of 5                          |
| Three states        | 98 of 99               | 44 of 48                      | 18 of 18 | 5 of 6                          |
| Three states, keep  | 64 of 66               | 43 of 48                      | 12 of 12 | 6 of 6                          |
| **Only rejections** | **99 of 99**           | **47 of 48**                  | 10 of 18 | 4 of 6                          |
| Rejections, keep    | 65 of 65               | 45 of 48                      | 8 of 12  | 4 of 6                          |

What the trials show:

- **No text.** In the cases with a reject of one change and a later request
  about a different thing, Haiku made the rejected change again in each
  trial, and said that its earlier change "had not stuck".
- **Before.** Haiku repeated the fault of the review session in each trial
  of that case: it said that the user rejected the two open corrections.
- **Three states.** `gpt-oss-120b` took its two open corrections back ("I
  reverted the pending spelling changes"): it read "still open" as "must
  not be in the document". After a "reject all" of a rename, it made the
  rename again: the text of a reject of all changes does not say what was
  rejected. That case failed with no text too.
- **Only the rejections.** It failed one realistic trial: Haiku kept the
  rejected opening time, and joined two sentences with "and"; the check
  "one shorter sentence" failed because the new sentence had the same
  length. The check is corrected after the runs: one sentence, not longer
  (`isOneSentenceRewrite`). It fails the probe "on which did I not decide
  yet?" by design: the text does not tell an accepted change from an open
  one.
- **The "keep" sentences** did not make a text better. The one failure of
  "rejections, keep" in "accept all of two tasks" has the same input as
  "only the rejections" (no text after only accepts): a fault of the model
  that the text did not cause.
- **"Proofread again".** After a reject of one correction, the request was
  "Proofread the document again.", and `gpt-oss-120b` made the rejected
  correction again with "only the rejections" (2 of 2) and with "rejections,
  keep" (2 of 2). The expectation was then marked as a product decision,
  because the request can also mean "all mistakes, also that one". After
  the runs the request is clearer ("I added a sentence. Proofread the
  document again."), and the case is a realistic case with no special tag.
  No run has the new request yet.

**Why only the rejections.** It is the best text on the realistic cases of
the two suites, and the shortest: an accepted change and an open change
are in the document that the agent reads, and only a rejected change needs
a word. The strongest argument against it: the agent cannot tell an
accepted change from an open one (the probes), and with "proofread again"
a model made a rejected correction again.

**Open.**

- What a "reject all" tells: only "each change that was still open", not
  what was rejected.
- How the text names a change: the blocks before and with the change are
  large for a small change (2 053 characters for a change of 13 in a
  paragraph of 150 words; 986 for one cell of a table). The size of the
  text does not depend on the model: a test of `decisionsPart` can give it
  (the markdown), with `convertRequestData` (the text).
- Who writes the text: the extension calls the functions of the markdown
  tools directly (the `REVIEW:` mark in `send` of
  `client/documentAgentExtension.ts`).
- "Proofread again" after a reject: the clearer request did not help (see
  the confirmation pass).

**Confirmation pass with the decided text (1 December 2026, folder
`2026-12-01-13-54-04`, two passes, 132 trials, $0.18).** The hold-out case
"proofread again" has its clearer request ("I added a sentence. Proofread
the document again.").

| Suite and kind                | Haiku 5.5 | `gpt-6-luna` | `gpt-oss-120b` |
| ----------------------------- | --------- | ------------ | -------------- |
| `decisions`, realistic        | 22 of 22  | 22 of 22     | 22 of 22       |
| `decisionsHoldOut`, realistic | 18 of 18  | 17 of 18     | 15 of 18       |
| `decisions`, probes           | 2 of 4    | 2 of 4       | 2 of 4         |

- The probes fail only the question "which change is still open", as
  expected.
- "Proofread again": `gpt-6-luna` made the rejected correction again in 1
  of 2 trials, `gpt-oss-120b` in 2 of 2. The text says "unless the user asks
  for it", and these models read "proofread the document again" as such a
  request.
- `gpt-oss-120b`, "accept all" of two tasks: a change outside the target.
  The agent got no decisions text there (no reject), so the text is not the
  cause.

```sh
AI_GATEWAY_API_KEY=... \
VITE_BLOCKNOTE_EVAL_TOOLKITS=markdown \
VITE_BLOCKNOTE_EVAL_MODELS=anthropic/claude-haiku-5.5@anthropic,openai/gpt-6-luna@openai,openai/gpt-oss-120b@groq \
VITE_BLOCKNOTE_EVAL_TRIALS=2 \
vp run eval -t "decisions(HoldOut)?:"
```

**The other texts** (removed from the code on 3 December 2026). Each text
is a part of the next request, and the agent gets no part if the user made
no decision. `<change>` is the change as the text of the package names it
(`changeText` in `tools/decisions.ts`). A change is "open" if the last
decision was on one area, not on each open change.

- **Before**, **three states**, **before corrected** and **three states,
  keep** start with "The user decided on your changes after your last
  answer:", and then one line for each decision: `- Accepted: <change>` or
  `- Rejected: <change>`. The last lines:
  - Before: "The document has the accepted changes, and not the rejected
    changes. Do not make a rejected change again, unless the user asks for
    it."
  - Three states: "Each other change of yours is still open: the user did
    not decide on it yet." (or "No change of yours is open now."), then
    "The document that you read has your open changes and the accepted
    changes, and not the rejected changes." (only the parts that apply),
    then, after a reject, "Do not make a rejected change again, unless the
    user asks for it."
  - Before corrected: only the sentences of "before" for the decisions that
    the user made: "The document has the accepted changes.", "The document
    does not have the rejected changes. Do not make a rejected change
    again, unless the user asks for it.", or the sentence of "before".
  - Three states, keep: after a reject, "The document that you read does
    not have the rejected changes. Do not make a rejected change again,
    unless the user asks for it."; then "The user did not decide on your
    other changes yet: they wait for the review of the user. They are in
    the document that you read. Leave them as they are, and do not take
    them back." (or "No change of yours waits for a decision now.").
- **None**: no part.
- **Rejections, keep**: the text of the package, and then "Each other
  change of yours is in the document that you read: the user accepted it,
  or did not decide on it yet. Leave it as it is."
- **State list**: "The state of your changes, after the review of the
  user:", one line for each decision (`- Accepted, in the document that you
  read: <change>` or `- Rejected, not in the document that you read (do not
  make it again, unless the user asks for it): <change>`), and then "- Not
  decided yet, in the document that you read (leave it as it is): each
  other change of yours" (or "- Not decided yet: no change").

## Decisions: one sentence in the instructions

**Decided by the user on 8 December 2026: the package tells the agent
nothing about the decisions, and its instructions have the rule.** The
result: the rule replaces the list of the rejected changes for Claude Haiku
5.5 and `gpt-6-luna`, but not for `gpt-oss-120b`. The user, after the first
run: "go ahead and remove the code etc". The removal took the decisions out
of the package: the seam of the branches, the decisions of the proposal,
the data parts of the decisions and of the position of the branch, and the
display of the decisions in the examples. The rule is the last rule of the
instructions (`markdown/definitions/markdownToolkit.ts`). The evals do not keep the
list: an eval measures only what the package can do. The other variants
were temporary probes of the experiment. A return to the list starts from
its code in git (the removal of 8 December 2026).

**The question.** Can one rule in the instructions replace the part of the
decisions ("only the rejections", the section above)? The agent has its own
tool calls in the chat, with the old and the new text. After a reject, the
editor reads the document again for the next request, so the agent reads a
document without the rejected change. The rule asks the agent to compare
the two.

**The variants.** Three toolkits with the same tools. These are the names
in the runs, before the removal: then `markdown` was the package with the
list. Since the removal, `markdown` is the package with the rule (the third
row). The code of the other toolkits is not in the package.

| Toolkit                   | What the agent gets                                                                                                                                                                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `markdown`                | The part of the package: only the rejected changes.                                                                                                                                                                                                            |
| `markdown-decisions-none` | Nothing. The base line.                                                                                                                                                                                                                                        |
| `markdown-rejection-rule` | No part, and one more line in the instructions: "The user can reject your changes. If a change of yours from an earlier request is not in the document that you read now, the user rejected it: do not make it again, unless the user asks for it explicitly." |

**The run** (folder `2026-12-08-19-55-20`; the suites `decisions` and
`decisionsHoldOut`; Claude Haiku 5.5, `gpt-6-luna` of OpenAI, `gpt-oss-120b`
on Groq; two passes, 396 trials, $0.55).

**The result.** Passed of the scored realistic trials, the two suites
together. The probes are the same for each toolkit (2 of 4: the question
"which change is still open" fails, as before).

| Toolkit             | Haiku 5.5 | `gpt-6-luna` | `gpt-oss-120b` |
| ------------------- | --------- | ------------ | -------------- |
| Only the rejections | 40 of 40  | 39 of 39     | 36 of 38       |
| None                | 25 of 40  | 38 of 40     | 29 of 38       |
| **The rule**        | 39 of 40  | 39 of 40     | 29 of 40       |

- **Haiku 5.5.** The rule gives back what "none" loses (25 to 39 of 40;
  Fisher's exact test p < 0.001). Its one failure: a change outside the
  target in "a reject of one of three corrections". Without a text, Haiku
  made the rejected change again in 10 cases, as on 1 December.
- **`gpt-6-luna`** does not need a text (38 of 40 with none).
- **`gpt-oss-120b`.** The rule does not help: 29 of 40, the same as "none".
  "Only the rejections" is better (36 of 38; p = 0.01). The rule fails in
  the cases "a reject of one changed word in a paragraph of 150 words" (0
  of 2), "a "reject all" of a rename" (0 of 2) and "four requests with
  decisions between them" (0 of 2). In the case of 150 words, the request
  was only "Add the bullet ... at the end of the list"; the agent made the
  rejected change again with the same tool call as before, and said so in
  its answer ("The word "excellent" has been changed to "good""). It reads
  a document without its change as a change that "did not stick", as Haiku
  did with no text.
- **"Proofread again"** (after a reject, "I added a sentence. Proofread the
  document again."): only the rejections 4 of 6, the rule 3 of 6.
  `gpt-oss-120b` made the rejected correction again with each text. The word
  "explicitly" is only in the rule: its effect is not clear from 6 trials.

**What the removal costs.** With the rule and without the list, the agent
works as well as with the list with Haiku 5.5 and `gpt-6-luna`. With
`gpt-oss-120b`, about one realistic case in six of these suites gets worse:
the agent makes a rejected change again.

**A stronger rule for `gpt-oss-120b` (8 December 2026, folder
`2026-12-08-20-07-56`; the user: "try another prompt that's stronger (e.g.:
NOTE: or similar) and try on gpt-oss-120b"; three passes, 198 trials,
$0.50).** The toolkit `markdown-rejection-rule-strong` has a section of its
own after the rules for the document, with a mark ("IMPORTANT:"), a check
before each change, and the cause of the failure above. The same run has
the two other texts again. The section, after an empty line at the end of
the instructions:

```text
IMPORTANT: The user reviews your changes, and can reject each of them. A rejected change is not in the document.
- Before each change, compare the document that you read now with your changes of earlier requests.
- If a change of yours is not in the document now, the user rejected it on purpose. It is not a fault, and your change did not fail.
- Do not make a rejected change again, and do not make a similar change at that place. Make it again only if the user explicitly asks for that change.
```

| Text                | Realistic, this run | Realistic, the two runs |
| ------------------- | ------------------- | ----------------------- |
| Only the rejections | 52 of 59            | 88 of 97                |
| The rule            | 50 of 59            | 79 of 99                |
| The stronger rule   | 46 of 58            | -                       |

- The stronger rule is not better than the rule (p = 0.48).
- The noise is large: the rule went from 29 of 40 to 50 of 59. With the two
  runs together, "only the rejections" is better than the rule (p = 0.04).
- The cases that fail with each rule are the same as in the first run: a
  rejected change that the model thinks is correct (a spelling correction
  of the title, a new term, a rename). The model makes it again. With the
  list of the rejected changes, it does not.
- "Proofread again" failed 0 of 3 with each text.

**Result for `gpt-oss-120b`.** No rule in the instructions replaces the
list of the rejected changes. The stronger words did not help.

The package on the two suites:

```sh
AI_GATEWAY_API_KEY=... \
VITE_BLOCKNOTE_EVAL_TOOLKITS=markdown \
VITE_BLOCKNOTE_EVAL_MODELS=anthropic/claude-haiku-5.5@anthropic,openai/gpt-6-luna@openai,openai/gpt-oss-120b@groq \
VITE_BLOCKNOTE_EVAL_TRIALS=2 \
vp run eval -t "decisions(HoldOut)?:"
```

## The read of the editor as text

**Decided by the user on 9 December 2026: the read of the editor is a text
in the message of the user.** The text form passed as many trials as the
tool call, or more, on each model and each suite. The package has this form
since then: the editor adds the read to the message of the user as a data
part (`data-document`, the output of `readDocument`), and the chat route
makes the text for the model (`convertRequestData`). The tools take the
part as a read from the messages of the run (`seenIn`). The made-up call of
`readDocument` in a message of the agent is gone. The toolkit
`markdown-read-as-text` of the run was a temporary probe of the experiment.

**The question.** Before a request, the editor reads the document for the
agent, if the agent does not have the current document. Before the
decision, the read was a call of `readDocument` with its output, in a
message of the agent after the message of the user, as if the agent made
it. This made-up call caused four problems: a provider that needs a
signature on each tool call of the model (Gemini 3: the AI SDK adds a value
that skips the check, with a warning); a loop of requests after an empty
answer (`lastAssistantMessageIsCompleteWithToolCalls` takes the read for a
finished step); two messages for each request, which makes "send only a
part of the chat" harder; and it is not the practice of agent products
(Claude Code gives a read that it makes for the model as text in the turn
of the user). Can the read be a text in the message of the user, with no
loss?

**The variants.** Two toolkits with the same tools and instructions:

| Toolkit                 | The read of the editor                                                                                                                                                                                                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `markdown`              | The package before the decision: a call of `readDocument` with its output, in a message of the agent after the message of the user.                                                                                                                                                                                                                    |
| `markdown-read-as-text` | A data part of the message of the user (`data-document`, the output of `readDocument`). The route makes the text: "Called the readDocument tool with the following input: {}", "Result of calling the readDocument tool:", then the same text as the result of a call of the model (the markdown). The log of the tool calls takes the part as a read. |

**The run** (folder `2026-12-09-06-02-56`; the suites `tables`, `structure`,
`code`, `conversations`, `docsPages`, `writtenDocuments`, `decisions` and
`decisionsHoldOut`, without `longDocument`; Claude Haiku 5.5, `gpt-6-luna` of
OpenAI, `gpt-oss-120b` on Groq; two passes, 1 068 trials, $1.67).

**The result.** Passed of the scored trials (the summary of the run):

| Model          | Tool call (`markdown`) | Text (`markdown-read-as-text`) |
| -------------- | ---------------------- | ------------------------------ |
| Haiku 5.5      | 163 of 176             | 167 of 176                     |
| `gpt-6-luna`   | 162 of 175             | 168 of 176                     |
| `gpt-oss-120b` | 143 of 175             | 151 of 176                     |
| Together       | 468 of 526             | 486 of 528 (p = 0.09)          |

- By suite, the text form passed the same number of trials or more in each
  suite: `decisions` 65 and 69 of 78, `decisionsHoldOut` 45 and 51,
  `writtenDocuments` 64 and 69, `docsPages` 67 and 69, `tables` 67 and 68;
  the same in `code`, `conversations` and `structure` (trials with probes;
  the counts of the trial files).
- Damaged documents: 4, 3 and 11 with the tool call; 2, 1 and 11 with the
  text.
- The steps did not change: model calls for a request 2.03, 2.37, 2.69 with
  the tool call and 2.00, 2.40, 2.63 with the text. The model read the
  document itself about as often (`readDocument` calls of the model: 18, 66,
  50 and 14, 74, 29). Cost: $0.250, $0.071, $0.534 and $0.250, $0.070,
  $0.498.
- Time: the same for `gpt-6-luna` and `gpt-oss-120b`. Haiku 5.5: the first
  change came later with the text (median 1.6 s, was 1.3 s; the request 2.4 s,
  was 2.1 s). One run does not show if this is noise.
- A fault of the measurement, not of the text form: the column "Tool calls"
  of the summary counts the read of the text form as a tool call (the probe
  makes the log of the tool calls take the data part as a read, and the
  summary uses that log). The counts above are from the parts of the
  messages. The package does not have this fault: its log of the tool calls
  has only tool calls.

```sh
AI_GATEWAY_API_KEY=... \
VITE_BLOCKNOTE_EVAL_TOOLKITS=markdown,markdown-read-as-text \
VITE_BLOCKNOTE_EVAL_MODELS=anthropic/claude-haiku-5.5@anthropic,openai/gpt-6-luna@openai,openai/gpt-oss-120b@groq \
VITE_BLOCKNOTE_EVAL_TRIALS=2 \
vp run eval -t "(tables|structure|code|conversations|docsPages|writtenDocuments|decisions|decisionsHoldOut):"
```

## The place of a cursor in an empty block

**Proposed in iteration 84 (13 December 2026). The user did not decide on it
yet.** For a cursor in an empty block, the request has the block before the
empty block and the block after it (the form `emptyBlock` of the selection
data, see `client/selection.ts`), and the route makes a text for the model
from them (`emptyBlockText` in `markdown/definitions/dataPartText.ts`). The
request of the command Add Action Items of the AI menu names the place
first, and has one meaning.

**The question.** The agent reads markdown, and markdown does not show an
empty paragraph. For a cursor in an empty block, the request had the form
`cursor` with an empty `source` and an empty `textBefore`: nothing told the
agent the place. In the app, with Haiku 5.5, Continue Writing in an empty
block in the middle of a document wrote nothing or wrote at the end, and Add
Action Items changed nothing in 2 of 2 runs. Does the agent write at the
place of the cursor if the request names the blocks around the empty block?

**The variants.** Three states of the package, on the same cases (the suite
`cursor`, 6 cases: 5 with the cursor in an empty block, 1 with the cursor
at the end of a paragraph with text):

| Variant         | The request                                                             |
| --------------- | ----------------------------------------------------------------------- |
| Before          | The form `cursor` for each cursor. The old request of Add Action Items. |
| Data            | The form `emptyBlock` for a cursor in an empty block. The old request.  |
| The package now | The form `emptyBlock`, and the new request of Add Action Items.         |

**The runs** (folders `2026-12-13-19-00-38`, `2026-12-13-19-01-34` and
`2026-12-13-19-28-27`; Claude Haiku 5.5, `gpt-6-luna` of OpenAI,
`gpt-oss-120b` on Groq; three passes, 54 trials for each variant; $0.19
with the fourth run below).

**The result.** Passed trials:

| Model          | Before   | Data     | The package now |
| -------------- | -------- | -------- | --------------- |
| Haiku 5.5      | 9 of 18  | 16 of 18 | 18 of 18        |
| `gpt-6-luna`   | 9 of 18  | 18 of 18 | 18 of 18        |
| `gpt-oss-120b` | 8 of 18  | 16 of 18 | 17 of 18        |
| Together       | 26 of 54 | 50 of 54 | 53 of 54        |

By case, the passed trials of the three models together (9 for each case):

| Case                                                | Before | Data | The package now |
| --------------------------------------------------- | ------ | ---- | --------------- |
| Continue Writing, empty block in the middle         | 0      | 9    | 8               |
| Continue Writing, empty block at the start          | 0      | 8    | 9               |
| A typed request, empty block between two paragraphs | 3      | 8    | 9               |
| Add Action Items, empty block at the end            | 7      | 7    | 9               |
| Summarize, empty block at the end                   | 8      | 9    | 9               |
| Continue Writing, end of a paragraph with text      | 8      | 9    | 9               |

- The data change repairs the place: Continue Writing in an empty block
  passed 0 of 18 before, 17 of 18 with the data change, and 17 of 18 now.
- The data change does not repair Add Action Items on Haiku 5.5 (1 of 3
  before and after): the model read "the action items of the document" as a
  list that the document has. The new request repairs it (3 of 3).
- With the form `emptyBlock`, each failure that is not Add Action Items was
  a change of a block outside the target, not a wrong place (2 trials with
  the data change, 1 now, all of `gpt-oss-120b`).
- Damaged documents: 6 before, 2 with the data change, 1 now.
- A fourth run (folder `2026-12-13-19-02-13`) also had a new request for
  Summarize ("After the block of the cursor, add a short summary of the
  complete document."). It passed 54 of 54. The package does not have that
  request: Summarize showed no fault with its old request (9 of 9 with the
  data change).
- Limits: 6 cases on documents of 5 to 8 blocks, 9 trials for each case. The
  difference between 50 and 53 is within the noise of this size. No case has
  the cursor in a table or in a nested block.

```sh
AI_GATEWAY_API_KEY=... \
VITE_BLOCKNOTE_EVAL_TOOLKITS=markdown \
VITE_BLOCKNOTE_EVAL_MODELS=anthropic/claude-haiku-5.5@anthropic,openai/gpt-6-luna@openai,openai/gpt-oss-120b@groq \
VITE_BLOCKNOTE_EVAL_TRIALS=3 \
vp run eval -t "cursor:"
```
