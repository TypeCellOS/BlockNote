/// <reference types="node" />
import { gateway, type LanguageModel, type ToolLoopAgentSettings } from "ai";

// The models of the evals. Each model call goes through the Vercel AI
// Gateway: one key (`AI_GATEWAY_API_KEY`) and one bill for the models of
// each company, and the cost of each model call comes with its response.
// This file runs in Node only: the backend of the evals has the key.
//
// The gateway has more than one upstream provider for most models (seven
// for `openai/gpt-oss-120b`), and it chooses one by itself. An eval must
// not let it choose, because a different provider can give a different
// result. Thus a run names a model with its upstream provider after an
// `@`, and the gateway uses only that one:
//
//   anthropic/claude-haiku-5.5@anthropic
//   openai/gpt-oss-120b@groq

const KEY = "AI_GATEWAY_API_KEY";

/**
 * The model of the gateway with this ID (`creator/model@upstream`), with
 * the options that keep the gateway to that upstream provider. An ID
 * without its upstream provider, and a run without the key of the gateway
 * in the environment, are errors of the person who starts the run.
 */
export function languageModel(id: string):
  | {
      error?: undefined;
      model: LanguageModel;
      providerOptions: NonNullable<ToolLoopAgentSettings["providerOptions"]>;
    }
  | { error: string } {
  const at = id.lastIndexOf("@");
  const upstream = id.slice(at + 1);
  if (at <= 0 || upstream === "") {
    return {
      error: `"${id}" is not a model of the evals. Name a model of the gateway with its upstream provider after an @, for example openai/gpt-oss-120b@groq.`,
    };
  }
  if (process.env[KEY] === undefined || process.env[KEY] === "") {
    return {
      error: `The evals call a real model. Set ${KEY} in the environment of this command.`,
    };
  }
  return {
    model: gateway(id.slice(0, at)),
    // Only this upstream provider: no other one as a fallback.
    providerOptions: { gateway: { only: [upstream] } },
  };
}
