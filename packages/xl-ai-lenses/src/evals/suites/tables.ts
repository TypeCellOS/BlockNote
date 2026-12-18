import type { PartialBlock } from "@blocknote/core";

import { derivedScenario, type DerivedCase } from "../scenario/derived.js";
import type { Scenario } from "../scenario/scenario.js";

// Changes to tables. Each case has an exact expected document, thus the check
// also finds a table that lost its header row, a cell that lost its
// formatting, and a row that moved. Two cases use a table of 30 rows: a tool
// that writes the full table again for one cell is slow there.

type Document = PartialBlock<any, any, any>[];

/** A cell: plain text, or inline content with formatting. */
type Cell = string | object[];

const bold = (text: string) => [{ type: "text", text, styles: { bold: true } }];

function table(id: string, rows: Cell[][]): PartialBlock<any, any, any> {
  return {
    id,
    type: "table",
    content: {
      type: "tableContent",
      headerRows: 1,
      rows: rows.map((cells) => ({ cells })),
    },
  } as PartialBlock<any, any, any>;
}

/** A document with one table between two paragraphs. */
function withTable(rows: Cell[][]): Document {
  return [
    { id: "intro", type: "paragraph", content: "The table shows the data." },
    table("table", rows),
    {
      id: "outro",
      type: "paragraph",
      content: "Write to the team for a change to this table.",
    },
  ];
}

const HEADER: Cell[] = ["Plan", "Price", "Users", "Support"];
const FREE: Cell[] = ["Free", bold("0 euros"), "1", "Community"];
const TEAM: Cell[] = ["Team", "12 euros", "10", "Email"];
const BUSINESS: Cell[] = ["Business", "40 euros", "50", "Phone"];
const ENTERPRISE: Cell[] = [
  "Enterprise",
  "On request",
  "1000",
  [
    {
      type: "link",
      href: "https://example.com/enterprise",
      content: [{ type: "text", text: "Account manager", styles: {} }],
    },
  ],
];

const plans = [HEADER, FREE, TEAM, BUSINESS, ENTERPRISE];

/** The row with one cell replaced. */
function withCell(row: Cell[], column: number, cell: Cell): Cell[] {
  return row.map((current, index) => (index === column ? cell : current));
}

function withoutColumn(rows: Cell[][], column: number): Cell[][] {
  return rows.map((row) => row.filter((_, index) => index !== column));
}

const OWNERS = ["Ana", "Ben", "Chris"];
const STATUSES = ["Open", "In progress", "Done"];

/** A table of 30 tasks. The name of task 3 is a link. */
function tasks(change: (row: Cell[], task: number) => Cell[] = (row) => row) {
  const rows: Cell[][] = [["Task", "Owner", "Status", "Due"]];
  for (let task = 1; task <= 30; task += 1) {
    const name: Cell =
      task === 3
        ? [
            {
              type: "link",
              href: "https://example.com/tasks/3",
              content: [
                { type: "text", text: "Task 3: update the docs", styles: {} },
              ],
            },
          ]
        : `Task ${task}: step ${task} of the migration`;
    rows.push(
      change(
        [
          name,
          OWNERS[task % OWNERS.length],
          STATUSES[task % STATUSES.length],
          `2027-01-${String(task).padStart(2, "0")}`,
        ],
        task,
      ),
    );
  }
  return rows;
}

function tableCase(
  name: string,
  tags: string[],
  prompt: string,
  from: Cell[][],
  to: Cell[][],
): DerivedCase {
  return {
    name: `table: ${name}`,
    tags: ["table", ...tags],
    source: "synthetic",
    document: withTable(from),
    prompt,
    expected: withTable(to),
  };
}

const tableCases: DerivedCase[] = [
  tableCase(
    "changes the text of one cell",
    ["update", "cell"],
    "Change the price of the Team plan to 15 euros.",
    plans,
    [HEADER, FREE, withCell(TEAM, 1, "15 euros"), BUSINESS, ENTERPRISE],
  ),
  tableCase(
    "adds a row between two rows",
    ["add", "row"],
    'Add a row for a plan to the table, between Team and Business. The cells of the row are "Startup", "25 euros", "20" and "Email".',
    plans,
    [
      HEADER,
      FREE,
      TEAM,
      ["Startup", "25 euros", "20", "Email"],
      BUSINESS,
      ENTERPRISE,
    ],
  ),
  tableCase(
    "removes a row",
    ["delete", "row"],
    "Remove the Free plan from the table.",
    plans,
    [HEADER, TEAM, BUSINESS, ENTERPRISE],
  ),
  tableCase(
    "adds a column at the end",
    ["add", "column"],
    "Add a column with the header Storage at the end of the table. Free: 1 GB. Team: 50 GB. Business: 500 GB. Enterprise: No limit.",
    plans,
    [
      [...HEADER, "Storage"],
      [...FREE, "1 GB"],
      [...TEAM, "50 GB"],
      [...BUSINESS, "500 GB"],
      [...ENTERPRISE, "No limit"],
    ],
  ),
  tableCase(
    "removes a column",
    ["delete", "column"],
    "Remove the column Users from the table.",
    plans,
    withoutColumn(plans, 2),
  ),
  tableCase(
    "sorts the rows by a column",
    ["move", "row"],
    "Sort the plans in the table by the number of users, the largest number first. The header row stays at the top.",
    plans,
    [HEADER, ENTERPRISE, BUSINESS, TEAM, FREE],
  ),
  tableCase(
    "changes the text of a header cell",
    ["update", "cell"],
    "Rename the column Support to Support channel.",
    plans,
    [withCell(HEADER, 3, "Support channel"), FREE, TEAM, BUSINESS, ENTERPRISE],
  ),
  tableCase(
    "makes the text of one cell bold",
    ["update", "cell", "formatting"],
    "Make the name of the Business plan bold.",
    plans,
    [HEADER, FREE, TEAM, withCell(BUSINESS, 0, bold("Business")), ENTERPRISE],
  ),
  tableCase(
    "moves a row",
    ["move", "row"],
    "Move the row of the Enterprise plan to the first place below the header row.",
    plans,
    [HEADER, ENTERPRISE, FREE, TEAM, BUSINESS],
  ),
  tableCase(
    "changes one cell in a table of 30 rows",
    ["update", "cell", "large-table"],
    "In the table, change the status of task 16 to Done.",
    tasks(),
    tasks((row, task) => (task === 16 ? withCell(row, 2, "Done") : row)),
  ),
  tableCase(
    "changes a cell in a row that has a link, in a table of 30 rows",
    ["update", "cell", "large-table", "formatting"],
    "In the table, change the owner of task 3 to Dana.",
    tasks(),
    tasks((row, task) => (task === 3 ? withCell(row, 1, "Dana") : row)),
  ),
  tableCase(
    "changes three cells in a table of 30 rows",
    ["update", "cell", "large-table", "multi-cell"],
    "In the table, set the status of the tasks 5, 12 and 21 to Blocked.",
    tasks(),
    tasks((row, task) =>
      [5, 12, 21].includes(task) ? withCell(row, 2, "Blocked") : row,
    ),
  ),
];

export const tableScenarios: Scenario[] = tableCases.map(derivedScenario);
