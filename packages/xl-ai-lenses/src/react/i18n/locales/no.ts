import type { en } from "./en.js";

export const no: typeof en = {
  formatting_toolbar: {
    ai: {
      tooltip: "Rediger med AI",
    },
  },
  slash_menu: {
    ai: {
      title: "Spør AI",
      subtext: "Skriv med AI",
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
      title: "Fortsett å skrive",
      aliases: undefined,
    },
    summarize: {
      title: "Oppsummer",
      aliases: undefined,
    },
    add_action_items: {
      title: "Legg til handlingspunkter",
      aliases: undefined,
    },
    write_anything: {
      title: "Skriv hva som helst…",
      aliases: undefined,
      prompt_placeholder: "Skriv om ",
    },
    simplify: {
      title: "Forenkle",
      aliases: undefined,
    },
    translate: {
      title: "Oversett…",
      aliases: undefined,
      prompt_placeholder: "Oversett til ",
    },
    fix_spelling: {
      title: "Rett stavefeil",
      aliases: undefined,
    },
    improve_writing: {
      title: "Forbedre skriving",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "Spør AI om hva som helst…",
    status: {
      thinking: "Tenker…",
      editing: "Redigerer…",
      error: "Ups! Noe gikk galt",
    },
    actions: {
      accept: { title: "Godta", aliases: undefined },
      retry: { title: "Prøv igjen", aliases: undefined },
      cancel: { title: "Avbryt", aliases: undefined },
      revert: { title: "Tilbakestill", aliases: undefined },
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
