# Rich Text editor AI integration

This example shows the minimal setup to add AI integration to your BlockNote rich text editor.

The document agent of `@blocknote/xl-ai-lenses` changes the document with the tools of the markdown toolkit. The page keeps the chat and sends it to a stateless route of the server. The changes of the AI show as suggestions. You accept or reject them in the AI menu, or in the review panel below the editor.

Select some text and click the AI (stars) button, or type `/ai` anywhere in the editor to access AI functionality.

**Relevant Docs:**

- [Getting Stared with BlockNote AI](/docs/features/ai/getting-started)
- [Changing the Formatting Toolbar](/docs/react/components/formatting-toolbar)
- [Changing Slash Menu Items](/docs/react/components/suggestion-menus)
