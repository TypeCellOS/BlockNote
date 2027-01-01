import { chromium, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { copyFileSync, linkSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { play } from "./scenes.ts";

const clips = [
  "ai-select",
  "batteries-included",
  "dragdrop",
  "blocknote-explainer",
] as const;
export type Clip = (typeof clips)[number];
// The hero starts on its poster; show the features mid-demo, not a blank editor.
const posterSeconds: Record<Clip, number> = {
  "blocknote-explainer": 0,
  "ai-select": 5.5,
  "batteries-included": 6.5,
  dragdrop: 6,
};
const args = process.argv.slice(2).filter((arg) => arg !== "--");
const preview = args.includes("--preview");
const selected = args.filter((arg) => arg !== "--preview");
for (const name of selected) {
  if (!clips.some((clip) => clip === name)) {
    throw new Error(`Unknown clip: ${name}. Choose from ${clips.join(", ")}.`);
  }
}

async function record(page: Page, base: string, clip: Clip, output: string) {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto(`${base}recordings/?clip=${clip}`, {
    waitUntil: "domcontentloaded",
  });
  const editor = page.locator("#root .bn-editor");
  await editor.waitFor();
  await editor.evaluate(async (element) => {
    document.body.style.background = getComputedStyle(element).backgroundColor;
    element.setAttribute("spellcheck", "false");
    await document.fonts.ready;
  });
  if (clip === "dragdrop")
    await editor
      .locator("img")
      .first()
      .evaluate((image) => {
        if (!(image instanceof HTMLImageElement))
          throw new Error("Expected an avatar");
        return image.decode();
      });

  const frames = mkdtempSync(join(tmpdir(), "blocknote-frames-"));
  let index = 0;
  function next() {
    return join(frames, `${String(index++).padStart(4, "0")}.png`);
  }
  // Capture each distinct pose once. Holding a pose costs no additional
  // screenshots, and typing/pointer speed is independent of machine speed.
  async function frame(count = 1) {
    const path = next();
    await page.screenshot({ path });
    for (let i = 1; i < count; i++) linkSync(path, next());
  }
  try {
    await play(page, clip, frame);
    if (errors.length)
      throw new AggregateError(errors, `Editor error in ${clip}`);
    // The original choreography runs at 1.2x for a short homepage loop.
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-framerate",
      "72",
      "-i",
      join(frames, "%04d.png"),
      "-vf",
      "fps=60",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "22",
      // These short loops rarely change the entire frame.
      "-g",
      "600",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-an",
      output,
    ]);
  } finally {
    rmSync(frames, { recursive: true, force: true });
  }
}

async function generate(directory: string) {
  const server = await createServer({
    root: resolve(import.meta.dirname, ".."),
    server: { host: "127.0.0.1", port: 0, hmr: false },
    optimizeDeps: { entries: ["recordings/index.html"] },
    cacheDir: join(directory, "vite"),
  });
  const files: string[] = [];
  try {
    await server.listen();
    const base = server.resolvedUrls!.local[0];
    const browser = await chromium.launch();
    try {
      for (const clip of clips) {
        if (selected.length && !selected.includes(clip)) continue;
        const viewport =
          clip === "blocknote-explainer"
            ? { width: 718, height: 540 }
            : { width: 478, height: 360 };
        for (const colorScheme of ["light", "dark"] as const) {
          const file = `${clip}${colorScheme === "dark" ? "-dark" : ""}.mp4`;
          console.log(`Recording ${file}`);
          const page = await browser.newPage({
            viewport,
            deviceScaleFactor: 2,
            colorScheme,
          });
          await record(page, base, clip, join(directory, file));
          await page.close();
          files.push(file);
          const poster = file.replace(".mp4", ".webp");
          const frame = execFileSync("ffmpeg", [
            "-v",
            "error",
            "-ss",
            String(posterSeconds[clip]),
            "-i",
            join(directory, file),
            "-frames:v",
            "1",
            "-f",
            "image2pipe",
            "-c:v",
            "png",
            "-",
          ]);
          execFileSync(
            "magick",
            ["png:-", "-quality", "85", join(directory, poster)],
            {
              input: frame,
            },
          );
          files.push(poster);
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
  return files;
}

execFileSync("ffmpeg", ["-version"]);
execFileSync("magick", ["-version"]);
const directory = mkdtempSync(join(tmpdir(), "blocknote-homepage-"));
const destination = resolve(import.meta.dirname, "../../docs/public/video");
try {
  const files = await generate(directory);
  if (!preview) {
    for (const file of files)
      copyFileSync(join(directory, file), join(destination, file));
  }
  console.log(
    `Saved ${files.length} files to ${preview ? directory : destination}`,
  );
} finally {
  rmSync(join(directory, "vite"), { recursive: true, force: true });
  if (!preview) rmSync(directory, { recursive: true, force: true });
}
