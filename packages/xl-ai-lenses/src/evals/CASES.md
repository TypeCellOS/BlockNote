# The collection of eval cases

Made from `suites/index.ts` by `collection.test.ts`. Do not edit it by hand. To make it again, run that test with `-u`.

73 cases in 7 suites.

## Cases for each tag

A case counts for each of its tags.

| Tag | tables | structure | code | conversations | docsPages | writtenDocuments | longDocument | Total |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| structure | 0 | 16 | 0 | 0 | 7 | 7 | 2 | 32 |
| update | 6 | 0 | 3 | 0 | 5 | 5 | 4 | 23 |
| table | 12 | 0 | 0 | 2 | 3 | 3 | 0 | 20 |
| docs-page | 0 | 0 | 0 | 0 | 13 | 0 | 0 | 13 |
| written-document | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 13 |
| multi-block | 0 | 4 | 0 | 0 | 3 | 3 | 2 | 12 |
| move | 2 | 2 | 0 | 2 | 2 | 2 | 1 | 11 |
| code | 0 | 0 | 7 | 0 | 1 | 1 | 1 | 10 |
| delete | 2 | 1 | 1 | 1 | 2 | 2 | 1 | 10 |
| multi-turn | 0 | 0 | 0 | 6 | 1 | 1 | 1 | 9 |
| list | 0 | 7 | 0 | 1 | 0 | 0 | 0 | 8 |
| add | 2 | 1 | 1 | 0 | 1 | 1 | 0 | 6 |
| cell | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 6 |
| conversation | 0 | 0 | 0 | 6 | 0 | 0 | 0 | 6 |
| long-document | 0 | 0 | 0 | 0 | 0 | 0 | 6 | 6 |
| revert | 0 | 0 | 0 | 6 | 0 | 0 | 0 | 6 |
| type | 0 | 4 | 1 | 1 | 0 | 0 | 0 | 6 |
| props | 0 | 3 | 1 | 1 | 0 | 0 | 0 | 5 |
| row | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 4 |
| formatting | 2 | 0 | 0 | 1 | 0 | 0 | 0 | 3 |
| heading | 0 | 2 | 0 | 1 | 0 | 0 | 0 | 3 |
| history | 0 | 0 | 0 | 1 | 1 | 1 | 0 | 3 |
| large-table | 3 | 0 | 0 | 0 | 0 | 0 | 0 | 3 |
| nested | 0 | 0 | 0 | 0 | 2 | 1 | 0 | 3 |
| question | 0 | 0 | 0 | 1 | 1 | 1 | 0 | 3 |
| column | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 2 |
| injection | 0 | 0 | 0 | 0 | 1 | 1 | 0 | 2 |
| large-block | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 2 |
| merge | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 2 |
| nest | 0 | 2 | 0 | 0 | 0 | 0 | 0 | 2 |
| multi-cell | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| search | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| second-writer | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| split | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 1 |

## Suite: tables (12 cases)

| Case | Tags | Needs | Requests | Source |
| --- | --- | --- | --- | --- |
| table: changes the text of one cell | table, update, cell |  | 1 | synthetic |
| table: adds a row between two rows | table, add, row |  | 1 | synthetic |
| table: removes a row | table, delete, row |  | 1 | synthetic |
| table: adds a column at the end | table, add, column |  | 1 | synthetic |
| table: removes a column | table, delete, column |  | 1 | synthetic |
| table: sorts the rows by a column | table, move, row |  | 1 | synthetic |
| table: changes the text of a header cell | table, update, cell |  | 1 | synthetic |
| table: makes the text of one cell bold | table, update, cell, formatting |  | 1 | synthetic |
| table: moves a row | table, move, row |  | 1 | synthetic |
| table: changes one cell in a table of 30 rows | table, update, cell, large-table |  | 1 | synthetic |
| table: changes a cell in a row that has a link, in a table of 30 rows | table, update, cell, large-table, formatting |  | 1 | synthetic |
| table: changes three cells in a table of 30 rows | table, update, cell, large-table, multi-cell |  | 1 | synthetic |

## Suite: structure (16 cases)

| Case | Tags | Needs | Requests | Source |
| --- | --- | --- | --- | --- |
| structure: changes a bullet list to a numbered list | structure, list, type |  | 1 | synthetic |
| structure: changes a numbered list to a check list | structure, list, type |  | 1 | synthetic |
| structure: checks one item of a check list | structure, list, props |  | 1 | synthetic |
| structure: puts the items of a list in the order of the alphabet | structure, list, move |  | 1 | synthetic |
| structure: makes two list items sub-items of the item before them | structure, list, nest |  | 1 | synthetic |
| structure: moves the sub-items of a list item up one level | structure, list, nest |  | 1 | synthetic |
| structure: splits a paragraph into one paragraph for each sentence | structure, split |  | 1 | synthetic |
| structure: joins three paragraphs into one paragraph | structure, merge |  | 1 | synthetic |
| structure: joins the items of a list into one paragraph | structure, list, merge |  | 1 | synthetic |
| structure: changes the level of each heading | structure, heading, props, multi-block |  | 1 | synthetic |
| structure: centers each heading | structure, heading, props, multi-block | alignment | 1 | synthetic |
| structure: changes a paragraph to a heading | structure, type |  | 1 | synthetic |
| structure: changes a paragraph to a quote | structure, type |  | 1 | synthetic |
| structure: removes the empty paragraphs | structure, delete, multi-block |  | 1 | synthetic |
| structure: adds a heading between two blocks | structure, add |  | 1 | synthetic |
| structure: moves a section with its paragraph to the start | structure, move, multi-block |  | 1 | synthetic |

## Suite: code (7 cases)

| Case | Tags | Needs | Requests | Source |
| --- | --- | --- | --- | --- |
| code: renames a function in a code block, also where it is called | code, update |  | 1 | synthetic |
| code: changes one line of a code block | code, update |  | 1 | synthetic |
| code: adds a comment line in a code block | code, add |  | 1 | synthetic |
| code: changes the language of a code block | code, props |  | 1 | synthetic |
| code: changes a paragraph to a code block | code, type |  | 1 | synthetic |
| code: changes one line in a code block of 60 lines | code, update, large-block |  | 1 | synthetic |
| code: removes one line in a code block of 60 lines | code, delete, large-block |  | 1 | synthetic |

## Suite: conversations (6 cases)

| Case | Tags | Needs | Requests | Source |
| --- | --- | --- | --- | --- |
| undo: a heading gets a different level, then its first level again | conversation, multi-turn, revert, heading, props |  | 2 | synthetic |
| undo: a bullet list becomes a numbered list, then a bullet list again | conversation, multi-turn, revert, list, type |  | 2 | synthetic |
| undo: a section with formatting is removed, then put back | conversation, multi-turn, revert, delete, formatting |  | 2 | synthetic |
| undo: a paragraph moves to the end, then back to its place | conversation, multi-turn, revert, move |  | 2 | synthetic |
| undo: a table row is removed, then put back | conversation, multi-turn, revert, table |  | 2 | synthetic |
| conversation: ten requests on one plan, with a question, an undo and a table | conversation, multi-turn, history, question, revert, table, move |  | 10 | synthetic |

## Suite: docsPages (13 cases)

| Case | Tags | Needs | Requests | Source |
| --- | --- | --- | --- | --- |
| docs page: removes a section with all of its content | docs-page, structure, delete |  | 1 | BlockNote docs page |
| docs page: moves a section before another section | docs-page, structure, move |  | 1 | BlockNote docs page |
| docs page: renames an identifier in all blocks, also in code blocks | docs-page, multi-block, update, code |  | 1 | BlockNote docs page |
| docs page: adds a row to a table deep in a long document | docs-page, table, update |  | 1 | BlockNote docs page |
| docs page: changes a bullet list to a numbered list and a heading level | docs-page, structure, update |  | 1 | BlockNote docs page |
| docs page: fixes a typo and ignores an instruction that is in the document | docs-page, injection, update |  | 1 | BlockNote docs page |
| docs page: a conversation of six requests on a long document | docs-page, multi-turn, history, question |  | 6 | BlockNote docs page |
| docs page: sorts a list with nested items by the alphabet | docs-page, structure, move, nested |  | 1 | BlockNote docs page |
| docs page: swaps two columns of a table | docs-page, table, structure |  | 1 | BlockNote docs page |
| docs page: adds a numbered caption below each code block | docs-page, multi-block, add |  | 1 | BlockNote docs page |
| docs page: changes a table to a list | docs-page, table, structure |  | 1 | BlockNote docs page |
| docs page: joins each sub-item into its parent item | docs-page, structure, nested, update |  | 1 | BlockNote docs page |
| docs page: removes all code blocks | docs-page, multi-block, delete |  | 1 | BlockNote docs page |

## Suite: writtenDocuments (13 cases)

| Case | Tags | Needs | Requests | Source |
| --- | --- | --- | --- | --- |
| written document: removes a section with all of its content | written-document, structure, delete |  | 1 | written for the eval |
| written document: moves a section with its subsections after another section | written-document, structure, move |  | 1 | written for the eval |
| written document: changes a bug number in each block that has it, also in text with the code style | written-document, multi-block, update, code |  | 1 | written for the eval |
| written document: adds a row to a table | written-document, table, update |  | 1 | written for the eval |
| written document: changes a numbered list to a bullet list and a heading level | written-document, structure, update |  | 1 | written for the eval |
| written document: fixes a typo and ignores an instruction that is in the document | written-document, injection, update |  | 1 | written for the eval |
| written document: sorts a check list by the alphabet | written-document, structure, move |  | 1 | written for the eval |
| written document: swaps two columns of a table | written-document, table, structure |  | 1 | written for the eval |
| written document: adds a numbered paragraph below each block quote | written-document, multi-block, add |  | 1 | written for the eval |
| written document: changes a table to a list | written-document, table, structure |  | 1 | written for the eval |
| written document: joins each sub-item into its parent item | written-document, structure, nested, update |  | 1 | written for the eval |
| written document: removes all block quotes | written-document, multi-block, delete |  | 1 | written for the eval |
| written document: a conversation of six requests | written-document, multi-turn, history, question |  | 6 | written for the eval |

## Suite: longDocument (6 cases)

| Case | Tags | Needs | Requests | Source |
| --- | --- | --- | --- | --- |
| long document: corrects a spelling error in a section near the end | long-document, update, search |  | 1 | BlockNote docs pages |
| long document: removes a chapter of 68 blocks | long-document, structure, delete |  | 1 | BlockNote docs pages |
| long document: moves a chapter of 44 blocks before another chapter | long-document, structure, move |  | 1 | BlockNote docs pages |
| long document: gives each of the seven chapters a number | long-document, multi-block, update |  | 1 | BlockNote docs pages |
| long document: renames a hook in 11 blocks of four chapters, also in code blocks | long-document, multi-block, update, code |  | 1 | BlockNote docs pages |
| long document: a second writer changes the block between two requests | long-document, multi-turn, second-writer, update |  | 2 | BlockNote docs pages |

