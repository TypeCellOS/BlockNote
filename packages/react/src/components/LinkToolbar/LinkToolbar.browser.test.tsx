import type { PartialBlock } from "@blocknote/core";
import { LinkToolbarExtension } from "@blocknote/core/extensions";
import type { ReactNode } from "react";
import { assert, describe, expect } from "vite-plus/test";

import type { BrowserContext } from "../../../../../tests/src/fixtures/editor.js";
import { LinkToolbar } from "./LinkToolbar.js";

const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
};
const initialContent = [
  {
    id: "text",
    type: "paragraph",
    content: [
      { type: "text", text: "Before ", styles: {} },
      { type: "link", href: "https://example.com", content: "Linked text" },
      { type: "text", text: " after", styles: {} },
    ],
  },
] satisfies PartialBlock[];

async function setup(
  {
    setupEditor,
    selectText,
  }: Pick<BrowserContext, "setupEditor" | "selectText">,
  children?: ReactNode,
) {
  const result = await setupEditor({
    initialContent,
    props: viewProps,
    outside: ({ children }) => (
      <>
        {children}
        <button>After editor</button>
      </>
    ),
  });
  selectText(result.editor, "Linked").collapseToEnd();
  const link = result.editor
    .getExtension(LinkToolbarExtension)
    ?.getLinkAtSelection();
  assert(link);
  result.rerender({
    children: (
      <LinkToolbar
        url={link.mark.attrs.href}
        text={link.text}
        range={link.range}
      >
        {children}
      </LinkToolbar>
    ),
  });
  return result;
}

describe("LinkToolbar", () => {
  describe("unit", () => {
    it("replaces default controls with custom children", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      await setup(
        { setupEditor, selectText },
        <button>Custom link action</button>,
      );
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar.getByRole("button")).toHaveLength(1);
      await expect
        .element(
          toolbar.getByRole("button", {
            name: "Custom link action",
            exact: true,
          }),
        )
        .toBeVisible();
      await expect
        .element(
          toolbar.getByRole("button", { name: "Edit link", exact: true }),
        )
        .not.toBeInTheDocument();
    });
  });

  describe("aria", () => {
    it("exposes the default actions in order", async ({
      setupEditor,
      selectText,
      page,
    }) => {
      await setup({ setupEditor, selectText });
      await expect.element(page.getByRole("toolbar"))
        .toMatchAriaInlineSnapshot(`
        - toolbar:
          - button "Edit link"
          - button "Open in new tab":
            - img
          - button "Remove link":
            - img
      `);
    });
  });

  describe("axe", () => {
    it("has no automated violations with the default actions", async ({
      setupEditor,
      selectText,
      page,
      runAxe,
    }) => {
      await setup({ setupEditor, selectText });
      const toolbar = page.getByRole("toolbar");
      await expect.element(toolbar).toBeVisible();
      expect((await runAxe(toolbar)).violations).toEqual([]);
    });
  });

  describe("keyboard", () => {
    it.for(["forward", "backward"] as const)(
      "traverses the actions %s and can leave without changing the document or selection",
      async (
        direction,
        { setupEditor, selectText, page, pressKey, readAriaSnapshot },
      ) => {
        const { editor } = await setup({ setupEditor, selectText });
        const toolbar = page.getByRole("toolbar");
        await expect.element(toolbar).toBeVisible();
        editor.focus();
        selectText(editor, "Linked text");
        const before = editor.document;
        const names = ["Edit link", "Open in new tab", "Remove link"];
        const key = direction === "forward" ? "Tab" : "Shift+Tab";
        if (direction === "backward") {
          names.reverse();
          page
            .getByRole("button", { name: "After editor", exact: true })
            .element()
            .focus();
        }
        const sequence: string[] = [];
        for (const name of names) {
          await pressKey(key);
          const button = toolbar.getByRole("button", { name, exact: true });
          await expect.element(button).toHaveFocus();
          sequence.push(readAriaSnapshot(button));
          expect(editor.getSelectedText()).toBe("Linked text");
        }
        const expected = [
          '- button "Edit link"',
          '- button "Open in new tab":\n  - img',
          '- button "Remove link":\n  - img',
        ];
        expect(sequence).toEqual(
          direction === "forward" ? expected : expected.reverse(),
        );
        await pressKey(key);
        expect(toolbar.element().contains(document.activeElement)).toBe(false);
        expect(editor.document).toEqual(before);
      },
    );
  });
});
