import type { Dictionary } from "@blocknote/core";
import { en } from "@blocknote/core/locales";
import { describe, expect, it } from "vite-plus/test";

import { locales } from "../../i18n/index.js";
import { agentAuthorLabel } from "./agentAuthorLabel.js";

// The authors of a change in the attribution tooltip, with the AI as the
// source of a change of the agent.

const dictionary: Dictionary = { ...en, ai: locales.en } as Dictionary;

describe("agentAuthorLabel", () => {
  it("names the AI after the authors of a change of the agent", () => {
    expect(
      agentAuthorLabel({
        users: ["Alice"],
        customAttributions: { source: "ai" },
        dictionary,
      }),
    ).toBe("Alice (with AI)");
  });

  it("names only the AI for a change of the agent without a named author", () => {
    expect(
      agentAuthorLabel({
        users: [],
        customAttributions: { source: "ai" },
        dictionary,
      }),
    ).toBe("AI");
  });

  it("names only the authors of a change of a different source", () => {
    expect(
      agentAuthorLabel({
        users: ["Alice", "Bob"],
        customAttributions: { source: "import" },
        dictionary,
      }),
    ).toBe("Alice, Bob");
  });
});
