import { Hono } from "hono";

import { agentForModel } from "./models.js";
import { agentResponse } from "./regular.js";
import { jsonOf } from "./requestBody.js";

export const modelPlaygroundRoute = new Hono();

/**
 * The chat route of the document agent in which each request names its
 * model (the example `02-playground`). It is the route of `regular.ts`,
 * with the agent of the model of the request (see `models.ts`, and the
 * route `GET /models` for the models that a request can name). The page
 * keeps the chat, and the server keeps nothing.
 */
modelPlaygroundRoute.post("/", async (c) => {
  const request = requestOf(await c.req.text());
  if (request.error !== undefined) {
    return c.json(
      { error: "The body of the request is not JSON with a model" },
      400,
    );
  }
  const agent = agentForModel(request.model);
  if (agent === undefined) {
    return c.json(
      { error: "The request does not name a model of this server" },
      400,
    );
  }
  return agentResponse(agent, request.messages, c.req.raw.signal);
});

/**
 * The fields of the body of a request: its model, and its messages.
 * `not-a-request`: the body is not JSON, or it does not name a model.
 */
function requestOf(
  text: string,
):
  | { error?: undefined; model: string; messages: unknown }
  | { error: "not-a-request" } {
  const json = jsonOf(text);
  if (json.error !== undefined) {
    return { error: "not-a-request" };
  }
  const body = json.value;
  if (
    typeof body !== "object" ||
    body === null ||
    !("model" in body) ||
    typeof body.model !== "string"
  ) {
    return { error: "not-a-request" };
  }
  // `agentResponse` examines the messages.
  const messages = "messages" in body ? body.messages : undefined;
  return { model: body.model, messages };
}
