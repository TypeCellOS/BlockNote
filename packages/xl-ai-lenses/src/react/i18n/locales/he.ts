import type { en } from "./en.js";

export const he: typeof en = {
  formatting_toolbar: {
    ai: {
      tooltip: "ערוך עם AI",
    },
  },
  slash_menu: {
    ai: {
      title: "שאול AI",
      subtext: "כתוב עם AI",
      aliases: [
        "ai",
        "artificial intelligence",
        "llm",
        "assistant",
        "generate",
      ],
      group: "AI",
    },
  },
  ai_default_commands: {
    continue_writing: {
      title: "המשך לכתוב",
      aliases: undefined,
    },
    summarize: {
      title: "סכם",
      aliases: undefined,
    },
    add_action_items: {
      title: "הוסף פעולות",
      aliases: undefined,
    },
    write_anything: {
      title: "כתוב כלום…",
      aliases: undefined,
      prompt_placeholder: "כתוב על ",
    },
    simplify: {
      title: "פשט",
      aliases: undefined,
    },
    translate: {
      title: "תרגם…",
      aliases: undefined,
      prompt_placeholder: "תרגם ל ",
    },
    fix_spelling: {
      title: "תיקן כתיבה",
      aliases: undefined,
    },
    improve_writing: {
      title: "שפר כתיבה",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "שאול AI כלום…",
    status: {
      thinking: "חושב…",
      editing: "ערך…",
      error: "אופס! משהו השתבש",
    },
    actions: {
      accept: { title: "אישור", aliases: undefined },
      retry: { title: "נסה שוב", aliases: undefined },
      cancel: { title: "בטל", aliases: undefined },
      revert: { title: "בטל", aliases: undefined },
      // TODO: a translation of "Stop".
      stop: { title: "Stop", aliases: undefined },
    },
  },
  // TODO: a translation of the texts of this section.
  review: {
    panel_label: "Changes of the AI",
    agent_name: "AI",
    change_label: (id: number) => `Change ${id}`,
    reject: "Reject",
    accept_all: "Accept all",
    reject_all: "Reject all",
    waiting: (count: number) =>
      count === 1
        ? "1 change of the AI waits for your decision."
        : `${count} changes of the AI wait for your decision.`,
    no_reason: "The AI gave no reason for this change.",
    with_ai: (users: string) => `${users} (with AI)`,
  },
};
