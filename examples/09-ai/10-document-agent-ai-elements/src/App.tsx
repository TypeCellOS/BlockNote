import { UnreachableCaseError } from "@blocknote/core";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/shadcn/style.css";
import "@blocknote/xl-ai-lenses/style.css";
import { type ReactNode, useEffect, useState } from "react";

import type { AgentMessage } from "./chat.js";
import { openChatOfAddress, type SavedChat } from "./chatStore.js";
import { CHATS_URL, DOCUMENT_URL } from "./config.js";
import { DocumentPage } from "./DocumentPage.js";
import { loadDocument, type StoredDocument } from "./documentStore.js";
import "./styles.css";

/** The state of the load of the document and of the chat. */
type DocumentLoad =
  | { status: "loading" }
  | {
      status: "loaded";
      stored: StoredDocument | undefined;
      chat: SavedChat<AgentMessage>;
    }
  | { status: "network-error" };

/**
 * The document agent with the shadcn skin of BlockNote: the AI menu and the
 * review panel of `@blocknote/xl-ai-lenses/react`, and a chat after the
 * patterns of AI Elements (`AgentChat.tsx`).
 *
 * The app loads the document with its proposal, and the chat of the
 * address, then shows the page with them. The editor needs the document
 * and the proposal before it is made, and the `Chat` needs its messages.
 * The two loads are apart: the review belongs to the document, and the
 * chat to the user. A different chat in the address changes only the chat.
 */
export default function App() {
  const [load, setLoad] = useState<DocumentLoad>({ status: "loading" });

  useEffect(() => {
    /** False after a newer load started: its result is not for the page. */
    let current = true;
    async function loadPage() {
      const [stored, opened] = await Promise.all([
        loadDocument(DOCUMENT_URL),
        openChatOfAddress<AgentMessage>(CHATS_URL),
      ]);
      if (!current) {
        return;
      }
      if (stored.error !== undefined || opened.error !== undefined) {
        setLoad({ status: "network-error" });
        return;
      }
      setLoad({
        status: "loaded",
        stored: stored.document,
        chat: opened.chat,
      });
    }
    void loadPage();
    return () => {
      current = false;
    };
  }, []);

  // A different chat in the address: "New chat", the back button of the
  // browser, or an address that the user typed. The page shows that chat
  // with the same editor: the document and its open changes stay.
  useEffect(() => {
    async function showChatOfAddress() {
      const opened = await openChatOfAddress<AgentMessage>(CHATS_URL);
      if (opened.error !== undefined) {
        setLoad({ status: "network-error" });
        return;
      }
      setLoad((shown) =>
        shown.status === "loaded" ? { ...shown, chat: opened.chat } : shown,
      );
    }
    const onHashChange = () => void showChatOfAddress();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  switch (load.status) {
    case "loading":
      return <PageNotice role="status">Loading the document…</PageNotice>;
    case "network-error":
      return (
        <PageNotice role="alert">
          The document or the chat did not load: the server does not answer, or
          the browser is offline. Load the page again.
        </PageNotice>
      );
    case "loaded":
      return <DocumentPage loaded={load.stored} savedChat={load.chat} />;
    default:
      throw new UnreachableCaseError(load);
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
