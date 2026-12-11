import type { en } from "./en.js";

export const nl: typeof en = {
  formatting_toolbar: {
    ai: {
      tooltip: "Bewerken met AI",
    },
  },
  slash_menu: {
    ai: {
      title: "Vraag AI",
      subtext: "Schrijf met AI",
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
      title: "Schrijven Voortzetten",
      aliases: undefined,
    },
    summarize: {
      title: "Samenvatten",
      aliases: undefined,
    },
    add_action_items: {
      title: "Actiepunten Toevoegen",
      aliases: undefined,
    },
    write_anything: {
      title: "Schrijf Iets…",
      aliases: undefined,
      prompt_placeholder: "Schrijf over ",
    },
    simplify: {
      title: "Vereenvoudigen",
      aliases: undefined,
    },
    translate: {
      title: "Vertalen…",
      aliases: undefined,
      prompt_placeholder: "Vertaal naar ",
    },
    fix_spelling: {
      title: "Spelling Corrigeren",
      aliases: undefined,
    },
    improve_writing: {
      title: "Schrijven Verbeteren",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "Vraag AI iets…",
    status: {
      thinking: "Denken…",
      editing: "Bewerken…",
      error: "Oeps! Er is iets misgegaan",
    },
    actions: {
      accept: { title: "Accepteren", aliases: undefined },
      retry: { title: "Opnieuw Proberen", aliases: undefined },
      cancel: { title: "Annuleren", aliases: undefined },
      revert: { title: "Terugdraaien", aliases: undefined },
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
