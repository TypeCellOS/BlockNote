import assert from "node:assert/strict";
import type { Locator, Page } from "@playwright/test";
import type { Clip } from "./record.ts";

export async function play(
  page: Page,
  clip: Clip,
  frame: (count?: number) => Promise<void>,
) {
  let x = 470;
  let y = 320;
  let down = false;
  const hero = clip === "blocknote-explainer";

  function key(name: string) {
    return page.keyboard.press(name);
  }
  function wait(ms: number) {
    return page.waitForTimeout(ms);
  }
  async function hold(ms: number) {
    await wait(Math.min(ms, 220));
    await frame(Math.round(ms * 0.06));
  }
  async function write(text: string, frames = 4) {
    for (const character of text) {
      await page.keyboard.type(character);
      await frame(frames);
    }
  }

  async function move(
    targetX: number,
    targetY: number,
    steps = 22,
    show = true,
  ) {
    const startX = x;
    const startY = y;
    for (let i = 1; i <= steps; i++) {
      const progress = 0.5 - 0.5 * Math.cos((Math.PI * i) / steps);
      x = startX + (targetX - startX) * progress;
      y = startY + (targetY - startY) * progress;
      await page.mouse.move(x, y);
      await page.evaluate(
        ([x, y, d, show]) => {
          Object.assign(document.getElementById("pointer")!.style, {
            left: x - 3 + "px",
            top: y - 3 + "px",
            display: show ? "block" : "none",
            transform: `scale(${d ? 0.8 : 1})`,
          });
        },
        [x, y, down, show] as const,
      );
      await frame();
    }
  }

  async function point(target: Locator, steps: number) {
    await target.waitFor();
    const box = await target.boundingBox();
    assert.ok(box, `Missing target: ${target.toString()}`);
    await move(box.x + box.width / 2, box.y + box.height / 2, steps);
  }
  async function press() {
    down = true;
    await page.mouse.down();
    await move(x, y, 1);
    await frame(4);
  }
  async function release() {
    await page.mouse.up();
    down = false;
    await move(x, y, 1);
  }
  async function click(target: Locator, steps = 20) {
    await point(target, steps);
    await hold(180);
    await press();
    await release();
    await hold(180);
  }

  function label(name: string) {
    return page.locator(`[aria-label="${name}"]`);
  }
  function word(text: string) {
    return page.getByText(text, { exact: true }).first();
  }
  async function selectFirstLine() {
    const [left, right, center] = await page.evaluate(() => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(".bn-inline-content")!);
      const box = range.getBoundingClientRect();
      return [box.x, box.right, box.y + box.height / 2];
    });
    await move(right + 3, center, 18);
    await press();
    await move(left - 1, center, 27);
    await release();
    await hold(350);
  }
  if (clip === "batteries-included") {
    await page.evaluate(() => window.editor.focus());
    await hold(320);
    await write("/h", 9);
    await hold(440);
    x = 253;
    y = 50;
    await click(word("Heading 3"));
    await move(400, 295, 15);
    await move(x, y, 1, false);
    await write("Batteries included", 4);
    await hold(330);
    await key("Enter");
    await write("/emo", 8);
    await hold(380);
    await key("Enter");
    await hold(250);
    await write("batte", 6);
    await hold(350);
    await key("ArrowRight");
    await hold(350);
    await key("Enter");
    await hold(390);
    await selectFirstLine();
    await click(label("Italic"));
    await click(label("Underline"), 11);
    await move(338, 188, 23);
    await page.mouse.click(x, y);
    await move(460, 340, 16);
    await move(x, y, 1, false);
    await hold(1050);
    await page.locator(".bn-inline-content").getByText("🔋").first().waitFor();
    assert.ok(
      await page.evaluate(() => {
        const block = window.editor.document[0];
        if (block.type !== "heading" || block.props.level !== 3) return false;
        const first = block.content[0];
        return (
          first.type === "text" && first.styles.italic && first.styles.underline
        );
      }),
    );
  }
  if (clip === "dragdrop") {
    x = 276;
    y = 38;
    await move(140, 90, 16);
    await hold(440);
    await move(91, 123, 16);
    await hold(320);
    await point(label("Open block menu"), 18);
    await hold(340);
    await press();
    await move(68, 120, 7);
    await move(87, 45, 38);
    await hold(410);
    await release();
    await hold(480);
    assert.equal(
      await page.locator(".bn-inline-content").nth(1).innerText(),
      "Drag and drop",
    );
    await move(122, 156, 32);
    await hold(330);
    await click(label("Open block menu"));
    await point(word("Colors"), 17);
    await hold(400);
    await move(161, 170, 15);
    await click(word("Red"), 14);
    await move(315, 186, 25);
    await hold(480);
    await move(475, 350, 28);
    await move(x, y, 1, false);
    await hold(1100);
    assert.equal(
      await page.evaluate(() => {
        const block = window.editor.document[4];
        return block.type === "bulletListItem" && block.props.textColor;
      }),
      "red",
    );
  }
  if (clip === "ai-select" || hero) {
    if (!hero) {
      x = 274;
      y = 150;
      await hold(350);
      await selectFirstLine();
      await click(label("Edit with AI"), 32);
      await move(438, 59, 15);
      await move(x, y, 1, false);
    } else {
      await page.evaluate(() => window.openAI());
      await hold(650);
    }
    await hold(380);
    await write(
      hero ? "Create a short BlockNote explainer" : "Translate into French",
      hero ? 3 : 5,
    );
    await hold(460);
    await key("Enter");
    await wait(80);
    await frame(30);
    for (let i = 0; i < 80; i++) {
      if (await word("Accept").isVisible()) break;
      await wait(22);
      await frame(3);
    }
    await word("Accept").waitFor();
    await hold(1150);
    await key("Enter");
    await hold(480);
    if (!hero) {
      await page.evaluate(() => window.editor.blur());
      await word("Bienvenue à BlockNote").waitFor();
      await hold(950);
    } else {
      await page.evaluate(() => {
        window.peer = window.join();
      });
      await page.locator("#peer .bn-editor").waitFor();
      await page.evaluate(() => {
        window.peer.setTextCursorPosition(window.peer.document[4], "end");
        window.peer.focus();
      });
      for (let i = 0; i < 3; i++) await key("Shift+ArrowLeft");
      async function zoom(sign: boolean) {
        for (let i = 0; i <= 24; i++) {
          const z =
            1 +
            1.08 * (0.5 - 0.5 * Math.cos((Math.PI * (sign ? i : 24 - i)) / 24));
          await page.evaluate((z) => {
            document.getElementById("root")!.style.transform = `scale(${z})`;
          }, z);
          await frame();
        }
      }
      await wait(150);
      await zoom(true);
      await hold(420);
      await write("Multiplayer support", 5);
      await hold(470);
      await page.locator("#root").getByText("Multiplayer support").waitFor();
      await zoom(false);
      await page.evaluate(
        () => (document.getElementById("root")!.style.transform = ""),
      );
      await page.evaluate(() => {
        window.editor.setTextCursorPosition(window.editor.document[4], "end");
        window.editor.focus();
      });
      await key("Enter");
      await write("Simple to set up:", 4);
      await hold(300);
      await key("Enter");
      await key("Enter");
      await write("/code", 8);
      await hold(450);
      await key("Enter");
      await hold(260);
      await page.evaluate(() => {
        window.editor.updateBlock(window.editor.document[6], {
          type: "codeBlock",
          props: { language: "tsx" },
        });
      });
      await hold(220);
      await page.keyboard.insertText(
        'import "@blocknote/core/fonts/inter.css";\nimport "@blocknote/mantine/style.css";\n\nexport default function App() {\n  const editor = useCreateBlockNote();\n  return <BlockNoteView editor={editor} />;\n}',
      );
      await page
        .locator("#root pre")
        .filter({ hasText: "useCreateBlockNote" })
        .waitFor();
      await wait(600);
      await page.evaluate(() => window.editor.blur());
      await hold(1800);
    }
  }
}
