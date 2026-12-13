# AI manual execution

This example runs a tool call of the markdown toolkit by hand, without a model: `agent.target.step` of the document agent runs `markdownToolImplementations.replaceRange`, and the change shows as a suggestion. After one second, the example accepts it. The document agent has no streamed input of a tool call: a change applies when its tool call is complete.

**Try it out:** Click "Update first block". Click it again: the tool call fails, because the document does not have its text any more, and the output shows the failure.
