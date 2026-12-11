import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { assert, describe, expect, type TestContext } from "vite-plus/test";
import { installBrowserNoMotion } from "../../../../../tests/src/commands/browser/installBrowserTestStyles.js";
import { useBrowserSuiteStyles } from "../../../../../tests/src/commands/browser/useBrowserSuiteStyles.js";
import type { BrowserContext } from "../../../../../tests/src/fixtures/editor.js";
import { BlockNoteViewRaw } from "../../editor/BlockNoteView.js";
import { PortalElementAnchor } from "../../editor/PortalElementOverride.js";
import type { PortalElementsMap } from "../../editor/portalElements.js";
import { FormattingToolbarController } from "./FormattingToolbarController.js";
import { FormattingToolbarInputContext } from "./FormattingToolbarInputContext.js";
import { MobileFormattingToolbarController } from "./MobileFormattingToolbarController.js";

// FormattingToolbarInputContext delegates viewport positioning to its provider.
// Supply a keyboard-open viewport without depending on a native soft keyboard.
useBrowserSuiteStyles(`:root {
  --bn-vv-top: 0px;
  --bn-vv-left: 0px;
  --bn-vv-width: 100vw;
  --bn-vv-height: 500px;
  --bn-vv-scale: 1;
}`);

const viewProps = {
  formattingToolbar: false,
  linkToolbar: false,
  sideMenu: false,
  slashMenu: false,
};
const openTouchKeyboard = { isTouchDevice: true, keyboardOpen: true };
function Toolbar() {
  return <input aria-label="Toolbar input" />;
}
function controller(portalElement?: HTMLElement, keyboardOpen = true) {
  return (
    <FormattingToolbarInputContext.Provider
      value={{ isTouchDevice: true, keyboardOpen }}
    >
      <PortalElementAnchor>
        <MobileFormattingToolbarController
          formattingToolbar={Toolbar}
          portalElement={portalElement}
        />
      </PortalElementAnchor>
    </FormattingToolbarInputContext.Provider>
  );
}
function appendElement(
  onTestFinished: TestContext["onTestFinished"],
  parent: HTMLElement | ShadowRoot = document.body,
) {
  const element = document.createElement("div");
  parent.append(element);
  onTestFinished(() => element.remove());
  return element;
}
async function mount(
  setupEditor: BrowserContext["setupEditor"],
  options: {
    parent?: HTMLElement | ShadowRoot;
    portalElement?: HTMLElement;
    portalElements?: PortalElementsMap;
    wrap?: (children: ReactNode) => ReactNode;
  } = {},
) {
  const result = await setupEditor({
    skin: "raw",
    props: {
      ...viewProps,
      theme: "dark",
      portalElements: options.portalElements,
    },
    children: controller(options.portalElement),
    outside: ({ children }) =>
      createPortal(
        options.wrap ? options.wrap(children) : children,
        options.parent ?? document.body,
      ),
  });
  result.editor.focus();
  return result;
}
async function toolbar(parent: HTMLElement | ShadowRoot = document.body) {
  await expect
    .poll(() => parent.querySelector('input[aria-label="Toolbar input"]'))
    .not.toBeNull();
  const input = parent.querySelector<HTMLInputElement>(
    'input[aria-label="Toolbar input"]',
  );
  assert(input);
  return input;
}
function defaultController(keyboardOpen = true) {
  return (
    <FormattingToolbarInputContext.Provider
      value={{ isTouchDevice: true, keyboardOpen }}
    >
      <MobileFormattingToolbarController />
    </FormattingToolbarInputContext.Provider>
  );
}

describe("MobileFormattingToolbarController", () => {
  describe("unit", () => {
    it("requires both editor focus and an open virtual keyboard", async ({
      setupEditor,
      page,
    }) => {
      const { editor, rerender } = await setupEditor({
        skin: "raw",
        props: viewProps,
        children: controller(undefined, false),
        outside: ({ children }) => (
          <>
            {children}
            <button>Outside editor</button>
          </>
        ),
      });
      editor.focus();
      await expect
        .element(
          page.getByRole("textbox", { name: "Toolbar input", exact: true }),
        )
        .not.toBeInTheDocument();
      rerender({ children: controller() });
      await expect
        .element(
          page.getByRole("textbox", { name: "Toolbar input", exact: true }),
        )
        .toBeVisible();
      rerender({ children: controller(undefined, false) });
      await expect
        .element(
          page.getByRole("textbox", { name: "Toolbar input", exact: true }),
        )
        .not.toBeInTheDocument();
      rerender({ children: controller() });
      await page
        .getByRole("button", { name: "Outside editor", exact: true })
        .click();
      await expect
        .element(
          page.getByRole("textbox", { name: "Toolbar input", exact: true }),
        )
        .not.toBeInTheDocument();
    });
    it("only shows for the focused editor when multiple editors share an open keyboard", async ({
      setupEditor,
      onTestFinished,
    }) => {
      const firstTarget = appendElement(onTestFinished);
      const secondTarget = appendElement(onTestFinished);
      const { editor: first } = await mount(setupEditor, {
        portalElement: firstTarget,
      });
      const firstInput = await toolbar(firstTarget);
      const { editor: second } = await mount(setupEditor, {
        portalElement: secondTarget,
      });
      const secondInput = await toolbar(secondTarget);
      await expect.poll(() => firstInput.isConnected).toBe(false);
      expect(second.isWithinEditor(secondInput)).toBe(true);

      first.focus();
      const restored = await toolbar(firstTarget);
      await expect.poll(() => secondInput.isConnected).toBe(false);
      expect(first.isWithinEditor(restored)).toBe(true);
    });
    it("preserves the editor direction after escaping its ancestors", async ({
      setupEditor,
    }) => {
      const { rerender } = await mount(setupEditor);
      const input = await toolbar();
      const strip = input.closest(".bn-mobile-formatting-toolbar");
      assert(strip);

      rerender({ dir: "rtl", children: controller() });
      await expect.poll(() => getComputedStyle(strip).direction).toBe("rtl");
      expect(getComputedStyle(document.body).direction).toBe("ltr");

      rerender({ dir: "ltr", children: controller() });
      await expect.poll(() => getComputedStyle(strip).direction).toBe("ltr");
      expect(await toolbar()).toBe(input);
    });
    it("follows the published visual viewport without remounting its focused control", async ({
      setupEditor,
    }) => {
      await mount(setupEditor);
      const input = await toolbar();
      const strip = input.closest<HTMLElement>(".bn-mobile-formatting-toolbar");
      assert(strip);
      input.focus();
      expect(strip.getBoundingClientRect().bottom).toBeCloseTo(500);

      // The keyboard hook/provider publishes these values when the visible
      // viewport moves or shrinks. The strip follows them through CSS alone.
      strip.style.setProperty("--bn-vv-top", "20px");
      strip.style.setProperty("--bn-vv-left", "10px");
      strip.style.setProperty("--bn-vv-height", "300px");
      await expect
        .poll(() => strip.getBoundingClientRect().bottom)
        .toBeCloseTo(320);
      expect(strip.getBoundingClientRect().left).toBeCloseTo(10);
      expect(await toolbar()).toBe(input);
      expect(document.activeElement).toBe(input);
    });
    it("escapes the editor container to body and unregisters the portal on unmount", async ({
      setupEditor,
    }) => {
      const { editor, rerender } = await mount(setupEditor);
      const input = await toolbar();
      const root = input.closest(".bn-root");
      expect(root?.parentNode).toBe(document.body);
      expect(editor.domElement?.parentElement?.contains(input)).toBe(false);
      expect(editor.isWithinEditor(input)).toBe(true);
      expect(root?.classList.contains("dark")).toBe(true);
      rerender({ children: null });
      await expect.poll(() => root?.isConnected).toBe(false);
      expect(editor.isWithinEditor(input)).toBe(false);
    });
    it("inherits the view portal default through a local anchor", async ({
      setupEditor,
      onTestFinished,
    }) => {
      const target = appendElement(onTestFinished);
      await mount(setupEditor, { portalElements: { default: target } });
      const input = await toolbar(target);
      expect(target.contains(input)).toBe(true);
      expect(
        input.closest(".bn-root")?.parentElement?.closest(".bn-root"),
      ).not.toBeNull();
    });
    it("a controller target overrides the view default in shadow DOM", async ({
      setupEditor,
      onTestFinished,
    }) => {
      const shadow = appendElement(onTestFinished).attachShadow({
        mode: "open",
      });
      onTestFinished(installBrowserNoMotion(shadow));
      const defaultTarget = appendElement(onTestFinished);
      const target = appendElement(onTestFinished);
      await mount(setupEditor, {
        parent: shadow,
        portalElements: { default: defaultTarget },
        portalElement: target,
      });
      const input = await toolbar(target);
      expect(input.closest(".bn-root")?.parentNode).toBe(target);
      expect(defaultTarget.contains(input)).toBe(false);
    });
    it("a nested editor resets the outer view's escape target", async ({
      setupEditor,
      onTestFinished,
    }) => {
      const target = appendElement(onTestFinished);
      const shadow = appendElement(onTestFinished).attachShadow({
        mode: "open",
      });
      onTestFinished(installBrowserNoMotion(shadow));
      const { editor: outer } = await setupEditor({ mountType: false });
      await mount(setupEditor, {
        parent: shadow,
        wrap: (children) => (
          <BlockNoteViewRaw
            editor={outer}
            {...viewProps}
            portalElements={{ default: target }}
          >
            {children}
          </BlockNoteViewRaw>
        ),
      });
      const input = await toolbar(shadow);
      expect(input.closest(".bn-root")?.parentNode).toBe(shadow);
      expect(target.contains(input)).toBe(false);
    });
    it("replacing the target moves and cleans up the registered root", async ({
      setupEditor,
      onTestFinished,
    }) => {
      const first = appendElement(onTestFinished);
      const second = appendElement(onTestFinished);
      const { editor, rerender } = await mount(setupEditor, {
        portalElement: first,
      });
      const input = await toolbar(first);
      input.focus();
      rerender({ children: controller(second) });
      await expect.poll(() => first.childElementCount).toBe(0);
      editor.focus();
      const moved = await toolbar(second);
      expect(editor.isWithinEditor(moved)).toBe(true);
      moved.focus();
      expect(editor.isFocused({ includeEditorUI: true })).toBe(true);
    });
  });
  describe("integration", () => {
    it.for(["open", "closed"] as const)(
      "keeps toolbar focus in the nearest %s shadow root",
      async (mode, { setupEditor, onTestFinished, pressKey }) => {
        const outer = appendElement(onTestFinished).attachShadow({
          mode: "open",
        });
        onTestFinished(installBrowserNoMotion(outer));
        const shadow = appendElement(onTestFinished, outer).attachShadow({
          mode,
        });
        onTestFinished(installBrowserNoMotion(shadow));
        const outside = document.createElement("input");
        const style = document.createElement("style");
        style.textContent =
          'input[aria-label="Toolbar input"] {color:rgb(12,34,56)}';
        shadow.append(style, outside);
        const { editor } = await mount(setupEditor, { parent: shadow });
        const input = await toolbar(shadow);
        expect(input.closest(".bn-root")?.parentNode).toBe(shadow);
        expect(
          document.querySelector('input[aria-label="Toolbar input"]'),
        ).toBeNull();
        expect(getComputedStyle(input).color).toBe("rgb(12, 34, 56)");
        input.focus();
        expect(shadow.activeElement).toBe(input);
        // The input must survive the editor's deferred blur handling.
        await pressKey("x");
        expect(input.value).toBe("x");
        await expect
          .poll(() => editor.isFocused({ includeEditorUI: true }))
          .toBe(true);
        expect(editor.isFocused()).toBe(false);
        expect(input.isConnected).toBe(true);
        outside.focus();
        await expect.poll(() => input.isConnected).toBe(false);
        expect(editor.isFocused({ includeEditorUI: true })).toBe(false);
      },
    );
    it("changing theme preserves the portal and its focused input", async ({
      setupEditor,
      onTestFinished,
    }) => {
      const { editor, rerender } = await mount(setupEditor);
      const input = await toolbar();
      const root = input.closest(".bn-root");
      assert(root);
      assert(root.parentNode);
      input.focus();
      const changes: MutationRecord[] = [];
      const observer = new MutationObserver((records) =>
        changes.push(...records),
      );
      onTestFinished(() => observer.disconnect());
      observer.observe(root.parentNode, { childList: true });
      rerender({ theme: "light" });
      await expect.poll(() => root.classList.contains("light")).toBe(true);
      expect(await toolbar()).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(editor.isWithinEditor(input)).toBe(true);
      expect(
        changes.flatMap((change) => Array.from(change.removedNodes)),
      ).not.toContain(root);
    });
    it("keeps an ordinary editor on the desktop path beside an open touch keyboard", async ({
      setupEditor,
      selectText,
      onTestFinished,
    }) => {
      const mobileTarget = appendElement(onTestFinished);
      const desktopTarget = appendElement(onTestFinished);
      const { editor: desktop } = await setupEditor({
        skin: "raw",
        initialContent: [{ type: "paragraph", content: "Selected text" }],
        props: viewProps,
        children: (
          <FormattingToolbarController
            formattingToolbar={Toolbar}
            portalElement={desktopTarget}
            floatingUIOptions={{
              useTransitionStatusProps: { duration: 0 },
              useTransitionStylesProps: { duration: 0 },
            }}
          />
        ),
      });
      const { editor } = await setupEditor({
        skin: "raw",
        props: viewProps,
        children: (
          <FormattingToolbarInputContext.Provider value={openTouchKeyboard}>
            <FormattingToolbarController
              formattingToolbar={Toolbar}
              portalElement={mobileTarget}
            />
          </FormattingToolbarInputContext.Provider>
        ),
      });
      desktop.focus();
      selectText(desktop, "Selected text");
      const desktopInput = await toolbar(desktopTarget);
      expect(desktopInput.closest(".bn-mobile-formatting-toolbar")).toBeNull();
      expect(
        mobileTarget.querySelector('input[aria-label="Toolbar input"]'),
      ).toBeNull();
      editor.focus();
      const mobileInput = await toolbar(mobileTarget);
      expect(
        mobileInput.closest(".bn-mobile-formatting-toolbar"),
      ).not.toBeNull();
      expect(editor.isWithinEditor(mobileInput)).toBe(true);
      await expect.poll(() => desktopInput.isConnected).toBe(false);
    });
    it("keeps the escaped link form mounted while it owns focus, then returns focus to the editor", async ({
      setupEditor,
      selectText,
      page,
      pressKey,
      onTestFinished,
    }) => {
      const target = appendElement(onTestFinished);
      const { editor } = await setupEditor({
        initialContent: [
          { id: "text", type: "paragraph", content: "Before selected after" },
        ],
        props: viewProps,
        children: (
          <FormattingToolbarInputContext.Provider value={openTouchKeyboard}>
            <MobileFormattingToolbarController portalElement={target} />
          </FormattingToolbarInputContext.Provider>
        ),
      });
      editor.focus();
      selectText(editor, "selected");
      const bar = page.getByRole("toolbar");
      await expect.element(bar).toBeVisible();
      const toolbarElement = bar.element();
      await bar
        .getByRole("button", {
          name: editor.dictionary.formatting_toolbar.link.tooltip,
          exact: true,
        })
        .click();
      const input = page.getByPlaceholder(
        editor.dictionary.link_toolbar.form.url_placeholder,
      );
      await expect.element(input).toHaveFocus();
      // The form must escape the horizontally scrolling toolbar, while still
      // belonging to this editor and its explicit portal target.
      expect(target.contains(input.element())).toBe(true);
      expect(
        input.element().closest(".bn-mobile-formatting-toolbar"),
      ).toBeNull();
      expect(editor.isWithinEditor(input.element())).toBe(true);
      expect(editor.isFocused({ includeEditorUI: true })).toBe(true);
      expect(editor.isFocused()).toBe(false);
      expect(editor.getSelectedText()).toBe("selected");

      await input.fill("https://example.com");
      await expect.element(input).toHaveFocus();
      expect(bar.element()).toBe(toolbarElement);
      await expect.element(bar).toBeVisible();

      await pressKey("Enter");
      await expect.element(input).not.toBeInTheDocument();
      await expect.element(page.getByRole("textbox")).toHaveFocus();
      expect(bar.element()).toBe(toolbarElement);
      await expect.element(bar).toBeVisible();
    });
  });
  describe("axe", () => {
    it("checks the default mobile toolbar", async ({
      setupEditor,
      selectText,
      page,
      runAxe,
    }) => {
      const { editor } = await setupEditor({
        initialContent: [{ type: "paragraph", content: "Selected text" }],
        props: viewProps,
        children: defaultController(),
      });
      editor.focus();
      selectText(editor, "Selected text");
      const bar = page.getByRole("toolbar");
      await expect.element(bar).toBeVisible();
      expect((await runAxe(bar)).violations).toEqual([]);
    });
  });
});
