import { join } from "node:path";
import { expect, it } from "vite-plus/test";
import { selectBrowserShard } from "../../browserSharding.js";

it("runs each project/file pair once even when runners discover files in different orders", () => {
  const root = process.cwd();
  const files = ["desktop", "mobile"].flatMap((name) =>
    ["one/block", "two/block", "three/block", "four/block"].map((path) => ({
      project: { name },
      moduleId: join(root, `${path}.browser.test.tsx`),
    })),
  );
  const selected = [1, 2, 3].flatMap((index) =>
    selectBrowserShard(index === 2 ? [...files].reverse() : files, root, {
      index,
      count: 3,
    }),
  );
  expect(selected).toHaveLength(files.length);
  expect(new Set(selected)).toEqual(new Set(files));
});

it("fills the lighter shard before assigning more work to the longest suite", () => {
  const root = process.cwd();
  const files = ["linkToolbar", "TableHandle", "newSuite"].map((name) => ({
    project: { name: "desktop" },
    moduleId: join(root, `${name}.test.tsx`),
  }));
  expect(selectBrowserShard(files, root, { index: 2, count: 2 })).toEqual(
    files.slice(1),
  );
});
