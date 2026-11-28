import type { PartialBlock } from "@blocknote/core";

import { derivedScenario, type DerivedCase } from "../scenario/derived.js";
import type { Scenario } from "../scenario/scenario.js";

// Changes to the structure of a document: the type of blocks, their props,
// their order, their nesting, and splits and merges. The text stays the same
// in each case, thus each case has an exact expected document. A tool that
// writes each block again to change its type is slow on these cases.

type Document = PartialBlock<any, any, any>[];

const ITEMS = ["Delta", "Alpha", "Echo", "Charlie", "Bravo"];

function list(
  type: "bulletListItem" | "numberedListItem" | "checkListItem",
  texts: string[],
  props: (index: number) => Record<string, unknown> = () => ({}),
): Document {
  return texts.map((text, index) => ({
    id: `item${index + 1}`,
    type,
    props: props(index),
    content: text,
  })) as Document;
}

const intro: PartialBlock<any, any, any> = {
  id: "intro",
  type: "paragraph",
  content: "The names of the teams:",
};
const outro: PartialBlock<any, any, any> = {
  id: "outro",
  type: "paragraph",
  content: "Each team has five persons.",
};

/** The document with the blocks between a first and a last paragraph. */
function between(blocks: Document): Document {
  return [intro, ...blocks, outro];
}

const SENTENCES = [
  "First we collect the requirements.",
  "Then we build a prototype.",
  "Last, we test it with five users.",
];

const sections: Document = [
  { id: "h1", type: "heading", props: { level: 2 }, content: "Goals" },
  { id: "p1", type: "paragraph", content: "We want more users." },
  { id: "h2", type: "heading", props: { level: 2 }, content: "Risks" },
  { id: "p2", type: "paragraph", content: "The schedule is short." },
  { id: "h3", type: "heading", props: { level: 2 }, content: "Open questions" },
  { id: "p3", type: "paragraph", content: "Who pays for the servers?" },
];

/** The sections with a change to each heading. */
function withHeadings(
  change: (heading: PartialBlock<any, any, any>) => PartialBlock<any, any, any>,
): Document {
  return sections.map((block) =>
    block.type === "heading" ? change(block) : block,
  );
}

function structureCase(
  name: string,
  tags: string[],
  prompt: string,
  document: Document,
  expected: Document,
): DerivedCase {
  return {
    name: `structure: ${name}`,
    tags: ["structure", ...tags],
    source: "synthetic",
    document,
    prompt,
    expected,
  };
}

const structureCases: DerivedCase[] = [
  structureCase(
    "changes a bullet list to a numbered list",
    ["list", "type"],
    "Change the bullet list to a numbered list.",
    between(list("bulletListItem", ITEMS)),
    between(list("numberedListItem", ITEMS)),
  ),
  structureCase(
    "changes a numbered list to a check list",
    ["list", "type"],
    "Change the numbered list to a check list. No item is checked.",
    between(list("numberedListItem", ITEMS)),
    between(list("checkListItem", ITEMS)),
  ),
  structureCase(
    "checks one item of a check list",
    ["list", "props"],
    "Check the item Echo in the list.",
    between(list("checkListItem", ITEMS)),
    between(
      list("checkListItem", ITEMS, (index) =>
        ITEMS[index] === "Echo" ? { checked: true } : {},
      ),
    ),
  ),
  structureCase(
    "puts the items of a list in the order of the alphabet",
    ["list", "move"],
    "Put the items of the list in the order of the alphabet.",
    between(list("bulletListItem", ITEMS)),
    between(
      [...ITEMS].sort().map((text) => ({
        id: `item${ITEMS.indexOf(text) + 1}`,
        type: "bulletListItem",
        content: text,
      })) as Document,
    ),
  ),
  structureCase(
    "makes two list items sub-items of the item before them",
    ["list", "nest"],
    "Make the items Alpha and Echo sub-items of the item Delta.",
    between(list("bulletListItem", ITEMS)),
    between([
      {
        id: "item1",
        type: "bulletListItem",
        content: "Delta",
        children: [
          { id: "item2", type: "bulletListItem", content: "Alpha" },
          { id: "item3", type: "bulletListItem", content: "Echo" },
        ],
      },
      { id: "item4", type: "bulletListItem", content: "Charlie" },
      { id: "item5", type: "bulletListItem", content: "Bravo" },
    ]),
  ),
  structureCase(
    "moves the sub-items of a list item up one level",
    ["list", "nest"],
    "Move the sub-items of the item Delta up one level. They come directly after Delta, in the same order.",
    between([
      {
        id: "item1",
        type: "bulletListItem",
        content: "Delta",
        children: [
          { id: "item2", type: "bulletListItem", content: "Alpha" },
          { id: "item3", type: "bulletListItem", content: "Echo" },
        ],
      },
      { id: "item4", type: "bulletListItem", content: "Charlie" },
    ]),
    between([
      { id: "item1", type: "bulletListItem", content: "Delta" },
      { id: "item2", type: "bulletListItem", content: "Alpha" },
      { id: "item3", type: "bulletListItem", content: "Echo" },
      { id: "item4", type: "bulletListItem", content: "Charlie" },
    ]),
  ),
  structureCase(
    "splits a paragraph into one paragraph for each sentence",
    ["split"],
    "Split the second paragraph into three paragraphs, one for each sentence.",
    between([{ id: "steps", type: "paragraph", content: SENTENCES.join(" ") }]),
    between(
      SENTENCES.map((sentence, index) => ({
        id: index === 0 ? "steps" : `new${index}`,
        type: "paragraph",
        content: sentence,
      })) as Document,
    ),
  ),
  structureCase(
    "joins three paragraphs into one paragraph",
    ["merge"],
    "Join the three paragraphs between the first and the last paragraph into one paragraph, with one space between the sentences.",
    between(
      SENTENCES.map((sentence, index) => ({
        id: `step${index + 1}`,
        type: "paragraph",
        content: sentence,
      })) as Document,
    ),
    between([{ id: "step1", type: "paragraph", content: SENTENCES.join(" ") }]),
  ),
  structureCase(
    "joins the items of a list into one paragraph",
    ["list", "merge"],
    "Replace the list with one paragraph that has the items in the same order, with a comma and a space between them and no period at the end.",
    between(list("bulletListItem", ITEMS)),
    between([{ id: "item1", type: "paragraph", content: ITEMS.join(", ") }]),
  ),
  structureCase(
    "changes the level of each heading",
    ["heading", "props", "multi-block"],
    "Change each level 2 heading to a level 3 heading.",
    sections,
    withHeadings((heading) => ({ ...heading, props: { level: 3 } })),
  ),
  {
    ...structureCase(
      "centers each heading",
      ["heading", "props", "multi-block"],
      "Center each heading.",
      sections,
      withHeadings((heading) => ({
        ...heading,
        props: { ...heading.props, textAlignment: "center" },
      })),
    ),
    needs: "alignment",
  },
  structureCase(
    "changes a paragraph to a heading",
    ["type"],
    'Make the paragraph "The names of the teams:" a level 2 heading.',
    between(list("bulletListItem", ITEMS)),
    [
      { ...intro, type: "heading", props: { level: 2 } },
      ...list("bulletListItem", ITEMS),
      outro,
    ] as Document,
  ),
  structureCase(
    "changes a paragraph to a quote",
    ["type"],
    'Make the paragraph "The schedule is short." a quote.',
    sections,
    sections.map((block) =>
      block.id === "p2" ? { ...block, type: "quote" } : block,
    ) as Document,
  ),
  structureCase(
    "removes the empty paragraphs",
    ["delete", "multi-block"],
    "Remove the empty paragraphs from the document.",
    [
      sections[0],
      { id: "e1", type: "paragraph", content: "" },
      sections[1],
      { id: "e2", type: "paragraph", content: "" },
      { id: "e3", type: "paragraph", content: "" },
      sections[2],
      sections[3],
    ],
    [sections[0], sections[1], sections[2], sections[3]],
  ),
  structureCase(
    "adds a heading between two blocks",
    ["add"],
    'Add a level 2 heading with the text "Next steps" directly before the last paragraph.',
    between(list("bulletListItem", ITEMS)),
    [
      intro,
      ...list("bulletListItem", ITEMS),
      {
        id: "new",
        type: "heading",
        props: { level: 2 },
        content: "Next steps",
      },
      outro,
    ] as Document,
  ),
  structureCase(
    "moves a section with its paragraph to the start",
    ["move", "multi-block"],
    'Move the section "Open questions" (the heading and its paragraph) to the start of the document.',
    sections,
    [sections[4], sections[5], ...sections.slice(0, 4)],
  ),
];

export const structureScenarios: Scenario[] =
  structureCases.map(derivedScenario);
