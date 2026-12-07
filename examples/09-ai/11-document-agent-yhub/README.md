# AI document agent on YHub

This example shows the document agent of `@blocknote/xl-ai-lenses` on a document of Yjs 14 in [YHub](https://github.com/yjs/yhub). The changes of the agent are suggestions in a branch of the document. The BlockNote AI server writes each change into the branch as the YHub user of the agent, with the reason of the tool call, and YHub keeps the author and the reason. Thus the review panel shows the reasons also after a reload and in a second tab.

**Try it out:** Select text and click "Edit with AI", or type "/" and select "Ask AI", and ask for a change, for example "Correct the spelling mistakes". Accept or reject each change on its card. The address has the ID of the document (`?doc=`): open it in a second tab, and reload the tab after a run to see the suggestions with their reasons.

**Setup:** The example needs a YHub server and the BlockNote AI server with the same YHub. Give the YHub API to the page in `VITE_BLOCKNOTE_YHUB_URL` (for example `http://localhost:4453/api`) and to the AI server in `YHUB_URL`. YHub must allow the origin of the page (CORS). The example uses the dev authentication of YHub, which takes the user from the `userid` parameter: use it only with a YHub for tests.

**Not in this example:** The chat route of the server keeps the chat of the tab by the ID that the server gave it, but the page does not load it again: after a reload, the tab has a new chat. A tab with an open review follows the runs and the decisions of the other tabs, with the reasons. A tab without a review (it loaded the document before the first run) shows the suggestions only when it loads the document again: until then it shows the main document, and its user can edit it. An accept writes into the main document as the user of the tab.

**Relevant Docs:**

- [Getting Started with BlockNote AI](/docs/features/ai/getting-started)
- [Collaboration](/docs/features/collaboration)
- [YHub](https://github.com/yjs/yhub)
