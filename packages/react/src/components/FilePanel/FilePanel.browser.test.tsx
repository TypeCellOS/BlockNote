import type { PartialBlock } from "@blocknote/core";
import { assert, describe, expect, vi } from "vite-plus/test";

import { FilePanel } from "./FilePanel.js";

const viewProps = {
  filePanel: false,
  slashMenu: false,
  sideMenu: false,
  formattingToolbar: false,
  linkToolbar: false,
};

const initialContent = [
  { id: "file", type: "file" },
  { id: "text", type: "paragraph", content: "Keep this text" },
] satisfies PartialBlock[];

async function uploadFile() {
  return "https://example.com/report.txt";
}

const panel = <FilePanel blockId="file" />;

// The actual file input is hidden behind Mantine's accessible upload button.
function fileInput() {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  assert(input);
  return input;
}

function loadingOverlay() {
  return document.querySelector(".mantine-LoadingOverlay-root");
}

describe("FilePanel", () => {
  describe("unit", () => {
    it("only offers Embed when uploading is unavailable", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({ initialContent, props: viewProps, children: panel });
      await expect.element(page.getByRole("tab")).toHaveLength(1);
      await expect
        .element(page.getByRole("tab", { name: "Embed", exact: true }))
        .toHaveAttribute("aria-selected", "true");
      await expect
        .element(page.getByRole("button", { name: "Embed file", exact: true }))
        .toBeVisible();
    });

    it("defaults to Upload and switches tabs without changing the document", async ({
      setupEditor,
      page,
    }) => {
      const { editor } = await setupEditor({
        initialContent,
        uploadFile,
        props: viewProps,
        children: panel,
      });
      const before = editor.document;
      const upload = page.getByRole("tab", { name: "Upload", exact: true });
      const embed = page.getByRole("tab", { name: "Embed", exact: true });
      await expect.element(upload).toHaveAttribute("aria-selected", "true");
      await embed.click();
      await expect.element(embed).toHaveAttribute("aria-selected", "true");
      await expect.element(page.getByPlaceholder("Enter URL")).toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Upload file", exact: true }))
        .not.toBeInTheDocument();
      await upload.click();
      await expect.element(upload).toHaveAttribute("aria-selected", "true");
      await expect
        .element(page.getByRole("button", { name: "Upload file", exact: true }))
        .toBeVisible();
      expect(editor.document).toEqual(before);
    });

    it("honors the default tab and replaces built-in tabs with custom tabs", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        initialContent,
        uploadFile,
        props: viewProps,
        children: (
          <FilePanel
            blockId="file"
            defaultOpenTab="Library"
            tabs={[
              { name: "Recent", tabPanel: <button>Recent file</button> },
              { name: "Library", tabPanel: <button>Library file</button> },
            ]}
          />
        ),
      });
      await expect.element(page.getByRole("tab")).toHaveLength(2);
      await expect
        .element(page.getByRole("tab", { name: "Library", exact: true }))
        .toHaveAttribute("aria-selected", "true");
      await expect
        .element(
          page.getByRole("button", { name: "Library file", exact: true }),
        )
        .toBeVisible();
      await page.getByRole("tab", { name: "Recent", exact: true }).click();
      await expect
        .element(page.getByRole("button", { name: "Recent file", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("tab", { name: "Embed", exact: true }))
        .not.toBeInTheDocument();
    });

    it.for(["file", "image", "video", "audio"] as const)(
      "uses %s labels and accepted file types",
      async (type, { setupEditor, page }) => {
        const { editor } = await setupEditor({
          initialContent: [{ id: "file", type }],
          uploadFile,
          props: viewProps,
          children: panel,
        });
        await expect
          .element(
            page.getByRole("button", {
              name: editor.dictionary.file_panel.upload.file_placeholder[type],
              exact: true,
            }),
          )
          .toBeVisible();
        const accepted =
          editor.schema.blockSpecs[type].implementation.meta.fileBlockAccept;
        expect(fileInput().accept).toBe(
          accepted?.length ? accepted.join(",") : "*/*",
        );
        await page.getByRole("tab", { name: "Embed", exact: true }).click();
        await expect
          .element(
            page.getByRole("button", {
              name: editor.dictionary.file_panel.embed.embed_button[type],
              exact: true,
            }),
          )
          .toBeVisible();
      },
    );
  });

  describe("integration", () => {
    it.for(["click", "Enter"] as const)(
      "embeds a URL using %s and preserves unrelated content",
      async (activation, { setupEditor, page, pressKey }) => {
        const { editor } = await setupEditor({
          initialContent,
          props: viewProps,
          children: panel,
        });
        const before = editor.document;
        await page
          .getByPlaceholder("Enter URL")
          .fill("https://example.com/report.txt");
        if (activation === "click") {
          await page
            .getByRole("button", { name: "Embed file", exact: true })
            .click();
        } else {
          await pressKey("Enter");
        }
        await expect
          .poll(() => editor.getBlock("file")?.props)
          .toMatchObject({
            name: "report.txt",
            url: "https://example.com/report.txt",
          });
        expect(editor.document).toEqual([
          {
            ...before[0],
            props: {
              ...before[0].props,
              name: "report.txt",
              url: "https://example.com/report.txt",
            },
          },
          ...before.slice(1),
        ]);
      },
    );

    it.for(["url", "block update"] as const)(
      "uploads a file with a %s response and shows loading until completion",
      async (response, { setupEditor, userEvent }) => {
        const result =
          response === "url"
            ? "https://example.com/report.txt"
            : {
                props: {
                  url: "https://example.com/report.txt",
                  name: "Server name",
                },
              };
        const pending = Promise.withResolvers<typeof result>();
        const upload = vi.fn(() => pending.promise);
        const { editor } = await setupEditor({
          initialContent,
          uploadFile: upload,
          props: viewProps,
          children: panel,
        });
        const before = editor.document;
        const file = new File(["report"], "report.txt", { type: "text/plain" });
        expect(loadingOverlay()).toBeNull();
        await userEvent.upload(fileInput(), file);
        expect(upload).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({ name: "report.txt", type: "text/plain" }),
          "file",
        );
        await expect.poll(() => loadingOverlay()).not.toBeNull();
        expect(editor.document).toEqual(before);
        pending.resolve(result);
        await expect
          .poll(() => editor.getBlock("file")?.props)
          .toMatchObject({
            url: "https://example.com/report.txt",
            name: response === "url" ? "report.txt" : "Server name",
          });
        await expect.poll(() => loadingOverlay()).toBeNull();
        expect(editor.document.slice(1)).toEqual(before.slice(1));
      },
    );

    it("reports an upload failure, clears loading, and allows retrying", async ({
      setupEditor,
      page,
      userEvent,
    }) => {
      const pending = Promise.withResolvers<string>();
      const upload = vi
        .fn(uploadFile)
        .mockImplementationOnce(() => pending.promise)
        .mockResolvedValue("https://example.com/report.txt");
      const { editor } = await setupEditor({
        initialContent,
        uploadFile: upload,
        props: viewProps,
        children: panel,
      });
      const before = editor.document;
      const file = new File(["report"], "report.txt", { type: "text/plain" });
      await userEvent.upload(fileInput(), file);
      await expect.poll(() => loadingOverlay()).not.toBeNull();
      pending.reject(new Error("Upload service unavailable"));
      await expect
        .element(
          page.getByText(editor.dictionary.file_panel.upload.upload_error, {
            exact: true,
          }),
        )
        .toBeVisible();
      await expect.poll(() => loadingOverlay()).toBeNull();
      expect(editor.document).toEqual(before);
      await userEvent.upload(fileInput(), file);
      await expect
        .poll(() => editor.getBlock("file")?.props)
        .toMatchObject({ url: "https://example.com/report.txt" });
      expect(upload).toHaveBeenCalledTimes(2);
    });

    it("ignores an upload result when its target was deleted", async ({
      setupEditor,
      userEvent,
    }) => {
      const pending = Promise.withResolvers<string>();
      const { editor } = await setupEditor({
        initialContent,
        uploadFile: () => pending.promise,
        props: viewProps,
        children: panel,
      });
      await userEvent.upload(
        fileInput(),
        new File(["report"], "report.txt", { type: "text/plain" }),
      );
      await expect.poll(() => loadingOverlay()).not.toBeNull();
      editor.removeBlocks(["file"]);
      const before = editor.document;
      pending.resolve("https://example.com/report.txt");
      await expect.poll(() => loadingOverlay()).toBeNull();
      expect(editor.document).toEqual(before);
    });

    // TODO: UploadTab.handleFileChange starts uploads without checking editor.isEditable.
    it.skip("does not upload while read-only", async ({
      setupEditor,
      userEvent,
    }) => {
      const upload = vi.fn(uploadFile);
      const { editor } = await setupEditor({
        initialContent,
        uploadFile: upload,
        props: { ...viewProps, editable: false },
        children: panel,
      });
      const before = editor.document;
      await userEvent.upload(
        fileInput(),
        new File(["report"], "report.txt", { type: "text/plain" }),
      );
      expect(upload).not.toHaveBeenCalled();
      expect(editor.document).toEqual(before);
    });

    // TODO: EmbedTab.handleSubmit updates blocks without checking editor.isEditable.
    it.skip("does not embed while read-only and responds to editability changes", async ({
      setupEditor,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        initialContent,
        props: { ...viewProps, editable: false },
        children: panel,
      });
      const before = editor.document;
      await page
        .getByPlaceholder("Enter URL")
        .fill("https://example.com/report.txt");
      await page
        .getByRole("button", { name: "Embed file", exact: true })
        .click();
      expect(editor.document).toEqual(before);
      rerender({ editable: true });
      await page
        .getByPlaceholder("Enter URL")
        .fill("https://example.com/report.txt");
      await page
        .getByRole("button", { name: "Embed file", exact: true })
        .click();
      await expect
        .poll(() => editor.getBlock("file")?.props)
        .toMatchObject({ url: "https://example.com/report.txt" });
      const updated = editor.document;
      rerender({ editable: false });
      await page
        .getByPlaceholder("Enter URL")
        .fill("https://example.com/other.txt");
      await page
        .getByRole("button", { name: "Embed file", exact: true })
        .click();
      expect(editor.document).toEqual(updated);
    });
  });

  describe("aria", () => {
    it("exposes the names and roles of the default controls", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        initialContent,
        uploadFile,
        props: viewProps,
        children: panel,
      });
      await expect.element(page.getByRole("tablist"))
        .toMatchAriaInlineSnapshot(`
        - tablist:
          - tab "Upload" [selected]
          - tab "Embed"
      `);
      await expect.element(
        page.getByRole("tabpanel", { name: "Upload", exact: true }),
      ).toMatchAriaInlineSnapshot(`
        - tabpanel "Upload":
          - button "Upload file"
      `);
      await page.getByRole("tab", { name: "Embed", exact: true }).click();
      await expect.element(
        page.getByRole("tabpanel", { name: "Embed", exact: true }),
      ).toMatchAriaInlineSnapshot(`
        - tabpanel "Embed":
          - textbox "Enter URL"
          - button "Embed file"
      `);
    });

    it("connects each named tab to its panel and exposes selection", async ({
      setupEditor,
      page,
    }) => {
      await setupEditor({
        initialContent,
        uploadFile,
        props: viewProps,
        children: panel,
      });
      for (const name of ["Upload", "Embed"]) {
        const tab = page.getByRole("tab", { name, exact: true });
        await tab.click();
        const tabPanel = page.getByRole("tabpanel", { name, exact: true });
        await expect.element(tab).toHaveAttribute("aria-selected", "true");
        await expect.element(tabPanel).toBeVisible();
        await expect
          .element(tab)
          .toHaveAttribute("aria-controls", tabPanel.element().id);
        await expect
          .element(tabPanel)
          .toHaveAttribute("aria-labelledby", tab.element().id);
        await expect
          .element(page.getByRole("tab", { selected: true }))
          .toHaveLength(1);
      }
    });
  });

  describe("axe", () => {
    it.for(["Upload", "Embed"])(
      "has no automated violations in the %s tab",
      async (name, { setupEditor, page, runAxe }) => {
        await setupEditor({
          initialContent,
          uploadFile,
          props: viewProps,
          children: panel,
        });
        await page.getByRole("tab", { name, exact: true }).click();
        const tabPanel = page.getByRole("tabpanel", { name, exact: true });
        await expect.element(tabPanel).toBeVisible();
        expect((await runAxe(page.getByRole("tablist"))).violations).toEqual(
          [],
        );
        expect((await runAxe(tabPanel)).violations).toEqual([]);
      },
    );
  });

  describe("keyboard", () => {
    it.for([false, true])(
      "focuses the initial control with upload available: %s",
      async (canUpload, { setupEditor, page }) => {
        await setupEditor({
          initialContent,
          uploadFile: canUpload ? uploadFile : undefined,
          props: viewProps,
          children: panel,
        });
        await expect
          .element(
            canUpload
              ? page.getByRole("button", { name: "Upload file", exact: true })
              : page.getByPlaceholder("Enter URL"),
          )
          .toHaveFocus();
      },
    );

    // TODO: The newly mounted tab content steals focus from the selected tab.
    it.skip("navigates and wraps tabs with arrow keys", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      await setupEditor({
        initialContent,
        uploadFile,
        props: viewProps,
        children: panel,
      });
      await expect
        .element(page.getByRole("button", { name: "Upload file", exact: true }))
        .toHaveFocus();
      await pressKey("Shift+Tab");
      await expect
        .element(page.getByRole("tab", { name: "Upload", exact: true }))
        .toHaveFocus();
      for (const [key, name] of [
        ["ArrowRight", "Embed"],
        ["ArrowRight", "Upload"],
        ["ArrowLeft", "Embed"],
      ]) {
        await pressKey(key);
        await expect
          .element(page.getByRole("tab", { name, exact: true }))
          .toHaveFocus();
        await expect
          .element(page.getByRole("tab", { name, exact: true }))
          .toHaveAttribute("aria-selected", "true");
      }
    });

    // TODO: The TextInput border override suppresses Mantine's focus indicator.
    it.skip("visually indicates keyboard focus on the URL input", async ({
      setupEditor,
      page,
      pressKey,
    }) => {
      await setupEditor({ initialContent, props: viewProps, children: panel });
      const input = page.getByPlaceholder("Enter URL");
      await expect.element(input).toHaveFocus();
      await pressKey("Shift+Tab");
      await expect
        .element(page.getByRole("tab", { name: "Embed", exact: true }))
        .toHaveFocus();
      const unfocusedBorder = getComputedStyle(input.element()).borderColor;
      await pressKey("Tab");
      await expect.element(input).toHaveFocus();
      await expect
        .poll(() => getComputedStyle(input.element()).borderColor)
        .not.toBe(unfocusedBorder);
    });

    // TODO: The FileInput control has no visible keyboard focus outline.
    it.skip("shows visible keyboard focus on the upload control", async ({
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      await setupEditor({
        initialContent,
        uploadFile,
        props: viewProps,
        children: panel,
      });
      const upload = page.getByRole("button", {
        name: "Upload file",
        exact: true,
      });
      await expect.element(upload).toHaveFocus();
      await pressKey("Shift+Tab");
      await expect
        .element(page.getByRole("tab", { name: "Upload", exact: true }))
        .toHaveFocus();
      const compare = captureFocusOutline(upload);
      await pressKey("Tab");
      await expect.element(upload).toHaveFocus();
      await compare();
    });

    it("tabs through the embed controls and can leave the panel", async ({
      setupEditor,
      page,
      pressKey,
      captureFocusOutline,
    }) => {
      await setupEditor({
        initialContent,
        props: viewProps,
        children: panel,
        outside: ({ children }) => (
          <>
            {" "}
            {children}
            <button>Outside panel</button>
          </>
        ),
      });
      const input = page.getByPlaceholder("Enter URL");
      const submit = page.getByRole("button", {
        name: "Embed file",
        exact: true,
      });
      const tab = page.getByRole("tab", { name: "Embed", exact: true });
      await expect.element(input).toHaveFocus();
      const compareButton = captureFocusOutline(submit);
      const compareTab = captureFocusOutline(tab);
      await pressKey("Shift+Tab");
      await expect.element(tab).toHaveFocus();
      await compareTab();
      await pressKey("Tab");
      await expect.element(input).toHaveFocus();
      await pressKey("Tab");
      await expect.element(submit).toHaveFocus();
      await compareButton();
      await pressKey("Tab");
      expect(
        page.getByRole("tabpanel").element().contains(document.activeElement),
      ).toBe(false);
    });
  });
});
