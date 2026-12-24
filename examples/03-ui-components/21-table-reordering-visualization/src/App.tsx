import "@blocknote/core/fonts/inter.css";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useCreateBlockNote } from "@blocknote/react";

import "./style.css";

export default function App() {
  const editor = useCreateBlockNote({
    initialContent: [
      {
        type: "paragraph",
        content: "Drag a row or column handle to rearrange this project plan.",
      },
      {
        type: "table",
        content: {
          type: "tableContent",
          columnWidths: [180, 140, 140],
          headerRows: 1,
          rows: [
            { cells: ["Task", "Owner", "Status"] },
            { cells: ["Interview users", "Sam", "Done"] },
            { cells: ["Design prototype", "Riley", "In progress"] },
            { cells: ["Write release notes", "Jules", "Planned"] },
          ],
        },
      },
    ],
  });

  return <BlockNoteView editor={editor} className="project-plan" />;
}
