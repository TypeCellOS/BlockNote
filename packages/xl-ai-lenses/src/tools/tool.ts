import type { BlockNoteEditor } from "@blocknote/core";
import type { BlockOperation } from "@blocknote/xl-ai/text-lens";
import type { InferToolInput, InferToolOutput, ToolSet } from "ai";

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
 * One earlier tool call of a run that has an output: the name of the tool,
 * its input and its output, with the field names of the AI SDK. The calls
 * of a run, in sequence, are the log of the run. They are in the messages
 * of the chat.
 */
export type ToolCallRecord<Definitions extends ToolSet> = {
  [Name in keyof Definitions]: {
    toolName: Name;
    input: InferToolInput<Definitions[Name]>;
    output: InferToolOutput<Definitions[Name]>;
  };
}[keyof Definitions];

/**
 * The implementation of one tool. It reads the document of `editor`, and
 * returns the output of the tool call, with its change if it makes one. It
 * must not change `editor`.
 *
 * `input` agrees with the input schema of the definition of the tool: the
 * AI SDK examines the input that the model wrote before the tool call
 * comes to the editor.
 *
 * `log` is the log of the run: its earlier tool calls. An implementation
 * keeps no state of its own. What it must know of the run, it reads from
 * the log. Thus, a run can continue in each place that has the messages of
 * the chat, for example after a reload.
 */
export type ToolImplementation<Input, Output, Call> = (
  editor: BlockNoteEditor<any, any, any>,
  input: Input,
  log: readonly Call[],
) => ToolResult<Output>;

/**
 * One implementation for each tool of a set of definitions. A definition
 * is a tool of the AI SDK without `execute`.
 */
export type ToolImplementations<Definitions extends ToolSet> = {
  [Name in keyof Definitions]: ToolImplementation<
    InferToolInput<Definitions[Name]>,
    InferToolOutput<Definitions[Name]>,
    ToolCallRecord<Definitions>
  >;
};

/**
 * What the tool calls of one run of an agent work on: the base (the
 * document of an editor, see `createBaseTarget`), or a branch.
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
