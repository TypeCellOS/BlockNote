/**
 * Lightweight URL detection module replacing linkifyjs.
 *
 * Provides two functions:
 * - findLinks(): find all URLs/emails in arbitrary text (replaces linkifyjs find())
 * - tokenizeLink(): tokenize a single word for autolink validation (replaces linkifyjs tokenize())
 */

import { ENCODED_TLDS } from "./tlds.js";

export interface LinkMatch {
  type: string;
  value: string;
  isLink: boolean;
  href: string;
  start: number;
  end: number;
}

// ---------------------------------------------------------------------------
// TLD set – used only for schemeless URL validation.
// Protocol URLs (http://, https://, etc.) skip TLD checks.
// Decoded once at module load from the trie-encoded IANA list in tlds.ts.
// ---------------------------------------------------------------------------

function decodeTlds(encoded: string): string[] {
  const words: string[] = [];
  const stack: string[] = [];
  let i = 0;
  while (i < encoded.length) {
    let popDigitCount = 0;
    while (
      i + popDigitCount < encoded.length &&
      encoded.charCodeAt(i + popDigitCount) >= 48 &&
      encoded.charCodeAt(i + popDigitCount) <= 57
    ) {
      popDigitCount++;
    }
    if (popDigitCount > 0) {
      words.push(stack.join(""));
      let popCount = parseInt(encoded.substring(i, i + popDigitCount), 10);
      while (popCount-- > 0) {
        stack.pop();
      }
      i += popDigitCount;
    } else {
      stack.push(encoded[i]);
      i++;
    }
  }
  return words;
}

const TLD_SET = new Set(decodeTlds(ENCODED_TLDS));

// Special hostnames recognized without a TLD
const SPECIAL_HOSTS = new Set(["localhost"]);

// ---------------------------------------------------------------------------
// Regex building blocks
// ---------------------------------------------------------------------------

// Characters that are unlikely to be part of a URL when they appear at the end
//
// The expression matches one character: `trimTrailing` reads the URL from its
// end. A search for `[...]+$` in the full URL takes quadratic time for a long
// run of these characters that is not at the end.
const TRAILING_PUNCT = /[.,;:!?"']/;

// Protocol URLs: http:// https:// ftp:// ftps://
const PROTOCOL_RE = /(?:https?|ftp|ftps):\/\/[^\s]+/g;

// Mailto URLs: mailto:...
const MAILTO_RE = /mailto:[^\s]+/g;

// Latin letters, with and without accents: `münchen.de` is one address. Letters
// of scripts that put no spaces between words are not included, so that
// `example.com` is still found in `访问example.com查看`.
const LETTER =
  "a-zA-Z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F\\u1E00-\\u1EFF";
// An accent can also be a separate character after the letter.
const ACCENT = "\\u0300-\\u036F";

// One or more labels separated by dots, with a dot after each
const LABELS = `(?:[${LETTER}0-9](?:[${LETTER}${ACCENT}0-9-]*[${LETTER}${ACCENT}0-9])?\\.)+`;
const TLD = `[${LETTER}${ACCENT}]{2,}`;
const PORT_AND_PATH = "(?::\\d{1,5})?(?:[/?#][^\\s]*)?";

// Bare email addresses: user@domain.tld
//
// Only group 1 is an address. The second alternative consumes a run of
// local-part characters in which no address starts. Without it, the search
// tries the run again from each of its characters: quadratic time for a long
// token.
const LOCAL_PART = `[${LETTER}${ACCENT}0-9._%+-]+`;
const EMAIL_RE = new RegExp(
  `(${LOCAL_PART}@${LABELS}${TLD})|${LOCAL_PART}`,
  "g",
);

// Schemeless URLs: domain.tld with optional port and path
// Hostname: one or more labels separated by dots, TLD is alpha-only 2+ chars
//
// Only group 1 is a URL. The other alternatives consume text in which no URL
// starts: labels with no TLD after them, or one run of label characters.
// Without them, the search tries that text again from each of its
// characters: quadratic time for a long token.
const SCHEMELESS_RE = new RegExp(
  `(${LABELS}${TLD}${PORT_AND_PATH})|${LABELS}|[${LETTER}0-9][${LETTER}${ACCENT}0-9-]*`,
  "g",
);

// The same, for a text that is nothing but one URL. Group 1 is the TLD.
const SINGLE_SCHEMELESS_RE = new RegExp(`^${LABELS}(${TLD})${PORT_AND_PATH}$`);

// ---------------------------------------------------------------------------
// Post-processing helpers
// ---------------------------------------------------------------------------

/**
 * Trim trailing punctuation and unbalanced closing brackets from a URL match.
 */
function trimTrailing(value: string): string {
  // The number of closing brackets that have no opening bracket in the value.
  // Each trimmed bracket lowers the number by one. A new count of the full
  // value for each trimmed bracket takes quadratic time.
  let unbalancedRound = countChar(value, ")") - countChar(value, "(");
  let unbalancedSquare = countChar(value, "]") - countChar(value, "[");

  // Trim trailing punctuation and unbalanced closing brackets, one character
  // at a time from the end
  let end = value.length;
  while (end > 0) {
    const char = value[end - 1];
    if (TRAILING_PUNCT.test(char)) {
      end--;
    } else if (char === ")" && unbalancedRound > 0) {
      unbalancedRound--;
      end--;
    } else if (char === "]" && unbalancedSquare > 0) {
      unbalancedSquare--;
      end--;
    } else {
      break;
    }
  }

  return value.slice(0, end);
}

function countChar(str: string, ch: string): number {
  let count = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === ch) {
      count++;
    }
  }
  return count;
}

/**
 * Extract the TLD from a hostname string.
 * Returns the last dot-separated segment.
 */
function extractTld(hostname: string): string {
  const parts = hostname.split(".");
  return (parts.at(-1) ?? "").toLowerCase();
}

function isValidTld(hostname: string): boolean {
  const tld = extractTld(hostname);
  return TLD_SET.has(tld);
}

/**
 * Get the hostname of a schemeless URL. Returns `undefined` for a text that only
 * looks like a URL, such as `münchen.de:99999`.
 */
function parseHostname(value: string): string | undefined {
  try {
    return new URL("http://" + value).hostname;
  } catch {
    return undefined;
  }
}

/**
 * Build the href for a URL value, prepending the default protocol if needed.
 */
function buildHref(
  value: string,
  type: string,
  defaultProtocol: string,
): string {
  if (type === "email") {
    return "mailto:" + value;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value) || /^mailto:/i.test(value)) {
    // Already has a protocol
    return value;
  }
  return defaultProtocol + "://" + value;
}

// ---------------------------------------------------------------------------
// findLinks()
// ---------------------------------------------------------------------------

export interface FindOptions {
  defaultProtocol?: string;
}

interface RawMatch {
  type: string;
  value: string;
  start: number;
  end: number;
}

/**
 * Find all URLs and email addresses in the given text.
 * Drop-in replacement for linkifyjs find().
 */
export function findLinks(text: string, options?: FindOptions): LinkMatch[] {
  if (!text) {
    return [];
  }

  const defaultProtocol = options?.defaultProtocol || "http";
  const rawMatches: RawMatch[] = [];

  // 1. Protocol URLs
  for (const m of text.matchAll(PROTOCOL_RE)) {
    rawMatches.push({
      type: "url",
      value: m[0],
      start: m.index!,
      end: m.index! + m[0].length,
    });
  }

  // 2. Mailto URLs
  for (const m of text.matchAll(MAILTO_RE)) {
    rawMatches.push({
      type: "url",
      value: m[0],
      start: m.index!,
      end: m.index! + m[0].length,
    });
  }

  // 3. Bare email addresses
  for (const m of text.matchAll(EMAIL_RE)) {
    if (m[1] === undefined) {
      // Text without an address, see EMAIL_RE.
      continue;
    }
    rawMatches.push({
      type: "email",
      value: m[0],
      start: m.index!,
      end: m.index! + m[0].length,
    });
  }

  // 4. Schemeless URLs
  for (const m of text.matchAll(SCHEMELESS_RE)) {
    if (m[1] === undefined) {
      // Text without a URL, see SCHEMELESS_RE.
      continue;
    }
    rawMatches.push({
      type: "url",
      value: m[0],
      start: m.index!,
      end: m.index! + m[0].length,
    });
  }

  // Sort by start position
  rawMatches.sort((a, b) => a.start - b.start || b.end - a.end);

  // Deduplicate overlapping matches (prefer earlier & longer)
  const deduped: RawMatch[] = [];
  let lastEnd = -1;
  for (const match of rawMatches) {
    if (match.start >= lastEnd) {
      deduped.push(match);
      lastEnd = match.end;
    }
  }

  // Post-process each match
  const results: LinkMatch[] = [];
  for (const raw of deduped) {
    const value = trimTrailing(raw.value);
    if (!value) {
      continue;
    }

    const start = raw.start;
    const end = start + value.length;

    // For schemeless URLs, validate TLD
    if (raw.type === "url" && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
      const hostname = parseHostname(value);
      if (hostname === undefined || !isValidTld(hostname)) {
        continue;
      }
    }

    // For emails, validate TLD
    if (raw.type === "email") {
      const hostname = value.split("@")[1];
      if (!isValidTld(hostname)) {
        continue;
      }
    }

    const href = buildHref(value, raw.type, defaultProtocol);

    results.push({
      type: raw.type,
      value,
      isLink: true,
      href,
      start,
      end,
    });
  }

  return results;
}

// ---------------------------------------------------------------------------
// tokenizeLink()
// ---------------------------------------------------------------------------

/**
 * Tokenize a single word for autolink validation.
 * Drop-in replacement for: tokenize(word).map(t => t.toObject(defaultProtocol))
 *
 * Returns an array of LinkMatch tokens. The autolink code checks:
 * - 1 token with isLink=true → valid single link
 * - 3 tokens with middle isLink=true and outer brackets → valid wrapped link
 */
export function tokenizeLink(
  text: string,
  defaultProtocol = "http",
): LinkMatch[] {
  if (!text) {
    return [nonLinkToken(text, 0, 0)];
  }

  // Check for bracket wrapping: (url), [url], {url}
  const brackets: Array<[string, string]> = [
    ["(", ")"],
    ["[", "]"],
    ["{", "}"],
  ];
  for (const [open, close] of brackets) {
    if (text.startsWith(open) && text.endsWith(close) && text.length > 2) {
      const inner = text.slice(1, -1);
      if (isSingleUrl(inner)) {
        return [
          nonLinkToken(open, 0, 1),
          linkToken(inner, 1, 1 + inner.length, defaultProtocol),
          nonLinkToken(close, 1 + inner.length, text.length),
        ];
      }
    }
  }

  // Check for trailing punctuation (e.g., "example.com." → link + dot)
  if (text.endsWith(".") && text.length > 1) {
    const withoutDot = text.slice(0, -1);
    if (isSingleUrl(withoutDot)) {
      return [
        linkToken(withoutDot, 0, withoutDot.length, defaultProtocol),
        nonLinkToken(".", withoutDot.length, text.length),
      ];
    }
  }

  // Check if the whole text is a single URL
  if (isSingleUrl(text)) {
    return [linkToken(text, 0, text.length, defaultProtocol)];
  }

  // Not a link
  return [nonLinkToken(text, 0, text.length)];
}

/**
 * Check if a string is a single complete URL (no extra chars).
 */
function isSingleUrl(text: string): boolean {
  // Protocol URLs
  if (/^(?:https?|ftp|ftps):\/\/[^\s]+$/.test(text)) {
    return true;
  }

  // Mailto URLs
  if (/^mailto:[^\s]+$/.test(text)) {
    return true;
  }

  // Special hosts (e.g., localhost)
  if (SPECIAL_HOSTS.has(text.toLowerCase())) {
    return true;
  }

  // Schemeless URLs: hostname.tld with optional port and path
  const match = text.match(SINGLE_SCHEMELESS_RE);
  if (match) {
    const tld = match[1].toLowerCase();
    // TLD must be a-z only (no numbers) and recognized
    if (TLD_SET.has(tld)) {
      return true;
    }
  }

  return false;
}

function linkToken(
  value: string,
  start: number,
  end: number,
  defaultProtocol: string,
): LinkMatch {
  const type =
    value.includes("@") &&
    !value.includes("://") &&
    !value.startsWith("mailto:")
      ? "email"
      : "url";
  return {
    type,
    value,
    isLink: true,
    href: buildHref(value, type, defaultProtocol),
    start,
    end,
  };
}

function nonLinkToken(value: string, start: number, end: number): LinkMatch {
  return {
    type: "text",
    value,
    isLink: false,
    href: value,
    start,
    end,
  };
}
