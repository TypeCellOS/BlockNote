import { describe, expect, it } from "vite-plus/test";
import { decodeLiteralMarks, encodeLiteralMarks } from "./literalMarks.js";

describe("encodeLiteralMarks", () => {
  // Includes the characters that the encoding itself uses.
  const text = "a\uFDD0\uFDD1\uFDD2\uFDD3\uFDD4\uFDD5\uFDD4\uFDD9b";

  it("leaves no marks in the text", () => {
    expect(encodeLiteralMarks(text)).not.toMatch(/[\uFDD0-\uFDD3]/);
  });

  it("is reversed by decodeLiteralMarks", () => {
    expect(decodeLiteralMarks(encodeLiteralMarks(text))).toBe(text);
  });
});
