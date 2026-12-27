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

const videoUrl = "/video.webm";

async function waitForVideoReady(video: HTMLVideoElement) {
  video.preload = "auto";
  video.load();
  await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(2);
}

describe("Video", () => {
  describe("unit", () => {
    // TODO: Video rendering does not set an alt attribute from props.name.
    it.fails("renders native video controls, alt text, figcaption, and width", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "video",
            type: "video",
            props: {
              url: videoUrl,
              name: "video.webm",
              caption: "A flower moving in the breeze",
              previewWidth: 240,
            },
          },
        ],
        props,
      });

      const video = editor.domElement!.querySelector("video")!;
      expect(video).not.toBeNull();
      expect(video.controls).toBe(true);
      expect(video.getAttribute("src")).toBe(videoUrl);
      expect(video.getAttribute("alt")).toBe("video.webm");
      expect(video.getAttribute("width")).toBe("240");
      expect(editor.domElement?.querySelector("figure")).not.toBeNull();
      await expect
        .element(
          page.getByText("A flower moving in the breeze", { exact: true }),
        )
        .toBeVisible();
    });

    it("renders native video controls without alt text, width, or figure wrapper when only url is set", async ({
      setupEditor,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "video",
            type: "video",
            props: { url: videoUrl },
          },
        ],
        props,
      });

      const video = editor.domElement!.querySelector("video")!;
      expect(video).not.toBeNull();
      expect(video.controls).toBe(true);
      expect(video.getAttribute("src")).toBe(videoUrl);
      expect(video.hasAttribute("alt")).toBe(false);
      expect(video.hasAttribute("width")).toBe(false);
      expect(editor.domElement?.querySelector("figure")).toBeNull();
    });

    // TODO: Video rendering does not set an alt attribute from props.name.
    it.fails("updates video attributes and caption when block props change", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "video",
            type: "video",
            props: {
              url: videoUrl,
              name: "Initial alt",
              caption: "Initial caption",
              previewWidth: 240,
            },
          },
        ],
        props,
      });

      editor.updateBlock("video", {
        props: {
          url: `${videoUrl}?updated=1`,
          name: "Updated alt",
          caption: "Updated caption",
          previewWidth: 300,
        },
      });

      const video = editor.domElement!.querySelector("video")!;
      expect(video.getAttribute("src")).toBe(`${videoUrl}?updated=1`);
      expect(video.getAttribute("alt")).toBe("Updated alt");
      expect(video.getAttribute("width")).toBe("300");
      expect(editor.domElement?.querySelector("figure")).not.toBeNull();
      await expect
        .element(page.getByText("Updated caption", { exact: true }))
        .toBeVisible();
    });

    it("renders the add-video placeholder when url is empty", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ id: "video", type: "video" }],
        props,
      });

      await expect
        .element(
          page.getByText(editor.dictionary.file_blocks.add_button_text.video, {
            exact: true,
          }),
        )
        .toBeVisible();
      expect(editor.domElement?.querySelector("video")).toBeNull();
      expect(editor.domElement?.querySelector("figure")).toBeNull();
    });
  });

  describe("integration", () => {
    it.for([true, false])(
      "reaches and toggles native playback controls with the mouse (editable=%s) without mutating the document",
      async (editable, { browserName, setupEditor, page, positionalMouse }) => {
        const { editor } = await setupEditor({
          initialContent: [
            {
              id: "video",
              type: "video",
              props: {
                url: videoUrl,
                name: "video.webm",
                caption: "A flower moving in the breeze",
                previewWidth: 320,
              },
            },
          ],
          props: { ...props, editable },
        });

        const beforeDoc = editor.document;
        const video = editor.domElement!.querySelector("video")!;
        await waitForVideoReady(video);
        expect(video.paused).toBe(true);

        await page.elementLocator(video).hover();
        const rect = video.getBoundingClientRect();
        // Chromium renders its play button row above the scrubber bar; Firefox/WebKit
        // place the play button near the bottom-left edge of the video controls.
        const playX = rect.left + 28;
        const playY =
          browserName === "chromium" ? rect.bottom - 40 : rect.bottom - 20;

        await positionalMouse({ type: "click", x: playX, y: playY });
        await expect.poll(() => video.paused).toBe(false);

        await positionalMouse({ type: "click", x: playX, y: playY });
        await expect.poll(() => video.paused).toBe(true);
        expect(editor.document).toEqual(beforeDoc);
      },
    );
  });

  describe("aria", () => {
    it("exposes video controls and caption", async ({ setupEditor, page }) => {
      await setupEditor({
        initialContent: [
          {
            id: "video",
            type: "video",
            props: {
              url: videoUrl,
              name: "video.webm",
              caption: "A flower moving in the breeze",
              previewWidth: 240,
            },
          },
        ],
        props: { ...props, editable: false },
      });

      // Native video playback controls live in UA Shadow DOM outside
      // Playwright's light-DOM ARIA snapshot; verify the figure/caption tree.
      await expect.element(page.getByRole("document"))
        .toMatchAriaInlineSnapshot(`
        - document:
          - figure "A flower moving in the breeze"
      `);
    });
  });

  describe("axe", () => {
    it.for([true, false])(
      "checks the video block with editable=%s",
      async (editable, { setupEditor, page, runAxe }) => {
        const { editor } = await setupEditor({
          initialContent: [
            {
              id: "video",
              type: "video",
              props: {
                url: videoUrl,
                name: "video.webm",
                caption: "A flower moving in the breeze",
                previewWidth: 240,
              },
            },
          ],
          domAttributes: { editor: { "aria-label": "Document" } },
          props: { ...props, editable },
        });

        const container = page.getByRole(editable ? "textbox" : "document");
        await expect.element(container).toBeVisible();
        await waitForVideoReady(editor.domElement!.querySelector("video")!);
        expect((await runAxe(container)).violations).toEqual([]);
      },
    );
  });

  describe("keyboard", () => {
    it("reaches native playback controls via Tab, toggles playback with Space, and exits with Tab", async ({
      browserName,
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "video",
            type: "video",
            props: {
              url: videoUrl,
              name: "video.webm",
              caption: "A flower moving in the breeze",
              previewWidth: 240,
            },
          },
        ],
        props: { ...props, editable: false },
        outside: ({ children }) => (
          <>
            <button type="button">Before editor</button>
            {children}
            <button type="button">After editor</button>
          </>
        ),
      });

      const video = editor.domElement!.querySelector("video")!;
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      await waitForVideoReady(video);
      page
        .getByRole("button", { name: "Before editor", exact: true })
        .element()
        .focus();

      await pressKey("Tab");
      await expect.poll(() => document.activeElement).toBe(video);

      if (browserName === "webkit") {
        // Before first play, WebKit shows only a one-shot centered play
        // overlay at Tab 2. Starting playback hides it asynchronously (dropping
        // focus to <body>) and switches to the full control bar (fullscreen at
        // Tab 2, persistent play/pause at Tab 3).
        await pressKey("Tab");
        await pressKey("Space");
        await expect.poll(() => video.paused).toBe(false);
        await expect.poll(() => document.activeElement).toBe(document.body);

        page
          .getByRole("button", { name: "Before editor", exact: true })
          .element()
          .focus();
        await pressKey("Tab");
        await expect.poll(() => document.activeElement).toBe(video);
        await pressKey("Tab");
        await pressKey("Tab");

        await pressKey("Space");
        await expect.poll(() => video.paused).toBe(true);
      } else {
        await pressKey("Space");
        await expect.poll(() => video.paused).toBe(false);

        await pressKey("Space");
        await expect.poll(() => video.paused).toBe(true);
      }

      // Step through the remaining UA shadow-DOM controls without using focusUntil,
      // because document.activeElement stays on <video> across shadow-DOM stops.
      for (let i = 0; i < 10 && document.activeElement === video; i++) {
        await pressKey("Tab");
      }
      await expect.element(after).toHaveFocus();

      await pressKey("Shift+Tab");
      await expect.poll(() => document.activeElement).toBe(video);
    });

    it("reaches native playback controls via Shift+Tab from After editor in editable mode", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "video",
            type: "video",
            props: {
              url: videoUrl,
              name: "video.webm",
              caption: "A flower moving in the breeze",
              previewWidth: 240,
            },
          },
        ],
        props,
        outside: ({ children }) => (
          <>
            <button type="button">Before editor</button>
            {children}
            <button type="button">After editor</button>
          </>
        ),
      });

      const video = editor.domElement!.querySelector("video")!;
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      await waitForVideoReady(video);
      after.element().focus();

      await pressKey("Shift+Tab");
      await expect.poll(() => document.activeElement).toBe(video);

      await pressKey("Tab");
      await expect.element(after).toHaveFocus();
    });
  });
});
