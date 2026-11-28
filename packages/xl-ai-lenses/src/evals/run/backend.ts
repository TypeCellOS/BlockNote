/// <reference types="node" />
import { pipeAgentUIStreamToResponse, ToolLoopAgent } from "ai";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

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
// The route is the agent form of the AI SDK, as the example route of the
// demo AI server (`packages/xl-ai-server`). The differences are for the
// evals: a request names its variant (the toolkit and the model of the
// agent, see `chatUrl`), the stream has the measurements of each model
// call, and an error has its real text.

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
      tools: toolkit.tools,
      instructions: toolkit.instructions,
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
    await pipeAgentUIStreamToResponse({
      response,
      agent,
      uiMessages: messages,
      abortSignal: stopped.signal,
      messageMetadata: modelCallMetadata,
      // The default is a fixed text for each error. An eval must show a
      // failure of the provider as what it is. This is not a route of an
      // app: the text goes only to the result file of the eval.
      onError: (error) =>
        error instanceof Error ? error.message : String(error),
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
