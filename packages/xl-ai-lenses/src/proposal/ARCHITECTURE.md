# The proposal: data model and architecture

|              |                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Status**   | Accepted                                                                                                                               |
| **Date**     | 7 December 2026 (the first record: 30 November 2026)                                                                                   |
| **Scope**    | The proposal mode of the document agent (`xl-ai-lenses`)                                                                               |
| **Replaces** | The record of 30 November 2026, "a proposal is the log of one chat session" (the same log, with an entry for each request of the chat) |

This document explains the data of a proposal, and records why it has this form. Read it before you change `proposal/` or `client/proposal/`.

## Context

An AI agent changes a document through tool calls. In the proposal mode, the changes do not go into the document. They are a proposal: the editor shows them as suggestions, and a user accepts or rejects them, all at once or one area at a time.

Three words in this document:

- A **chat** is the messages of one conversation of a user with the agent. It is not a part of the proposal: an app keeps it apart, and it is private. More than one chat can work on one document.
- A **request** is one message of the user in a chat, with the run of the agent that follows it.
- A **review** is the time in which changes of the agent are open: from the first tool call that changes something, to the decision on the last change. A document has zero or more reviews, one after the other.

The question of this record: **what data is a proposal?**

These requirements decide the answer.

1. **A review can be kept.** It continues after a reload of the page, and each person who opens the document gets it. A run on a server, with no editor, can make a review that an editor opens later. A store keeps the data as plain JSON. An app or a server can know, without an editor, if a document has open changes.
2. **Each card shows the reasons** of the tool calls that made its changes, also for a kept review.
3. **The data must permit a way back for a request**: the review is then as it was before that request, also after a reload. The way back itself is not built. It was taken out on 1 December 2026: no UI used it, and a way back also has to remove the messages of the request from the chat. Since 7 December 2026 the log does not mark the start of a request. The data for a way back is the tool calls of the request: the chat has their IDs, and the log has their entries.
4. **A later request must not hide an earlier one for good.** In Google Docs, a reject of a later change leaves an earlier suggestion open. A stacked display is not built, but the data must permit it.
5. **Long documents.** The cost of a tool call must not grow with the number of tool calls.
6. **The next request tells the agent** what the user decided, also if that decision ended a review. Removed on 8 December 2026: a request does not name the decisions, and a rule of the instructions of the agent says what a change that is not in the document means (`evals/EXPERIMENTS.md`, "Decisions: one sentence in the instructions").
7. **The Yjs 14 suggestion mode** is a second definition of a branch, behind the same seam (`client/branch.ts`). The proposal must not make that harder.
8. **The review belongs to the document, not to a chat** (7 December 2026). The cards and their reasons need no chat. More than one chat can change one proposal, and an agent that has no chat (a mention in a comment, a schedule, MCP).

Requirements 1 to 4 (and 6, until its removal) need the same thing: the changes and the decisions in sequence, not only their result.

## Decision

**A proposal is the branch of one document, as a log: the document at the start of the log, and one entry for each thing that occurred on the document after it.** The log continues after the end of a review. Nothing deletes it. An app stores it with the document.

**The log has no link to a chat.** A tool call entry has the ID of its tool call, and that is the only link to a caller.

```ts
type Proposal = {
  origin: LensBlock[]; // the document at the start of the log
  entries: Entry[]; // only grows
};
```

### The entries

| Entry            | Data                                 | What it records                                             | Its operations change   |
| ---------------- | ------------------------------------ | ----------------------------------------------------------- | ----------------------- |
| `tool-call`      | `toolCallId`, `reason`, `operations` | One tool call of the agent that changed the proposal        | The proposal document   |
| `reject`         | `operations`, `copies`               | A user rejected one area, or each open change               | The proposal document   |
| `accept`         | `operations`, `copies`               | A user accepted one area, or each open change               | The document of the app |
| `review-end`     | –                                    | No change is open: the review ended                         | –                       |
| `outside-change` | `operations`                         | The document changed between two reviews, without the agent | The two documents       |

Operations are the block operations of the text lens. They have block IDs, and they apply in sequence. `copies` is there only if the decision made copies: a decision on one place of a moved block keeps the block at its two places, and one of them is a copy with new IDs. It has the ID of each copy with the ID of its original.

Two rules give the operations of an entry their form:

- **An entry is JSON.** JSON has no `undefined`, but an update of the lens removes a prop with that value (for example the start number of a numbered list that starts at 1 again). In an entry, such a prop has the value `null`.
- **A block has one kind of content.** If a tool call changes the kind of content of a block (text, a table, or no content: for example a paragraph that becomes a table), the block gets a new ID in the proposal document. The entry then removes the block and inserts a new one. The display cannot show the two forms of one block in one block.

An example of a log with two reviews:

```
tool-call · tool-call · accept · reject · review-end · outside-change · tool-call
└──────────────── review 1 ────────────────────────┘                  └─ review 2 (open) ─
```

### What comes from the log

Each of these is a function of the log. None of them is stored.

- **The open entries** (`openEntries`): the entries after the last `review-end`. They are the open review.
- **The proposal document** (`createProposalEditor`): the origin, with the operations of each tool call, reject and outside change. It is the document that the agent reads and writes.
- **The fork point** (`forkPoint`): the origin, with the operations of each accept and outside change. It is the document that the open changes are relative to. An editor can show the proposal only on this document.
- **If changes are open** (`hasOpenChanges`): true if the open entries have a tool call. It needs no replay and no editor.
- **The reasons** of an area (`areasFromLog`, `reasonsOf`): the reasons of the tool calls of the area. The tool calls of an area come from the sequence of the displays of the open review (see "The tool calls of an area").

```
origin ──┬── tool calls, rejects, outside changes ──▶ proposal document   (what the agent wants)
         └── accepts, outside changes ─────────────▶ fork point           (what the user has)

                 the difference of the two = the open changes
```

At a `review-end`, the two documents are the same.

### The tool calls of an area

This is the rule of the net-difference display. The marked view has a table in its place (see "The two displays").

The display shows the net change of all entries, thus a suggestion does not tell which tool call made it. But the display is made again after each tool call and each decision. The rule compares the suggestions of the display before an entry with the suggestions after it (`areasAfterEntry`). An area has the tool calls of its suggestions.

- **A suggestion that is the same keeps its tool calls.** Two suggestions are the same if they have the same content at the same place. The content has no block ID, thus the copy of a moved block is the same suggestion. The place is a range in one of the two documents, and the rule uses the document that the entry did not change: an accept changes the document of the app, and a tool call and a reject change the proposal document.
- **Each other suggestion is new or changed.** It gets the tool calls of each suggestion that is gone and that it replaces. One suggestion replaces a different one if the two touch, or if one of them is a place of the block of the other (an inserted or a removed block): the changes of a block go with the block when the display shows it at a different place.
- **No tool call goes away without a decision.** If a suggestion that is gone has no such suggestion, each new or changed suggestion in one of its blocks gets its tool calls. This occurs when the display shows a change at a different place after a change next to it, for example when two changed words have one space between them.
- **The tool call of the entry** goes to each new or changed suggestion in a block that the tool call changed (a block of one of its operations), and to each new or changed suggestion that has no tool call then. A suggestion can change without a change of the tool call in it: after a tool call at a different place, the display can show a swap of two blocks as a move of the other block.

```
display after tool call 1        display after tool call 2
┌ area 1: "quick" → "fast"  ──── same ────▶ area 1: tool call 1
└ area 2: "jumps" → "leaps" ─── changed ──▶ area 2: "jumps" → "runs": tool calls 1 and 2
                                 new ─────▶ area 3: tool call 2
```

The rule has no positions that it must keep correct from one tool call to the next: each comparison is between two displays that are next to each other, in a document that did not change between them.

### How an editor uses the log

The code is in `client/proposal/`. It has three units.

- **The session** (`proposalSession` in `branch.ts`) keeps the log, a working copy of the proposal document (a headless editor), and the fork point. Each of its functions adds one entry, together with the change that the entry records. No other code adds an entry or writes to the working copy.
- **The branch** (`proposalBranch` in `branch.ts`) is the seam for the editor extension: it starts and continues a review, shows the changes, and makes the decisions. It uses the session and the display.
- **The display** (the type `ReviewDisplay` in `reviewDisplay.ts`) shows the open changes of the session as suggestions, gives their areas, and makes the decision on one area. The package has two displays (see "The two displays").

How they work, with the net-difference display:

- **A working copy.** The tool calls write to the working copy, and each one adds an entry. Thus a tool call and a decision do not replay the log. Only the start of a session with a kept proposal replays it.
- **The display** is the difference between the document of the editor and the working copy, as suggestion marks. It is made again after each tool call and each decision. The marks are a view: they hold no data that the log does not have.
- **A decision on one area** reads the display: it gives the document with that area applied, or the proposal document with that area reverted. An accept writes to the document, as one step of the undo history. A reject writes to the working copy. Each one adds its entry. "Accept all" and "reject all" add the same entries.
- **The start of a review** comes with the first change of the agent: a tool call that only reads opens no review and adds no entry. If the document of the editor is not the fork point (the user typed after the last review), an `outside-change` entry takes that change into the two documents. The decisions also work while the agent works: they add their entries between two tool calls, and a tool call gives the agent the document after its own change, also when a decision comes during the save of its entry.
- **The areas with their tool calls** follow the log one entry at a time: the branch keeps them, and each display gives its areas their tool calls from the areas before it (measured: 1.4 ms for a display on 4 000 paragraphs). In each other case than one new tool call or decision after the last display, they come from the log (`areasFromLog`): for a review that the editor did not see from its start (after a reload, or a review of a run without an editor). Then the display of each open tool call and decision is made again, on documents that are in no editor. Measured for 30 open tool calls: 170 ms on 400 paragraphs, and 0.9 s on 4 000 paragraphs.

### How an app keeps a proposal

The proposal extension has two options: `initialProposal`, the kept proposal, and `saveProposal(kept)`. The kept form is `KeptProposal`: the proposal, as JSON.

- The extension reads the initial proposal one time, at its first use, and then changes its own copy. It gives the proposal to `saveProposal` after each entry. It never deletes: a proposal with no open change is a valid kept proposal.
- `saveProposal` can return a promise. A tool call gives its output only after the save of its entry ended: the agent does not continue on a change that the store does not have. A decision does not wait for its save. A save that does not arrive is a value of the store of the app, as a refusal is; a rejection of the promise is a fault of the code.
- `hasOpenChanges(kept.proposal)` tells an app or a server if the proposal has a review to continue. It is also in the entry point `./server`, which has no code of an editor.
- The extension continues the kept review itself, one time, when the editor has its document (the `create` event of the editor): before the first render, and also with the double mount of React. It compares the document of the editor with the fork point, and shows the open review. A different document is a fault of the app (it saved only one of the two values, or changed the document past the editor): the editor throws. A kept review that the user does not want ends with "reject all".
- A run without an editor makes the same form: it writes to a proposal document with `createProposalTarget`, and keeps the entries.
- **Two writers.** The store of an app keeps the document and the proposal as one value. The proposal mode is for one writer at a time: the example `10-document-agent-ai-elements` and the demo AI server keep the last save, and two pages that save at the same time overwrite each other. The stored pair always belongs together, but the work of the other page is gone, and its chat can say that the agent made a change that the document does not have. An app that must not lose such work gives the value a version: a save names the version that its editor loaded, the store refuses a save on a different version, and that editor loads the two again. The package does not see a refusal (`saveProposal` gives no result): the app stops the run. More than one writer is for the Yjs mode.
- A new chat uses the same proposal: the store of the app keeps it with the document. An app keeps the messages of a chat in a different place.

### The two displays

A display is one implementation of `ReviewDisplay`. The log, the session and the branch are the same for the two. Each display has its own folder, with a README that has its design, its limits and its measured numbers.

- **The net-difference display** (`client/proposal/netDifference/`, for `DocumentAgentExtension`): the editor shows the difference between the document and the proposal document, made again after each tool call and each decision. The marks are exact by construction, and the tool calls of an area come from the rule above. The sections of this document describe this display.
- **The marked view** (`client/proposal/markedView/`, for `MarkedViewDocumentAgentExtension`, experimental): each tool call is added to a view as suggestions that stay until a decision, and a table records the tool calls of each suggestion. The tool calls are exact by construction, and the look is a rule: it depends on the sequence of the tool calls, and it needs three repairs for the library.

`client/proposal/LOOKS.md` compares what a user sees. One of the two displays goes away when the comments on suggestions are planned.

## Consequences

**What we get**

- A reload, a review of a server run and the check for open changes need no data other than the log.
- The decisions of a user are entries, also "accept all" and "reject all". They are in the log after the end of the review.
- A proposal has one lifetime: that of its document. The code has no state "no proposal", and the store has no delete.
- The data for a stacked display is there: the tool calls of a request are entries, and the chat has their IDs.
- A chat can be behind the proposal, or not exist. The cards, the reasons and the decisions need only the log.
- The log has the same facts as the records of the Yjs 14 definition (a tool call, a decision). The lens can write the same operations to a Y.Doc. Thus a later move of the proposal to a Y.Doc can start from a kept log.

**What it costs**

- **A replay must give the same document each time, with the same block IDs.** `experimental_entryOperations` repairs the one known case where it does not (the editor adds a block with a random ID to a list that must not be empty).
- **The log grows for the life of the document.** Measured for a document of 400 paragraphs (95 KB), where each review has three small tool calls, an "accept all" and an edit of the user:

  | Reviews | Entries | Kept size | Time to open (two replays) |
  | ------: | ------: | --------: | -------------------------: |
  |       0 |       0 |     95 KB |                      10 ms |
  |      10 |      70 |    108 KB |                      17 ms |
  |      50 |     350 |    161 KB |                      47 ms |
  |     200 |   1 400 |    359 KB |                     150 ms |

  A tool call that writes the full document again adds an entry of the size of the document.

- **The log has five kinds of entries**, where a copy has one document.

**Limits now**

- A kept review continues only on its fork point. A document that changed is refused: there is no merge, and the editor throws. A new default prop of a block in a later schema is no change: the editor makes the loaded document and the fork point with the same schema.
- The log does not merge. Two editors that loaded the same kept proposal cannot both add entries to it: the last save wins, or the store refuses the save of the second one (see "Two writers").
- A user cannot take back a request (see requirement 3). The changes of an earlier review are in the document: to take them back is a different function.
- A block that changes its kind of content in a tool call does not keep its ID. A thing that an app keeps by block ID (a comment, for example) loses its block there.
- The reasons of an area are not always exact. In the random probe with changes of words, 96 % to 98 % of the areas had exactly the reasons of the tool calls that made their changes. Each other area had one reason too many: of a tool call that changed the area only by a character that it has in common with the change of a different tool call, or of a tool call after which the display showed an old change at a different place. No area missed a reason.
- Moved blocks make the reasons less exact. The display can change which of two blocks it shows as moved (after a change at a different place, or after a decision). The areas of these blocks then get the tool calls of each other: an area can show the reason of a tool call that changed the block next to it. In a random probe with moves, this occurred in 8 of 90 sessions.
- The reasons of a kept review need the display code: a server without the editor code cannot give them.
- The open of a kept review makes one display for each open tool call and decision (see the measured times above).

## Alternatives that we examined

### The log of one chat session (the decision of 30 November 2026)

The same log, with one more kind of entry: `request`, the start of a request of the user with the ID of its chat message. A proposal started with a chat and ended with it. The decisions for the agent were the decisions after the last `request` entry.

- **For:** requirement 6 needs no data outside the log.
- **Against:** the proposal belongs to one chat. A second chat on the document, a second person, or an agent with no chat has no place in it. A new chat needs a new proposal, thus the open changes of a document go when its chat goes. A review that each person can decide on then needs a chat that each person shares.
- **Replaced** on 7 December 2026, by decision of the owner: a branch and a chat are two things.

### A log for each review

The same entries, but a proposal starts with a review and the store drops it at the end of that review. This was the first build of this decision.

- **For:** the kept data has no entries of earlier reviews. Two fewer kinds of entries (`review-end`, `outside-change`), and about 45 fewer code lines (1 383 against 1 428, without tests and comments).
- **Against:** the log goes at the end of a review, with the last decisions in it. "Accept all" and "reject all" leave no entry. Thus requirement 6 needs a second record next to the log. The proposal has a second lifetime that the code must manage: a state "no open review", a delete in the store, and a function that throws if a caller uses the branch in that state.
- **Rejected** for requirement 6, and for the rule of one log (then one log for a chat session, now one log for a document).

### A plain copy ("a fork and a diff")

The proposal is the document of the agent, as one copy. The display is the difference to the document.

- **For:** no replay, thus no rule that a replay must give the same IDs. Less code for a review that lives in one tab (a prototype had about 110 fewer code lines).
- **Against:** it keeps the result, not the sequence. A way back needs one copy of the document for each request (about 1 MB each for 4 000 paragraphs). A review of a server run cannot give the reasons of an area: the copy does not have the sequence of the tool calls, and the server has no display. It has no data for a stacked display, and none for the decisions.
- **Rejected** for requirements 1 to 4 and 6.

### The document with the suggestion marks is the proposal

The editor document with its marks is the only data. "Revert all" gives the document, and "apply all" gives the document of the agent.

- **For:** one source: what a user sees is what an accept applies.
- **Against:** the marks are in the memory of one editor. A run on a server must make them with the display code. A way back needs a copy of the marked document for each request. The agent cannot write into open suggestions, thus the marks are made again from two plain documents after each tool call: they are a view.
- **Rejected** for requirements 1 and 3.

### A plain copy, with the data of each area on its marks

As the plain copy, and each mark has the tool calls of its area as an attribute.

- **For:** exact reasons for each card, with little code.
- **Against:** the limits of the plain copy. The data on the marks is in the memory of one editor: a server has none, and a reload loses it.
- **Rejected** for requirement 1. Its rule for the reasons (an area keeps its tool calls from one display to the next) is the rule of this decision, with the displays made again from the log.

### The positions of each tool call, for the reasons

Keep for each tool call where its changes are in the text of the two documents, and move these positions with each later entry. An area then has the reasons of the tool calls whose positions are in its changes. We built three forms and measured them against the rule of this decision, with the same random probes (300 runs, tool calls that change one or two words, and decisions between the requests):

| Form                                                       | Areas with exactly their reasons                  | Areas that missed a reason | Code lines (without tests and comments) |
| ---------------------------------------------------------- | ------------------------------------------------- | -------------------------- | --------------------------------------- |
| Our own runs of kept, written and removed text             | 92.6 % to 98.3 %                                  | 0                          | 455                                     |
| The position maps of ProseMirror                           | 96.1 % to 98.0 %                                  | 6 of 4 881                 | 352                                     |
| A hidden document with the suggestion marks of the library | as the position maps (measured without decisions) | 0                          | 619                                     |
| The rule of this decision (before the test cycles)         | 95.9 % to 97.7 %                                  | 0                          | 263                                     |

- **For:** the reasons are a function of the log alone, without the display code. The open of a kept review is fast (28 ms for 30 tool calls on 4 000 paragraphs, against 0.9 s).
- **Against:** a second record of where each change is, next to the display, and rules that join the two (five cases, and a match by block for a table). The positions must stay correct through each tool call and each decision: after decisions, the first form gave an area a reason too many more often, and the second form lost reasons. The hidden document needs corrections for the library, and it is the slowest form.
- **With moved blocks**, the three forms are further apart. A random probe with moves, word changes, decisions, ways back and reloads (90 sessions; a session stops at its first fault): the rule of this decision had a fault in 8 sessions, each time a reason too many on a change of text. The own runs had a fault in 21 sessions, and the position maps in 37: areas with no reason at all, and for the position maps also reasons too many. The hidden document was not measured with moves.
- **Rejected:** more code and more rules, and not more exact.

### A private Y.Doc with the suggestions of Yjs 14

Load the document into a Y.Doc, let the agent write to a fork of it, and use the suggestion code of Yjs 14 also for a document without collaboration: one engine for the two modes.

Yjs 14 is not "a fork and a diff" of two results. It is a fork and a log: each insert and each removal has an ID, and its difference is a subtraction of ID sets.

- **For:** one engine, no lock of the editor, exact reasons from the item IDs, and a merge with other writers.
- **Against, now:** a removal cannot be reverted in Yjs 14 (the fix is decided upstream, and has no code), thus a way back and stacked decisions are its weak part: in the earlier build, 9 of 11 orders of decisions on two tool calls gave wrong text at some moment. An app that stores its document as JSON does not keep the Yjs state that a kept review needs. Each bundle with the AI would have release candidates of Yjs 14.
- **Not now.** The log keeps this road open.

## Rules for a change of the log

1. **An entry has facts, not views.** It has what occurred, and the operations of the lens with block IDs. It has no positions, no mark IDs, no numbers of areas, and no data that only one display has.
2. **The log only grows.** To take something back, add an entry.
3. **An entry and its change go together.** Only `proposalSession` adds an entry, in the same function that makes the change that the entry records.
4. **The kept form stays out of the seam.** `BranchDefinition` has `resumeReview()`, with no data, and the extension calls it when the editor has its document. The proposal definition gets its store as an option, because the Yjs 14 definition finds its review in its own document.
5. **An entry has no link to a caller, other than the ID of a tool call.** No ID of a chat, of a message or of a user. A caller keeps its own link to the log.

## What would change this decision

- Yjs 14 gets removals that can be reverted, and a kept suggestion state. Then examine the private Y.Doc again.
- The work on a stacked display shows that the log cannot give it.
- The kept log of a long session is too large, or too slow to open. Then fold the entries before an end of a review into a new origin: the two documents are the same there. This is not built, because the measured cost is small.
- Requirements 3, 4 and 6 go. Then a plain copy is sufficient.

## Evidence

- `proposal/log.test.ts`: the open entries, and the check for open changes.
- `proposal/proposal.test.ts`: the two documents of a proposal, also with more than one review.
- `proposal/decisions.test.ts`: the decisions for the agent.
- `client/proposal/netDifference/areaToolCalls.test.ts`, `client/proposal/reviewDisplay.browser.test.ts` and `proposal/reasons.test.ts`: the tool calls of an area, and their reasons.
- `client/proposal/branch.browser.test.ts` has the tests through the extension, one `describe` for each scenario: the reasons of a swap and of a text change in a moved block; a prop with no default value, a block that changes its kind of content, a moved block that loses a child block, a move into a block with no child blocks, and the text of a decision on one place of a moved block; a kept review (a reload, a review of a run without an editor, a different document, a new default prop of a later schema, the double mount of React, and one log for two reviews with an edit of the user between them).
- Deliberate faults: 123 faults in the code of the log, of the session, of the display areas, of the decisions and of the reasons, one at a time. A test failed for each of them.
- A random probe (not a part of the package): 100 chat sessions with 267 reviews, 867 requests (text changes, and new, removed and moved paragraphs), 412 decisions, 186 edits of the user between reviews, 135 tries of a way back, and 637 reloads at random moments. After each reload in a review, the full document of the new editor, with its marks and its block IDs, was the document before the reload, and each area had the same reasons. After each step, the check for open changes gave the state of the editor.
- A second random probe, for the reasons: 300 runs with one to three requests each. A tool call changes one or two words of one of three paragraphs, and the user accepts or rejects areas between the requests (about 350 decisions). The words are unique, thus the probe knows which tool call made each change. Of 4 881 checked areas, 4 725 had exactly the reasons of the tool calls of their words, 156 had one reason too many, and none missed a reason. The reasons with a match by block (each tool call with an operation for a block of the area) were exact for 40 % to 46 % of the areas.
- Two test cycles of a second agent (30 November and 1 December 2026), with targeted tests and three more random probes (a structured document with lists, a table, a code block and an image; sessions with many ways back; the reasons with moved blocks). They found nine faults, which are corrected, and the limit of the reasons with moved blocks (see "Limits now"). The probes pass on the corrected code: 80 sessions of the structured probe, 40 sessions of the way-back probe with moves, and no missing reason and no area without a reason in 90 sessions of the reasons probe with moves.
- The random probes above ran on the code of 30 November and 1 December 2026, which had a way back for a request: their sessions have ways back. After the way back was taken out, the session probe without those steps passed on each of the two displays (100 sessions each, with about 870 requests, 540 decisions and 490 reloads in a review).
- The change of 7 December 2026 (no `request` entry, the tool calls of a decision, the decisions for a chat by its tool calls): the random probes did not run again. They ran with one chat for each proposal. `client/proposal/branch.browser.test.ts` has the tests for two chats on one proposal ("the decisions for the agent"), and for the tool calls of a decision in the kept proposal.
