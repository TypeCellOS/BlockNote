import { Hono } from "hono";

import { chatRoute } from "./chat.js";
import { chatPersistenceRoute } from "./chatPersistence.js";
import { documentPersistenceRoute } from "./documentPersistence.js";
import { modelsRoute } from "./models.js";

export { loadModels } from "./models.js";

/**
 * The routes of the document agent of `@blocknote/xl-ai-lenses`, for the
 * example `10-document-agent-ai-elements`. The server mounts them at
 * `/ai/v2/document-agent`:
 *
 * - `POST /chat`: one model call of the agent (`chat.ts`).
 * - `POST /chats` and `GET /chats/:id`: a new chat, and the saved messages
 *   of a chat (`chatPersistence.ts`).
 * - `GET /documents/:id` and `PUT /documents/:id`: a document with its open
 *   changes (`documentPersistence.ts`).
 * - `GET /models`: the models that a request can name (`models.ts`).
 *
 * The server mounts the route of the YHub example at
 * `/ai/v2/document-agent/yhub` with its YHub address (`yhub.ts`).
 */
export const documentAgentRoute = new Hono();

documentAgentRoute.route("/chat", chatRoute);
documentAgentRoute.route("/chats", chatPersistenceRoute);
documentAgentRoute.route("/documents", documentPersistenceRoute);
documentAgentRoute.route("/models", modelsRoute);
