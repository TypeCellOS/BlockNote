// The IDs of the models of the BlockNote AI server
// (`packages/xl-ai-server/src/routes/v2/models.ts`). The server has a model
// only if it has the API key of its provider. With `AI_GATEWAY_API_KEY`, the
// server also has each model of the Vercel AI Gateway that can call tools,
// as `gateway/<ID of the model in the gateway>`.
export const AI_MODELS = [
  "anthropic/claude-haiku-5-5",
  "anthropic/claude-opus-5-5",
  "openai/gpt-6-luna",
  "google/gemini-3.1-flash-lite",
  "groq/openai/gpt-oss-120b",
  "albert/openai/gpt-oss-120b",
  "albert/mistralai/Ministral-3-8B-Instruct-2512",
  "gateway/anthropic/claude-haiku-5.5@anthropic",
  "gateway/openai/gpt-6-luna@openai",
  "gateway/openai/gpt-oss-120b@groq",
  "gateway/google/gemini-3.1-flash-lite@google",
];
