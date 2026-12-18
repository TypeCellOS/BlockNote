/** The English texts. Each other locale has the same keys (`typeof en`). */
export const en = {
  formatting_toolbar: {
    ai: {
      tooltip: "Edit with AI",
    },
  },
  slash_menu: {
    ai: {
      title: "Ask AI",
      subtext: "Write with AI",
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
      title: "Continue Writing",
      aliases: undefined,
    },
    summarize: {
      title: "Summarize",
      aliases: undefined,
    },
    add_action_items: {
      title: "Add Action Items",
      aliases: undefined,
    },
    write_anything: {
      title: "Write Anything…",
      aliases: undefined,
      prompt_placeholder: "Write about ",
    },
    simplify: {
      title: "Simplify",
      aliases: undefined,
    },
    translate: {
      title: "Translate…",
      aliases: undefined,
      prompt_placeholder: "Translate into ",
    },
    fix_spelling: {
      title: "Fix Spelling",
      aliases: undefined,
    },
    improve_writing: {
      title: "Improve Writing",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "Ask AI anything…",
    status: {
      thinking: "Thinking…",
      editing: "Editing…",
      error: "Oops! Something went wrong",
    },
    actions: {
      accept: { title: "Accept", aliases: undefined },
      retry: { title: "Retry", aliases: undefined },
      cancel: { title: "Cancel", aliases: undefined },
      revert: { title: "Revert", aliases: undefined },
      stop: { title: "Stop", aliases: undefined },
    },
  },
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
