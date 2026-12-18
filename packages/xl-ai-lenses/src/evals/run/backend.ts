/// <reference types="node" />
import {
  convertToModelMessages,
  pipeUIMessageStreamToResponse,
  safeValidateUIMessages,
  ToolLoopAgent,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

import {
  type DocumentAgentDataTypes,
  documentAgentDataSchemas,
} from "../../definitions/index.js";
import { EVAL_BACKEND_PORT } from "./backendUrl.js";
import { modelCallMetadata } from "./modelCalls.js";
import { languageModel } from "./models.js";
import { toolkitNamed } from "./variants.js";

// The backend of the evals: the chat route of an app, in a small server
// that an eval run starts and stops itself (see `globalSetup.ts`). It runs
// in Node and has the key of the gateway. The editor of a case is in the
// browser and
// runs the tools, as in an app.
//
// The route makes the steps of a chat route (see
// `markdownToolkitDefinition`), as the route of the demo AI server
// (`packages/xl-ai-server`). The differences are for the evals: a request
// names its variant (the toolkit and the model of the agent, see
// `chatUrl`), the stream has the measurements of each model call, and an
// error has its real text.

/**
 * Starts the backend on the port of the evals. Returns the function that
 * stops it.
 */
export async function startEvalBackend(): Promise<() => Promise<void>> {
  async function chat(request: IncomingMessage, response: ServerResponse) {
    const variant = new URL(request.url ?? "", "http://localhost").searchParams;
    const toolkit = toolkitNamed(variant.get("toolkit") ?? "");
    const lookup = languageModel(variant.get("model") ?? "");
    // The setup of a run checks its variants before the first request.
    if (toolkit === undefined || lookup.error !== undefined) {
      response.writeHead(400).end(lookup.error ?? "Unknown toolkit.");
      return;
    }
    const agent = new ToolLoopAgent({
      model: lookup.model,
      providerOptions: lookup.providerOptions,
      tools: toolkit.definition.tools,
      instructions: toolkit.definition.instructions,
      // A write of the full document needs sufficient output tokens for the
      // document.
      maxOutputTokens: 16000,
      // No second attempt for a model call that the provider refuses (the
      // default is two). A retry hides the problem, and its wait is in the
      // time of the request but in no model call. Without it, the request
      // fails, the trial is not scored, and the report shows the problem.
      maxRetries: 0,
    });
    const { messages } = JSON.parse(await bodyOf(request));
    // The model call stops when the eval stops the request.
    const stopped = new AbortController();
    response.on("close", () => stopped.abort());
    // The steps of a chat route (see `markdownToolkitDefinition`), as in the
    // route of the demo AI server: the check of the messages, then the
    // messages for the model, then the stream of the agent. The eval chat
    // sends only valid messages: a refusal is a defect of the eval code.
    const validated = await safeValidateUIMessages<
      UIMessage<unknown, DocumentAgentDataTypes>
    >({ messages, tools: agent.tools, dataSchemas: documentAgentDataSchemas });
    if (!validated.success) {
      throw validated.error;
    }
    const prompt = await convertToModelMessages<
      UIMessage<unknown, DocumentAgentDataTypes>
    >(validated.data, {
      tools: agent.tools,
      ignoreIncompleteToolCalls: true,
      convertDataPart: toolkit.definition.convertDataPart,
    });
    const result = await agent.stream({ prompt, abortSignal: stopped.signal });
    await pipeUIMessageStreamToResponse({
      response,
      stream: toUIMessageStream({
        stream: result.stream,
        tools: agent.tools,
        originalMessages: validated.data,
        messageMetadata: modelCallMetadata,
        // The default is a fixed text for each error. An eval must show a
        // failure of the provider as what it is. This is not a route of an
        // app: the text goes only to the result file of the eval.
        onError: (error) =>
          error instanceof Error ? error.message : String(error),
      }),
    });
  }

  /**
   * Answers one request of the chat route. An error that is not from a
   * model call is a defect of this code or of the AI SDK. Then only this
   * request fails, with the error in the terminal. The run goes on, and its
   * report has the trial as not scored.
   */
  async function answer(request: IncomingMessage, response: ServerResponse) {
    try {
      await chat(request, response);
    } catch (error: unknown) {
      // eslint-disable-next-line no-console
      console.error(error);
      response.destroy();
    }
  }

  const server = createServer((request, response) => {
    // The page of the browser tests has a different origin.
    response.setHeader("access-control-allow-origin", "*");
    response.setHeader("access-control-allow-headers", "*");
    if (request.method === "OPTIONS") {
      response.writeHead(204).end();
      return;
    }
    void answer(request, response);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(EVAL_BACKEND_PORT, "127.0.0.1", resolve);
  });
  return () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
}

/** The body of a request as text. */
async function bodyOf(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}
