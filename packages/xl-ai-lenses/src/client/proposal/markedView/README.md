# The marked-view display (experimental)

The editor shows a document with each open change of the agent as a suggestion that stays from the tool call that made it to a decision. Thus the user reviews the edits of the agent, as in a suggestion mode, and each suggestion has the tool calls that made it.

It is the second implementation of the seam `ReviewDisplay` (`../reviewDisplay.ts`), for `MarkedViewDocumentAgentExtension`. The other one is the net-difference display (`../netDifference/`). `../LOOKS.md` compares what a user sees. One of the two displays goes away when the comments on suggestions are planned: the anchor of a comment thread is the open question.

## How it works

The marked view is not stored. It is made from the log, one entry at a time. Two forms of it hold after each entry: with each suggestion reverted, it is the document of the app; with each suggestion applied, it is the proposal document.

- **A tool call** writes steps on the proposal document, which does not have the removed content. Each step is mapped into the view, through the inverted mapping of "apply each suggestion". The library prosemirror-suggest-changes then makes the step a suggestion on the view (`view.ts`).
- **A decision on one area** applies or reverts the suggestions of that area in the view (`decidedDocument` in `../display.ts`, the same code as for the other display). The other suggestions stay. An accept writes the document of that view to the editor; a reject writes its proposal document to the proposal.
- **A kept review** makes the view again from the log (`viewFromLog.ts`). An entry of a decision has operations and no area. Thus the replay tries each area of the view, and takes the area whose decision gives the document of the entry.

## The tool calls of an area

A table has the tool calls of each suggestion, by the ID that the library gave it (`toolCalls.ts`). A tool call is recorded when it changes the view:

- Each suggestion in the range that a step changed gets the tool call. The library gives a suggestion that touches an older one the ID of the older one, thus the two tool calls are then on one suggestion.
- A change in a suggestion of an earlier tool call can make no mark of its own (a removal in inserted text). The older suggestion gets the tool call.
- The new place of a moved block gets the tool calls of the suggestions in the block at its old place.

An area has the tool calls of its suggestions.

## What is exact, and what is a rule

- **Exact by construction: the tool calls of a suggestion.** They are recorded when the change is made. The view does not change later which block it shows as moved.
- **A rule: the look.** The view depends on the sequence of the tool calls, not only on the two documents. The removal of pairs brings it near to the net difference, but not always to it.
- **A search: the area of a decision in a replay.** Two areas that change nothing in the two documents cannot be told apart. With the removal of pairs, no probe had this case.

## The three repairs

Each one is here because the library gets a step on a document that has suggestions already. The net-difference display does not need them.

- **The removal of pairs** (`pairs.ts`). The library keeps each edit. If a tool call takes back a change, the view has a removal and an insertion of the same content. Without the repair, the user sees a change that is none, and a review does not end when the agent takes back each of its changes.
- **The first value of an attribute** (`libraryCorrections.ts`). For a second change of a type or an attribute, the library keeps the value before that change as the previous value. A revert would then give the value between, not the value of the document.
- **A change of style as a replacement** (`libraryCorrections.ts`). The library transforms a style step with a function that takes away a space next to a removed word. The proposal document of the view would lose that space.

The two faults of the library are in our patched release 0.1.8, and also on its main branch of August 2026.

## Limits and measured numbers

- **No test cycle with deliberate faults yet**, and no independent review of this code. The tests of the branch run on this display (see below), and three random probes pass.
- **The reasons with word changes.** In the random probe with decisions, 97.3 % to 97.9 % of the areas had exactly the reasons of their tool calls. Each other area had one reason too many. No area missed a reason.
- **The reasons with moved blocks.** No random session of 90 had a reason of a tool call that did not change the paragraph. 35 of 1 220 text areas had one more reason, of a tool call that changed the same paragraph.
- **The look.** On 90 random sessions, 81 % of the displays had the same suggestions as the net difference. A take-back in the middle of a longer change stays marked, and two moves by two tool calls show as two removed and two new blocks.
- **Time.** One more tool call: 3 ms on 400 paragraphs and 12 ms on 4 000 paragraphs. The view of a kept review with 30 tool calls: 84 ms and 0.5 s. The check of the two forms adds 2 ms and 19 ms to each display (marked `REVIEW:` in `markedViewDisplay.ts`).
- **The editor is still read-only in a review.** The display clears the marks and shows them again for each view.

## The tests

- `view.test.ts` and `markedViewDisplay.browser.test.ts` have the cases that are true for this display only.
- The tests of the branch that are true for each display run on this display with `VITE_PROPOSAL_DISPLAY=marked-view` before the test command (see `src/testUtilDisplay.ts`).

## The files

- `index.ts`: the API of the folder, `markedViewDisplay`.
- `markedViewDisplay.ts`: the implementation of the seam, with the check of the two forms of the view.
- `view.ts`: the view, a tool call on it (with the mapping of its steps), a decision on it, and its areas.
- `toolCalls.ts`: the table of the tool calls, and the rule for a moved block.
- `viewFromLog.ts`: the view of a review from its log, with the search for the area of a decision.
- `showView.ts`: shows a view in the editor.
- `pairs.ts`: the removal of pairs.
- `libraryCorrections.ts`: the two corrections for the library.
