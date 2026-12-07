import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { bearerAuth } from "hono/bearer-auth";
import { cors } from "hono/cors";
import { existsSync, readFileSync } from "node:fs";
import { createSecureServer } from "node:http2";
import { Agent, setGlobalDispatcher } from "undici";
import { modelPlaygroundRoute } from "./routes/model-playground/index.js";
import { proxyRoute } from "./routes/proxy.js";
import { regularRoute } from "./routes/regular.js";
import { serverPersistenceRoute } from "./routes/serverPersistence.js";
import { documentAgentRoute, loadModels } from "./routes/v2/index.js";
import { yhubRoute } from "./routes/v2/yhub.js";

// make sure our fetch request uses HTTP/2
setGlobalDispatcher(
  new Agent({
    allowH2: true,
  }),
);

const app = new Hono();

app.use("/health", async (c) => {
  return c.json({ status: "ok" });
});

if (process.env.TOKEN?.length) {
  app.use("/ai/*", bearerAuth({ token: process.env.TOKEN }));
} else {
  // eslint-disable-next-line no-console
  console.warn("no token set, ai requests will not be secured");
}

app.use("/ai/*", cors());
app.route("/ai/regular", regularRoute);
app.route("/ai/proxy", proxyRoute);
app.route("/ai/server-persistence", serverPersistenceRoute);
app.route("/ai/model-playground", modelPlaygroundRoute);
app.route("/ai/v2/document-agent", documentAgentRoute);
app.route(
  "/ai/v2/document-agent/yhub",
  yhubRoute(process.env.YHUB_URL),
);

const http2 = existsSync("localhost.pem");

/** Starts the server on its port. */
function start() {
  serve(
    {
      fetch: app.fetch,
      createServer: http2 ? createSecureServer : undefined,

      serverOptions: {
        key: http2 ? readFileSync("localhost-key.pem") : undefined,
        cert: http2 ? readFileSync("localhost.pem") : undefined,
      },
      port: Number(process.env.PORT) || 3000,
    },
    (info) => {
      // eslint-disable-next-line no-console
      console.log(
        `Server is running on ${info.address}${info.port}, http2: ${http2}`,
      );
    },
  );
}

// The server starts after the models of the document agent are ready (see
// `routes/v2/models.ts`). With `AI_GATEWAY_API_KEY`, that step loads the
// list of the AI Gateway: if it does not load, the server starts with its
// built-in models. A list with a different form is a fault: the server then
// does not start, and Node shows the error.
void loadModels().then(start);
