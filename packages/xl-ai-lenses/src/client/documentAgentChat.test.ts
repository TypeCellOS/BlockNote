import type { Chat } from "@ai-sdk/react";
import type { InferUITools, UIMessage } from "ai";
import { describe, expectTypeOf } from "vite-plus/test";

import type { DocumentAgentDataTypes } from "../definitions/index.js";
import type { markdownToolDefinitions } from "../markdown/definitions/index.js";
import type { DocumentAgentChat } from "./documentAgentChat.js";

// Type tests: the type-aware lint checks each claim, and a wrong claim is
// an error of the compiler. At runtime, each test passes.

type Tools = InferUITools<typeof markdownToolDefinitions>;

/** The message type of an app with the data types and the tools of the document agent. */
type AgentMessage = UIMessage<unknown, DocumentAgentDataTypes, Tools>;

describe("DocumentAgentChat", () => {
  it("accepts a chat whose message type has the data types of the document agent, also with data types and tools of the app", () => {
    expectTypeOf<DocumentAgentChat<AgentMessage>>().not.toBeNever();
    expectTypeOf<
      DocumentAgentChat<
        UIMessage<
          unknown,
          DocumentAgentDataTypes & { progress: { percent: number } },
          Tools
        >
      >
    >().not.toBeNever();
    expectTypeOf<
      DocumentAgentChat<
        UIMessage<
          unknown,
          DocumentAgentDataTypes,
          Tools & { searchWeb: { input: { query: string }; output: string } }
        >
      >
    >().not.toBeNever();
  });

  it("accepts an untyped chat: its data parts have the data type `unknown`", () => {
    expectTypeOf<DocumentAgentChat<UIMessage>>().not.toBeNever();
  });

  it("refuses a chat whose message type has no data types", () => {
    expectTypeOf<
      DocumentAgentChat<UIMessage<unknown, never, Tools>>
    >().toBeNever();
  });

  it("accepts a `Chat` of `@ai-sdk/react`", () => {
    expectTypeOf<Chat<AgentMessage>>().toExtend<
      DocumentAgentChat<AgentMessage>
    >();
  });
});
