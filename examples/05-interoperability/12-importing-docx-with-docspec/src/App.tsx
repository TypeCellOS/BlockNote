import "@blocknote/core/fonts/inter.css";
import { importDocx } from "@blocknote/docx-importer";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useCreateBlockNote } from "@blocknote/react";
import { useRef, useState } from "react";

export default function App() {
  const editor = useCreateBlockNote({
    tables: { headers: true, splitCells: true },
  });
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function loadFile(file: File) {
    setBusy(true);
    setErrorMessage("");
    try {
      const result = await importDocx(file);
      if (result.error !== undefined) {
        setErrorMessage("Could not import this Word document.");
        return;
      }

      editor.replaceBlocks(
        editor.document,
        result.blocks.length ? result.blocks : [{ type: "paragraph" }],
      );
    } catch (error) {
      console.error(error);
      setErrorMessage("The file could not be read or imported.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => fileInput.current?.click()}
      >
        {busy ? "Importing…" : "Import DOCX"}
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) {
            void loadFile(file);
          }
        }}
      />
      {errorMessage && <p role="alert">{errorMessage}</p>}
      <BlockNoteView editor={editor} />
    </>
  );
}
