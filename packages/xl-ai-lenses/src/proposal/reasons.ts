import { UnreachableCaseError } from "@blocknote/core";
import type { BlockOperation, LensBlock } from "@blocknote/xl-ai/text-lens";

import { openEntries } from "./log.js";
import type { Proposal } from "./types.js";

/**
 * The reasons of these tool calls of the open review (their IDs), in the
 * sequence of the tool calls, each reason one time. A tool call without a
 * reason gives none.
 */
export function reasonsOf(
  proposal: Proposal,
  toolCallIds: readonly string[],
): string[] {
  const reasons: string[] = [];
  for (const entry of openEntries(proposal)) {
    if (
      entry.type === "tool-call" &&
      entry.reason !== "" &&
      toolCallIds.includes(entry.toolCallId) &&
      !reasons.includes(entry.reason)
    ) {
      reasons.push(entry.reason);
    }
  }
  return reasons;
}

/**
 * The IDs of the blocks that an operation is for: an inserted block with
 * its children.
 */
export function blockIdsOf(operation: BlockOperation): string[] {
  switch (operation.type) {
    case "insert":
      return idsOf(operation.block);
    case "update":
    case "move":
    case "delete":
      return [operation.id];
    default:
      throw new UnreachableCaseError(operation);
  }
}

function idsOf(block: LensBlock): string[] {
  return [block.id, ...block.children.flatMap(idsOf)];
}
