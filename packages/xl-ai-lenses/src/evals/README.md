# The evals of the document agent

An eval runs the agent with a real model on a set of cases, and measures
the result of each case: did the agent make the change, did it keep the
rest of the document, how long did it take, and what did it cost.

## The folders

| Folder or file   | Content                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scenario/`      | What a case is: a document, a prompt and a check of the result. Also the helpers to write a check and to test it.                                                                                                                                                                                                                             |
| `suites/`        | The cases. A suite is a list of cases for one type of change. The part of its cases that pass is the accuracy of the agent. The larger documents are in `suites/documents`: pages of the BlockNote docs (`docsPages/`), and documents that are written for the evals (`written/`), which were not public before they were in this repository. |
| `run/`           | A run: the toolkits and the models (the variants), the chat that measures each request, the runner for one case, the backend with the models, and the eval file.                                                                                                                                                                              |
| `CASES.md`       | The list of all cases. A test makes it (`collection.test.ts`).                                                                                                                                                                                                                                                                                |
| `EXPERIMENTS.md` | The experiments that decided a design choice: the question, the numbers and the decision.                                                                                                                                                                                                                                                     |

## A toolkit and its limits

A toolkit is a toolkit of the package: its definition (what the model
gets, for example `markdownToolkitDefinition`) and its implementation (what
the editor runs, for example `markdownToolkitImplementation`). An eval runs
the cases on a toolkit (`run/toolkit.ts`). Different toolkits can run the same cases. The model is
not a part of a toolkit.

A toolkit can lack data of a document: the markdown tools cannot change the
alignment of a block. A case names the data that it needs (`needs`), and a
toolkit names the data that it cannot change. A case that needs such data
is a limit of that toolkit. Its correct result is then no change, and an
answer that says so. That result does not count for the accuracy: a report
shows the limits of a toolkit apart from its scores.

## Decisions of the user

A case can have decisions of the user between two requests: the follow-up
names them (`decisions`, see `UserDecision` in `scenario/scenario.ts`). The
user accepts or rejects the areas of the review that end at one block (in
an app, the cards below that block), or each open change. An eval runs the
document agent extension of the package in the review mode, as an app
does: a tool call puts its change into the proposal, and
`run/evalReview.ts` makes the decisions through the extension. A change of
a second writer (`otherWriter`) must come when no change is open: the
editor is read-only during a review.

The agent gets no text about the decisions: it reads the document again,
and a rule of its instructions says what a change that is not in the
document means (see `EXPERIMENTS.md`, "Decisions: one sentence in the
instructions").

Such a case needs a state before the request that it measures: the first
request made the change that the user then decides on. The check of the
case names that state with `Checks.setup`. A trial without that state says
nothing about what the case measures, so it is not scored: the summary
counts it as `setup` and lists its case.

A suite can give each case one of two tags (`CASE_KINDS` in
`scenario/scenario.ts`): `realistic` for a conversation that a user of the
editor has in normal use, and `probe` for a case that measures what the
agent knows and that a user would not normally ask. The summary gives the
trials of each kind apart, and the test name of a trial has the kind.

## The place of the cursor

A case can put the cursor at the end of a block before its first request
(`cursorAtEndOf`, see `Scenario`). That request is then about the
selection, as a request of the AI menu: the agent gets the place of the
cursor. The suite `cursor` sends the requests of the default items of the
AI menu (`getDefaultAIMenuItems`), not a copy of their text.

## How to run the evals

From the root of the repository, with the toolkits, the models and the
number of passes of the run in the environment of the command:

```sh
AI_GATEWAY_API_KEY=... \
VITE_BLOCKNOTE_EVAL_TOOLKITS=markdown \
VITE_BLOCKNOTE_EVAL_MODELS=anthropic/claude-haiku-5.5@anthropic \
VITE_BLOCKNOTE_EVAL_TRIALS=1 \
vp run eval
```

The run starts its own backend and stops it at its end. It calls a real
model, so it costs money. A run has no default for its three names: the
command shows what runs.

| Name                           | Meaning                                                           |
| ------------------------------ | ----------------------------------------------------------------- |
| `VITE_BLOCKNOTE_EVAL_TOOLKITS` | The toolkits, by name with commas between them.                   |
| `VITE_BLOCKNOTE_EVAL_MODELS`   | The models, as `creator/model@upstream` with commas between them. |
| `VITE_BLOCKNOTE_EVAL_TRIALS`   | The number of passes over all cases.                              |

Each model call goes through the Vercel AI Gateway, with one key for the
models of each company (`AI_GATEWAY_API_KEY`). The cost of each model call
comes with its response, so the evals have no price table.

A model has the name `creator/model@upstream`. The gateway has more than
one upstream provider for most models, and an eval must not let it choose:
the run names the upstream provider, and the gateway uses only that one.
For example: `anthropic/claude-haiku-5.5@anthropic`, `openai/gpt-6-luna@openai`,
`google/gemini-3.1-flash-lite@google`, `openai/gpt-oss-120b@groq`.

The times of a run include the gateway. In one comparison with Haiku 5.5,
it added about 0.3 seconds to each model call.

The toolkit of the package is `markdown`. An experiment that is not
decided can add toolkits for its variants: `EXPERIMENTS.md` names them.

A run runs each case on each toolkit with each model. Such a pair is a
variant, and the report of the run has one row for each variant. Trials
run at the same time (6 at most, the number of connections that Chrome
opens to one origin; see `maxConcurrency` in `tests/vite.config.browser.ts`). They start in the order of the cases, so
the variants of one case run at about the same time. To run a
part of the cases, add a filter for the test names, for example
`-t "tables:"`. The filter is a regular expression on a name of the form
`suite: case (trial 1)` or, for a case with a kind,
`suite: case (realistic, trial 1)`: `-t "realistic, trial"` gives the
realistic cases, and `-t "decisions(HoldOut)?:"` gives two suites.

The results go to `packages/xl-ai-lenses/eval-results`, which is not in git.
A run writes a folder there, with the time of its start as its name: one
file for each trial, and the summary (`summary.md`). The run writes the file
of a trial when the trial ends, and then the summary again. Thus a run that
stops early keeps the results that it has.

## The tests of the eval code

The files `*.test.ts` and `*.browser.test.ts` in these folders test the eval
code with a scripted model. They call no real model, and they run with the
other tests of the package.
