import {
  type Block,
  type BlockNoteEditor,
  createExtension,
  createStore,
} from "@blocknote/core";
import type { AbstractChat, UIMessage } from "ai";

import { sendMessageWithDocument, type ToolTarget } from "../tools/index.js";
import type { BranchDefinition } from "./branch.js";

// The document agent in an editor: the review of the changes of the agent.
// The app has the chat of the agent (a `Chat` of the AI SDK). The extension
// keeps the review of one editor, and a branch (the parameter of the
// extension) keeps the changes of the agent.
//
// The states of a review:
// - `idle`: no review is open.
// - `running`: a run is in progress, from a request of the user to the end
//   of its last model call. The agent changes the branch.
// - `reviewing`: the run ended, and the branch has changes. The user can
//   decide on them. A new request continues the same branch.

/** The state of the review of one editor (see the states above). */
export type DocumentAgentState = {
  status: "idle" | "running" | "reviewing";
};

/**
 * Makes the document agent extension for one kind of branch. `createBranch`
 * gets the editor of the extension.
 *
 * An app gives the `target` of the extension to `runChatToolCall` in the
 * `onToolCall` of its chat, and sends each request of the user with `send`.
 *
 * @internal
 */
export function createDocumentAgentExtension(
  createBranch: (editor: BlockNoteEditor<any, any, any>) => BranchDefinition,
) {
  return createExtension(({ editor }) => {
    const branch = createBranch(editor);
    const store = createStore<DocumentAgentState>({ status: "idle" });
    let review: Review | undefined;

    const target = reviewTarget(branch, () => review);

    function publish() {
      store.setState({ status: statusOf(review) });
    }

    function endReview() {
      branch.endReview();
      review?.release();
      review = undefined;
      publish();
    }

    /**
     * Sends a request of the user to the agent, with the current document
     * (see `sendMessageWithDocument`), and returns at the end of the run.
     * Use it in the place of `chat.sendMessage`. A stop of the chat
     * (`chat.stop()`) ends the run.
     *
     * Throws if a run is in progress.
     */
    async function send<Message extends UIMessage>(
      chat: AbstractChat<Message>,
      message: { text: string },
    ): Promise<void> {
      if (review?.running === true) {
        throw new Error("A run of the agent is in progress");
      }
      // A request during a review continues the branch of that review.
      const current = (review ??= startReview(editor, branch));
      current.running = true;
      publish();
      try {
        // This ends after the last model call of the request: the chat sends
        // the next request itself when each tool call has its output.
        await sendMessageWithDocument(chat, target, message);
      } finally {
        current.running = false;
        if (branch.hasChanges()) {
          publish();
        } else {
          endReview();
        }
      }
    }

    /** Applies a decision on all changes, and ends the review. */
    function decide(apply: () => void) {
      if (review === undefined || review.running) {
        throw new Error(
          "The changes of the agent have no review that the user can decide on",
        );
      }
      apply();
      endReview();
    }

    return {
      key: "documentAgent",
      blockNoteExtensions: branch.extensions,
      store,
      target,
      send,
      /** Accepts each change of the agent, and ends the review. Throws if no run ended. */
      acceptAll() {
        decide(() => branch.acceptAll());
      },
      /** Rejects each change of the agent, and ends the review. Throws if no run ended. */
      rejectAll() {
        decide(() => branch.rejectAll());
      },
      /**
       * The document of the editor without the open changes of the agent.
       * An app saves this document, not `editor.document`.
       */
      mainDocument(): Block<any, any, any>[] {
        return review === undefined ? editor.document : branch.mainDocument();
      },
    } as const;
  });
}

/** An open review: its target, the release of its lock, and if a run is in progress. */
type Review = { target: ToolTarget; release: () => void; running: boolean };

function startReview(
  editor: BlockNoteEditor<any, any, any>,
  branch: BranchDefinition,
): Review {
  const target = branch.startReview();
  // The lock keeps the other locks and the editable state that the app set.
  const release = branch.readOnly ? editor.acquireEditingLock() : () => {};
  return { target, release, running: false };
}

/**
 * The target of the tool calls of the agent: the branch of the open
 * review. It shows the branch after each tool call that changed it.
 *
 * FUTURE: see if this is really needed?
 */
function reviewTarget(
  branch: BranchDefinition,
  openReview: () => Review | undefined,
): ToolTarget {
  return {
    async step(run, toolCallId) {
      const review = openReview();
      if (review?.running !== true) {
        throw new Error(
          "A tool call of the agent came while no run is in progress",
        );
      }
      let changed = false;
      const output = await review.target.step((document) => {
        const result = run(document);
        changed = result.change !== undefined;
        return result;
      }, toolCallId);
      if (changed) {
        branch.show();
      }
      return output;
    },
  };
}

function statusOf(review: Review | undefined): DocumentAgentState["status"] {
  if (review === undefined) {
    return "idle";
  }
  return review.running ? "running" : "reviewing";
}
