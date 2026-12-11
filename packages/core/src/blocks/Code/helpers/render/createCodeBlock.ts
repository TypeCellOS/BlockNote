import { markBlockFocusContainer } from "../../../../util/blockFocusContainer.js";
import type { BlockNoteEditor } from "../../../../editor/BlockNoteEditor.js";
import type { BlockFromConfig } from "../../../../schema/index.js";
import {
  getLanguageId,
  type CodeBlockOptions,
} from "../../CodeBlockOptions.js";

type SupportedLanguages = NonNullable<CodeBlockOptions["supportedLanguages"]>;

// Select dropdown to change the block's language. Assumes `block` has a `language` prop.
export const createLanguageSelect = (
  block: BlockFromConfig<any, any, any>,
  editor: BlockNoteEditor<any>,
  selectedLanguage: string,
  supportedLanguages: SupportedLanguages,
  defaultLanguage = "text",
) => {
  const languageOptions = { supportedLanguages };
  const languageId =
    getLanguageId(languageOptions, selectedLanguage) ??
    getLanguageId(languageOptions, defaultLanguage) ??
    getLanguageId(languageOptions, "text");

  const select = document.createElement("select");
  markBlockFocusContainer(select);
  Object.entries(supportedLanguages).forEach(([id, { name }]) => {
    const option = document.createElement("option");
    option.value = id;
    option.text = name;
    select.appendChild(option);
  });
  if (languageId !== undefined) {
    select.value = languageId;
  } else {
    // Custom lists may omit both the default and plain text.
    const placeholder = document.createElement("option");
    placeholder.text = "Plain Text";
    placeholder.value = "";
    placeholder.disabled = true;
    select.prepend(placeholder);
    placeholder.selected = true;
  }

  const handleLanguageChange = (event: Event) => {
    if (!editor.isEditable) {
      return;
    }

    editor.updateBlock(block.id, {
      props: { language: (event.target as HTMLSelectElement).value },
    });
  };

  if (editor.isEditable) {
    select.addEventListener("change", handleLanguageChange);
  } else {
    select.disabled = true;
  }

  const selectWrapper = document.createElement("div");
  selectWrapper.contentEditable = "false";
  selectWrapper.appendChild(select);

  return {
    dom: selectWrapper,
    destroy: () => select.removeEventListener("change", handleLanguageChange),
  };
};

// Renders the block's inline content as code, alongside a language picker, if multiple languages
// are supported.
export const createCodeBlock = (
  block: BlockFromConfig<any, any, any>,
  editor: BlockNoteEditor<any>,
  options?: {
    selectedLanguage: string;
    supportedLanguages: SupportedLanguages;
    defaultLanguage?: string;
  },
) => {
  const pre = document.createElement("pre");
  const code = document.createElement("code");
  pre.appendChild(code);

  const sourceBlock = document.createDocumentFragment();

  let languageSelect: ReturnType<typeof createLanguageSelect> | undefined =
    undefined;
  if (options && Object.keys(options.supportedLanguages).length > 1) {
    languageSelect = createLanguageSelect(
      block,
      editor,
      options.selectedLanguage,
      options.supportedLanguages,
      options.defaultLanguage,
    );

    sourceBlock.appendChild(languageSelect.dom);
  }

  sourceBlock.appendChild(pre);

  return {
    dom: sourceBlock,
    contentDOM: code,
    // Let the browser handle picker events so ProseMirror doesn't cancel
    // the mousedown that opens the native menu.
    stopEvent(event: Event) {
      return (
        languageSelect !== undefined &&
        event.composedPath().includes(languageSelect.dom)
      );
    },
    destroy: () => {
      languageSelect?.destroy();
    },
  };
};
