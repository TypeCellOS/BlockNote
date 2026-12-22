import type { Block, BlockNoteEditor, PartialBlock } from "@blocknote/core";
import { MockLanguageModelV4 } from "ai/test";

import type { DocumentAgentOptions } from "./client/documentAgentExtension.js";
import {
  DocumentAgentExtension,
  MarkedViewDocumentAgentExtension,
  type ProposalOptions,
} from "./client/proposal/index.js";
import type { DocumentAgentState } from "./client/documentAgentExtension.js";
import type { KeptProposal } from "./proposal/index.js";
import { suggestionsOf } from "./testUtil.js";
import {
  appChat,
  textAnswer,
  toolCallsAnswer,
  transportOf,
} from "./testUtilChat.js";
import {
  markdownToolImplementations,
  markdownToolkitImplementation,
} from "./markdown/index.js";

// Helpers for the tests of a review of a proposal in a mounted editor. A
// test makes the editor with its `setupEditor` fixture, with one of the two
// document agent extensions of the proposal (see `testUtilDisplay.ts`).

type Answer = ReturnType<typeof textAnswer>;

/**
 * The place where an app keeps the proposal of one document: here a
 * variable, with the options of the extension for it. As a database, it
 * gives a copy that went through JSON.
 */
export function appStore(kept?: KeptProposal) {
  let current = kept;
  /** The type of the last entry of each saved proposal. */
  const saves: string[] = [];
  const options: ProposalOptions & DocumentAgentOptions = {
    toolkit: markdownToolkitImplementation,
    initialProposal: storedCopy(kept),
    saveProposal(next) {
      current = next;
      saves.push(typesOf(next).at(-1) ?? "none");
    },
  };
  return { options, kept: () => current, saves };
}

/** The proposal as a database gives it: a copy that went through JSON. */
function storedCopy(kept: KeptProposal | undefined): KeptProposal | undefined {
  if (kept === undefined) {
    return undefined;
  }
  return JSON.parse(JSON.stringify(kept)) as KeptProposal;
}

/** The types of the entries of a kept proposal. */
export function typesOf(kept: KeptProposal | undefined): string[] {
  return (kept?.proposal.entries ?? []).map(({ type }) => type);
}

/**
 * The document agent of a mounted editor, and a chat with a model that
 * gives the answers.
 */
export function reviewerOf(
  editor: BlockNoteEditor<any, any, any>,
  answers: Answer[],
) {
  const agent =
    editor.getExtension(DocumentAgentExtension) ??
    editor.getExtension(MarkedViewDocumentAgentExtension);
  if (agent === undefined) {
    throw new Error("The editor has no document agent extension");
  }
  const model = new MockLanguageModelV4({ doStream: answers });
  const chat = appChat(agent.target, transportOf(model), {
    tools: markdownToolImplementations,
  });
  return { editor, agent, chat, model };
}

type Reviewer = ReturnType<typeof reviewerOf>;

/** The document that an app saved, as the content of a new editor. */
export function saved(document: Block<any, any, any>[]): PartialBlock[] {
  return document as PartialBlock[];
}

/** An answer of the model with one call of `editText`. */
export function edit(old: string, text: string, reason: string): Answer {
  return toolCallsAnswer({
    toolName: "editText",
    input: { old, new: text, reason },
  });
}

/** A change of each block, with a reason for each change: three areas. */
export function threeChanges(): Answer[] {
  return [
    edit("Title", "New title", "A clearer title."),
    edit("First paragraph.", "First text.", "A shorter first text."),
    edit("Second paragraph.", "Second text.", "A shorter text."),
    textAnswer("Done."),
  ];
}

/** What a user sees of a review: the state of the extension, and the suggestions in the editor. */
export function displayOf({
  editor,
  agent,
}: Pick<Reviewer, "editor" | "agent">) {
  return {
    state: agent.store.state,
    suggestions: suggestionsOf(editor.prosemirrorState.doc),
  };
}

/** The areas of the open review: of a reviewer, or of a state of its document agent. */
export function areasOf(review: Pick<Reviewer, "agent"> | DocumentAgentState) {
  const state = "agent" in review ? review.agent.store.state : review;
  if (state.status === "idle") {
    throw new Error("The state has no review");
  }
  return state.areas;
}

/**
 * The number and the reasons of each area of the open review. For a test of
 * the reasons: the last block of an area has its own tests (see
 * `reviewDisplay.browser.test.ts`).
 */
export function areaReasons(
  review: Pick<Reviewer, "agent"> | DocumentAgentState,
) {
  return areasOf(review).map(({ id, reasons }) => ({ id, reasons }));
}
