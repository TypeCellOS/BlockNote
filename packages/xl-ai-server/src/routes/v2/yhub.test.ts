import { afterEach, describe, expect, vi } from "vite-plus/test";

import { yhubRoute } from "./yhub.js";

// The route that writes the changes of the document agent into YHub. The
// tests replace `fetch`: they examine the request to YHub, not YHub.

const change = {
  document: "doc-1",
  branch: "agent",
  update: "AQID",
  reason: "A clearer title, with a comma.",
  promptBy: "user-1",
};

function post(body: unknown, yhubUrl = "http://yhub.test/api") {
  return yhubRoute(yhubUrl).request("/changes", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Replaces `fetch` with a YHub that answers `status`, and gives the requests to it. */
function fakeYhub(status: number) {
  const requests: { url: string; method?: string; body: unknown }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    // The route gives `fetch` a URL and a JSON text.
    requests.push({
      url: input instanceof URL ? input.href : "not a URL",
      method: init?.method,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return new Response(null, { status });
  });
  return requests;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("yhubRoute", () => {
  it("writes the change into the branch as the user of the agent, with the reason and the user who asked", async () => {
    const requests = fakeYhub(200);

    const response = await post(change);

    expect(response.status).toBe(204);
    expect(requests).toEqual([
      {
        url: "http://yhub.test/api/ydoc/v1/blocknote-document-agent/doc-1?branch=agent&userid=document-agent",
        method: "PATCH",
        body: {
          update: "AQID",
          customAttributions: [
            { k: "reason", v: "A clearer title, with a comma." },
            { k: "promptBy", v: "user-1" },
          ],
        },
      },
    ]);
  });

  it("writes no reason for a tool call without a reason", async () => {
    const requests = fakeYhub(200);

    await post({ ...change, reason: "" });

    expect(requests[0]?.body).toEqual({
      update: "AQID",
      customAttributions: [{ k: "promptBy", v: "user-1" }],
    });
  });

  it("refuses a body that is not a change, and does not write", async () => {
    const requests = fakeYhub(200);

    const responses = await Promise.all([
      post("not JSON"),
      post({ ...change, update: undefined }),
      post({ ...change, document: "../other-org/doc" }),
      post({ ...change, branch: "a?b" }),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([400, 400, 400, 400]);
    expect(requests).toEqual([]);
  });

  it("answers 502 with a fixed text when YHub refuses the change", async () => {
    fakeYhub(403);

    const response = await post(change);

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: "YHub did not take the change",
    });
  });

  it("answers 503 without the address of YHub", async () => {
    const requests = fakeYhub(200);

    const response = await post(change, "");

    expect(response.status).toBe(503);
    expect(requests).toEqual([]);
  });
});
