# The look of the two displays

The package has two displays of a proposal: the net-difference display (`netDifference/`) and the marked view (`markedView/`, experimental). This file shows what a user sees with each one.

Open this file in the markdown preview. Each row is one session with scripted tool calls in a real browser. Left: the marked view, with its cards and reasons. Right: the net-difference display for the same two documents.

The pictures are from the spike of 1 December 2026, which had the same code for the view. The test that makes them is not in the package, because it uses a setting of the spike: `prepared-iterations/candidates/marked-view/probes/looks.browser.test.ts` in the notes of the rebuild.

On 90 random sessions (1 012 displays), 81 % of the displays had the same suggestions with the two displays.

## Where the two displays are the same

| What the tool calls do                                                                             | The marked view                                           | The net difference                                  |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------- |
| Two tool calls change one word each, in two paragraphs.                                            | ![](looks/01-two-changes-marked-view.png)                 | ![](looks/01-two-changes-today.png)                 |
| Tool call 1 changes "first" to "1st". Tool call 3 writes "first" again. With the removal of pairs. | ![](looks/03-take-back-with-pair-removal-marked-view.png) | ![](looks/03-take-back-with-pair-removal-today.png) |
| Tool call 1 changes a word in Bravo. Tool call 2 moves Bravo.                                      | ![](looks/08-text-change-then-move-marked-view.png)       | ![](looks/08-text-change-then-move-today.png)       |
| A move, a swap, a reject of one area, and a later change of a word.                                | ![](looks/10-swap-then-decision-marked-view.png)          | ![](looks/10-swap-then-decision-today.png)          |

## Where they differ

| What the tool calls do                                                                                                                                                                                                         | The marked view                                            | The net difference                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------- |
| **Two words next to each other.** Tool call 1 changes "third" to "last". Tool call 2 changes "paragraph" to "block". The view: two changes, each with its reason. The net difference: one change.                              | ![](looks/04-two-words-next-to-each-other-marked-view.png) | ![](looks/04-two-words-next-to-each-other-today.png) |
| **Parts of words.** Tool call 1 changes "second" to "2nd". Tool call 2 changes "paragraph" to "part". The view: two changed words. The net difference: parts of the words. See "Why the parts of words differ" below.          | ![](looks/04b-parts-of-words-marked-view.png)              | ![](looks/04b-parts-of-words-today.png)              |
| **A take-back in the middle.** Tool call 1 changes "the second paragraph" to "a 2nd part". Tool call 2 writes "second" again. The view: one change of three words, with "second" in it. The net difference: two small changes. | ![](looks/05-take-back-in-the-middle-marked-view.png)      | ![](looks/05-take-back-in-the-middle-today.png)      |
| **A swap.** Tool call 1 adds a paragraph at the start. Tool call 2 changes the places of Charlie and Delta. The view shows Charlie as moved. The net difference shows Delta.                                                   | ![](looks/06-swap-after-a-new-block-marked-view.png)       | ![](looks/06-swap-after-a-new-block-today.png)       |
| **Two moves.** Tool call 1 moves Alpha after Charlie. Tool call 2 moves Bravo after Alpha. The view: two removed and two new blocks. The net difference: one move of Charlie.                                                  | ![](looks/07-two-moves-marked-view.png)                    | ![](looks/07-two-moves-today.png)                    |
| **A new block, then a removed block.** Tool call 1 adds a paragraph after Alpha. Tool call 2 removes Alpha. The same blocks, in the other sequence.                                                                            | ![](looks/09-new-block-then-removed-block-marked-view.png) | ![](looks/09-new-block-then-removed-block-today.png) |

### Why the parts of words differ

The cause is the size of the gap that the lens compares, not the code of a display. The lens matches words first. Inside a changed gap between matched words, it matches characters only if they cover at least half of the gap (`MIN_GAP_MATCH_RATIO = 0.5` in `xl-ai/src/api/v2/util/sequence/text.ts`: the matched characters, counted on the two sides, against the characters of the two sides).

- **One tool call alone** has a gap of one word. "second" to "2nd" has 2 equal characters of 9 (4 is less than 4.5). "paragraph" to "part" has 3 of 13 (6 is less than 6.5). No character matches, thus the word is one change.
- **The net difference** has one gap for the two words. "second paragraph" to "2nd part" has 6 equal characters ("nd par", with the space) of 24 (12 is not less than 12). The characters match, thus the change shows as parts of the words.

## Why the marked view has the removal of pairs

| What the tool calls do                                                                                                                 | The marked view without the removal of pairs                 | The net difference                                     |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------ |
| Tool call 1 changes "first" to "1st". Tool call 3 writes "first" again. The view shows a removal and an insertion of the same letters. | ![](looks/02-take-back-without-pair-removal-marked-view.png) | ![](looks/02-take-back-without-pair-removal-today.png) |

The library keeps each edit. Without the repair in `markedView/pairs.ts`, a change that the agent takes back stays as a pair, and a review does not end when the agent takes back each of its changes.
