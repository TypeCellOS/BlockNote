import { type Chat, useChat } from "@ai-sdk/react";
import type { DocumentAgentDataTypes } from "@blocknote/xl-ai-lenses/client";
import {
  type ChatStatus,
  getToolName,
  isStaticToolUIPart,
  type TextUIPart,
  type ToolUIPart,
  type UIMessage,
} from "ai";
import {
  ArrowUpIcon,
  CircleCheckIcon,
  CircleXIcon,
  InfoIcon,
  LoaderCircleIcon,
  MessageCircleDashedIcon,
  SquareIcon,
  TextSelectIcon,
} from "lucide-react";
import {
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useRef,
  useState,
} from "react";

import { Bubble, BubbleContent } from "./components/ui/bubble.js";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./components/ui/empty.js";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "./components/ui/input-group.js";
import { Message, MessageContent } from "./components/ui/message.js";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "./components/ui/message-scroller.js";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "./components/ui/trace.js";

/** A request of the user: its text, and if it is about the selection. */
export type ChatRequest = { text: string; useSelection: boolean };

/**
 * The selection of the editor, which a request can be about: a selected
 * text or only the place of the cursor, and the function that shows it in
 * the editor while the prompt input has the focus.
 */
export type PromptSelection = {
  kind: "text" | "cursor";
  show: (visible: boolean) => void;
};

/** A chat message with the data part that the editor adds to a request of the user: the selection. */
type RequestMessage = UIMessage<unknown, DocumentAgentDataTypes>;

/**
 * True while the agent works on a request: the chat sends a request or
 * gets its answer. Between two model calls of a run, the status of the chat
 * is `ready` only for some microtasks (the AI SDK sets `ready`, and the
 * automatic next request sets `submitted` before its fetch): no paint and
 * no click comes in that time.
 */
export function isRunning(status: ChatStatus): boolean {
  return status === "submitted" || status === "streaming";
}

/**
 * The conversation with the agent, after the Chat pattern of AI Elements:
 * the messages in a list that follows the answer while it streams, the tool
 * calls of the agent as a trace with their reasons, and a prompt input with
 * Send and Stop.
 */
export function AgentChat<Message extends RequestMessage>(props: {
  chat: Chat<Message>;
  onSend: (request: ChatRequest) => Promise<void>;
  /**
   * The selection of the editor. A toggle in the bar of the prompt input
   * makes the request a request about the selection.
   */
  selection: PromptSelection;
  /** More controls in the bar of the prompt input, before Send and Stop. */
  promptTools: ReactNode;
}) {
  const { messages, status, stop } = useChat({ chat: props.chat });
  const running = isRunning(status);
  const [text, setText] = useState("");
  const [useSelection, setUseSelection] = useState(false);
  /** True if the last request did not start: a fault of the page. */
  const [failed, setFailed] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function send(request: string) {
    props.selection.show(false);
    setFailed(false);
    try {
      await props.onSend({ text: request, useSelection });
    } catch (error) {
      // A failed AI request does not come here: it is the status `error` of
      // the chat. The user gets a fixed text, and the error goes on to the
      // console of the browser.
      setFailed(true);
      throw error;
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const request = text.trim();
    if (running || request === "") {
      return;
    }
    setText("");
    void send(request);
  }

  // Enter sends the request, and Shift+Enter makes a new line.
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  function onBlur(event: FocusEvent) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      props.selection.show(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="min-h-0 flex-1 rounded-md border">
        {messages.length === 0 ? (
          <Empty className="h-full">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MessageCircleDashedIcon />
              </EmptyMedia>
              <EmptyTitle>No messages yet</EmptyTitle>
              <EmptyDescription>
                Ask the AI to change the document.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <MessageScrollerProvider autoScroll>
            <MessageScroller>
              <MessageScrollerViewport>
                <MessageScrollerContent
                  aria-busy={running}
                  className="gap-6 p-4"
                >
                  {messages.map((message) => (
                    // The message of the user is the scroll anchor: a new
                    // request goes near the top, and the answer streams
                    // below it.
                    <MessageScrollerItem
                      key={message.id}
                      messageId={message.id}
                      scrollAnchor={message.role === "user"}
                    >
                      <ChatMessage
                        message={message}
                        running={running && message === messages.at(-1)}
                      />
                    </MessageScrollerItem>
                  ))}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>
        )}
      </div>
      {/* Fixed texts: the message of an error can have internal data. */}
      {status === "error" && (
        <p role="alert" className="text-destructive text-sm">
          The AI request failed. The changes that arrived stay, and you can send
          a new request.
        </p>
      )}
      {failed && (
        <p role="alert" className="text-destructive text-sm">
          The request stopped because of a fault in this page. The console of
          the browser has the error.
        </p>
      )}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onFocus and onBlur observe the focus that enters and leaves the form, to show the selection of the editor; the controls in the form own the interaction. */}
      <form
        ref={formRef}
        onSubmit={onSubmit}
        onFocus={() => props.selection.show(true)}
        onBlur={onBlur}
      >
        <InputGroup>
          <InputGroupTextarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            aria-label="Message to the AI"
            placeholder="Ask the AI to change the document…"
            className="min-h-14"
          />
          {/* `flex-wrap`: in a narrow chat column, the controls go to a
              second line. */}
          <InputGroupAddon align="block-end" className="flex-wrap pt-1">
            <InputGroupButton
              aria-pressed={useSelection}
              variant={useSelection ? "secondary" : "ghost"}
              onClick={() => setUseSelection(!useSelection)}
            >
              <TextSelectIcon />
              {props.selection.kind === "text"
                ? "About the selection"
                : "About the place of the cursor"}
            </InputGroupButton>
            {props.promptTools}
            {running ? (
              <InputGroupButton
                key="stop"
                variant="default"
                size="icon-sm"
                className="ml-auto"
                onClick={() => void stop()}
              >
                <SquareIcon />
                <span className="sr-only">Stop</span>
              </InputGroupButton>
            ) : (
              <InputGroupButton
                key="send"
                type="submit"
                variant="default"
                size="icon-sm"
                className="ml-auto"
                disabled={text.trim() === ""}
              >
                <ArrowUpIcon />
                <span className="sr-only">Send</span>
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  );
}

/**
 * A message: the text of the user in a bubble, or the answer of the agent,
 * with each run of tool calls as one trace.
 */
function ChatMessage(props: { message: RequestMessage; running: boolean }) {
  const user = props.message.role === "user";
  return (
    <Message align={user ? "end" : "start"}>
      <MessageContent>
        {groupsOf(props.message.parts).map((group, index) => {
          if (group.type === "tools") {
            return (
              <Trace key={index}>
                {group.parts.map((part) => (
                  <ToolRow
                    key={part.toolCallId}
                    part={part}
                    running={props.running}
                  />
                ))}
              </Trace>
            );
          }
          if (group.part.type === "data-selection") {
            const selection = selectionOf(group.part.data);
            return (
              <ContextPart key={index} title={selection.title}>
                {selection.text}
              </ContextPart>
            );
          }
          if (group.part.type === "data-document") {
            // The read of the editor: the document that the agent got.
            return (
              <ContextPart key={index} title="The document">
                {group.part.data.source}
              </ContextPart>
            );
          }
          if (group.part.type === "text") {
            return <TextPart key={index} part={group.part} user={user} />;
          }
          // Each other part is not for the user.
          return null;
        })}
      </MessageContent>
    </Message>
  );
}

type Group =
  | { type: "tools"; parts: ToolUIPart[] }
  | { type: "part"; part: RequestMessage["parts"][number] };

/** The parts of a message, with each run of tool calls as one group. */
function groupsOf(parts: RequestMessage["parts"]): Group[] {
  const groups: Group[] = [];
  for (const part of parts) {
    // The tools of the agent are static tools: each one has a type.
    if (!isStaticToolUIPart(part)) {
      groups.push({ type: "part", part });
      continue;
    }
    const last = groups.at(-1);
    if (last?.type === "tools") {
      last.parts.push(part);
    } else {
      groups.push({ type: "tools", parts: [part] });
    }
  }
  return groups;
}

/**
 * Data that the editor added to a request of the user (the selection, the
 * document), folded. The chat route makes the text for the AI from that
 * data.
 */
function ContextPart(props: { title: string; children: string }) {
  // `w-fit`: in a message of the user, the line goes to the end, as the
  // bubble.
  return (
    <Trace className="w-fit max-w-full">
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <InfoIcon />
            </TraceIcon>
            <TraceTitle>{props.title}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="text-xs whitespace-pre-wrap">
          {props.children}
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  );
}

/** The selection of a request for the user: a title, and the text to show. */
function selectionOf(selection: DocumentAgentDataTypes["selection"]): {
  title: string;
  text: string;
} {
  switch (selection.type) {
    case "text":
      return { title: "Your selection", text: selection.text };
    case "cursor":
      return { title: "The block of your cursor", text: selection.source };
    case "emptyBlock":
      // The blocks around the empty block of the cursor.
      return {
        title: "The place of your cursor",
        text: [
          selection.before ?? "(the start of the document)",
          "(your cursor, in an empty block)",
          selection.after ?? "(the end of the document)",
        ].join("\n\n"),
      };
  }
}

/** A text part: a text of the user or of the agent. */
function TextPart(props: { part: TextUIPart; user: boolean }) {
  if (props.user) {
    return (
      <Bubble align="end" variant="muted">
        <BubbleContent className="whitespace-pre-wrap">
          {props.part.text}
        </BubbleContent>
      </Bubble>
    );
  }
  return <p className="whitespace-pre-wrap">{props.part.text}</p>;
}

/**
 * A tool call: a line with the tool and its state. A finished call opens
 * to the reason of the agent, or to the query of a web search.
 */
function ToolRow(props: { part: ToolUIPart; running: boolean }) {
  const name = getToolName(props.part);
  const { state } = props.part;

  if (state !== "output-available" && state !== "output-error") {
    // After a stop, a tool call can stay without its output.
    return (
      <TraceLine status={props.running ? "running" : "pending"}>
        <TraceIcon>
          <LoaderCircleIcon
            className={props.running ? "animate-spin" : undefined}
          />
        </TraceIcon>
        <TraceTitle>
          {props.running ? `Running ${name}` : `${name} (stopped)`}
        </TraceTitle>
      </TraceLine>
    );
  }

  const failed = state === "output-error";
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={failed ? "error" : undefined}>
          <TraceIcon>
            {failed ? <CircleXIcon /> : <CircleCheckIcon />}
          </TraceIcon>
          <TraceTitle>{failed ? `${name} failed` : name}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        {detailOf(props.part) ?? "The agent gave no reason."}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}

/**
 * What the user reads about a tool call: the reason that the agent gave,
 * or the query of a search that the provider of the model ran (a web
 * search has no reason).
 */
function detailOf(part: ToolUIPart): string | undefined {
  const input: unknown = part.input;
  if (typeof input !== "object" || input === null) {
    return undefined;
  }
  if (
    "reason" in input &&
    typeof input.reason === "string" &&
    input.reason !== ""
  ) {
    return input.reason;
  }
  if (
    part.providerExecuted === true &&
    "query" in input &&
    typeof input.query === "string"
  ) {
    return `Searched the web for "${input.query}".`;
  }
  return undefined;
}
