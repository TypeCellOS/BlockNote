import { expect } from "vite-plus/test";

it("does not add the document height to an outer scroll container", async ({
  setupEditor,
  onTestFinished,
}) => {
  // An app that scrolls the editor in its own column, inside a page that also
  // scrolls. The column is not positioned, so the containing block of the
  // live region is the page.
  const page = document.createElement("div");
  page.style.cssText = "position: relative; height: 300px; overflow-y: auto";
  const column = document.createElement("div");
  column.style.cssText = "height: 100%; overflow-y: auto";
  const editorElement = document.createElement("div");
  column.append(editorElement);
  page.append(column);
  document.body.append(page);
  onTestFinished(() => page.remove());
  const { editor } = await setupEditor({
    mountType: false,
    initialContent: Array.from({ length: 50 }, (_, index) => ({
      type: "paragraph" as const,
      content: `Paragraph ${index}`,
    })),
  });

  editor.mount(editorElement);

  expect(column.querySelector(".bn-live-announcer")).not.toBeNull();
  expect(column.scrollHeight).toBeGreaterThan(page.clientHeight);
  expect(page.scrollHeight).toBe(page.clientHeight);
});
