# AI document agent

This example shows the document agent of `@blocknote/xl-ai-lenses`: an AI agent that reads and changes the document as markdown, through the text lens. The agent keeps the data that markdown does not show, for example a text color. The changes of the agent show as suggestions, and the editor is read-only until you accept or reject them. With `?mode=direct` in the address, the changes go into the document at once, and one undo reverts one tool call.

**Try it out:** Type a request in the field below the editor, for example "Correct the spelling mistakes". Then click "Accept all" or "Reject all".

**The model:** The example sends each model call to the chat route of the BlockNote AI server (`packages/xl-ai-server`, the route `/ai/v2/document-agent/chat`). The editor runs the tool calls of the agent.

**Relevant Docs:**

- [Getting Started with BlockNote AI](/docs/features/ai/getting-started)
- [Chatbot Tool Usage of the AI SDK](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage)
