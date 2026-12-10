import { Hono } from "hono";

// REVIEW: a decision to check (2 December, "the agent through our server").
// The change of each tool call of the document agent goes to YHub through
// this route, as a write of the user of the agent, with the reason of the
// tool call and the user who asked. YHub records the user of each write as
// the author (from its auth plugin), thus a tab that writes as its human
// user cannot make the agent the author. The other options were the human
// as the author with an attribute `source:ai`, or `agentTask` of YHub on
// this server (the agent runs on the server, and the server imports YHub,
// which has the AGPL license).
//
// This is a demo route: the dev auth of YHub takes the user from the query
// (`userid`), and the route takes the user who asked from the request. A
// real server checks that the human can write to the document, takes the
// human from the login, and writes with a credential of the agent user.

/** The YHub user of the document agent: the author of its changes. */
const AGENT_USER = "document-agent";

/** The YHub organization of the documents of the example: the route writes only into it. */
const ORG = "blocknote-document-agent";

/** A document ID or a branch name: letters, digits, "-" and "_". */
const NAME = /^[\w-]{1,100}$/;

/** The change of one tool call, as the request gives it. */
type AgentChange = {
  /** The ID of the YHub document in the organization of the example. */
  document: string;
  /** The branch of the document that is the suggestion document. */
  branch: string;
  /**
   * The Yjs update of the change, in base64, as YHub takes it: format V1.
   * For a V2 update, YHub answers 200 and drops the change.
   */
  update: string;
  /** The reason of the tool call. */
  reason: string;
  /** The user who sent the request to the agent. */
  promptBy: string;
};

/**
 * The route that writes the changes of the document agent into a branch of
 * a YHub document, at the YHub API `yhubUrl` (for example
 * `http://localhost:4453/api`). Without `yhubUrl`, the route answers 503.
 */
export function yhubRoute(yhubUrl: string | undefined) {
  const route = new Hono();

  route.post("/changes", async (c) => {
    if (yhubUrl === undefined || yhubUrl === "") {
      return c.json(
        { error: "The server has no YHub address (YHUB_URL)" },
        503,
      );
    }
    const change = changeOf(await c.req.text());
    if (change === undefined) {
      return c.json({ error: "The request is not a change of the agent" }, 400);
    }
    const url = new URL(`${yhubUrl}/ydoc/v1/${ORG}/${change.document}`);
    // AGENT-REVIEW (high): The request names the branch, thus this route
    // writes as the agent into each branch of each document of the
    // organization, also into `main` (no review), with each reason and
    // `promptBy` that the request gives. Nothing checks who sends the
    // request, and `cors()` of the server lets each origin call it. With the
    // dev authentication of YHub this gives no new right, but a reader who
    // copies this route next to a real login gets an open door that writes as
    // the agent. Probe:
    // prepared-iterations/candidates/opus-review/yhub-36/probeYhub36.test.ts.
    // Repair (about 10 lines): the server fixes the name of the branch, and
    // the readme says what a real app must add (check the user against the
    // document, `promptBy` from the login, a credential for the agent). Also:
    // a YHub that does not answer gives an unhandled 500 here, and the `fetch`
    // has no time limit.
    url.searchParams.set("branch", change.branch);
    url.searchParams.set("userid", AGENT_USER);
    // YHub takes a JSON body, with a byte field in base64. It records each
    // attribute of `customAttributions` as `insert:<k>` on the inserted
    // content and as `delete:<k>` on the deleted content of the update.
    const response = await fetch(url, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        update: change.update,
        customAttributions: [
          ...(change.reason === "" ? [] : [{ k: "reason", v: change.reason }]),
          { k: "promptBy", v: change.promptBy },
        ],
      }),
    });
    if (!response.ok) {
      // A fixed text: the answer of YHub can have internal data.
      return c.json({ error: "YHub did not take the change" }, 502);
    }
    return c.body(null, 204);
  });

  return route;
}

/** The change in the body of a request, or `undefined` for a body that is not a change. */
function changeOf(text: string): AgentChange | undefined {
  const body = jsonOf(text);
  if (body.error !== undefined) {
    return undefined;
  }
  const document = fieldOf(body.value, "document");
  const branch = fieldOf(body.value, "branch");
  const update = fieldOf(body.value, "update");
  const reason = fieldOf(body.value, "reason");
  const promptBy = fieldOf(body.value, "promptBy");
  if (
    typeof document !== "string" ||
    typeof branch !== "string" ||
    typeof update !== "string" ||
    typeof reason !== "string" ||
    typeof promptBy !== "string" ||
    !NAME.test(document) ||
    !NAME.test(branch) ||
    update === ""
  ) {
    return undefined;
  }
  return { document, branch, update, reason, promptBy };
}

/** The value of a JSON text, or an error for a text that is not JSON. */
function jsonOf(
  text: string,
): { error?: undefined; value: unknown } | { error: "not-json" } {
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    // `JSON.parse` throws only for a text that is not JSON.
    if (error instanceof SyntaxError) {
      return { error: "not-json" };
    }
    throw error;
  }
}

/** The field `name` of the body of a request, if the body has one. */
function fieldOf(body: unknown, name: string): unknown {
  if (typeof body === "object" && body !== null) {
    return Reflect.get(body, name);
  }
  return undefined;
}
