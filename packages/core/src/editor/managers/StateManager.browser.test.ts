import { Plugin, TextSelection } from "prosemirror-state";
import { describe, expect, vi } from "vite-plus/test";
import { BlockNoteSchema } from "../../blocks/BlockNoteSchema.js";
import { SourceInlineContentWithPreviewExtension } from "../../extensions/SourceInlineContentWithPreview/SourceInlineContentWithPreview.js";
import { createInlineContentSpec } from "../../schema/inlineContent/createSpec.js";
import { createExtension } from "../BlockNoteExtension.js";

describe("StateManager editability", () => {
  const restriction = createExtension(() => ({
    key: "testRestriction",
    prosemirrorPlugins: [new Plugin({ props: { editable: () => false } })],
  }));

  it("uses document semantics while an editing lock is held", async ({
    setupEditor,
    page,
    onTestFinished,
  }) => {
    const { editor } = await setupEditor({ mountType: "dom" });
    const textbox = page.getByRole("textbox");
    const readOnlyDocument = page.getByRole("document");
    await expect.element(textbox).toHaveAttribute("aria-autocomplete", "list");
    await expect.element(textbox).toHaveAttribute("aria-haspopup", "listbox");

    const release = editor.acquireEditingLock();
    onTestFinished(release);

    await expect
      .element(readOnlyDocument)
      .toHaveAttribute("contenteditable", "false");
    await expect
      .element(readOnlyDocument)
      .not.toHaveAttribute("aria-autocomplete");
    await expect.element(readOnlyDocument).not.toHaveAttribute("aria-haspopup");

    release();

    await expect.element(textbox).toHaveAttribute("contenteditable", "true");
    await expect.element(textbox).toHaveAttribute("aria-autocomplete", "list");
    await expect.element(textbox).toHaveAttribute("aria-haspopup", "listbox");
  });

  it("uses document semantics when a plugin restricts editing", async ({
    setupEditor,
    page,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      extensions: [restriction()],
    });

    await expect.element(page.getByRole("document")).toBeVisible();

    editor.unregisterExtension(restriction);

    await expect.element(page.getByRole("textbox")).toBeVisible();
  });

  it("preserves an explicit editor role across editability changes", async ({
    setupEditor,
    page,
  }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      domAttributes: { editor: { role: "region", "aria-label": "Notes" } },
    });
    const region = page.getByRole("region", { name: "Notes" });
    await expect.element(region).toHaveAttribute("contenteditable", "true");

    editor.isEditable = false;

    await expect.element(region).toHaveAttribute("contenteditable", "false");
  });

  it.for(["application", "plugin"] as const)(
    "reconciles inline popup state after remounting with the %s restriction",
    async (source, { setupEditor }) => {
      const preview = createInlineContentSpec(
        { type: "preview", propSchema: {}, content: "plain" },
        {
          meta: { hasPreview: true },
          render() {
            const dom = document.createElement("span");
            return { dom, contentDOM: dom };
          },
        },
      );
      const schema = BlockNoteSchema.create().extend({
        inlineContentSpecs: { preview },
      });
      const { editor: previewEditor } = await setupEditor({
        mountType: false,
        schema,
        extensions: source === "plugin" ? [restriction()] : [],
        initialContent: [
          { type: "paragraph", content: [{ type: "preview", content: "x" }] },
        ],
      });
      const host = document.createElement("div");
      try {
        previewEditor.mount(host);
        let previewPos = -1;
        previewEditor.transact((tr) =>
          tr.doc.descendants((node, pos) => {
            if (node.type.name === "preview") {
              previewPos = pos;
            }
          }),
        );
        expect(previewPos).toBeGreaterThan(0);
        previewEditor.transact((tr) =>
          tr.setSelection(TextSelection.create(tr.doc, previewPos + 1)),
        );
        const popup = previewEditor.getExtension(
          SourceInlineContentWithPreviewExtension,
        )!;
        expect(popup.store.state.selected).toBe(
          source === "plugin" ? undefined : previewPos,
        );
        previewEditor.unmount();
        if (source === "application") {
          previewEditor.isEditable = false;
        }
        previewEditor.mount(host);
        expect(previewEditor.isEditable).toBe(false);
        expect(previewEditor.transact((tr) => tr.selection.from)).toBe(
          previewPos + 1,
        );
        expect(popup.store.state.selected).toBeUndefined();
      } finally {
        previewEditor.unmount();
      }
    },
  );

  it.for(["mount", "register", "replace", "unregister"] as const)(
    "allows editability subscribers to register plugins during %s without duplicate views",
    async (operation, { setupEditor }) => {
      const createView = vi.fn();
      const destroyView = vi.fn();
      const updateView = vi.fn();
      const observer = createExtension(() => ({
        key: "testObserver",
        prosemirrorPlugins: [
          new Plugin({
            view() {
              createView();
              return { update: updateView, destroy: destroyView };
            },
          }),
        ],
      }));
      const { editor } = await setupEditor({
        mountType: false,
        extensions:
          operation === "mount" || operation === "unregister"
            ? [restriction()]
            : [],
      });
      if (operation !== "mount") {
        editor.mount(document.createElement("div"));
      }
      const observed: boolean[] = [];
      const unsubscribe = editor.onEditableChange((editable) => {
        observed.push(editable);
        editor.registerExtension(observer());
      });
      if (operation === "mount") {
        editor.mount(document.createElement("div"));
      } else if (operation === "register") {
        editor.registerExtension(restriction());
      } else if (operation === "replace") {
        editor.replaceExtension(undefined, restriction());
      } else {
        editor.unregisterExtension(restriction);
      }
      expect(observed).toEqual([operation === "unregister"]);
      expect(createView).toHaveBeenCalledTimes(1);
      editor.transact((tr) => tr.setMeta("testUpdate", true));
      expect(updateView).toHaveBeenCalledTimes(1);
      unsubscribe();
      editor.unmount();
      expect(destroyView).toHaveBeenCalledTimes(1);
    },
  );

  it("notifies transaction subscribers without reporting document changes", async ({
    setupEditor,
  }) => {
    const changes = vi.fn();
    const editableStates: boolean[] = [];
    let recordEditableState = () => {};
    const { editor } = await setupEditor({
      mountType: "dom",
      _tiptapOptions: {
        onTransaction: () => recordEditableState(),
      },
    });
    recordEditableState = () => {
      editableStates.push(editor.isEditable);
    };
    editor.onChange(changes);

    const release = editor.acquireEditingLock();
    expect(editableStates.length).toBeGreaterThan(0);
    expect(editableStates.every((editable) => !editable)).toBe(true);
    editableStates.length = 0;
    const releaseOther = editor.acquireEditingLock();
    releaseOther();
    expect(editableStates).toEqual([]);
    release();

    expect(editableStates.length).toBeGreaterThan(0);
    expect(editableStates.every((editable) => editable)).toBe(true);
    expect(changes).not.toHaveBeenCalled();
  });

  it("uses editable metadata for both inputs and skips changes that keep editing locked", async ({
    setupEditor,
  }) => {
    const metadata: unknown[] = [];
    const changes = vi.fn();
    const { editor } = await setupEditor({
      mountType: "dom",
      _tiptapOptions: {
        onTransaction: ({ transaction }) => {
          metadata.push(transaction.getMeta("editable"));
        },
      },
    });
    metadata.length = 0;
    editor.onChange(changes);

    editor.isEditable = false;
    expect(metadata.filter((value) => value !== undefined)).toEqual([true]);
    metadata.length = 0;
    const releasePreview = editor.acquireEditingLock();
    editor.isEditable = true;
    const releaseUpload = editor.acquireEditingLock();
    releasePreview();
    expect(metadata).toEqual([]);
    expect(editor.isEditable).toBe(false);

    releaseUpload();
    expect(metadata.filter((value) => value !== undefined)).toEqual([true]);
    expect(editor.isEditable).toBe(true);
    expect(changes).not.toHaveBeenCalled();
  });

  it("applies initial editability and preserves it across remounts", async ({
    setupEditor,
  }) => {
    const { editor } = await setupEditor({
      mountType: false,
      _tiptapOptions: { editable: false },
    });
    editor.mount(document.createElement("div"));
    expect(editor.isEditable).toBe(false);
    expect(editor.domElement?.contentEditable).toBe("false");

    editor.isEditable = true;
    expect(editor.isEditable).toBe(true);
    editor.isEditable = false;
    editor.unmount();
    editor.mount(document.createElement("div"));
    expect(editor.domElement?.contentEditable).toBe("false");
  });

  it("honours editability set before mount", async ({ setupEditor }) => {
    const { editor } = await setupEditor({ mountType: false });
    editor.isEditable = false;
    expect(editor.isEditable).toBe(false);
    editor.mount(document.createElement("div"));
    expect(editor.isEditable).toBe(false);
    expect(editor.domElement?.contentEditable).toBe("false");
  });

  it("groups application editability changes into the pending transaction", async ({
    setupEditor,
  }) => {
    const transactions = vi.fn();
    const changes = vi.fn();
    const { editor } = await setupEditor({
      mountType: "dom",
      _tiptapOptions: { onTransaction: transactions },
    });
    transactions.mockClear();
    editor.onChange(changes);

    editor.transact(() => {
      editor.isEditable = false;
    });
    expect(editor.isEditable).toBe(false);
    expect(transactions).toHaveBeenCalled();
    expect(changes).not.toHaveBeenCalled();

    transactions.mockClear();
    editor.transact(() => {
      editor.insertInlineContent("hello");
      editor.isEditable = true;
    });
    expect(editor.isEditable).toBe(true);
    expect(editor.domElement?.textContent).toContain("hello");
    expect(transactions).toHaveBeenCalled();
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it("publishes changes to a plugin's editability restriction", async ({
    setupEditor,
  }) => {
    let pluginAllowsEditing = true;
    const restriction = createExtension(() => ({
      key: "testEditability",
      prosemirrorPlugins: [
        new Plugin({ props: { editable: () => pluginAllowsEditing } }),
      ],
    }));
    const { editor } = await setupEditor({
      mountType: false,
      extensions: [restriction()],
    });
    expect(editor.isEditable).toBe(true);
    editor.mount(document.createElement("div"));

    const observed: boolean[] = [];
    const unsubscribe = editor.onEditableChange((editable) => {
      expect(editable).toBe(editor.isEditable);
      observed.push(editable);
    });
    const changes = vi.fn();
    editor.onChange(changes);

    pluginAllowsEditing = false;
    editor.transact((tr) => tr.setMeta("testEditability", true));
    expect(editor.isEditable).toBe(false);
    expect(observed).toEqual([false]);

    pluginAllowsEditing = true;
    editor.transact((tr) => tr.setMeta("testEditability", true));
    expect(editor.isEditable).toBe(true);
    expect(observed).toEqual([false, true]);

    expect(changes).not.toHaveBeenCalled();
    unsubscribe();
  });

  it.for(
    [false, true].flatMap((mounted) =>
      [false, true].flatMap((initiallyEditable) =>
        [false, true].map((pluginAllowsEditing) => ({
          mounted,
          initiallyEditable,
          pluginAllowsEditing,
        })),
      ),
    ),
  )(
    "keeps getters and subscriptions consistent (mounted=$mounted, initial=$initiallyEditable, plugin=$pluginAllowsEditing)",
    async (
      { mounted, initiallyEditable, pluginAllowsEditing },
      { setupEditor },
    ) => {
      const restriction = createExtension(() => ({
        key: "testEditability",
        prosemirrorPlugins: [
          new Plugin({ props: { editable: () => pluginAllowsEditing } }),
        ],
      }));
      const { editor } = await setupEditor({
        mountType: false,
        _tiptapOptions: { editable: initiallyEditable },
        extensions: [restriction()],
      });
      if (mounted) {
        editor.mount(document.createElement("div"));
      }
      const observed: boolean[] = [];
      const expected: boolean[] = [];
      let previous = initiallyEditable && (!mounted || pluginAllowsEditing);
      const unsubscribe = editor.onEditableChange((editable) => {
        expect(editor.isEditable).toBe(editable);
        observed.push(editable);
      });

      function expectEditable(editable: boolean) {
        expect(editor.isEditable).toBe(editable);
        if (mounted) {
          expect(editor.domElement?.contentEditable).toBe(String(editable));
        }
        if (previous !== editable) {
          expected.push(editable);
          previous = editable;
        }
        expect(observed).toEqual(expected);
      }

      expectEditable(previous);
      editor.isEditable = !initiallyEditable;
      expectEditable(!initiallyEditable && (!mounted || pluginAllowsEditing));
      const releasePreview = editor.acquireEditingLock();
      expectEditable(false);
      const releaseUpload = editor.acquireEditingLock();
      expectEditable(false);
      releasePreview();
      editor.isEditable = true;
      expectEditable(false);
      releaseUpload();
      expectEditable(!mounted || pluginAllowsEditing);
      releaseUpload();
      editor.isEditable = true;
      expectEditable(!mounted || pluginAllowsEditing);
      const releaseOther = editor.acquireEditingLock();
      expectEditable(false);
      editor.isEditable = false;
      expectEditable(false);
      releaseOther();
      expectEditable(false);

      unsubscribe();
      unsubscribe();
      editor.isEditable = true;
      editor.acquireEditingLock()();
      expect(observed).toEqual(expected);
    },
  );

  it.for(["application", "feature"] as const)(
    "honours %s restrictions before a pending transaction reaches the view",
    async (source, { setupEditor }) => {
      const { editor } = await setupEditor({ mountType: "dom" });
      const observed = vi.fn((editable: boolean) => {
        expect(editor.isEditable).toBe(editable);
      });
      const unsubscribe = editor.onEditableChange(observed);

      const release = editor.transact(() => {
        let release: () => void;
        if (source === "application") {
          editor.isEditable = false;
          release = () => {
            editor.isEditable = true;
          };
        } else {
          release = editor.acquireEditingLock();
        }
        // The view has not received the transaction yet, but cannot override
        // the application's or a feature's read-only restriction.
        expect(editor.domElement?.contentEditable).toBe("true");
        expect(editor.isEditable).toBe(false);
        expect(observed.mock.calls).toEqual([[false]]);
        return release;
      });
      expect(editor.domElement?.contentEditable).toBe("false");
      editor.transact(release);
      expect(editor.domElement?.contentEditable).toBe("true");
      expect(editor.isEditable).toBe(true);
      expect(observed.mock.calls).toEqual([[false], [true]]);
      unsubscribe();
    },
  );

  it("rechecks plugin restrictions on mount and clears them on unmount", async ({
    setupEditor,
  }) => {
    const restriction = createExtension(() => ({
      key: "testEditability",
      prosemirrorPlugins: [new Plugin({ props: { editable: () => false } })],
    }));
    const { editor } = await setupEditor({
      mountType: false,
      extensions: [restriction()],
    });
    const observed = vi.fn();
    const unsubscribe = editor.onEditableChange(observed);
    const host = document.createElement("div");

    expect(editor.isEditable).toBe(true);
    editor.mount(host);
    expect(editor.isEditable).toBe(false);
    editor.unmount();
    expect(editor.isEditable).toBe(true);
    editor.mount(host);
    expect(editor.isEditable).toBe(false);
    expect(observed.mock.calls).toEqual([[false], [true], [false]]);
    unsubscribe();
  });
});
