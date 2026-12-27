import "@blocknote/core/fonts/inter.css";
import {
  type DocumentFormat,
  documentFormats,
  type ExportedDocument,
} from "@blocknote/import-export";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import { useCreateBlockNote } from "@blocknote/react";
import DOMPurify from "dompurify";
import { useCallback, useRef, useState } from "react";
import type { Request, Response } from "./convert.worker";
import "./styles.css";

const errors = {
  "invalid-input": "Choose a non-empty document of at most 16 MiB.",
  "unsupported-pdf-text":
    "The PDF fonts can’t render some of this text. Export as DOCX or ODT instead.",
  "conversion-failed":
    "This document couldn’t be converted. Check its format and content.",
  unavailable: "The converter couldn’t run. Try again.",
};

function isDocumentFormat(value: string): value is DocumentFormat {
  return Object.hasOwn(documentFormats, value);
}

export default function App() {
  const editor = useCreateBlockNote();
  const worker = useRef<Worker | null>(null);
  const [format, setFormat] = useState<DocumentFormat>("pdf");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [download, setDownload] = useState<File>();

  const disposeWorker = useCallback(() => {
    worker.current?.terminate();
    worker.current = null;
  }, []);
  const containerRef = useCallback(() => disposeWorker, [disposeWorker]);

  function fail(error: unknown) {
    console.error(error);
    disposeWorker();
    setBusy(false);
    setMessage(errors.unavailable);
  }

  function convert(input: File | string) {
    const original = editor.prosemirrorState.doc;
    setDownload(undefined);
    setBusy(true);
    setMessage(typeof input === "string" ? "Exporting…" : "Importing…");
    try {
      const active = (worker.current ??= new Worker(
        new URL("./convert.worker.ts", import.meta.url),
        { type: "module" },
      ));
      active.onerror = active.onmessageerror = fail;
      active.onmessage = ({ data }: MessageEvent<Response>) => {
        active.onmessage = null;
        setBusy(false);
        if (editor.prosemirrorState.doc !== original) {
          setMessage("The document changed. Please try again.");
        } else if (data.error) {
          setMessage(errors[data.error]);
        } else {
          try {
            applyResult(data.value);
          } catch (error) {
            fail(error);
          }
        }
      };
      active.postMessage({ input, format } satisfies Request);
    } catch (error) {
      fail(error);
    }
  }

  function applyResult(value: string | ExportedDocument) {
    if (typeof value !== "string") {
      const { bytes, mediaType, extension } = value;
      setDownload(
        new File([bytes], `blocknote.${extension}`, { type: mediaType }),
      );
      setMessage("Your export is ready.");
      return;
    }
    // Keep document structure and links; drop external and embedded media.
    const html = DOMPurify.sanitize(value, {
      ALLOWED_TAGS:
        `p div span h1 h2 h3 h4 h5 h6 blockquote ul ol li strong b em i
        u s del strike pre code a br hr table thead tbody tfoot tr th td sup sub`.split(
          /\s+/,
        ),
      ALLOWED_ATTR: ["href", "start", "colspan", "rowspan"],
      ALLOW_DATA_ATTR: false,
    });
    const blocks = editor.tryParseHTMLToBlocks(html);
    if (!blocks.length) {
      setMessage("No editable content was found in the document.");
      return;
    }
    editor.replaceBlocks(editor.document, blocks);
    setMessage(`Imported ${documentFormats[format].name}.`);
  }

  return (
    <div className="import-export-example" ref={containerRef}>
      <div className="import-export-controls">
        <label>
          Format{" "}
          <select
            disabled={busy}
            value={format}
            onChange={({ target: { value } }) => {
              if (isDocumentFormat(value)) setFormat(value);
              setDownload(undefined);
              setMessage("");
            }}
          >
            {Object.entries(documentFormats).map(([id, option]) => (
              <option key={id} value={id}>
                {id === "notion" ? "Notion (Markdown export)" : option.name}
              </option>
            ))}
          </select>
        </label>
        <input
          aria-label="Document to import"
          type="file"
          accept={documentFormats[format].extensions}
          disabled={busy}
          onChange={({ target }) => {
            const file = target.files?.[0];
            target.value = "";
            if (file) convert(file);
          }}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => convert(editor.blocksToHTMLLossy())}
        >
          Export
        </button>
        {download && (
          <a
            download={download.name}
            ref={(link) => {
              if (!link) return;
              const url = URL.createObjectURL(download);
              link.href = url;
              return () => URL.revokeObjectURL(url);
            }}
          >
            Download {download.name}
          </a>
        )}
      </div>
      <div role="status">{message}</div>
      <div className="import-export-editor">
        <BlockNoteView
          editor={editor}
          editable={!busy}
          onChange={() => {
            if (download) {
              setDownload(undefined);
              setMessage("");
            }
          }}
        />
      </div>
    </div>
  );
}
