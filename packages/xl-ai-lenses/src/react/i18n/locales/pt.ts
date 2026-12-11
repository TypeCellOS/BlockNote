import type { en } from "./en.js";

export const pt: typeof en = {
  formatting_toolbar: {
    ai: {
      tooltip: "Editar com IA",
    },
  },
  slash_menu: {
    ai: {
      title: "Perguntar à IA",
      subtext: "Escrever com IA",
      aliases: [
        "ai",
        "artificial intelligence",
        "llm",
        "assistant",
        "generate",
      ],
      group: "IA",
    },
  },
  ai_default_commands: {
    continue_writing: {
      title: "Continuar Escrevendo",
      aliases: undefined,
    },
    summarize: {
      title: "Resumir",
      aliases: undefined,
    },
    add_action_items: {
      title: "Adicionar Itens de Ação",
      aliases: undefined,
    },
    write_anything: {
      title: "Escrever Qualquer Coisa…",
      aliases: undefined,
      prompt_placeholder: "Escrever sobre ",
    },
    simplify: {
      title: "Simplificar",
      aliases: undefined,
    },
    translate: {
      title: "Traduzir…",
      aliases: undefined,
      prompt_placeholder: "Traduzir para ",
    },
    fix_spelling: {
      title: "Corrigir Ortografia",
      aliases: undefined,
    },
    improve_writing: {
      title: "Melhorar Escrita",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "Pergunte qualquer coisa à IA…",
    status: {
      thinking: "Pensando…",
      editing: "Editando…",
      error: "Ops! Algo deu errado",
    },
    actions: {
      accept: { title: "Aceitar", aliases: undefined },
      retry: { title: "Tentar Novamente", aliases: undefined },
      cancel: { title: "Cancelar", aliases: undefined },
      revert: { title: "Reverter", aliases: undefined },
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
