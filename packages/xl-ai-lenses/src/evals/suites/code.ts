import type { PartialBlock } from "@blocknote/core";

import { derivedScenario, type DerivedCase } from "../scenario/derived.js";
import type { Scenario } from "../scenario/scenario.js";

// Changes to code blocks. Code has quotes, braces and line breaks, which a
// model must escape when it writes a block as JSON. Each case has an exact
// expected document: one wrong character in the code fails the case. One
// case has a code block of 60 lines: a tool that writes the full block again
// for one line is slow there.

type Document = PartialBlock<any, any, any>[];

const ADD = [
  "function add(a: number, b: number): number {",
  "  return a + b;",
  "}",
  "",
  'console.log("The sum is", add(1, 2));',
];

function withCode(
  lines: string[],
  language = "typescript",
  lastParagraph = "Run the file with Node.",
): Document {
  return [
    {
      id: "intro",
      type: "paragraph",
      content: "The function below adds two numbers.",
    },
    {
      id: "code",
      type: "codeBlock",
      props: { language },
      content: lines.join("\n"),
    },
    { id: "outro", type: "paragraph", content: lastParagraph },
  ];
}

/** 60 lines of constants: `const value1 = 1;` and so on. */
function constants(change: (line: number) => number = (line) => line) {
  return Array.from(
    { length: 60 },
    (_, index) => `const value${index + 1} = ${change(index + 1)};`,
  );
}

function codeCase(
  name: string,
  tags: string[],
  prompt: string,
  document: Document,
  expected: Document,
): DerivedCase {
  return {
    name: `code: ${name}`,
    tags: ["code", ...tags],
    source: "synthetic",
    document,
    prompt,
    expected,
  };
}

const codeCases: DerivedCase[] = [
  codeCase(
    "renames a function in a code block, also where it is called",
    ["update"],
    "In the code block, rename the function add to sum, also where it is called.",
    withCode(ADD),
    withCode(ADD.map((line) => line.replaceAll("add(", "sum("))),
  ),
  codeCase(
    "changes one line of a code block",
    ["update"],
    "In the code block, change the last line so that it adds 3 and 4.",
    withCode(ADD),
    withCode(ADD.map((line) => line.replace("add(1, 2)", "add(3, 4)"))),
  ),
  codeCase(
    "adds a comment line in a code block",
    ["add"],
    'In the code block, add the line "// Adds two numbers." directly above the function.',
    withCode(ADD),
    withCode(["// Adds two numbers.", ...ADD]),
  ),
  codeCase(
    "changes the language of a code block",
    ["props"],
    "Change the language of the code block to javascript. Do not change the code.",
    withCode(ADD),
    withCode(ADD, "javascript"),
  ),
  codeCase(
    "changes a paragraph to a code block",
    ["type"],
    "Change the last paragraph to a code block with the language bash.",
    withCode(ADD, "typescript", "node add.js"),
    [
      ...withCode(ADD).slice(0, 2),
      {
        id: "outro",
        type: "codeBlock",
        props: { language: "bash" },
        content: "node add.js",
      },
    ],
  ),
  codeCase(
    "changes one line in a code block of 60 lines",
    ["update", "large-block"],
    "In the code block, change the value of value37 to 100.",
    withCode(constants()),
    withCode(constants((line) => (line === 37 ? 100 : line))),
  ),
  codeCase(
    "removes one line in a code block of 60 lines",
    ["delete", "large-block"],
    "In the code block, remove the line of value30.",
    withCode(constants()),
    // No empty line stays where the line was: an empty line in code is
    // content.
    withCode(constants().filter((_, index) => index !== 29)),
  ),
];

export const codeScenarios: Scenario[] = codeCases.map(derivedScenario);
