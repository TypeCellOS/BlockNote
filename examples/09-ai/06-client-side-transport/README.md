# AI Integration with ClientSideTransport

The standard setup is to have BlockNote AI call your server, which then calls an LLM of your choice. In this example, we show how you can use a client-side transport to make calls directly to your LLM provider.

The transport is code of the example (`src/clientSideTransport.ts`), not of `@blocknote/xl-ai-lenses`. It does the steps of a chat route in the browser: the document agent gets the tools and the instructions of the markdown toolkit, and the editor runs the tool calls.

To hide API keys of our LLM provider, we do still route calls through a proxy server using `fetchViaProxy` of `@blocknote/xl-ai` (this is optional).
