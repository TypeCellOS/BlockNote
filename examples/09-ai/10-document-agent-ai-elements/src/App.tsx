import { UnreachableCaseError } from "@blocknote/core";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/shadcn/style.css";
import "@blocknote/xl-ai-lenses/style.css";
import { type ReactNode, useEffect, useState } from "react";

import { addressPart, writeAddressPart } from "./address.js";
import type { AgentMessage } from "./chat.js";
import { openChatOfAddress, type SavedChat } from "./chatStore.js";
import {
  BASE_URL,
  CHATS_URL,
  DOCUMENTS_URL,
  MODE,
  storedDocumentId,
  YHUB_URL,
  YJS_USER,
} from "./config.js";
import { DocumentPage } from "./DocumentPage.js";
import { loadDocument } from "./documentStore.js";
import type { PageDocument } from "./editor.js";
import { initialContent } from "./initialContent.js";
import "./styles.css";
import { openYhubDocuments } from "./yhub.js";

/** The state of the load of the document and of the chat. */
type PageLoad =
  | { status: "loading" }
  | {
      status: "loaded";
      document: PageDocument;
      chat: SavedChat<AgentMessage>;
    }
  | { status: "network-error" }
  | { status: "no-yhub-url" };

/**
 * The document agent with the shadcn skin of BlockNote: the AI menu and the
 * review panel of `@blocknote/xl-ai-lenses/react`, and a chat after the
 * patterns of AI Elements (`AgentChat.tsx`).
 *
 * The app loads the document and the chat of the address, then shows the
 * page with them. The editor needs its document before it is made, and the
 * `Chat` needs its messages. The two loads are apart: the review belongs
 * to the document, and the chat to the user. A different document or chat
 * is a new load of the page (see `address.ts`).
 */
export default function App() {
  const [load, setLoad] = useState<PageLoad>({ status: "loading" });

  useEffect(() => {
    /** False after the cleanup: the result of this load is not for the page. */
    let current = true;
    /** The document of this load: the cleanup closes it. */
    let loaded: PageDocument | undefined;
    async function loadPage() {
      const [document, opened] = await Promise.all([
        loadPageDocument(),
        openChatOfAddress<AgentMessage>(CHATS_URL),
      ]);
      if (document.error === undefined) {
        loaded = document.document;
      }
      if (!current) {
        closeDocument(loaded);
        return;
      }
      if (document.error !== undefined) {
        setLoad({ status: document.error });
        return;
      }
      if (opened.error !== undefined) {
        setLoad({ status: "network-error" });
        return;
      }
      setLoad({
        status: "loaded",
        document: document.document,
        chat: opened.chat,
      });
    }
    void loadPage();
    return () => {
      current = false;
      closeDocument(loaded);
    };
  }, []);

  switch (load.status) {
    case "loading":
      return <PageNotice role="status">Loading the document…</PageNotice>;
    case "network-error":
      return (
        <PageNotice role="alert">
          The document or the chat did not load: a server does not answer (the
          BlockNote AI server, or YHub in the Yjs mode), or the browser is
          offline. Load the page again.
        </PageNotice>
      );
    case "no-yhub-url":
      return (
        <PageNotice role="alert">
          The Yjs mode needs the address of a YHub API in the environment
          variable VITE_BLOCKNOTE_YHUB_URL (see the README of the example).
        </PageNotice>
      );
    case "loaded":
      return <DocumentPage document={load.document} savedChat={load.chat} />;
    default:
      throw new UnreachableCaseError(load);
  }
}

/**
 * The document of the address, for the mode of the page: a document of the
 * AI server with its proposal, or the documents of YHub. `network-error`:
 * a server did not answer. `no-yhub-url`: the Yjs mode has no YHub.
 */
async function loadPageDocument(): Promise<
  | { error?: undefined; document: PageDocument }
  | { error: "network-error" }
  | { error: "no-yhub-url" }
> {
  const documentId = storedDocumentId(documentIdOfAddress());
  switch (MODE) {
    case "proposal": {
      const url = `${DOCUMENTS_URL}/${documentId}`;
      const loaded = await loadDocument(url);
      if (loaded.error !== undefined) {
        return loaded;
      }
      return { document: { store: "ai-server", url, stored: loaded.document } };
    }
    case "yjs": {
      if (YHUB_URL === undefined) {
        return { error: "no-yhub-url" };
      }
      const opened = await openYhubDocuments({
        yhubUrl: YHUB_URL,
        serverUrl: BASE_URL,
        documentId,
        userId: YJS_USER.id,
        initialContent,
      });
      if (opened.error !== undefined) {
        return { error: "network-error" };
      }
      return { document: { store: "yhub", documents: opened.documents } };
    }
    default:
      throw new UnreachableCaseError(MODE);
  }
}

/**
 * The ID of the document of the address. A page without a document in its
 * address gets a new document, and the address then names it.
 */
function documentIdOfAddress(): string {
  // AGENT-REVIEW (low): The page does not check `?doc=` (the YHub route
  // does): the URL parser removes `..`, thus `?doc=../other-org/x` opens a
  // document of a different organization. No new right with the dev
  // authentication of YHub.
  const id = addressPart("doc");
  if (id !== undefined) {
    return id;
  }
  const created = crypto.randomUUID();
  writeAddressPart("doc", created);
  return created;
}

/** Closes the connections of a document of YHub. A document of the AI server has none. */
function closeDocument(document: PageDocument | undefined): void {
  if (document?.store === "yhub") {
    document.documents.destroy();
  }
}

/** A notice in the place of the page, for example during the load. */
function PageNotice(props: { role: "status" | "alert"; children: ReactNode }) {
  return (
    <div className="bn-shadcn flex h-screen items-center justify-center p-4">
      <div
        role={props.role}
        className="flex max-w-md flex-col items-start gap-3 text-sm"
      >
        {props.children}
      </div>
    </div>
  );
}
