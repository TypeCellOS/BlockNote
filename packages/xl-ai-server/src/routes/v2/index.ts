import { Hono } from "hono";

import { chatRoute } from "./chat.js";
import { chatPersistenceRoute } from "./chatPersistence.js";
import { documentPersistenceRoute } from "./documentPersistence.js";
import { modelPlaygroundRoute } from "./modelPlayground.js";
import { modelsRoute } from "./models.js";
import { regularRoute } from "./regular.js";

export { loadModels } from "./models.js";

/**
 * The routes of the document agent of `@blocknote/xl-ai-lenses`, for the
 * examples in `examples/09-ai`. The server mounts them at
 * `/ai/v2/document-agent`:
 *
 * - `POST /regular`: one model call of the agent, with the model of the
 *   server. The server keeps no chat (`regular.ts`).
 * - `POST /model-playground`: the same, with the model that the request
 *   names (`modelPlayground.ts`).
 * - `POST /chat`: one model call of the agent, in a chat that the server
 *   keeps (`chat.ts`).
 * - `POST /chats` and `GET /chats/:id`: a new chat, and the saved messages
 *   of a chat (`chatPersistence.ts`).
 * - `GET /documents/:id` and `PUT /documents/:id`: a document with its open
 *   changes (`documentPersistence.ts`).
 * - `GET /models`: the models that a request can name (`models.ts`).
 */
export const documentAgentRoute = new Hono();

documentAgentRoute.route("/regular", regularRoute);
documentAgentRoute.route("/model-playground", modelPlaygroundRoute);
documentAgentRoute.route("/chat", chatRoute);
documentAgentRoute.route("/chats", chatPersistenceRoute);
documentAgentRoute.route("/documents", documentPersistenceRoute);
documentAgentRoute.route("/models", modelsRoute);
