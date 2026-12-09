import { markBlockFocusContainer } from "../../../util/blockFocusContainer.js";
import { createExtension } from "../../../editor/BlockNoteExtension.js";
import { getBlockElement } from "../../../extensions/blockDOM.js";
import { createBlockConfig, createBlockSpec } from "../../../schema/index.js";
import {
  addDefaultPropsExternalHTML,
  defaultProps,
  parseDefaultProps,
} from "../../defaultProps.js";
import { getListItemContent } from "../getListItemContent.js";

export type CheckListItemBlockConfig = ReturnType<
  typeof createCheckListItemConfig
>;

export const createCheckListItemConfig = createBlockConfig(
  () =>
    ({
      type: "checkListItem" as const,
      propSchema: {
        ...defaultProps,
        checked: { default: false, type: "boolean" },
      },
      content: "inline",
    }) as const,
);

export const createCheckListItemBlockSpec = createBlockSpec(
  createCheckListItemConfig,
  {
    // Enter continues the list, and Enter in an empty item ends it: the item
    // turns into a paragraph.
    experimental_keyboard: {
      splitKeepsType: true,
      emptyEnterResets: true,
    },
    meta: {
      isolating: false,
      listItem: true,
    },
    parse(element) {
      if (element.tagName === "input") {
        // Ignore if we already parsed an ancestor list item to avoid double-parsing.
        if (element.closest("[data-content-type]") || element.closest("li")) {
          return undefined;
        }

        if ((element as HTMLInputElement).type === "checkbox") {
          return { checked: (element as HTMLInputElement).checked };
        }
        return undefined;
      }
      if (element.tagName !== "LI") {
        return undefined;
      }

      const parent = element.parentElement;

      if (parent === null) {
        return undefined;
      }

      if (
        parent.tagName === "UL" ||
        (parent.tagName === "DIV" && parent.parentElement?.tagName === "UL")
      ) {
        // The checkbox of this list item, not of a list item that is nested in
        // it (for example a check list item in a toggle list item).
        const checkbox =
          Array.from(
            element.querySelectorAll<HTMLInputElement>("input[type=checkbox]"),
          ).find((input) => input.closest("li") === element) ?? null;

        if (checkbox === null) {
          return undefined;
        }

        return { ...parseDefaultProps(element), checked: checkbox.checked };
      }

      return;
    },
    // As `li` elements can contain multiple paragraphs, we need to merge their contents
    // into a single one so that ProseMirror can parse everything correctly.
    parseContent: ({ el, schema }) =>
      getListItemContent(el, schema, "checkListItem"),
    render(block, editor) {
      const dom = document.createDocumentFragment();

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      markBlockFocusContainer(checkbox);
      // Keep both keys out of the editor. Space toggles the checkbox natively,
      // and handling Enter here keeps it from splitting the block at the caret.
      checkbox.addEventListener("keydown", (event) => {
        if (event.key === " " || event.key === "Enter") {
          event.stopPropagation();
        }
        if (event.key === "Enter") {
          event.preventDefault();
          if (!event.repeat) {
            checkbox.click();
          }
        }
      });
      checkbox.checked = block.props.checked;
      if (block.props.checked) {
        checkbox.setAttribute("checked", "");
      }
      checkbox.disabled = !editor.isEditable;
      checkbox.addEventListener("change", () => {
        if (!editor.isEditable) {
          return;
        }
        // Updating the block replaces its checkbox. Keep keyboard focus on
        // the replacement when the old checkbox had focus.
        const focusedBlock = checkbox.matches(":focus")
          ? getBlockElement(checkbox, editor.prosemirrorView)
          : undefined;
        editor.updateBlock(block, { props: { checked: checkbox.checked } });
        focusedBlock
          ?.querySelector<HTMLInputElement>('input[type="checkbox"]')
          ?.focus({ preventScroll: true });
      });
      // We use a <p> tag, because for <li> tags we'd need a <ul> element to put
      // them in to be semantically correct, which we can't have due to the
      // schema.
      const paragraph = document.createElement("p");

      const div = document.createElement("div");
      div.contentEditable = "false";
      div.appendChild(checkbox);
      dom.appendChild(div);
      dom.appendChild(paragraph);

      return {
        dom,
        contentDOM: paragraph,
      };
    },
    toExternalHTML(block) {
      const dom = document.createElement("li");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = block.props.checked;
      if (block.props.checked) {
        checkbox.setAttribute("checked", "");
      }
      // We use a <p> tag, because for <li> tags we'd need a <ul> element to put
      // them in to be semantically correct, which we can't have due to the
      // schema.
      const paragraph = document.createElement("p");
      addDefaultPropsExternalHTML(block.props, dom);

      dom.appendChild(checkbox);
      dom.appendChild(paragraph);

      return {
        dom,
        contentDOM: paragraph,
      };
    },
    runsBefore: ["bulletListItem"],
  },
  [
    createExtension({
      key: "check-list-item-shortcuts",
      keyboardShortcuts: {
        "Mod-Shift-9": ({ editor }) => {
          const cursorPosition = editor.getTextCursorPosition();

          if (
            editor.schema.blockSchema[cursorPosition.block.type].content !==
            "inline"
          ) {
            return false;
          }

          editor.updateBlock(cursorPosition.block, {
            type: "checkListItem",
            props: {},
          });
          return true;
        },
      },
      inputRules: [
        {
          find: /^\s?\[\s*\]\s$/,
          replace() {
            return {
              type: "checkListItem",
              props: {
                checked: false,
              },
            };
          },
        },
        {
          find: /^\s?\[[Xx]\]\s$/,
          replace() {
            return {
              type: "checkListItem",
              props: {
                checked: true,
              },
            };
          },
        },
      ],
    }),
  ],
);
