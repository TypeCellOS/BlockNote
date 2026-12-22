# The net-difference display

The editor shows the difference between two documents: the document of the app (the fork point) and the proposal document. The display makes this difference again after each tool call and each decision. Thus the user reviews the result of the agent, not each of its edits.

It is one implementation of the seam `ReviewDisplay` (`../reviewDisplay.ts`), for `DocumentAgentExtension`. The proposal branch (`../branch.ts`) keeps the log and the two documents, and calls the display. The other implementation is the marked view (`../markedView/`, experimental). `../LOOKS.md` compares what a user sees.

## How it works

- **A tool call** writes to the proposal document. Then the display removes its marks, gets the operations from the document to the proposal document (`operationsTo`), and gives them to the library prosemirror-suggest-changes as one change (`showProposal`). The library makes the suggestion marks, and each mark gets the number of its area (`../areas.ts`).
- **A decision on one area** reads the marks in the editor (`../display.ts`). An accept gives the document with that area applied and each other area reverted. A reject gives the proposal document with that area reverted and each other area applied. The session writes the result, and the display is made again.
- **A kept review** needs one display for the marks: they come from the two documents. The tool calls of the areas come from the log: the display of each open tool call and each decision is made again, on documents that are in no editor (`areasFromLog`).

## The tool calls of an area

The marks are made again for each display, thus a mark does not tell which tool call made it. A rule compares the suggestions of two displays that are next to each other (`areasAfterEntry`):

- A suggestion with the same content at the same place keeps its tool calls.
- A new or changed suggestion gets the tool calls of each suggestion that it replaces: the two touch, or one of them is a place of the block of the other.
- A suggestion that is gone and that no suggestion replaces gives its tool calls to the new or changed suggestions in its blocks.
- The tool call of the entry goes to each new or changed suggestion in a block that it changed, and to each one that has no tool call then.

An area has the tool calls of its suggestions. The full rule with its reasons is in `proposal/ARCHITECTURE.md`, "The tool calls of an area".

## What is exact, and what is a rule

- **Exact by construction: the marks.** The same two documents always give the same marks, and the marks are the smallest change that the lens finds between them. A change that the agent takes back shows nothing. The library gets one change on a document with no suggestion: the repairs of the marked view are not necessary here.
- **A rule: the tool calls of an area.** The rule does not record where a tool call changed the text. It concludes this from two displays.

## Limits and measured numbers

- **The reasons with word changes.** In a random probe with decisions, 95.9 % to 97.7 % of the areas had exactly the reasons of their tool calls. Each other area had one reason too many. No area missed a reason.
- **The reasons with moved blocks.** The display can change which of two blocks it shows as moved, after a change at a different place or after a decision. An area can then show the reason of a tool call that changed the block next to it: 8 of 90 random sessions.
- **Time.** The display for one tool call: 4.7 ms on 400 paragraphs and 28 ms on 4 000 paragraphs. The open of a kept review with 30 tool calls: 170 ms and 0.9 s.
- **The reasons of a kept review need this code.** A server without the editor code cannot give them.

## The files

- `index.ts`: the API of the folder, `netDifferenceDisplay`.
- `netDifferenceDisplay.ts`: the implementation of the seam.
- `showProposal.ts`: the marks from the operations between the two documents.
- `suggestions.ts`: the suggestions of a display as data (their content and their place), for the rule.
- `areaToolCalls.ts`: the rule, and the areas of a review from its log.
