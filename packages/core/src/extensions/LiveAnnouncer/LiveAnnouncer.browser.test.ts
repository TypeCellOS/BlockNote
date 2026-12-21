import { expect } from "vite-plus/test";

it("does not add the document height to an outer scroll container", async ({
  setupEditor,
  onTestFinished,
}) => {
  // An app that scrolls the editor in its own column, inside a page that also
  // scrolls (`outer`). The column is not positioned, so the containing block
  // of the live region is the outer element.
  const outer = document.createElement("div");
  outer.style.cssText = "position: relative; height: 300px; overflow-y: auto";
  const column = document.createElement("div");
  column.style.cssText = "height: 100%; overflow-y: auto";
  const editorElement = document.createElement("div");
  column.append(editorElement);
  outer.append(column);
  document.body.append(outer);
  onTestFinished(() => outer.remove());
  const { editor } = await setupEditor({
    mountType: false,
    initialContent: Array.from({ length: 50 }, (_, index) => ({
      type: "paragraph" as const,
      content: `Paragraph ${index}`,
    })),
  });

  editor.mount(editorElement);

  expect(column.querySelector(".bn-live-announcer")).not.toBeNull();
  expect(column.scrollHeight).toBeGreaterThan(outer.clientHeight);
  expect(outer.scrollHeight).toBe(outer.clientHeight);
});
