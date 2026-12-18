import { describe, expect } from "vite-plus/test";

const props = {
  formattingToolbar: false,
  linkToolbar: false,
  slashMenu: false,
  sideMenu: false,
  filePanel: false,
  tableHandles: false,
  emojiPicker: false,
  comments: false,
};

const imageUrl = "/image.svg";

async function waitForImageLoaded(img: HTMLImageElement) {
  await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
}

describe("Image", () => {
  describe("unit", () => {
    it("renders an image with alt text, figcaption, and width", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "img",
            type: "image",
            props: {
              url: imageUrl,
              name: "Example image",
              caption: "Blue square",
              previewWidth: 160,
            },
          },
        ],
        props,
      });

      const img = page.getByRole("img", { name: "Example image", exact: true });
      await expect.element(img).toBeVisible();
      await expect.element(img).toHaveAttribute("src", imageUrl);
      await expect.element(img).toHaveAttribute("width", "160");
      expect(editor.domElement?.querySelector("figure")).not.toBeNull();
      await expect
        .element(page.getByText("Blue square", { exact: true }))
        .toBeVisible();
    });

    it("renders without alt text, width, or figure wrapper when only url is set", async ({
      setupEditor,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "img",
            type: "image",
            props: { url: imageUrl },
          },
        ],
        props,
      });

      const img = editor.domElement!.querySelector("img")!;
      await waitForImageLoaded(img);
      expect(img.getAttribute("src")).toBe(imageUrl);
      expect(img.hasAttribute("alt")).toBe(false);
      expect(img.hasAttribute("width")).toBe(false);
      expect(editor.domElement?.querySelector("figure")).toBeNull();
    });

    it("updates image attributes and caption when block props change", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "img",
            type: "image",
            props: {
              url: imageUrl,
              name: "Initial alt",
              caption: "Initial caption",
              previewWidth: 160,
            },
          },
        ],
        props,
      });

      await expect
        .element(page.getByRole("img", { name: "Initial alt", exact: true }))
        .toBeVisible();

      editor.updateBlock("img", {
        props: {
          url: `${imageUrl}?updated=1`,
          name: "Updated alt",
          caption: "Updated caption",
          previewWidth: 220,
        },
      });

      const updated = page.getByRole("img", {
        name: "Updated alt",
        exact: true,
      });
      await expect.element(updated).toBeVisible();
      await expect
        .element(updated)
        .toHaveAttribute("src", `${imageUrl}?updated=1`);
      await expect.element(updated).toHaveAttribute("width", "220");
      await expect
        .element(page.getByText("Updated caption", { exact: true }))
        .toBeVisible();
    });

    it("renders the add-image placeholder when url is empty", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ id: "img", type: "image" }],
        props,
      });

      await expect
        .element(
          page.getByText(editor.dictionary.file_blocks.add_button_text.image, {
            exact: true,
          }),
        )
        .toBeVisible();
      expect(editor.domElement?.querySelector("img")).toBeNull();
      expect(editor.domElement?.querySelector("figure")).toBeNull();
    });
  });

  describe("integration", () => {
    it.for(["left", "right"] as const)(
      "resizes the image by dragging the %s handle and preserves neighboring blocks",
      async (side, { setupEditor, page, positionalMouse, onTestFinished }) => {
        const { editor } = await setupEditor({
          initialContent: [
            { id: "before", type: "paragraph", content: "Before" },
            {
              id: "img",
              type: "image",
              props: {
                url: imageUrl,
                name: "Example image",
                caption: "Blue square",
                previewWidth: 200,
              },
            },
            { id: "after", type: "paragraph", content: "After" },
          ],
          props,
        });

        const beforeDoc = editor.document;
        const img = page.getByRole("img", {
          name: "Example image",
          exact: true,
        });
        await waitForImageLoaded(img.element() as HTMLImageElement);

        await img.hover();
        const handle = editor.domElement!.querySelector<HTMLElement>(
          `.bn-resize-handle[style*="${side}"]`,
        )!;
        await expect
          .poll(() => getComputedStyle(handle).display)
          .not.toBe("none");

        const handleRect = handle.getBoundingClientRect();
        const startX = handleRect.left + handleRect.width / 2;
        const startY = handleRect.top + handleRect.height / 2;
        const deltaX = side === "right" ? 60 : -60;
        const owner = crypto.randomUUID();
        onTestFinished(() => positionalMouse({ type: "cancel", owner }));

        await positionalMouse(
          { type: "move", x: startX, y: startY, steps: 5 },
          { type: "down", owner },
        );
        try {
          await positionalMouse({
            type: "move",
            x: startX + deltaX,
            y: startY,
            steps: 5,
            owner,
          });
        } finally {
          await positionalMouse({ type: "up", owner });
        }

        await expect
          .poll(
            () =>
              (
                editor.getBlock("img")!.props as {
                  previewWidth?: number;
                }
              ).previewWidth,
          )
          .toBeGreaterThan(200);

        const nextWidth = (
          editor.getBlock("img")!.props as { previewWidth?: number }
        ).previewWidth;
        expect(editor.document).toEqual([
          beforeDoc[0],
          {
            ...beforeDoc[1],
            props: { ...beforeDoc[1].props, previewWidth: nextWidth },
          },
          beforeDoc[2],
        ]);
        await expect.element(img).toHaveAttribute("width", String(nextWidth));
      },
    );
  });

  describe("aria", () => {
    it.for([true, false])(
      "exposes image alt text and caption with editable=%s",
      async (editable, { setupEditor, page }) => {
        await setupEditor({
          initialContent: [
            {
              id: "img",
              type: "image",
              props: {
                url: imageUrl,
                name: "Example image",
                caption: "Blue square",
                previewWidth: 160,
              },
            },
          ],
          props: { ...props, editable },
        });

        await expect
          .element(page.getByRole(editable ? "textbox" : "document"))
          .toBeVisible();
        await expect.element(page.getByRole("figure", { name: "Blue square" }))
          .toMatchAriaInlineSnapshot(`
          - figure "Blue square":
            - img "Example image"
            - text: Blue square
        `);
      },
    );
  });

  describe("axe", () => {
    it.for([true, false])(
      "checks the named image block with editable=%s",
      async (editable, { setupEditor, page, runAxe }) => {
        await setupEditor({
          initialContent: [
            {
              id: "img",
              type: "image",
              props: {
                url: imageUrl,
                name: "Example image",
                caption: "Blue square",
                previewWidth: 160,
              },
            },
          ],
          domAttributes: { editor: { "aria-label": "Document" } },
          props: { ...props, editable },
        });

        const container = page.getByRole(editable ? "textbox" : "document");
        await expect.element(container).toBeVisible();
        const img = page.getByRole("img", {
          name: "Example image",
          exact: true,
        });
        await waitForImageLoaded(img.element() as HTMLImageElement);
        expect((await runAxe(container)).violations).toEqual([]);
        if (editable) {
          await img.hover();
          expect((await runAxe(container)).violations).toEqual([]);
        }
      },
    );

    // TODO: Omit `name` leaves <img> without an alt attribute (image-alt).
    it.fails("checks an image block without name", async ({
      setupEditor,
      page,
      runAxe,
    }) => {
      await setupEditor({
        initialContent: [
          {
            id: "img",
            type: "image",
            props: { url: imageUrl, previewWidth: 160 },
          },
        ],
        domAttributes: { editor: { "aria-label": "Document" } },
        props,
      });
      const container = page.getByRole("textbox");
      await waitForImageLoaded(
        container.element().querySelector("img") as HTMLImageElement,
      );
      expect((await runAxe(container)).violations).toEqual([]);
    });
  });

  describe("keyboard", () => {
    // TODO: Image resize handles are pointer-only <div> elements with no
    //  focusability or keyboard support; keyboard resizing is currently impossible.
    it.skip("resizes the image with the keyboard", async () => {});
  });
});
