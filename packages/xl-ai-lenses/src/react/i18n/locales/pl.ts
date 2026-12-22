import type { en } from "./en.js";

export const pl: typeof en = {
  formatting_toolbar: {
    ai: {
      tooltip: "Edytuj z AI",
    },
  },
  slash_menu: {
    ai: {
      title: "Zapytaj AI",
      subtext: "Pisz z AI",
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
      title: "Kontynuuj Pisanie",
      aliases: undefined,
    },
    summarize: {
      title: "Podsumuj",
      aliases: undefined,
    },
    add_action_items: {
      title: "Dodaj Elementy Działań",
      aliases: undefined,
    },
    write_anything: {
      title: "Napisz Cokolwiek…",
      aliases: undefined,
      prompt_placeholder: "Napisz o ",
    },
    simplify: {
      title: "Uprość",
      aliases: undefined,
    },
    translate: {
      title: "Przetłumacz…",
      aliases: undefined,
      prompt_placeholder: "Przetłumacz na ",
    },
    fix_spelling: {
      title: "Popraw Pisownię",
      aliases: undefined,
    },
    improve_writing: {
      title: "Popraw Styl Pisania",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "Zapytaj AI o cokolwiek…",
    status: {
      thinking: "Myślę…",
      editing: "Edytuję…",
      error: "Ups! Coś poszło nie tak",
    },
    actions: {
      accept: { title: "Akceptuj", aliases: undefined },
      retry: { title: "Spróbuj Ponownie", aliases: undefined },
      cancel: { title: "Anuluj", aliases: undefined },
      revert: { title: "Przywróć", aliases: undefined },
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
