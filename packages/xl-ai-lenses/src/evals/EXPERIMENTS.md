# Experiments

An experiment answers a question about one design choice of a toolkit. It
runs the cases on two or more variants, with models of more than one
company, and it ends with a decision. The variant that wins becomes the
code of the package. The code of the other variants is deleted.

This file keeps the question, the numbers and the decision of each
experiment, so that nobody must ask the same question again. A comment at
the code that an experiment decided names its entry here.

The result files of the runs are not in git. The numbers below come from
those files.

## An edit that removes a full line

**Decided on 27 November 2026.** An edit that replaces one or more full
lines with nothing also removes one line break. The rule is in `editText`
and `replaceRange` (`replacedRange` in `tools/markdownTools.ts`).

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
`tools/markdownTools.ts`. The description of the tool for the model did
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
short text (`toModelOutput` in `definitions/markdownTools.ts`).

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
