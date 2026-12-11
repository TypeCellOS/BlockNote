import type { BlockNoteEditor, Dictionary } from "@blocknote/core";
import type { en } from "./locales";

export function getAIDictionary(editor: BlockNoteEditor<any, any, any>) {
  return aiDictionaryOf(editor.dictionary);
}

/** The texts of the AI in a dictionary of the editor (its `ai` part). Throws if it has none. */
export function aiDictionaryOf(dictionary: Dictionary): AIDictionary {
  const { ai } = dictionary as Dictionary & { ai?: AIDictionary };
  if (ai === undefined) {
    throw new Error("AI dictionary not found");
  }
  return ai;
}

export type AIDictionary = typeof en;
