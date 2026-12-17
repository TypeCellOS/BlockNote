import type { Editor } from "@tiptap/core";
import { getAttributes } from "@tiptap/core";
import type { MarkType } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { BlockNoteEditor } from "../../../../editor/BlockNoteEditor.js";

type ClickHandlerOptions = {
  type: MarkType;
  tiptapEditor: Editor;
  editor?: BlockNoteEditor<any, any, any>;
  onClick?: (
    event: MouseEvent,
    editor: BlockNoteEditor<any, any, any>,
  ) => boolean | void;
};

export function clickHandler(options: ClickHandlerOptions): Plugin {
  function getLinkFromEvent(event: MouseEvent) {
    let link: HTMLAnchorElement | null = null;

    if (
      event.target instanceof HTMLAnchorElement &&
      // Differentiate between link inline content and read-only links.
      event.target.getAttribute("data-inline-content-type") === "link"
    ) {
      link = event.target;
    } else {
      const target = event.target as HTMLElement | null;
      if (!target) {
        return null;
      }

      const root = options.tiptapEditor.view.dom;

      // Intentionally limit the lookup to the editor root.
      // Using tag names like DIV as boundaries breaks with custom NodeViews,
      link = target.closest<HTMLAnchorElement>(
        'a[data-inline-content-type="link"]',
      );

      if (link && !root.contains(link)) {
        link = null;
      }
    }

    return link;
  }

  // Ctrl+click (Cmd+click on macOS) must open the link in a new tab.
  // ProseMirror treats that combination as a node-selection click: its
  // mouse handling moves the selection into the link, which opens the link
  // toolbar, and prevents the anchor's default action. A custom `onClick`
  // handler takes over all clicks instead, so it is left alone here.
  function isModifierClickOnLink(view: EditorView, event: MouseEvent) {
    return (
      !options.onClick &&
      view.editable &&
      event.button === 0 &&
      (event.ctrlKey || event.metaKey) &&
      getLinkFromEvent(event) !== null
    );
  }

  return new Plugin({
    key: new PluginKey("handleClickLink"),
    props: {
      handleDOMEvents: {
        // Stop ProseMirror from moving the selection into the link on
        // mousedown, which would open the link toolbar. Returning true
        // keeps ProseMirror's own mousedown handling from running, and
        // preventing the default keeps the browser from selecting the
        // link text or starting a link drag. The click event still fires.
        mousedown: (view, event) => {
          if (!isModifierClickOnLink(view, event)) {
            return false;
          }
          event.preventDefault();
          return true;
        },
        click: (view, event) => {
          if (!isModifierClickOnLink(view, event)) {
            return false;
          }
          const link = getLinkFromEvent(event);
          const attrs = getAttributes(view.state, options.type.name);
          const href = link?.href ?? attrs.href;
          if (!href) {
            return false;
          }
          // Open the tab ourselves instead of relying on the anchor's
          // default action, which browsers suppress inside a
          // contenteditable element, and stop that default action so the
          // link is not opened twice.
          event.preventDefault();
          window.open(href, "_blank");
          return true;
        },
      },
      handleClick: (view, _pos, event) => {
        if (event.button !== 0) {
          return false;
        }

        if (!view.editable) {
          return false;
        }

        const link = getLinkFromEvent(event);

        if (!link) {
          return false;
        }

        if (options.onClick) {
          if (!options.editor) {
            throw new Error("BlockNoteEditor not found in Link click handler");
          }
          const result = options.onClick(event, options.editor);
          return result ?? true;
        }

        const attrs = getAttributes(view.state, options.type.name);
        const href = link.href ?? attrs.href;
        const target = link.target ?? attrs.target;

        if (href) {
          window.open(href, target);
          return true;
        }

        return false;
      },
    },
  });
}
