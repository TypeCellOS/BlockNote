/** Identifies DOM nodes without relying on their JavaScript realm. */
export function isDOMNode(value: unknown): value is Node {
  return (
    typeof value === "object" &&
    value !== null &&
    "nodeType" in value &&
    typeof value.nodeType === "number"
  );
}

/** Identifies elements across realms, including SVG and MathML elements. */
export function isDOMElement(value: unknown): value is Element {
  return isDOMNode(value) && value.nodeType === 1;
}

/** Identifies HTML elements across realms, excluding SVG and MathML elements. */
export function isDOMHTMLElement(value: unknown): value is HTMLElement {
  return (
    isDOMElement(value) && value.namespaceURI === "http://www.w3.org/1999/xhtml"
  );
}

export const isAppleOS = () =>
  typeof navigator !== "undefined" &&
  (/Mac/.test(navigator.platform) ||
    (/AppleWebKit/.test(navigator.userAgent) &&
      /Mobile\/\w+/.test(navigator.userAgent)));

export function formatKeyboardShortcut(shortcut: string, ctrlText = "Ctrl") {
  if (isAppleOS()) {
    return shortcut.replace("Mod", "⌘").replace("Alt", "Opt");
  } else {
    return shortcut.replace("Mod", ctrlText);
  }
}

export function mergeCSSClasses(...classes: (string | false | undefined)[]) {
  return [
    // Converts to & from set to remove duplicates.
    ...new Set(
      classes
        .filter((c) => c)
        // Ensures that if multiple classes are passed as a single string, they
        // are split.
        .join(" ")
        .split(" "),
    ),
  ].join(" ");
}

export const isSafari = () =>
  /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

export const isAndroid = () =>
  typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);

// Cached lazily on first call in a browser environment. Touch capability
// doesn't change during a session, so there's no need to re-run `matchMedia` on
// every call. We only cache once `navigator`/`window` are available, so a
// `false` computed during SSR isn't frozen and carried onto the client.
let isTouchDeviceCache: boolean | undefined;

export const isTouchDevice = () => {
  if (typeof navigator === "undefined" || typeof window === "undefined") {
    return false;
  }

  if (isTouchDeviceCache === undefined) {
    isTouchDeviceCache =
      navigator.maxTouchPoints > 0 &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
  }

  return isTouchDeviceCache;
};
