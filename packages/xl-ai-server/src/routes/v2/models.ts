import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { markdownToolkitDefinition } from "@blocknote/xl-ai-lenses/server";
import {
  createGateway,
  type LanguageModel,
  ToolLoopAgent,
  type ToolLoopAgentSettings,
  type ToolSet,
} from "ai";
import { Hono } from "hono";

export const modelsRoute = new Hono();

/**
 * The models of the document agent: the models that a request can name,
 * and the agent of each one. A request always names its model (see the
 * route `GET /`): the server has no default model.
 *
 * - The built-in models (`builtInModels`): each one direct at its
 *   provider, with the API key of that provider.
 * - With `AI_GATEWAY_API_KEY`, each fitting model of the Vercel AI Gateway:
 *   a language model with the tag `tool-use` in the public list of the
 *   gateway, and not a batch variant. The server loads that list one time, before it starts (see
 *   `loadModels`).
 */

/**
 * A built-in model: its ID in a request, its name for the user, the
 * environment variable of its API key, and the function that makes the
 * model with that key, with the tools that its provider runs itself, if it
 * has them.
 */
type BuiltInModel = {
  id: string;
  name: string;
  creator: string;
  keyName: string;
  create: (apiKey: string) => {
    model: LanguageModel;
    providerTools?: ProviderTools;
  };
};

/**
 * Tools that the provider of a model runs itself, for example a web search:
 * the editor does not run them. `instructions` is the section of the
 * instructions about them.
 */
type ProviderTools = { tools: ToolSet; instructions: string };

// Setup your models. These are the models of the evals of
// `@blocknote/xl-ai-lenses`, each one direct at its provider, and two
// open-weight models of Albert, the AI API of the French administration
// (DINUM). The gateway does not have the models of Albert.
const builtInModels: BuiltInModel[] = [
  {
    id: "anthropic/claude-haiku-5-5",
    name: "Claude Haiku 5.5 (Anthropic, web search)",
    creator: "anthropic",
    keyName: "ANTHROPIC_API_KEY",
    create: (apiKey) => withWebSearch(apiKey, "claude-haiku-5-5"),
  },
  {
    id: "anthropic/claude-opus-5-5",
    name: "Claude Opus 5.5 (Anthropic, web search)",
    creator: "anthropic",
    keyName: "ANTHROPIC_API_KEY",
    create: (apiKey) => withWebSearch(apiKey, "claude-opus-5-5"),
  },
  {
    id: "openai/gpt-6-luna",
    name: "GPT-6 Luna (OpenAI)",
    creator: "openai",
    keyName: "OPENAI_API_KEY",
    create: (apiKey) => ({ model: createOpenAI({ apiKey })("gpt-6-luna") }),
  },
  {
    id: "google/gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash-Lite (Google)",
    creator: "google",
    keyName: "GOOGLE_API_KEY",
    create: (apiKey) => ({
      model: createGoogle({ apiKey })("gemini-3.1-flash-lite"),
    }),
  },
  {
    id: "groq/openai/gpt-oss-120b",
    name: "gpt-oss-120b (Groq)",
    creator: "openai",
    keyName: "GROQ_API_KEY",
    create: (apiKey) => ({
      model: createGroq({ apiKey })("openai/gpt-oss-120b"),
    }),
  },
  {
    id: "albert/openai/gpt-oss-120b",
    name: "gpt-oss-120b (Albert)",
    creator: "openai",
    keyName: "ALBERT_ETALAB_API_KEY",
    create: (apiKey) => ({ model: albert(apiKey)("openai/gpt-oss-120b") }),
  },
  {
    id: "albert/mistralai/Ministral-3-8B-Instruct-2512",
    name: "Ministral 3 8B (Albert)",
    creator: "mistral",
    keyName: "ALBERT_ETALAB_API_KEY",
    create: (apiKey) => ({
      model: albert(apiKey)("mistralai/Ministral-3-8B-Instruct-2512"),
    }),
  },
];

/**
 * A Claude model with the web search of Anthropic: Anthropic runs each
 * search, and the results come back in the answer of the model. The
 * version 20260318 filters the results with code before the model reads
 * them; Anthropic adds that code execution itself. A search costs extra
 * (see the pricing of the web search tool). An administrator can turn
 * web search off for the organization in the Claude Console.
 */
function withWebSearch(apiKey: string, modelId: string) {
  const anthropic = createAnthropic({ apiKey });
  return {
    model: anthropic(modelId),
    providerTools: {
      tools: {
        web_search: anthropic.tools.webSearch_20260318({ maxUses: 5 }),
      },
      instructions:
        "You can also search the web with web_search. Search only for facts that the request needs and that the document does not have, for example current facts. A search does not change the document: make each change with the tools of the document.",
    },
  };
}

/** The provider of Albert: an API in the form of the OpenAI API. */
function albert(apiKey: string) {
  return createOpenAICompatible({
    name: "albert",
    baseURL: "https://albert.api.etalab.gouv.fr/v1",
    apiKey,
  });
}

/**
 * The gateway models of the evals of `@blocknote/xl-ai-lenses` (see
 * `evals/EXPERIMENTS.md`), each with the upstream provider of the evals
 * after the `@`. The gateway then uses only that provider, as in the
 * evals: a different provider can give a different result.
 */
const TESTED_GATEWAY_MODELS = [
  "anthropic/claude-haiku-5.5@anthropic",
  "openai/gpt-6-luna@openai",
  "openai/gpt-oss-120b@groq",
  "google/gemini-3.1-flash-lite@google",
];

const GATEWAY_KEY = "AI_GATEWAY_API_KEY";

/** The public list of the models of the gateway: no key is necessary. */
const GATEWAY_LIST_URL = "https://ai-gateway.vercel.sh/v1/models";

/** The output tokens of an agent: a write of the full document needs sufficient tokens for the document. */
const MAX_OUTPUT_TOKENS = 16000;

/**
 * A model in the list for the UI (`GET /`). `group`: `built-in` for a
 * built-in model, `tested` for a gateway model of the evals, `gateway` for
 * each other fitting model of the gateway. `creator` is the company of the
 * model, for a list grouped by company.
 */
type ListedModel = {
  id: string;
  name: string;
  creator: string;
  group: "built-in" | "tested" | "gateway";
};

/** A fitting model of the gateway: what the server needs to make its agent. */
type GatewayModel = ListedModel & {
  /** The ID of the model in the gateway. */
  gatewayId: string;
  /** The one upstream provider of a tested model, as in the evals. */
  upstream?: string;
  maxOutputTokens: number;
};

/** The agent of each built-in model whose API key the server has, by its ID. */
const builtInAgents = new Map(
  builtInModels.flatMap(({ id, keyName, create }) => {
    const apiKey = process.env[keyName];
    if (apiKey === undefined || apiKey === "") {
      return [];
    }
    const { model, providerTools } = create(apiKey);
    return [[id, agentOf(model, providerTools)] as const];
  }),
);

/** The fitting models of the gateway, by their ID in a request. Empty until `loadModels`, and without `AI_GATEWAY_API_KEY`. */
let gatewayModels = new Map<string, GatewayModel>();

/** The agent of each gateway model that a request named. */
const gatewayAgents = new Map<string, ToolLoopAgent<never, ToolSet>>();

/**
 * Loads the fitting models of the gateway, if the server has
 * `AI_GATEWAY_API_KEY`: call it one time, before the server takes
 * requests. `fetchList` gives the public list of the gateway; a test gives
 * its own list.
 *
 * If the list does not load (the gateway does not answer, or it answers
 * with an error status), the server has only its built-in models, and the
 * log says it. Throws for a list that does not have the expected form: a
 * fault. The server then does not start.
 */
export async function loadModels(
  fetchList: () => Promise<GatewayList> = fetchGatewayList,
): Promise<void> {
  const apiKey = process.env[GATEWAY_KEY];
  if (apiKey === undefined || apiKey === "") {
    return;
  }
  const list = await fetchList();
  if (list.error !== undefined) {
    // eslint-disable-next-line no-console
    console.warn(
      `The list of the AI Gateway did not load (${list.error}): the server has only its built-in models.`,
    );
    return;
  }
  gatewayModels = gatewayModelsOf(list.value);
  gatewayAgents.clear();
}

/**
 * The public list of the models of the gateway as JSON, or why it did not
 * load: `network-error` (the request did not arrive) or the error status
 * of the answer.
 */
type GatewayList =
  | { error?: undefined; value: unknown }
  | { error: "network-error" | `status ${number}` };

/** The public list of the models of the gateway (see `GatewayList`). */
async function fetchGatewayList(): Promise<GatewayList> {
  let response: Response;
  try {
    response = await fetch(GATEWAY_LIST_URL);
  } catch (error) {
    // `fetch` rejects with a `TypeError` when the request does not arrive.
    if (error instanceof TypeError) {
      return { error: "network-error" };
    }
    throw error;
  }
  if (!response.ok) {
    return { error: `status ${response.status}` };
  }
  return { value: await response.json() };
}

/**
 * The fitting models of the public list of the gateway, by their ID in a
 * request: each language model with the tag `tool-use`, and not a batch
 * variant. A tested model
 * (`TESTED_GATEWAY_MODELS`) is in the list one time, with its upstream
 * provider. Throws for a list with a different form.
 */
function gatewayModelsOf(list: unknown): Map<string, GatewayModel> {
  const fitting = entriesOf(list).filter(
    (entry) =>
      entry.type === "language" &&
      (entry.tags ?? []).includes("tool-use") &&
      // A batch variant cannot answer a streaming chat. The list has no
      // field that marks it: only its ID (and its name, "(Batch)").
      !entry.id.endsWith("-batch"),
  );
  const byId = new Map(fitting.map((entry) => [entry.id, entry]));
  const models = new Map<string, GatewayModel>();
  for (const tested of TESTED_GATEWAY_MODELS) {
    const [gatewayId, upstream] = tested.split("@");
    const entry = byId.get(gatewayId);
    if (entry !== undefined) {
      const id = `gateway/${tested}`;
      models.set(id, {
        ...modelOf(entry),
        id,
        name: `${entry.name} (AI Gateway, ${upstream})`,
        group: "tested",
        upstream,
      });
      byId.delete(gatewayId);
    }
  }
  const others = [...byId.values()].sort(
    (one, two) =>
      one.owned_by.localeCompare(two.owned_by) ||
      one.name.localeCompare(two.name),
  );
  for (const entry of others) {
    const model = modelOf(entry);
    models.set(model.id, model);
  }
  return models;
}

/**
 * A model of the gateway list, with the fields that the server uses. An
 * entry of a different type (for example a video model) can have no
 * `tags`, and an entry can have no `max_tokens`.
 */
type GatewayListEntry = {
  id: string;
  name: string;
  owned_by: string;
  type: string;
  tags?: string[] | null;
  max_tokens?: number | null;
};

/** A fitting model of the gateway list, as a model in the group `gateway`. */
function modelOf(entry: GatewayListEntry): GatewayModel {
  return {
    id: `gateway/${entry.id}`,
    name: entry.name,
    creator: entry.owned_by,
    group: "gateway",
    gatewayId: entry.id,
    maxOutputTokens: Math.min(
      MAX_OUTPUT_TOKENS,
      entry.max_tokens ?? MAX_OUTPUT_TOKENS,
    ),
  };
}

/** The entries of the gateway list. Throws for a list with a different form. */
function entriesOf(list: unknown): GatewayListEntry[] {
  const data =
    typeof list === "object" && list !== null && "data" in list
      ? list.data
      : undefined;
  if (!Array.isArray(data) || !data.every(isEntry)) {
    throw new Error("The list of the AI Gateway does not have the known form");
  }
  return data;
}

function isEntry(value: unknown): value is GatewayListEntry {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string" &&
    "owned_by" in value &&
    typeof value.owned_by === "string" &&
    "type" in value &&
    typeof value.type === "string" &&
    (!("tags" in value) || value.tags === null || Array.isArray(value.tags)) &&
    (!("max_tokens" in value) ||
      value.max_tokens === null ||
      typeof value.max_tokens === "number")
  );
}

/**
 * The agent of a model: the model, with the tools and the instructions of
 * the markdown toolkit, and the tools that its provider runs.
 */
function agentOf(
  model: LanguageModel,
  providerTools?: ProviderTools,
  settings?: Pick<
    ToolLoopAgentSettings<never, ToolSet>,
    "providerOptions" | "maxOutputTokens"
  >,
): ToolLoopAgent<never, ToolSet> {
  return new ToolLoopAgent<never, ToolSet>({
    model,
    tools: { ...markdownToolkitDefinition.tools, ...providerTools?.tools },
    instructions:
      providerTools === undefined
        ? markdownToolkitDefinition.instructions
        : `${markdownToolkitDefinition.instructions}\n\n${providerTools.instructions}`,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    ...settings,
  });
}

/**
 * The agent of the model with this ID, or `undefined` if the server does
 * not have that model: an unknown ID, a built-in model without its key, or
 * a gateway model without `AI_GATEWAY_API_KEY`.
 */
export function agentForModel(
  id: string,
): ToolLoopAgent<never, ToolSet> | undefined {
  const builtIn = builtInAgents.get(id);
  if (builtIn !== undefined) {
    return builtIn;
  }
  const model = gatewayModels.get(id);
  if (model === undefined) {
    return undefined;
  }
  let agent = gatewayAgents.get(id);
  if (agent === undefined) {
    const gateway = createGateway({ apiKey: process.env[GATEWAY_KEY] });
    agent = agentOf(gateway(model.gatewayId), undefined, {
      maxOutputTokens: model.maxOutputTokens,
      // Only the upstream provider of the evals: no other one as a fallback.
      providerOptions:
        model.upstream === undefined
          ? undefined
          : { gateway: { only: [model.upstream] } },
    });
    gatewayAgents.set(id, agent);
  }
  return agent;
}

// The models that a request can name: the built-in models with a key, in
// the sequence of `builtInModels`, then the tested gateway models, then each
// other fitting gateway model, by company.
modelsRoute.get("/", (c) => {
  const builtIn: ListedModel[] = builtInModels
    .filter(({ id }) => builtInAgents.has(id))
    .map(({ id, name, creator }) => ({
      id,
      name,
      creator,
      group: "built-in",
    }));
  const gateway: ListedModel[] = [...gatewayModels.values()].map(
    ({ id, name, creator, group }) => ({ id, name, creator, group }),
  );
  return c.json([...builtIn, ...gateway]);
});
