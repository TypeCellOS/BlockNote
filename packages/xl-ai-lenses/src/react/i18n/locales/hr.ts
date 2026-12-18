import type { en } from "./en.js";

export const hr: typeof en = {
  formatting_toolbar: {
    ai: {
      tooltip: "Uredi s AI",
    },
  },
  slash_menu: {
    ai: {
      title: "Pitaj AI",
      subtext: "Piši s AI",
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
      title: "Nastavi pisati",
      aliases: undefined,
    },
    summarize: {
      title: "Sažmi",
      aliases: undefined,
    },
    add_action_items: {
      title: "Dodaj stavke akcije",
      aliases: undefined,
    },
    write_anything: {
      title: "Napiši bilo što…",
      aliases: undefined,
      prompt_placeholder: "Piši o ",
    },
    simplify: {
      title: "Pojednostavi",
      aliases: undefined,
    },
    translate: {
      title: "Prevedi…",
      aliases: undefined,
      prompt_placeholder: "Prevedi na ",
    },
    fix_spelling: {
      title: "Ispravi pravopis",
      aliases: undefined,
    },
    improve_writing: {
      title: "Poboljšaj pisanje",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "Pitaj AI bilo što…",
    status: {
      thinking: "Razmišljam…",
      editing: "Uređujem…",
      error: "Ups! Nešto je pošlo po zlu",
    },
    actions: {
      accept: { title: "Prihvati", aliases: undefined },
      retry: { title: "Pokušaj ponovno", aliases: undefined },
      cancel: { title: "Odustani", aliases: undefined },
      revert: { title: "Vrati", aliases: undefined },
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
