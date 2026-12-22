import type { en } from "./en.js";

export const ja: typeof en = {
  formatting_toolbar: {
    ai: {
      tooltip: "AIで編集",
    },
  },
  slash_menu: {
    ai: {
      title: "AIに質問",
      subtext: "AIで執筆",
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
      title: "続けて書く",
      aliases: undefined,
    },
    summarize: {
      title: "要約する",
      aliases: undefined,
    },
    add_action_items: {
      title: "アクション項目を追加",
      aliases: undefined,
    },
    write_anything: {
      title: "何でも書く…",
      aliases: undefined,
      prompt_placeholder: "次のことについて書く ",
    },
    simplify: {
      title: "簡略化する",
      aliases: undefined,
    },
    translate: {
      title: "翻訳する…",
      aliases: undefined,
      prompt_placeholder: "次の言語に翻訳 ",
    },
    fix_spelling: {
      title: "スペルを修正",
      aliases: undefined,
    },
    improve_writing: {
      title: "文章を改善",
      aliases: undefined,
    },
  },
  ai_menu: {
    input_placeholder: "AIに何でも質問…",
    status: {
      thinking: "考え中…",
      editing: "編集中…",
      error: "申し訳ありません！エラーが発生しました",
    },
    actions: {
      accept: { title: "承認", aliases: undefined },
      retry: { title: "再試行", aliases: undefined },
      cancel: { title: "キャンセル", aliases: undefined },
      revert: { title: "元に戻す", aliases: undefined },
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
