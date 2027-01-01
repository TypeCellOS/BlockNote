import { basename, relative } from "node:path";

// Relative costs of the slowest suites across three CI blob reports
// (51419796364, 51452902527, 51450729611). Keep these identical on every
// runner: local result caches can differ and would leave gaps in coverage.
const suiteWeights = new Map([
  ["linkToolbar", 30],
  ["TableHandle", 18],
  ["VersioningSidebar", 18],
  ["versioning-ui", 14],
  ["skinFocus", 13],
  ["sideMenuHover", 11],
  ["TableCellButton", 10],
  ["ExtendButton", 9],
  ["DragHandleButton", 9],
  ["emojipicker", 8],
  ["slashmenu", 8],
]);

export function selectBrowserShard<
  T extends { project: { name: string }; moduleId: string },
>(files: T[], root: string, shard: { index: number; count: number }): T[] {
  const costs = Array<number>(shard.count).fill(0);
  const ranked = files.map((file) => ({
    file,
    key: `${file.project.name}:${relative(root, file.moduleId)}`,
    weight: suiteWeights.get(basename(file.moduleId).split(".")[0]) ?? 1,
  }));
  // Place long suites first, then fill the gaps with ordinary files.
  ranked.sort(
    (a, b) =>
      b.weight - a.weight || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
  const selected: T[] = [];
  for (const { file, weight } of ranked) {
    const target = costs.indexOf(Math.min(...costs));
    costs[target] += weight;
    if (target === shard.index - 1) {
      selected.push(file);
    }
  }
  return selected;
}
