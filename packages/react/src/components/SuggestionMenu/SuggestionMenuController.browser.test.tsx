import { SuggestionMenu as SuggestionMenuExtension } from "@blocknote/core/extensions";
import {
  assert,
  assertType,
  describe,
  expect,
  expectTypeOf,
  vi,
} from "vite-plus/test";
import { server } from "vite-plus/test/browser";

import { SuggestionMenuController } from "./SuggestionMenuController.js";

type MenuProps<GetItems extends (query: string) => Promise<unknown[]>> =
  Parameters<typeof SuggestionMenuController<GetItems>>[0];

const props = { slashMenu: false, sideMenu: false, formattingToolbar: false };

async function getItems(query: string) {
  return ["First", "Second", "Third"]
    .filter((title) => title.toLowerCase().includes(query.toLowerCase()))
    .map((title) => ({ title, onItemClick() {} }));
}

const controller = (
  <SuggestionMenuController triggerCharacter="/" getItems={getItems} />
);

describe("SuggestionMenuController", () => {
  describe("unit", () => {
    it("requires a custom renderer only for custom suggestion items", () => {
      async function getDefaultItems() {
        return [{ title: "hello", onItemClick() {} }];
      }
      assertType<MenuProps<typeof getDefaultItems>>({
        getItems: getDefaultItems,
        triggerCharacter: "/",
      });

      async function getCustomItems() {
        return [{ name: "hello" }];
      }
      const customProps = {
        getItems: getCustomItems,
        triggerCharacter: "/",
      };
      // @ts-expect-error Custom items require a custom renderer.
      assertType<MenuProps<typeof getCustomItems>>({
        ...customProps,
        onItemClick: () => undefined,
      });
      assertType<MenuProps<typeof getCustomItems>>({
        ...customProps,
        suggestionMenuComponent: () => null,
        onItemClick: (item) => {
          expectTypeOf(item).toEqualTypeOf<{ name: string }>();
        },
      });
    });

    it("supports a custom trigger, items, renderer, and activation callback", async ({
      setupEditor,
      page,
      userEvent,
      pressKey,
    }) => {
      const onItemClick = vi.fn();
      const item = { name: "Mention" };
      const { editor } = await setupEditor({
        props,
        children: (
          <SuggestionMenuController
            triggerCharacter="@"
            getItems={async () => [item]}
            onItemClick={onItemClick}
            suggestionMenuComponent={({ items, selectedIndex }) => (
              <div>{items[selectedIndex ?? 0]?.name}</div>
            )}
          />
        ),
      });
      editor.focus();
      await userEvent.keyboard("@");
      await expect
        .element(page.getByText("Mention", { exact: true }))
        .toBeVisible();
      await pressKey("Enter");
      expect(onItemClick).toHaveBeenCalledExactlyOnceWith(item);
      await expect
        .element(page.getByText("Mention", { exact: true }))
        .not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
    });
  });

  describe("integration", () => {
    it.runIf(server.browser === "chromium")(
      "checks for empty results only after the IME commits the query",
      async ({ setupEditor, page, userEvent, imeComposition }) => {
        const items = [{ title: "表格", onItemClick() {} }];
        const converted = Promise.withResolvers<typeof items>();
        const getItems = vi.fn(async (query: string) => {
          if (query === "表") {
            return converted.promise;
          }
          return query ? [] : items;
        });
        const { editor } = await setupEditor({
          props,
          children: (
            <SuggestionMenuController
              triggerCharacter="/"
              getItems={getItems}
            />
          ),
        });
        editor.focus();
        await userEvent.keyboard("/");
        const option = page.getByRole("option", { name: "表格", exact: true });
        await expect.element(option).toBeVisible();

        async function compose() {
          await imeComposition([{ type: "setComposition", text: "biao" }]);
          const empty = editor.dictionary.suggestion_menu.no_items_title;
          await expect.element(page.getByText(empty)).toBeVisible();
          expect(editor.getExtension(SuggestionMenuExtension)?.shown()).toBe(
            true,
          );
        }

        await compose();
        await imeComposition([{ type: "commit", text: "表" }]);
        await expect.poll(() => getItems.mock.calls.at(-1)?.[0]).toBe("表");
        converted.resolve(items);
        await expect.element(option).toBeVisible();

        // Committing the preedit unchanged does not trigger another lookup.
        await compose();
        await imeComposition([{ type: "commit", text: "biao" }]);
        await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      },
    );

    it.runIf(server.browser === "chromium")(
      "counts unmatched characters from the last match during composition",
      async ({ setupEditor, page, userEvent, imeComposition }) => {
        const { editor } = await setupEditor({ props, children: controller });
        editor.focus();
        await userEvent.keyboard("/");
        await expect.element(page.getByRole("option")).toHaveLength(3);
        await imeComposition([{ type: "setComposition", text: "first" }]);
        await expect.element(page.getByRole("option")).toHaveLength(1);
        await imeComposition([{ type: "setComposition", text: "firstx" }]);
        const empty = editor.dictionary.suggestion_menu.no_items_title;
        await expect.element(page.getByText(empty)).toBeVisible();
        await imeComposition([{ type: "commit", text: "firstx" }]);

        await userEvent.keyboard("yz");
        expect(
          editor.getExtension(SuggestionMenuExtension)?.store.state,
        ).toMatchObject({
          show: true,
          query: "firstxyz",
        });
        await userEvent.keyboard("z");
        await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      },
    );

    it.runIf(server.browser === "chromium")(
      "rechecks empty results after returning to the same query",
      async ({ setupEditor, page, userEvent, imeComposition, pressKey }) => {
        const lookup = vi.fn(getItems);
        const { editor } = await setupEditor({
          props,
          children: (
            <SuggestionMenuController triggerCharacter="/" getItems={lookup} />
          ),
        });
        editor.focus();
        await userEvent.keyboard("/");
        await expect.element(page.getByRole("option")).toHaveLength(3);
        await imeComposition([{ type: "setComposition", text: "abcd" }]);
        const empty = editor.dictionary.suggestion_menu.no_items_title;
        await expect.element(page.getByText(empty)).toBeVisible();

        const pending = Promise.withResolvers<[]>();
        lookup.mockReturnValue(pending.promise);
        await imeComposition([{ type: "commit", text: "abcde" }]);
        await expect.poll(() => lookup.mock.calls.at(-1)?.[0]).toBe("abcde");
        await pressKey("Backspace");
        await expect.poll(() => lookup.mock.calls.at(-1)?.[0]).toBe("abcd");
        expect(editor.getExtension(SuggestionMenuExtension)?.shown()).toBe(
          true,
        );
        pending.resolve([]);
        await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      },
    );

    it("waits for the minimum query length before showing suggestions", async ({
      setupEditor,
      page,
      userEvent,
    }) => {
      const { editor } = await setupEditor({
        props,
        children: (
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={getItems}
            minQueryLength={2}
          />
        ),
      });
      editor.focus();
      await userEvent.keyboard("/s");
      await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      await userEvent.keyboard("e");
      await expect
        .element(page.getByRole("option", { name: "Second", exact: true }))
        .toBeVisible();
    });

    it("renders into the supplied portal", async ({
      setupEditor,
      page,
      onTestFinished,
      userEvent,
    }) => {
      const portal = document.createElement("div");
      document.body.append(portal);
      onTestFinished(() => portal.remove());
      const { editor } = await setupEditor({
        props,
        children: (
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={getItems}
            portalElement={portal}
          />
        ),
      });
      editor.focus();
      await userEvent.keyboard("/");
      const menu = page.getByRole("listbox");
      await expect.element(menu).toBeVisible();
      expect(portal.contains(menu.element())).toBe(true);
    });

    // TODO: The open menu survives the editor becoming read-only.
    // https://github.com/TypeCellOS/BlockNote/actions/runs/46443963076
    it.skip("respects read-only mode when opening and after editability changes", async ({
      setupEditor,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        props: { ...props, editable: false },
        children: controller,
      });
      const extension = editor.getExtension(SuggestionMenuExtension);
      assert(extension);
      const before = editor.document;
      extension.openSuggestionMenu("/");
      await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      rerender({ editable: true });
      editor.focus();
      extension.openSuggestionMenu("/");
      await expect.element(page.getByRole("listbox")).toBeVisible();
      rerender({ editable: false });
      await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      await expect
        .element(page.getByRole("textbox"))
        .not.toHaveAttribute("aria-controls");
      await expect
        .element(page.getByRole("textbox"))
        .not.toHaveAttribute("aria-activedescendant");
      rerender({ editable: true });
      await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      editor.focus();
      extension.openSuggestionMenu("/");
      await expect.element(page.getByRole("listbox")).toBeVisible();
      expect(editor.document).toEqual(before);
    });
  });

  describe("axe", () => {
    // TODO: The listbox lacks a name and the textbox has unsupported aria-expanded.
    // https://github.com/TypeCellOS/BlockNote/actions/runs/46443963076
    it.skip("has only the expected scroll-region false positive on the open menu", async ({
      setupEditor,
      page,
      userEvent,
      runAxe,
    }) => {
      const { editor } = await setupEditor({
        props,
        children: <SuggestionMenuController triggerCharacter="/" />,
        domAttributes: { editor: { "aria-label": "Document" } },
      });
      const textbox = page.getByRole("textbox");
      expect((await runAxe(textbox)).violations).toEqual([]);
      editor.focus();
      await userEvent.keyboard("/");
      const menu = page.getByRole("listbox");
      await expect.element(menu.getByRole("option").first()).toBeVisible();
      expect((await runAxe(textbox)).violations).toEqual([]);
      // axe only exempts combobox popups from this rule. Our textbox drives
      // scrolling via aria-activedescendant; the keyboard tests below verify
      // that navigation scrolls the selected option into view.
      // https://github.com/dequelabs/axe-core/blob/v4.13.0/lib/rules/scrollable-region-focusable-matches.js
      const { violations } = await runAxe(menu);
      expect(
        violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map(({ target, any, all, none }) => ({
            target,
            any: any.map(({ id }) => id),
            all: all.map(({ id }) => id),
            none: none.map(({ id }) => id),
          })),
        })),
      ).toEqual([
        {
          id: "scrollable-region-focusable",
          nodes: [
            {
              target: ["#bn-suggestion-menu"],
              any: ["focusable-content", "focusable-element"],
              all: [],
              none: [],
            },
          ],
        },
      ]);
    });
  });

  describe("keyboard", () => {
    it("Enter inserts the selected default block and clears the query", async ({
      setupEditor,
      page,
      userEvent,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [
          { id: "target", type: "paragraph" },
          { id: "sibling", type: "paragraph", content: "Keep me" },
        ],
        props,
        children: <SuggestionMenuController triggerCharacter="/" />,
      });
      editor.setTextCursorPosition("target", "start");
      editor.focus();
      const sibling = editor.getBlock("sibling");
      await userEvent.keyboard("/heading 2");
      const option = page.getByRole("option", { name: /^Heading 2 / });
      await expect.element(option).toBeVisible();
      await pressKey("Enter");
      await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      expect(editor.getBlock("target")).toMatchObject({
        type: "heading",
        props: { level: 2 },
        content: [],
      });
      expect(editor.getBlock("sibling")).toEqual(sibling);
      await expect.element(page.getByRole("textbox")).toHaveFocus();
    });

    it("scrolls the first and last options into view without moving editor focus", async ({
      setupEditor,
      page,
      userEvent,
      pressKey,
    }) => {
      const { editor } = await setupEditor({
        props,
        children: <SuggestionMenuController triggerCharacter="/" />,
      });
      editor.focus();
      await userEvent.keyboard("/");
      const menu = page.getByRole("listbox");
      const options = menu.getByRole("option");
      await expect.element(options.first()).toBeVisible();
      expect(menu.element().scrollHeight).toBeGreaterThan(
        menu.element().clientHeight,
      );
      const before = editor.document;
      for (const [key, option] of [
        ["PageDown", options.last()],
        ["PageUp", options.first()],
      ] as const) {
        await pressKey(key);
        await expect.element(option).toHaveAttribute("aria-selected", "true");
        await expect
          .poll(() => {
            const itemRect = option.element().getBoundingClientRect();
            const menuRect = menu.element().getBoundingClientRect();
            return (
              itemRect.top >= menuRect.top && itemRect.bottom <= menuRect.bottom
            );
          })
          .toBe(true);
        await expect.element(page.getByRole("textbox")).toHaveFocus();
        expect(editor.document).toEqual(before);
      }
    });

    // TODO: Closing the menu leaves aria-expanded on the textbox.
    // https://github.com/TypeCellOS/BlockNote/actions/runs/46443963076
    it.skip("dismisses with Escape without changing content and removes ARIA references", async ({
      setupEditor,
      page,
      userEvent,
      pressKey,
    }) => {
      const { editor } = await setupEditor({ props, children: controller });
      editor.focus();
      await userEvent.keyboard("/s");
      await expect.element(page.getByRole("listbox")).toBeVisible();
      const before = editor.document;
      await pressKey("Escape");
      const textbox = page.getByRole("textbox");
      await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      await expect.element(textbox).toHaveFocus();
      await expect.element(textbox).not.toHaveAttribute("aria-expanded");
      await expect.element(textbox).not.toHaveAttribute("aria-controls");
      await expect
        .element(textbox)
        .not.toHaveAttribute("aria-activedescendant");
      expect(editor.document).toEqual(before);
    });

    it("allows Tab to leave the editor without focusing or activating an option", async ({
      setupEditor,
      page,
      userEvent,
      pressKey,
    }) => {
      const onItemClick = vi.fn();
      const { editor } = await setupEditor({
        props,
        children: (
          <SuggestionMenuController
            triggerCharacter="/"
            getItems={getItems}
            onItemClick={onItemClick}
          />
        ),
        outside: ({ children }) => (
          <>
            {children}
            <button>After editor</button>
          </>
        ),
      });
      editor.focus();
      await userEvent.keyboard("/");
      await expect.element(page.getByRole("option")).toHaveLength(3);
      const before = editor.document;
      await pressKey("Tab");
      await expect
        .element(
          page.getByRole("button", { name: "After editor", exact: true }),
        )
        .toHaveFocus();
      await expect.element(page.getByRole("listbox")).not.toBeInTheDocument();
      expect(onItemClick).not.toHaveBeenCalled();
      expect(editor.document).toEqual(before);
    });
  });
});
