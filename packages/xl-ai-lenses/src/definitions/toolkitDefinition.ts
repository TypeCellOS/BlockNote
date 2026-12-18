import type { DataUIPart, TextPart, ToolSet } from "ai";

import type { DocumentAgentDataTypes } from "./dataParts.js";

/**
 * The definition of a toolkit: what the model gets. The fields have the
 * names of the options of the AI SDK: `tools` and `instructions` of an
 * agent, and `convertDataPart` of `convertToModelMessages`. The other part
 * of a toolkit is its implementation: the part that the editor runs (for
 * example `markdownToolkitImplementation`).
 */
export type ToolkitDefinition<Tools extends ToolSet> = {
  /** The definitions of the tools: tools of the AI SDK without `execute`. */
  tools: Tools;
  /** The instructions that guide the model through the tools. */
  instructions: string;
  /**
   * The text that the model gets for each data part of a request. Without
   * it, the AI SDK leaves each data part out of the request to the model:
   * the agent then does not know the selection, and does not get the read
   * of the editor.
   *
   * The data is valid: a chat route checks the messages with
   * `documentAgentDataSchemas` before this step. The converter of an app
   * with data parts of its own handles its own parts, and gives this
   * function the other parts. In the `default` branch of its `switch`,
   * TypeScript knows that the part is a part of the document agent:
   *
   * ```ts
   * convertDataPart: (part) => {
   *   switch (part.type) {
   *     case "data-progress":
   *       return { type: "text", text: `Progress: ${part.data.percent} %` };
   *     default:
   *       return markdownToolkitDefinition.convertDataPart(part);
   *   }
   * },
   * ```
   */
  convertDataPart: (part: DataUIPart<DocumentAgentDataTypes>) => TextPart;
};
