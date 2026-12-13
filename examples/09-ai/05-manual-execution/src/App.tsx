import { BlockNoteEditor } from "@blocknote/core";
import "@blocknote/core/fonts/inter.css";
import { en } from "@blocknote/core/locales";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useCreateBlockNote, useExtension } from "@blocknote/react";
import {
  markdownToolImplementations,
  markdownToolkitImplementation,
} from "@blocknote/xl-ai-lenses";
import { DocumentAgentExtension } from "@blocknote/xl-ai-lenses/client";
import { en as aiEn } from "@blocknote/xl-ai-lenses/locales";
import "@blocknote/xl-ai-lenses/style.css";
import type { UIMessage } from "ai";
import { useState } from "react";

import "./styles.css";

// The messages of a run in which the agent read the document of the editor.
// A tool of the markdown toolkit changes the document only if the agent saw
// its current text: the tool finds the read in the messages of the run.
function messagesWithRead(editor: BlockNoteEditor<any, any, any>): UIMessage[] {
  const read = markdownToolImplementations.readDocument(editor, {}, []).output;
  return [
    {
      id: "read",
      role: "user",
      parts: [{ type: "data-document", data: read }],
    },
  ];
}

export default function App() {
  // Creates a new editor instance.
  const editor = useCreateBlockNote({
    dictionary: {
      ...en,
      ai: aiEn, // add default translations for the AI extension
    },
    // Register the document agent, with the markdown toolkit (the tools
    // that the editor runs)
    extensions: [
      DocumentAgentExtension({ toolkit: markdownToolkitImplementation }),
    ],
    // We set some initial content for demo purposes
    initialContent: [
      {
        type: "heading",
        props: {
          level: 1,
        },
        content: "Open source software",
      },
      {
        type: "paragraph",
        content:
          "Open source software refers to computer programs whose source code is made available to the public, allowing anyone to view, modify, and distribute the code. This model stands in contrast to proprietary software, where the source code is kept secret and only the original creators have the right to make changes. Open projects are developed collaboratively, often by communities of developers from around the world, and are typically distributed under licenses that promote sharing and openness.",
      },
      {
        type: "paragraph",
        content:
          "One of the primary benefits of open source is the promotion of digital autonomy. By providing access to the source code, these programs empower users to control their own technology, customize software to fit their needs, and avoid vendor lock-in. This level of transparency also allows for greater security, as anyone can inspect the code for vulnerabilities or malicious elements. As a result, users are not solely dependent on a single company for updates, bug fixes, or continued support.",
      },
      {
        type: "paragraph",
        content:
          "Additionally, open development fosters innovation and collaboration. Developers can build upon existing projects, share improvements, and learn from each other, accelerating the pace of technological advancement. The open nature of these projects often leads to higher quality software, as bugs are identified and fixed more quickly by a diverse group of contributors. Furthermore, using open source can reduce costs for individuals, businesses, and governments, as it is often available for free and can be tailored to specific requirements without expensive licensing fees.",
      },
    ],
  });
  const agent = useExtension(DocumentAgentExtension, { editor });
  // The output of the last tool call, as the agent would get it.
  const [output, setOutput] = useState<string>();

  // Renders the editor instance using a React component.
  return (
    <div>
      <BlockNoteView editor={editor} />

      <div className={"edit-buttons"}>
        <button
          className={"edit-button"}
          onClick={async () => {
            // Runs one tool call of the markdown toolkit, without a model:
            // the change of the first paragraph shows as a suggestion. The
            // second argument is the ID of the tool call.
            const result = await agent.target.step(
              (editor) =>
                markdownToolImplementations.replaceRange(
                  editor,
                  {
                    from: "Open source software refers",
                    to: "sharing and openness.",
                    new: "Open source software is cool.",
                    reason: "A shorter first paragraph.",
                  },
                  messagesWithRead(editor),
                ),
              crypto.randomUUID(),
            );
            // For example `{ error: "not-found" }` after the first click:
            // the document does not have this text any more.
            setOutput(JSON.stringify(result));
            // accept the changes after 1 second
            await new Promise((resolve) => setTimeout(resolve, 1000));
            agent.acceptAll();
          }}
        >
          Update first block
        </button>
      </div>
      {output !== undefined && <p>Output of the tool call: {output}</p>}
    </div>
  );
}
