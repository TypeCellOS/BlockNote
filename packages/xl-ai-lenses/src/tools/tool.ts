import type { BlockNoteEditor } from "@blocknote/core";
import type { BlockOperation, LensBlock } from "@blocknote/xl-ai/text-lens";
import type { InferToolInput, InferToolOutput, ToolSet, UIMessage } from "ai";

import type { DocumentAgentDataTypes } from "../definitions/index.js";

/** The change that one tool call makes to the document. */
export type ToolChange = {
  /** The operations of the change, for the document that the tool call read. */
  operations: BlockOperation[];
  /** Why the agent makes the change. A user sees it next to the change. */
  reason: string;
};

/**
 * What the implementation of a tool returns for one tool call. The
 * implementation does not change the document. It returns the change, and
 * the target of the run applies it (see {@link ToolTarget}).
 */
export type ToolResult<Output> =
  /** The tool call changes nothing: a read, or an expected failure. */
  | { change?: undefined; output: Output }
  /**
   * The tool call makes one change. `output` gets an editor that has the
   * document after the change.
   */
  | {
      change: ToolChange;
      output: (after: BlockNoteEditor<any, any, any>) => Output;
    };

/**
 * The implementation of one tool. It reads the document of `editor`, and
 * returns the output of the tool call, with its change if it makes one. It
 * must not change `editor`.
 *
 * `input` agrees with the input schema of the definition of the tool: the
 * AI SDK examines the input that the model wrote before the tool call
 * comes to the editor.
 *
 * `messages` are the messages of the chat of the run, as they are at the
 * tool call: the requests of the user, and the earlier tool calls with
 * their outputs. An implementation keeps no state of its own. What it must know of the run, it reads from the
 * messages. Thus, a run can continue in each place that has the messages
 * of the chat, for example after a reload.
 */
export type ToolImplementation<Input, Output> = (
  editor: BlockNoteEditor<any, any, any>,
  input: Input,
  messages: readonly UIMessage[],
) => ToolResult<Output>;

/**
 * One implementation for each tool of a set of definitions. A definition
 * is a tool of the AI SDK without `execute`.
 */
export type ToolImplementations<Definitions extends ToolSet> = {
  [Name in keyof Definitions]: ToolImplementation<
    InferToolInput<Definitions[Name]>,
    InferToolOutput<Definitions[Name]>
  >;
};

/**
 * The implementation of a toolkit: the part that the editor runs. That is
 * the implementations of its tools, and its format for the blocks of a
 * selection. The other part of a toolkit is its definition: what the model
 * gets (for example `markdownToolkitDefinition`). The document agent
 * extension takes this part (its option `toolkit`), for example
 * `markdownToolkitImplementation`.
 *
 * `Definitions` are the tool definitions of the definition of the same
 * toolkit: the compiler checks each implementation against its definition.
 */
export type ToolkitImplementation<Definitions extends ToolSet> = {
  /**
   * The implementations of the tools. The tool `readDocument` also makes
   * the read of the editor for a request (the part `data-document`).
   */
  tools: ToolImplementations<Definitions> & {
    readDocument: ToolImplementation<
      Record<string, never>,
      DocumentAgentDataTypes["document"]
    >;
  };
  /** The blocks in the format of the toolkit: the source of a selection (the part `data-selection`). */
  source(
    editor: BlockNoteEditor<any, any, any>,
    blocks: readonly LensBlock[],
  ): string;
};

/**
 * What the tool calls of one run of an agent work on: the document of an
 * editor, or a branch (for example the proposal, `createProposalTarget`).
 */
export type ToolTarget = {
  /**
   * Runs one tool call as one step, and returns its output. `run` reads the
   * document of the editor that it gets, and the target applies the change
   * that `run` returns. No other writer changes the document during a step.
   * The steps run one at a time: a model can make two tool calls at the
   * same time.
   *
   * `toolCallId` is the ID of the tool call, for a target that keeps the
   * change of each tool call.
   */
  step<Output>(
    run: (editor: BlockNoteEditor<any, any, any>) => ToolResult<Output>,
    toolCallId: string,
  ): Promise<Output>;
};
