import {
  BlockNoteEditor,
  BlockSchema,
  DefaultBlockTypeItem,
  editorHasBlockWithType,
  getDefaultBlockTypeItems,
  InlineContentSchema,
  isAndroid,
  StyleSchema,
} from "@blocknote/core";
import { useMemo } from "react";
import type { IconType } from "../../../icons.js";
import {
  RiH1,
  RiH2,
  RiH3,
  RiH4,
  RiH5,
  RiH6,
  RiListCheck3,
  RiListOrdered,
  RiListUnordered,
  RiPlayList2Fill,
  RiQuoteText,
  RiText,
} from "react-icons/ri";

import {
  ComponentProps,
  useComponentsContext,
} from "../../../editor/ComponentsContext.js";
import { usePortalElement } from "../../../editor/PortalElementOverride.js";
import { useUIMode } from "../../../editor/UIModeContext.js";
import { useBlockNoteEditor } from "../../../hooks/useBlockNoteEditor.js";
import { useEditorState } from "../../../hooks/useEditorState.js";

export type BlockTypeSelectItem = {
  name: string;
  type: string;
  props?: Record<string, boolean | number | string>;
  icon: IconType;
};

type SelectItems = ComponentProps["FormattingToolbar"]["Select"]["items"];

function dismissAndroidFirefoxSelectionUI(
  editorElement: HTMLElement | undefined,
) {
  const selection = editorElement?.ownerDocument.getSelection();
  if (!editorElement || !selection || selection.isCollapsed) {
    return;
  }

  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
  if (
    !anchorNode ||
    !focusNode ||
    !editorElement.contains(anchorNode) ||
    !editorElement.contains(focusNode)
  ) {
    return;
  }

  // Firefox dismisses Android's native selection menu and handles when
  // collapseToEnd is called. Restore the range in the same task so the
  // editor keeps its selection and focus (and the keyboard stays open).
  selection.collapseToEnd();
  selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
}

const icons: Record<DefaultBlockTypeItem["key"], IconType> = {
  paragraph: RiText,
  heading: RiH1,
  heading_2: RiH2,
  heading_3: RiH3,
  heading_4: RiH4,
  heading_5: RiH5,
  heading_6: RiH6,
  toggle_heading: RiH1,
  toggle_heading_2: RiH2,
  toggle_heading_3: RiH3,
  quote: RiQuoteText,
  toggle_list: RiPlayList2Fill,
  bullet_list: RiListUnordered,
  numbered_list: RiListOrdered,
  check_list: RiListCheck3,
};

/**
 * The default block type select items: the block types of the editor's schema
 * that the default menus offer (see `getDefaultBlockTypeItems`).
 */
export const blockTypeSelectItems = (
  editor: BlockNoteEditor<any, any, any>,
): BlockTypeSelectItem[] =>
  getDefaultBlockTypeItems(editor).map(({ key, type, props }) => ({
    name: editor.dictionary.slash_menu[key].title,
    type,
    props,
    icon: icons[key],
  }));

export const BlockTypeSelect = (props: { items?: BlockTypeSelectItem[] }) => {
  const Components = useComponentsContext()!;
  const uiMode = useUIMode();
  const portalElement = usePortalElement();

  const editor = useBlockNoteEditor<
    BlockSchema,
    InlineContentSchema,
    StyleSchema
  >();

  const selectedBlocks = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor.getSelection()?.blocks || [editor.getTextCursorPosition().block],
  });
  const firstSelectedBlock = selectedBlocks[0];
  const isEditable = useEditorState({
    editor,
    selector: ({ editor }) => editor.isEditable,
  });

  // Filters out all items in which the block type and props don't conform to
  // the schema.
  const filteredItems = useMemo(
    () =>
      (props.items || blockTypeSelectItems(editor)).filter((item) =>
        editorHasBlockWithType(
          editor,
          item.type,
          Object.fromEntries(
            Object.entries(item.props || {}).map(([propName, propValue]) => [
              propName,
              typeof propValue,
            ]),
          ) as Record<string, "string" | "number" | "boolean">,
        ),
      ),
    [editor, props.items],
  );

  // Processes `filteredItems` to an array that can be passed to
  // `Components.FormattingToolbar.Select`.
  const selectItems: ComponentProps["FormattingToolbar"]["Select"]["items"] =
    useMemo(() => {
      const items: SelectItems = filteredItems.map((item) => {
        const Icon = item.icon;

        const typesMatch = item.type === firstSelectedBlock.type;
        const propsMatch =
          Object.entries(item.props || {}).filter(
            ([propName, propValue]) =>
              propValue !== firstSelectedBlock.props[propName],
          ).length === 0;

        return {
          text: item.name,
          icon: <Icon size={16} />,
          onClick: () => {
            editor.focus();
            editor.transact(() => {
              for (const block of selectedBlocks) {
                editor.updateBlock(block, {
                  type: item.type as any,
                  props: item.props as any,
                });
              }
            });
          },
          isSelected: typesMatch && propsMatch,
        };
      });

      // An inline block can be converted even when it isn't a menu option.
      // All UI skins need a selected item to display the current type; use a
      // disabled entry rather than mislabelling it as a built-in block. Keep
      // media, tables, and empty menus on their existing toolbar paths.
      if (
        items.length > 0 &&
        !items.some((item) => item.isSelected) &&
        editor.schema.blockSchema[firstSelectedBlock.type].content === "inline"
      ) {
        items.unshift({
          text: firstSelectedBlock.type,
          icon: <RiText size={16} />,
          onClick: () => {},
          isSelected: true,
          isDisabled: true,
        });
      }

      return items;
    }, [
      editor,
      filteredItems,
      firstSelectedBlock.props,
      firstSelectedBlock.type,
      selectedBlocks,
    ]);

  const shouldShow: boolean = useMemo(
    () => selectItems.find((item) => item.isSelected) !== undefined,
    [selectItems],
  );

  if (!shouldShow || !isEditable) {
    return null;
  }

  const dismissNativeSelection =
    uiMode === "mobile" &&
    isAndroid() &&
    /\bGecko\/\d/.test(navigator.userAgent);

  return (
    <Components.FormattingToolbar.Select
      className={"bn-toolbar-select"}
      items={selectItems}
      // Portal the dropdown into the editor's themed portal target so it
      // inherits styling; on mobile `preventFocusOnOpen` keeps focus in the
      // editor so the on-screen keyboard stays up.
      portalElement={portalElement}
      // How-to-test: without it, opening the block type select from the mobile toolbar moves focus into it and closes the keyboard, in every skin (covered by skinFocus, android, all skins: "opening the block type select keeps focus in the editor").
      preventFocusOnOpen={uiMode === "mobile"}
      onTriggerClick={
        dismissNativeSelection
          ? () => dismissAndroidFirefoxSelectionUI(editor.domElement)
          : undefined
      }
    />
  );
};
