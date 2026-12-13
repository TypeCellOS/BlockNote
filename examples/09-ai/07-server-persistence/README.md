# AI Integration with server LLM message persistence

This example shows how to setup to add AI integration while handling the LLM calls (in this case, using the Vercel AI SDK) on your server.

Instead of sending all messages, these are kept server-side. When the page opens, the server makes a new chat and gives its ID (`POST /ai/v2/document-agent/chats`). Each request names that chat, and sends only the part of the chat that the server can lack: the last turn with an answer of the agent, and the new message (`messagesToSend` of `@blocknote/xl-ai-lenses/client`). The chat route of the server (`/ai/v2/document-agent/chat`) adds that part to the chat that it keeps.
