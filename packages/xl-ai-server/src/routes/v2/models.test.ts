import { afterEach, describe, expect, it, vi } from "vite-plus/test";

// The models of the document agent. The module reads the API keys when it
// loads, thus each test sets the keys and loads the module again. The list
// of the AI Gateway comes from the test: `loadModels` gets it as a
// function, and no test uses the network.

const KEYS = [
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "GOOGLE_API_KEY",
  "GROQ_API_KEY",
  "ALBERT_ETALAB_API_KEY",
  "AI_GATEWAY_API_KEY",
];

/** Loads the module of the models with only these API keys. */
async function modelsWithKeys(...keys: string[]) {
  vi.resetModules();
  for (const key of KEYS) {
    vi.stubEnv(key, keys.includes(key) ? "a key of the tests" : "");
  }
  return import("./models.js");
}

/** A model of the public list of the gateway. */
function entry(
  id: string,
  name: string,
  more: { type?: string; tags?: string[]; max_tokens?: number } = {},
) {
  return {
    id,
    name,
    owned_by: id.split("/")[0],
    type: more.type ?? "language",
    tags: more.tags ?? ["tool-use"],
    ...(more.max_tokens === undefined ? {} : { max_tokens: more.max_tokens }),
  };
}

/** The public list of the gateway, as the test gives it. */
const gatewayList = {
  object: "list",
  data: [
    entry("zai/glm-5", "GLM 5"),
    entry("zai/glm-5-batch", "GLM 5 (Batch)"),
    entry("anthropic/claude-haiku-5.5", "Claude Haiku 5.5"),
    entry("alibaba/qwen-3-14b", "Qwen3-14B", { max_tokens: 8192 }),
    entry("openai/gpt-6-luna", "GPT-6 Luna"),
    entry("meta/llama-old", "Llama Old", { tags: [] }),
    entry("openai/text-embedding", "Text Embedding", { type: "embedding" }),
    // An entry of a different type can have no tags and no output limit.
    {
      id: "alibaba/wan-video",
      name: "Wan Video",
      owned_by: "alibaba",
      type: "video",
    },
  ],
};

/** The list of the route for the UI. */
async function listOf(models: Awaited<ReturnType<typeof modelsWithKeys>>) {
  const response = await models.modelsRoute.request("/");
  expect(response.status).toBe(200);
  return response.json();
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the models of the document agent", () => {
  it("lists the built-in models whose API key the server has, and no gateway model without its key", async () => {
    const models = await modelsWithKeys(
      "ANTHROPIC_API_KEY",
      "ALBERT_ETALAB_API_KEY",
    );
    const fetchList = vi.fn(async () => ({ value: gatewayList }));

    await models.loadModels(fetchList);

    expect(fetchList).not.toHaveBeenCalled();
    expect(await listOf(models)).toEqual([
      {
        id: "anthropic/claude-haiku-5-5",
        name: "Claude Haiku 5.5 (Anthropic, web search)",
        creator: "anthropic",
        group: "built-in",
      },
      {
        id: "anthropic/claude-opus-5-5",
        name: "Claude Opus 5.5 (Anthropic, web search)",
        creator: "anthropic",
        group: "built-in",
      },
      {
        id: "albert/openai/gpt-oss-120b",
        name: "gpt-oss-120b (Albert)",
        creator: "openai",
        group: "built-in",
      },
      {
        id: "albert/mistralai/Ministral-3-8B-Instruct-2512",
        name: "Ministral 3 8B (Albert)",
        creator: "mistral",
        group: "built-in",
      },
    ]);
  });

  it("lists the tested gateway models with their upstream provider, then each other fitting model by company: a language model with the tag tool-use, and not a batch variant", async () => {
    const models = await modelsWithKeys("AI_GATEWAY_API_KEY");

    await models.loadModels(async () => ({ value: gatewayList }));

    expect(await listOf(models)).toEqual([
      {
        id: "gateway/anthropic/claude-haiku-5.5@anthropic",
        name: "Claude Haiku 5.5 (AI Gateway, anthropic)",
        creator: "anthropic",
        group: "tested",
      },
      {
        id: "gateway/openai/gpt-6-luna@openai",
        name: "GPT-6 Luna (AI Gateway, openai)",
        creator: "openai",
        group: "tested",
      },
      {
        id: "gateway/alibaba/qwen-3-14b",
        name: "Qwen3-14B",
        creator: "alibaba",
        group: "gateway",
      },
      {
        id: "gateway/zai/glm-5",
        name: "GLM 5",
        creator: "zai",
        group: "gateway",
      },
    ]);
  });

  it("gives the agent of each listed model, and no agent for a model that the server does not list", async () => {
    const models = await modelsWithKeys("OPENAI_API_KEY", "AI_GATEWAY_API_KEY");
    await models.loadModels(async () => ({ value: gatewayList }));

    expect(models.agentForModel("openai/gpt-6-luna")).toBeDefined();
    expect(models.agentForModel("gateway/zai/glm-5")).toBeDefined();
    expect(
      models.agentForModel("gateway/anthropic/claude-haiku-5.5@anthropic"),
    ).toBeDefined();
    // A built-in model without its key, a gateway model without the tag
    // tool-use, a batch variant, a tested model without its upstream
    // provider, and an unknown model.
    expect(models.agentForModel("anthropic/claude-haiku-5-5")).toBeUndefined();
    expect(models.agentForModel("gateway/meta/llama-old")).toBeUndefined();
    expect(models.agentForModel("gateway/zai/glm-5-batch")).toBeUndefined();
    expect(
      models.agentForModel("gateway/anthropic/claude-haiku-5.5"),
    ).toBeUndefined();
    expect(models.agentForModel("an/unknown-model")).toBeUndefined();
  });

  it("gives the same agent for each request of one gateway model", async () => {
    const models = await modelsWithKeys("AI_GATEWAY_API_KEY");
    await models.loadModels(async () => ({ value: gatewayList }));

    expect(models.agentForModel("gateway/zai/glm-5")).toBe(
      models.agentForModel("gateway/zai/glm-5"),
    );
  });

  it("throws for a gateway list that does not have the known form: the server then does not start", async () => {
    const models = await modelsWithKeys("AI_GATEWAY_API_KEY");

    await expect(
      models.loadModels(async () => ({ value: { data: [{ id: 1 }] } })),
    ).rejects.toThrow(
      "The list of the AI Gateway does not have the known form",
    );
    await expect(
      models.loadModels(async () => ({ value: "not a list" })),
    ).rejects.toThrow();
  });

  it("has only the built-in models if the gateway list does not load, and the log says it: the server starts", async () => {
    const models = await modelsWithKeys(
      "ANTHROPIC_API_KEY",
      "AI_GATEWAY_API_KEY",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await models.loadModels(async () => ({ error: "network-error" }));

    expect(
      (await listOf(models)).map((model: { group: string }) => model.group),
    ).toEqual(["built-in", "built-in"]);
    expect(warn).toHaveBeenCalledWith(
      "The list of the AI Gateway did not load (network-error): the server has only its built-in models.",
    );
    warn.mockRestore();
  });
});
