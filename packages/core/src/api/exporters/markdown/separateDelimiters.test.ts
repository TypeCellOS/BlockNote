import { describe, expect, it } from "vite-plus/test";
import { CLOSES, OPENS, separateDelimiters } from "./separateDelimiters.js";

const bold = (text: string) => `${OPENS}**${text}**${CLOSES}`;
const italic = (text: string) => `${OPENS}*${text}*${CLOSES}`;
const strike = (text: string) => `${OPENS}~~${text}~~${CLOSES}`;

describe("separateDelimiters", () => {
  it.each([
    ["a letter inside", `a${bold("b")}c`, "a**b**c"],
    ["whitespace outside", ` ${bold("(b)")} `, " **(b)** "],
    ["punctuation outside", `(${bold("(b)")})`, "(**(b)**)"],
    ["the edges of the text", bold("(b)"), "**(b)**"],
    ["nested styles", `a${bold(italic("b"))}c`, "a***b***c"],
    ["another delimiter outside", `${bold("a")}${strike("b")}`, "**a**~~b~~"],
  ])("changes nothing next to %s", (_, text, expected) => {
    expect(separateDelimiters(text)).toBe(expected);
  });

  it.each([
    [
      "a letter and punctuation",
      `a${bold("(b)")}c`,
      "a<!-- -->**(b)**<!-- -->c",
    ],
    ["a symbol and punctuation", `€${bold("(b)")}`, "€<!-- -->**(b)**"],
    [
      "a letter and another delimiter",
      `a${bold(strike("b"))}c`,
      "a<!-- -->**~~b~~**<!-- -->c",
    ],
    ["two bold texts", bold("a") + bold("b"), "**a**<!-- -->**b**"],
    ["bold and italic text", bold("a") + italic("b"), "**a**<!-- -->*b*"],
  ])("separates %s", (_, text, expected) => {
    expect(separateDelimiters(text)).toBe(expected);
  });

  // Takes minutes if each character of the run starts a new scan of the run.
  it.each(["*", "~"])("handles a long run of literal %s", (character) => {
    const code = `\`${character.repeat(500_000)}\``;

    expect(separateDelimiters(code + bold("b"))).toBe(`${code}**b**`);
  });
});
