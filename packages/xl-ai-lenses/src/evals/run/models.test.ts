import { afterEach, describe, expect, vi } from "vite-plus/test";

import { languageModel } from "./models.js";

describe("languageModel", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives the model of the gateway, with its upstream provider as the only one", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "a-key");

    expect(languageModel("openai/gpt-oss-120b@groq")).toMatchObject({
      model: { modelId: "openai/gpt-oss-120b" },
      providerOptions: { gateway: { only: ["groq"] } },
    });
  });

  it("gives an error for a model without its upstream provider", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "a-key");
    const error =
      "is not a model of the evals. Name a model of the gateway with its upstream provider after an @, for example openai/gpt-oss-120b@groq.";

    expect(languageModel("openai/gpt-oss-120b")).toEqual({
      error: `"openai/gpt-oss-120b" ${error}`,
    });
    expect(languageModel("openai/gpt-oss-120b@")).toEqual({
      error: `"openai/gpt-oss-120b@" ${error}`,
    });
  });

  it("gives an error if the environment does not have the key of the gateway", () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "");

    expect(languageModel("openai/gpt-6-luna@openai")).toEqual({
      error:
        "The evals call a real model. Set AI_GATEWAY_API_KEY in the environment of this command.",
    });
  });
});
