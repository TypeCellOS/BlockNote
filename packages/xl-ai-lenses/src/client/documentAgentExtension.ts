import {
  type Block,
  type BlockNoteEditor,
  createExtension,
  createStore,
  type ExtensionOptions,
} from "@blocknote/core";
import type { AbstractChat, ToolSet, UIMessage } from "ai";

import {
  runChatToolCall,
  type ToolkitImplementation,
  type ToolTarget,
} from "../tools/index.js";
import type { BranchDefinition, ReviewArea } from "./branch.js";
import type { DocumentAgentChat } from "./documentAgentChat.js";
import { selectionPart } from "./selection.js";
import {
  type RequestPart,
  sendMessageWithDocument,
} from "./sendMessageWithDocument.js";

// The document agent in an editor: the review of the changes of the agent.
// The app has the chat of the agent (a `Chat` of the AI SDK). The extension
// keeps the review of one editor, and a branch (the parameter of the
// extension) keeps the changes of the agent.
//
// A review is the time in which the branch has open changes:
// - `idle`: no change of the agent is open. The agent works on the document
//   of the editor.
// - `reviewing`: the branch has changes. The first change of the agent
//   opens the review: from then on, the editor is read-only if the branch
//   needs it. The user decides on the changes, on all or on one area at a
//   time, also while the agent still works. A new change of the agent goes
//   into the same branch. The review ends when no change is left.
//
// The extension does not know the runs of the agent: the status of the
// chat tells if the agent works.

/**
 * The state of the review of one editor (see the states above), with the
 * areas of the changes during a review, in the sequence of the document.
 */
export type DocumentAgentState =
  | { status: "idle" }
  | { status: "reviewing"; areas: readonly ReviewArea[] };

/** A request of the user to the agent (see `send` of the extension). */
export type AgentRequest = {
  text: string;
  /**
   * True if the request is about the selection of the user: the agent then
   * gets the selected text, or the place of the cursor if no text is
   * selected.
   */
  useSelection?: boolean;
};

/** The options of the extension itself, next to the options of its branch. */
export type DocumentAgentOptions = {
  /**
   * The implementation of the toolkit of the agent: the part that the editor
   * runs, for example `markdownToolkitImplementation`. The model of the chat
   * must get the definition of the same toolkit (for example
   * `markdownToolkitDefinition`).
   */
  toolkit: ToolkitImplementation<ToolSet>;
  /**
   * True: each change of the agent goes into the document at once. After
   * each tool call that changed the branch, the extension accepts all
   * changes: no change stays open, the editor shows no suggestion, and the
   * state stays `idle`. One undo reverts one tool call. Without it, the
   * changes are suggestions that the user accepts or rejects.
   */
  acceptAtOnce?: boolean;
};

/**
 * The result of a decision. `outdated`: the decision is not on the current
 * review, because the state changed after the caller read it (for example a
 * second click before the page showed the new areas, or a click on a card
 * after a new change of the agent). Nothing changed.
 */
export type DecisionResult = { error?: undefined } | { error: "outdated" };

/**
 * The document agent extension of an editor, in each mode: the extensions
 * of the modes have the same key ("documentAgent") and the same functions.
 */
export type DocumentAgent = ReturnType<
  ReturnType<ReturnType<typeof createDocumentAgentExtension>>
>;

/**
 * Makes the document agent extension for one kind of branch. `createBranch`
 * gets the editor of the extension, and the options that the app gave to
 * the extension: the options of the branch, and `DocumentAgentOptions`.
 *
 * An app calls `runToolCall` of the extension in the `onToolCall` of its
 * chat. Each request of its chat can then change the branch: a request of
 * `send`, and also a direct call of the chat (for example
 * `chat.regenerate()`).
 *
 * The extension continues the review that the branch kept from an earlier
 * session of the editor (for example before a reload of the page), when the
 * editor has its document. It throws if that review cannot continue (see
 * `resumeReview` of the branch).
 *
 * @internal
 */
export function createDocumentAgentExtension<
  Options extends DocumentAgentOptions,
>(
  createBranch: (
    editor: BlockNoteEditor<any, any, any>,
    options: Options,
  ) => BranchDefinition,
) {
  return createExtension(({ editor, options }: ExtensionOptions<Options>) => {
    const branch = createBranch(editor, options);
    const store = createStore<DocumentAgentState>({ status: "idle" });
    const session = reviewSession(editor, branch, store);

    /**
     * After a change of the agent in the branch: the review shows it. With
     * `acceptAtOnce`, the change goes into the document instead, and the
     * review closes. It comes directly after the change, before the browser
     * can draw: no suggestion shows.
     */
    function afterAgentChange() {
      if (options.acceptAtOnce === true) {
        branch.acceptAll();
        session.close();
        return;
      }
      branch.show();
      session.afterChange();
    }

    const target = reviewTarget(editor, branch, session, afterAgentChange);

    /** True after the kept review continued: it continues one time. */
    let resumed = false;
    /**
     * Continues the review that the branch kept from an earlier session of
     * the editor, if the branch has the document of the editor now.
     */
    function resumeKeptReview() {
      if (resumed || session.current() !== undefined) {
        return;
      }
      if (branch.resumeReview()) {
        resumed = true;
        session.open();
        afterAgentChange();
      }
    }
    // The kept review continues when the editor has its document: before the
    // first render for a document in the editor (the proposal), or at a mount
    // for a document that a binding gives the view of the editor (Yjs).
    // REVIEW: a decision to check. Iteration 81 asked only at `create`; a
    // collaboration editor has no document then.
    editor.on("create", resumeKeptReview);

    return {
      key: "documentAgent",
      blockNoteExtensions: branch.extensions,
      mount: ({ signal }: { signal: AbortSignal }) => {
        resumeKeptReview();
        signal.addEventListener(
          "abort",
          followDocumentChanges(branch, session, store),
        );
      },
      store,
      target,
      /**
       * Runs one tool call of the chat in the editor, on `target`, and gives
       * its output to the chat (see `runChatToolCall`). Call it in the
       * `onToolCall` of the chat. Returns false, and does nothing, if the
       * tool call is not a call of a tool of the toolkit: the app runs its
       * other tools.
       */
      runToolCall<Message extends UIMessage>(
        chat: AbstractChat<Message>,
        toolCall: Parameters<typeof runChatToolCall>[1],
      ): Promise<boolean> {
        return runChatToolCall(chat, toolCall, {
          tools: options.toolkit.tools,
          target,
        });
      },
      /**
       * Sends a request of the user to the agent, with the current document
       * (see `sendMessageWithDocument`), and returns at the end of its last
       * model call: the chat sends the next request itself when each tool
       * call has its output. Use it in the place of `chat.sendMessage`. With
       * `useSelection`, the message also has the selection of the user, or
       * the place of the cursor if no text is selected.
       *
       * The selection and the read of the editor are data parts of the
       * message (see `DocumentAgentDataTypes`). Thus the message type of the
       * chat must have these data types (the compiler checks it, see
       * `DocumentAgentChat`), and the chat route must give the model their
       * text (`convertDataPart` of the definition of the toolkit).
       */
      async send<Message extends UIMessage>(
        chat: DocumentAgentChat<Message>,
        request: AgentRequest,
      ): Promise<void> {
        const parts: RequestPart[] = [{ type: "text", text: request.text }];
        if (request.useSelection === true) {
          parts.unshift(
            selectionPart(options.toolkit, editor, branch.selection()),
          );
        }
        await sendMessageWithDocument(
          chat,
          { parts },
          { toolkit: options.toolkit, target },
        );
      },
      ...reviewDecisions(branch, session, store),
      /**
       * The document of the editor without the open changes of the agent.
       * An app saves this document, not `editor.document`.
       */
      mainDocument(): Block<any, any, any>[] {
        return branch.mainDocument();
      },
    } as const;
  });
}

/** An open review: the release of its lock. Each review has its own. */
type Review = () => void;

type ReviewSession = ReturnType<typeof reviewSession>;

/**
 * The review of one editor: the open review, or none. Each change of the
 * review gives the store its state.
 */
function reviewSession(
  editor: BlockNoteEditor<any, any, any>,
  branch: BranchDefinition,
  store: { setState(state: DocumentAgentState): void },
) {
  let review: Review | undefined;

  function publish() {
    if (review === undefined) {
      store.setState({ status: "idle" });
      return;
    }
    store.setState({ status: "reviewing", areas: branch.areas() });
  }

  /**
   * Ends the review: the branch has no open change, and the editor is not
   * locked. The lock goes last: if the branch or a listener of the state
   * throws, the editor stays read-only. It is never editable while it shows
   * the changes of the agent: an edit of the user would become a change of
   * the review.
   */
  function close() {
    branch.endReview();
    review?.();
    review = undefined;
    publish();
  }

  return {
    current: () => review,
    /** Opens the review, and locks the editor if the branch needs it. */
    open(): Review {
      // The lock keeps the other locks and the editable state that the app
      // set.
      review = branch.readOnly ? editor.acquireEditingLock() : () => {};
      return review;
    },
    close,
    /** After a change of the branch: the review gives its new areas, or it ends if no change is left. */
    afterChange() {
      if (branch.hasChanges()) {
        publish();
      } else {
        close();
      }
    },
  };
}

/**
 * The target of the tool calls of the agent. Without an open review, the
 * agent works on the document of the editor: a step that changes nothing
 * (for example a read) opens no review. The first change of the agent opens
 * the review, and each step during a review goes into its branch.
 */
function reviewTarget(
  editor: BlockNoteEditor<any, any, any>,
  branch: BranchDefinition,
  session: ReviewSession,
  afterAgentChange: () => void,
): ToolTarget {
  return {
    async step(run, toolCallId) {
      let review = session.current();
      let first: ReturnType<typeof run> | undefined;
      if (review === undefined) {
        first = run(editor);
        if (first.change === undefined) {
          return first.output;
        }
        // The start of the review takes the edits of the user into the
        // branch: then the branch has the blocks of the editor, and the
        // change of the first step goes into it as it is. Nothing changes
        // the branch before this step: a decision needs an area, and the
        // next tool call waits for this step.
        branch.startReview();
        review = session.open();
      }
      let changed = false;
      try {
        return await branch.target.step((document) => {
          const result = first ?? run(document);
          changed = result.change !== undefined;
          return result;
        }, toolCallId);
      } finally {
        // Also after a step that failed: the review shows what the branch
        // has, or it ends if the branch has no change. Thus a failed step
        // that opened the review does not leave a locked editor with no
        // review. A decision of the user during the step can end the
        // review: then the branch has nothing to show.
        if ((changed || first !== undefined) && session.current() === review) {
          afterAgentChange();
        }
      }
    },
  };
}

/** The decisions of the user on the open review, also while the agent works. */
function reviewDecisions(
  branch: BranchDefinition,
  session: ReviewSession,
  store: { state: DocumentAgentState },
) {
  function decideAll(decision: "acceptAll" | "rejectAll"): DecisionResult {
    if (session.current() === undefined) {
      return { error: "outdated" };
    }
    branch[decision]();
    session.close();
    return {};
  }

  /** A decision on one area of the state that the caller read. */
  function decideArea(
    area: ReviewArea,
    decision: "accept" | "reject",
  ): DecisionResult {
    const state = store.state;
    if (state.status !== "reviewing" || !state.areas.includes(area)) {
      return { error: "outdated" };
    }
    branch[decision](area.id);
    session.afterChange();
    return {};
  }

  return {
    /**
     * Accepts the changes of one area of the current state: they go into
     * the document as one step of the undo history. The review ends after
     * the last area.
     */
    accept: (area: ReviewArea) => decideArea(area, "accept"),
    /** Rejects the changes of one area of the current state. The review ends after the last area. */
    reject: (area: ReviewArea) => decideArea(area, "reject"),
    /** Accepts each change of the agent, and ends the review. */
    acceptAll: () => decideAll("acceptAll"),
    /** Rejects each change of the agent, and ends the review. */
    rejectAll: () => decideAll("rejectAll"),
  };
}

/**
 * After a change from outside the extension (see `onDocumentChange` of the
 * branch), the state gets the areas again. Thus a decision on an old area is
 * outdated, and the review ends if no change is left. The same areas keep
 * their state: a card keeps its area. Gives the function that ends it.
 */
function followDocumentChanges(
  branch: BranchDefinition,
  session: ReviewSession,
  store: { state: DocumentAgentState },
): () => void {
  return branch.onDocumentChange(() => {
    if (
      session.current() === undefined ||
      sameAreas(store.state, branch.areas())
    ) {
      return;
    }
    session.afterChange();
  });
}

/** True if the state has these areas: each one with the same number, reasons and last block. */
function sameAreas(
  state: DocumentAgentState,
  areas: readonly ReviewArea[],
): boolean {
  // An area is JSON.
  return (
    state.status === "reviewing" &&
    JSON.stringify(state.areas) === JSON.stringify(areas)
  );
}
