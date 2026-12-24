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

const audioUrl = "/tone.wav";

async function waitForAudioReady(audio: HTMLAudioElement) {
  audio.preload = "auto";
  audio.load();
  await expect.poll(() => audio.readyState).toBeGreaterThanOrEqual(2);
}

describe("Audio", () => {
  describe("unit", () => {
    // TODO: Audio rendering does not set an alt attribute from props.name.
    it.fails("renders native audio controls, alt text, and figcaption", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "audio",
            type: "audio",
            props: {
              url: audioUrl,
              name: "tone.wav",
              caption: "A short test tone",
            },
          },
        ],
        props,
      });

      const audio = editor.domElement!.querySelector("audio")!;
      expect(audio).not.toBeNull();
      expect(audio.controls).toBe(true);
      expect(audio.getAttribute("src")).toBe(audioUrl);
      expect(audio.getAttribute("alt")).toBe("tone.wav");
      expect(editor.domElement?.querySelector("figure")).not.toBeNull();
      await expect
        .element(page.getByText("A short test tone", { exact: true }))
        .toBeVisible();
    });

    it("renders native audio controls without alt text or figure wrapper when only url is set", async ({
      setupEditor,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "audio",
            type: "audio",
            props: { url: audioUrl },
          },
        ],
        props,
      });

      const audio = editor.domElement!.querySelector("audio")!;
      expect(audio).not.toBeNull();
      expect(audio.controls).toBe(true);
      expect(audio.getAttribute("src")).toBe(audioUrl);
      expect(audio.hasAttribute("alt")).toBe(false);
      expect(editor.domElement?.querySelector("figure")).toBeNull();
    });

    // TODO: Audio rendering does not set an alt attribute from props.name.
    it.fails("updates audio attributes and caption when block props change", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "audio",
            type: "audio",
            props: {
              url: audioUrl,
              name: "Initial alt",
              caption: "Initial caption",
            },
          },
        ],
        props,
      });

      editor.updateBlock("audio", {
        props: {
          url: `${audioUrl}?updated=1`,
          name: "Updated alt",
          caption: "Updated caption",
        },
      });

      const audio = editor.domElement!.querySelector("audio")!;
      expect(audio.getAttribute("src")).toBe(`${audioUrl}?updated=1`);
      expect(audio.getAttribute("alt")).toBe("Updated alt");
      expect(editor.domElement?.querySelector("figure")).not.toBeNull();
      await expect
        .element(page.getByText("Updated caption", { exact: true }))
        .toBeVisible();
    });

    it("renders the add-audio placeholder when url is empty", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ id: "audio", type: "audio" }],
        props,
      });

      await expect
        .element(
          page.getByText(editor.dictionary.file_blocks.add_button_text.audio, {
            exact: true,
          }),
        )
        .toBeVisible();
      expect(editor.domElement?.querySelector("audio")).toBeNull();
      expect(editor.domElement?.querySelector("figure")).toBeNull();
    });
  });

  describe("integration", () => {
    it.for([true, false])(
      "reaches and toggles native playback controls with the mouse (editable=%s) without mutating the document",
      async (editable, { browserName, setupEditor, positionalMouse }) => {
        const { editor } = await setupEditor({
          initialContent: [
            {
              id: "audio",
              type: "audio",
              props: {
                url: audioUrl,
                name: "tone.wav",
                caption: "A short test tone",
              },
            },
          ],
          props: { ...props, editable },
        });

        const beforeDoc = editor.document;
        const audio = editor.domElement!.querySelector("audio")!;
        await waitForAudioReady(audio);
        expect(audio.paused).toBe(true);

        const rect = audio.getBoundingClientRect();
        // WebKitGTK renders a skip-back button before play/pause; Chromium and
        // Firefox place the play/pause button near the start of the audio bar.
        const playX =
          browserName === "webkit" ? rect.left + 55 : rect.left + 20;
        const playY = rect.top + rect.height / 2;

        await positionalMouse({ type: "click", x: playX, y: playY });
        await expect.poll(() => audio.paused).toBe(false);

        await positionalMouse({ type: "click", x: playX, y: playY });
        await expect.poll(() => audio.paused).toBe(true);
        expect(editor.document).toEqual(beforeDoc);
      },
    );
  });

  describe("aria", () => {
    it("exposes audio controls and caption", async ({ setupEditor, page }) => {
      await setupEditor({
        initialContent: [
          {
            id: "audio",
            type: "audio",
            props: {
              url: audioUrl,
              name: "tone.wav",
              caption: "A short test tone",
            },
          },
        ],
        props: { ...props, editable: false },
      });

      // Native audio playback controls live in UA Shadow DOM outside
      // Playwright's light-DOM ARIA snapshot; verify the figure/caption tree.
      await expect.element(page.getByRole("document"))
        .toMatchAriaInlineSnapshot(`
        - document:
          - figure "A short test tone"
      `);
    });
  });

  describe("axe", () => {
    it.for([true, false])(
      "checks the audio block with editable=%s",
      async (editable, { setupEditor, page, runAxe }) => {
        const { editor } = await setupEditor({
          initialContent: [
            {
              id: "audio",
              type: "audio",
              props: {
                url: audioUrl,
                name: "tone.wav",
                caption: "A short test tone",
              },
            },
          ],
          domAttributes: { editor: { "aria-label": "Document" } },
          props: { ...props, editable },
        });

        const container = page.getByRole(editable ? "textbox" : "document");
        await expect.element(container).toBeVisible();
        await waitForAudioReady(editor.domElement!.querySelector("audio")!);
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
            id: "audio",
            type: "audio",
            props: {
              url: audioUrl,
              name: "tone.wav",
              caption: "A short test tone",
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

      const audio = editor.domElement!.querySelector("audio")!;
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      await waitForAudioReady(audio);
      page
        .getByRole("button", { name: "Before editor", exact: true })
        .element()
        .focus();

      await pressKey("Tab");
      await expect.poll(() => document.activeElement).toBe(audio);

      // In WebKitGTK, Tab enters <audio> before the skip-back control; two
      // more Tab presses reach the play/pause button.
      if (browserName === "webkit") {
        await pressKey("Tab");
        await pressKey("Tab");
      }

      await pressKey("Space");
      await expect.poll(() => audio.paused).toBe(false);

      await pressKey("Space");
      await expect.poll(() => audio.paused).toBe(true);

      // Step through the remaining UA shadow-DOM controls without using focusUntil,
      // because document.activeElement stays on <audio> across shadow-DOM stops.
      for (let i = 0; i < 10 && document.activeElement === audio; i++) {
        await pressKey("Tab");
      }
      await expect.element(after).toHaveFocus();

      await pressKey("Shift+Tab");
      await expect.poll(() => document.activeElement).toBe(audio);
    });

    it("reaches native playback controls via Shift+Tab from After editor in editable mode", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          {
            id: "audio",
            type: "audio",
            props: {
              url: audioUrl,
              name: "tone.wav",
              caption: "A short test tone",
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

      const audio = editor.domElement!.querySelector("audio")!;
      const after = page.getByRole("button", {
        name: "After editor",
        exact: true,
      });
      await waitForAudioReady(audio);
      after.element().focus();

      await pressKey("Shift+Tab");
      await expect.poll(() => document.activeElement).toBe(audio);

      await pressKey("Tab");
      await expect.element(after).toHaveFocus();
    });
  });
});
