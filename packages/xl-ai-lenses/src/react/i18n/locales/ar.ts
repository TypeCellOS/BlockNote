import type { en } from "./en.js";

export const ar: typeof en = {
  formatting_toolbar: {
    ai: {
      tooltip: "تحرير بالذكاء الاصطناعي",
    },
  },
  slash_menu: {
    ai: {
      title: "اسأل الذكاء الاصطناعي",
      subtext: "الكتابة بالذكاء الاصطناعي",
      aliases: [
        "ai",
        "artificial intelligence",
        "llm",
        "assistant",
        "generate",
      ],
      group: "الذكاء الاصطناعي",
    },
  },
  ai_default_commands: {
    continue_writing: {
      title: "متابعة الكتابة",
      aliases: undefined,
    },
    summarize: {
      title: "تلخيص",
      aliases: undefined,
    },
    add_action_items: {
      title: "إضافة عناصر إجرائية",
      aliases: undefined,
    },
    write_anything: {
      title: "اكتب أي شيء…",
      aliases: undefined,
      prompt_placeholder: "اكتب عن ",
    },
    simplify: {
      title: "تبسيط",
      aliases: undefined,
    },
    translate: {
      title: "ترجمة…",
      aliases: undefined,
      prompt_placeholder: "ترجم إلى ",
    },
    fix_spelling: {
      title: "تصحيح الإملاء",
      aliases: undefined,
    },
    improve_writing: {
      title: "تحسين الكتابة",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "اسأل الذكاء الاصطناعي أي شيء…",
    status: {
      thinking: "جاري التفكير…",
      editing: "جاري التحرير…",
      error: "عذراً! حدث خطأ ما",
    },
    actions: {
      accept: { title: "قبول", aliases: undefined },
      retry: { title: "إعادة المحاولة", aliases: undefined },
      cancel: { title: "إلغاء", aliases: undefined },
      revert: { title: "استعادة", aliases: undefined },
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
