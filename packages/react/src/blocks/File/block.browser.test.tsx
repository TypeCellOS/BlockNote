import { BlockNoteSchema } from "@blocknote/core";
import { describe, expect } from "vite-plus/test";

import { ReactFileBlock } from "./block.js";

describe("File block", () => {
  it.for(["core", "React"] as const)(
    "lays out the attachment icon next to its filename (%s)",
    async (variant, { setupEditor }) => {
      const defaultSchema = BlockNoteSchema.create();
      const schema =
        variant === "React"
          ? defaultSchema.extend({ blockSpecs: { file: ReactFileBlock() } })
          : defaultSchema;
      const { rootNode } = await setupEditor({
        schema,
        initialContent: [
          {
            type: "file",
            props: {
              name: "Report.pdf",
              url: "https://example.com/report.pdf",
            },
          },
        ],
      });

      const icon = rootNode.querySelector(".bn-file-icon")!;
      const filename = rootNode.querySelector(".bn-file-name")!;
      const iconBounds = icon.getBoundingClientRect();
      const filenameBounds = filename.getBoundingClientRect();

      expect(filename).toHaveTextContent("Report.pdf");
      expect(filenameBounds.left).toBeGreaterThanOrEqual(iconBounds.right);
      expect(filenameBounds.top).toBeLessThan(iconBounds.bottom);
      expect(filename.closest('[data-content-type="file"]')).toHaveAttribute(
        "data-file-block",
      );
    },
  );

  it("styles the React add-file control and opens the file panel", async ({
    setupEditor,
    page,
  }) => {
    const { editor } = await setupEditor({
      schema: BlockNoteSchema.create().extend({
        blockSpecs: { file: ReactFileBlock() },
      }),
      initialContent: [{ type: "file" }],
    });

    const addFile = page.getByRole("button", {
      name: editor.dictionary.file_blocks.add_button_text.file,
    });
    await expect.element(addFile).toHaveStyle({ display: "flex" });
    await expect.element(addFile).toHaveAttribute("tabindex", "-1");
    await expect.element(addFile).not.toHaveAttribute("data-focus-container");
    await addFile.click();
    await expect
      .element(
        page.getByRole("tab", {
          name: editor.dictionary.file_panel.embed.title,
        }),
      )
      .toBeVisible();
  });
});
