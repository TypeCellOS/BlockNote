// The texts of the UI of the document agent, in each language. The API of
// this folder for the other folders: they import only this file.
export {
  type AIDictionary,
  aiDictionaryOf,
  getAIDictionary,
} from "./dictionary.js";
export * as locales from "./locales/index.js";
