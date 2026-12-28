import { expect } from "vite-plus/test";

it.for(["resolve", "reject"] as const)(
  "hides the broken image while waiting for resolveFileUrl to %s",
  async (outcome, { setupEditor }) => {
    const pending = Promise.withResolvers<string>();
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        { type: "image", props: { name: "Lake", url: "stored-photo" } },
      ],
      resolveFileUrl: () => pending.promise,
    });

    const image = editor.domElement!.querySelector("img")!;
    expect(getComputedStyle(image).opacity).toBe("0");
    expect(image.getAttribute("src")).toBeNull();
    expect(editor.blocksToFullHTML()).not.toContain("opacity: 0");

    if (outcome === "resolve") {
      pending.resolve("/image.svg");
    } else {
      pending.reject(new Error("Offline"));
    }

    await expect.poll(() => getComputedStyle(image).opacity).toBe("1");
    expect(image.getAttribute("src")).toBe(
      outcome === "resolve" ? "/image.svg" : null,
    );
    expect(image.alt).toBe("Lake");
  },
);
