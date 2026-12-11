import { defaultSelectionBuilder, yCursorPlugin } from "@y/prosemirror";
import {
  createExtension,
  ExtensionOptions,
} from "../../editor/BlockNoteExtension.js";
import {
  floatCursorLabel,
  hideCursorLabel,
  remoteEditors,
  showCursorLabel,
} from "../../extensions/Collaboration/cursorLabel.js";
import { CollaborationOptions } from "./index.js";

export type CollaborationUser = {
  id?: string;
  name: string;
  color: string;
  [key: string]: unknown;
};

/**
 * Determine whether the foreground color should be white or black based on a provided background color
 * Inspired by: https://stackoverflow.com/a/3943023
 */
function isDarkColor(bgColor: string): boolean {
  const color = bgColor.charAt(0) === "#" ? bgColor.substring(1, 7) : bgColor;
  const r = parseInt(color.substring(0, 2), 16); // hexToR
  const g = parseInt(color.substring(2, 4), 16); // hexToG
  const b = parseInt(color.substring(4, 6), 16); // hexToB
  const uicolors = [r / 255, g / 255, b / 255];
  const c = uicolors.map((col) => {
    if (col <= 0.03928) {
      return col / 12.92;
    }
    return ((col + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return L <= 0.179;
}

function defaultCursorRender(user: CollaborationUser) {
  const color = typeof user.color === "string" ? user.color : "#ffa500";
  const textColor = isDarkColor(color) ? "white" : "black";
  const cursorElement = document.createElement("span");

  cursorElement.classList.add("bn-collaboration-cursor__base");

  const caretElement = document.createElement("span");
  caretElement.setAttribute("contentedEditable", "false");
  caretElement.classList.add("bn-collaboration-cursor__caret");
  caretElement.style.backgroundColor = color;
  caretElement.style.color = textColor;

  const labelElement = document.createElement("span");

  labelElement.classList.add("bn-collaboration-cursor__label");
  labelElement.style.backgroundColor = color;
  labelElement.style.color = textColor;
  labelElement.insertBefore(document.createTextNode(user.name), null);

  caretElement.insertBefore(labelElement, null);

  cursorElement.insertBefore(document.createTextNode("\u2060"), null); // Non-breaking space
  cursorElement.insertBefore(caretElement, null);
  cursorElement.insertBefore(document.createTextNode("\u2060"), null); // Non-breaking space

  return cursorElement;
}

export const YCursorExtension = createExtension(
  ({ options }: ExtensionOptions<CollaborationOptions>) => {
    const recentlyUpdatedCursors = new Map();
    const awareness =
      options.provider &&
      "awareness" in options.provider &&
      typeof options.provider.awareness === "object"
        ? options.provider.awareness
        : undefined;
    if (awareness) {
      if (
        "setLocalStateField" in awareness &&
        typeof awareness.setLocalStateField === "function"
      ) {
        awareness.setLocalStateField("user", options.user);
      }
    }

    const handleAwarenessChange = ({
      updated,
    }: {
      added: Array<number>;
      updated: Array<number>;
      removed: Array<number>;
    }) => {
      for (const clientID of updated) {
        const cursor = recentlyUpdatedCursors.get(clientID);

        if (cursor) {
          setTimeout(() => {
            showCursorLabel(cursor.element);
          }, 10);

          if (options.showCursorLabels === "always") {
            continue;
          }

          if (cursor.hideTimeout) {
            clearTimeout(cursor.hideTimeout);
          }

          recentlyUpdatedCursors.set(clientID, {
            element: cursor.element,
            hideTimeout: setTimeout(() => {
              hideCursorLabel(cursor.element);
            }, 2000),
          });
        }
      }
    };

    // A collaborator who types is active too.
    const handleTransaction = (
      transaction: Parameters<typeof remoteEditors>[0],
    ) => {
      const updated = remoteEditors(transaction);
      if (updated.length > 0) {
        handleAwarenessChange({ added: [], updated, removed: [] });
      }
    };

    return {
      key: "yCursor",
      mount() {
        if (
          awareness &&
          "on" in awareness &&
          typeof awareness.on === "function"
        ) {
          awareness.on("change", handleAwarenessChange);
          options.fragment.doc?.on("afterTransaction", handleTransaction);

          return () => {
            if ("off" in awareness && typeof awareness.off === "function") {
              awareness.off("change", handleAwarenessChange);
            }
            options.fragment.doc?.off("afterTransaction", handleTransaction);
          };
        }

        return undefined;
      },
      prosemirrorPlugins: [
        awareness
          ? yCursorPlugin(awareness, {
              selectionBuilder(user) {
                // Parse a single CSS color before the builder interpolates it.
                const style = document.createElement("span").style;
                if (typeof user.color === "string") {
                  style.backgroundColor = user.color;
                }
                return defaultSelectionBuilder({
                  ...user,
                  color: style.backgroundColor || "#ffa500",
                });
              },
              cursorBuilder(user, clientID) {
                let cursorData = recentlyUpdatedCursors.get(clientID);

                if (!cursorData) {
                  const cursorElement = (
                    options.renderCursor ?? defaultCursorRender
                  )(user as CollaborationUser);
                  floatCursorLabel(cursorElement);
                  if (options.showCursorLabels === "always") {
                    showCursorLabel(cursorElement);
                  }

                  if (options.showCursorLabels !== "always") {
                    cursorElement.addEventListener("mouseenter", () => {
                      const cursor = recentlyUpdatedCursors.get(clientID)!;
                      showCursorLabel(cursor.element);

                      if (cursor.hideTimeout) {
                        clearTimeout(cursor.hideTimeout);
                        recentlyUpdatedCursors.set(clientID, {
                          element: cursor.element,
                          hideTimeout: undefined,
                        });
                      }
                    });

                    cursorElement.addEventListener("mouseleave", () => {
                      const cursor = recentlyUpdatedCursors.get(clientID)!;

                      recentlyUpdatedCursors.set(clientID, {
                        element: cursor.element,
                        hideTimeout: setTimeout(() => {
                          hideCursorLabel(cursor.element);
                        }, 2000),
                      });
                    });
                  }

                  cursorData = {
                    element: cursorElement,
                    hideTimeout: undefined,
                  };

                  recentlyUpdatedCursors.set(clientID, cursorData);
                }

                return cursorData.element;
              },
            })
          : undefined,
      ].filter((a) => a !== undefined),
      dependsOn: ["ySync"],
      clearCursor() {
        awareness?.setLocalStateField("cursor", null);
      },
      updateUser(user: CollaborationUser) {
        awareness?.setLocalStateField("user", user);
      },
      getUser(): CollaborationUser | undefined {
        const state = awareness?.getLocalState();
        if (!state) {
          return undefined;
        }
        return state["user"];
      },
    } as const;
  },
);
