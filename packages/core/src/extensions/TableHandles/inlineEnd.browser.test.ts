import { expect } from "vite-plus/test";
import { TableHandlesExtension } from "./TableHandles.js";

it.for(["ltr", "rtl"] as const)(
  "%s offers column extension beyond the table's inline end",
  async (direction, { setupEditor }) => {
    const { editor } = await setupEditor({
      mountType: "dom",
      initialContent: [
        {
          id: "table",
          type: "table",
          content: { type: "tableContent", rows: [{ cells: ["A", "B", "C"] }] },
        },
      ],
    });
    const root = editor.domElement!;
    root.dir = direction;
    root
      .querySelectorAll("td")[2]
      .dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    const rect = root.querySelector("tbody")!.getBoundingClientRect();
    const wrapper = root.querySelector(".tableWrapper")!;
    const { store } = editor.getExtension(TableHandlesExtension)!;
    const clientX = direction === "rtl" ? rect.left - 5 : rect.right + 5;
    const clientY = rect.top + rect.height / 2;
    wrapper.dispatchEvent(
      new MouseEvent("mousemove", { bubbles: true, clientX, clientY }),
    );
    const edgeState = store.state;
    expect(edgeState).toMatchObject({
      kind: "hover",
      edges: { column: true },
      cell: undefined,
    });

    wrapper.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX,
        clientY: clientY + 1,
      }),
    );
    expect(store.state).toBe(edgeState);

    wrapper.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX: direction === "rtl" ? rect.left - 25 : rect.right + 25,
        clientY,
      }),
    );
    expect(store.state).toMatchObject({
      kind: "hover",
      edges: { column: false },
    });

    const inlineEnd = Math.floor(direction === "rtl" ? rect.left : rect.right);
    wrapper.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX: inlineEnd,
        clientY,
      }),
    );
    expect(store.state).toMatchObject({
      kind: "hover",
      edges: { column: true },
    });

    wrapper.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX: inlineEnd + (direction === "rtl" ? 1 : -1),
        clientY,
      }),
    );
    expect(store.state).toMatchObject({
      kind: "hover",
      edges: { column: false },
    });
  },
);
