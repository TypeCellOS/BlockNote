import type { Scenario } from "./scenario/scenario.js";

// The page that shows the collection of eval cases (`CASES.md`): how many
// cases test each capability, and each case with its tags. The page shows
// where the collection is thin.

/**
 * The Markdown page for the suites of the collection. A suite with a goal
 * has that sentence below its heading.
 */
export function renderCollection(
  suites: Record<string, Scenario[]>,
  goals: Readonly<Record<string, string | undefined>>,
): string {
  const names = Object.keys(suites);
  const total = names.reduce((sum, name) => sum + suites[name].length, 0);
  return [
    "# The collection of eval cases",
    "",
    "Made from `suites/index.ts` by `collection.test.ts`. Do not edit it by hand. To make it again, run that test with `-u`.",
    "",
    `${total} cases in ${names.length} suites.`,
    "",
    "## Cases for each tag",
    "",
    "A case counts for each of its tags.",
    "",
    `| Tag | ${names.join(" | ")} | Total |`,
    `| --- | ${names.map(() => "---").join(" | ")} | --- |`,
    ...tagRows(suites),
    "",
    ...names.flatMap((name) => renderSuite(name, suites[name], goals[name])),
  ].join("\n");
}

/** One row for each tag, the tag with the most cases first. */
function tagRows(suites: Record<string, Scenario[]>): string[] {
  const names = Object.keys(suites);
  const count = (tag: string, name: string) =>
    suites[name].filter((scenario) => scenario.tags.includes(tag)).length;
  const tags = [
    ...new Set(
      names.flatMap((name) =>
        suites[name].flatMap((scenario) => scenario.tags),
      ),
    ),
  ];
  return tags
    .map((tag) => {
      const counts = names.map((name) => count(tag, name));
      return { tag, counts, total: counts.reduce((sum, n) => sum + n, 0) };
    })
    .sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag))
    .map(
      ({ tag, counts, total }) =>
        `| ${tag} | ${counts.join(" | ")} | ${total} |`,
    );
}

function renderSuite(
  name: string,
  cases: Scenario[],
  goal: string | undefined,
): string[] {
  return [
    `## Suite: ${name} (${cases.length} cases)`,
    "",
    ...(goal === undefined ? [] : [`Goal: ${goal}`, ""]),
    "| Case | Tags | Needs | Requests | Source |",
    "| --- | --- | --- | --- | --- |",
    ...cases.map(
      (scenario) =>
        `| ${scenario.name} | ${scenario.tags.join(", ")} | ${scenario.needs ?? ""} | ${1 + (scenario.followUps?.length ?? 0)} | ${scenario.source} |`,
    ),
    "",
  ];
}
