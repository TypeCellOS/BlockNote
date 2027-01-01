# Regenerating the homepage videos

Run from the repository root with the project's Node version, FFmpeg with
`libx264`, ImageMagick (`magick`) with WebP support on your PATH, and a
system emoji font installed. The original
recordings used macOS; font rendering and emoji can differ across platforms.

```sh
vp install
pnpm --dir playground exec playwright install chromium

# Record both themes without changing docs/public. Prints a temporary directory.
vp run record:homepage --preview

# Replace just one pair, or all eight MP4s and their WebP posters.
vp run record:homepage dragdrop
vp run record:homepage
```

You can combine `--preview` with any of `ai-select`, `batteries-included`,
`dragdrop`, and `blocknote-explainer`. The command starts a private playground
server, captures at 2×, and encodes silent 60 fps videos. It stages the entire
requested set before copying to `docs/public/video/` (light: `<clip>.mp4`,
dark: `<clip>-dark.mp4`). Each video gets a matching `.webp` static preview
for reduced motion. The hero uses its first frame while loading; feature
posters use `posterSeconds` in `record.ts` to show the action. Delete
preview directories when you're done.

- `editor.tsx` sets up the document, a fixed AI tool response and an offscreen
  Yjs collaborator. No API credentials or collaboration server are needed.
- `scenes.ts` drives the editor and checks the resulting edits. It releases
  the simulated AI response after capturing a fixed loading pose. When updating
  menus or spacing, preview the affected scenes and check pointer positions,
  especially the drag target and the hero zoom.
- `recording.css` controls framing. `record.ts` sets the viewport sizes,
  captures frames and runs FFmpeg.
