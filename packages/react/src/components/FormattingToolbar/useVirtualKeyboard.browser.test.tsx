import {
  describe,
  expect,
  vi,
  type MockInstance,
  type TestContext,
} from "vite-plus/test";
import { render } from "vitest-browser-react";
import { useVirtualKeyboard } from "./useVirtualKeyboard.js";

const VIEWPORT_PROPERTIES = [
  "--bn-vv-top",
  "--bn-vv-left",
  "--bn-vv-width",
  "--bn-vv-height",
  "--bn-vv-scale",
] as const;

class FakeVisualViewport extends EventTarget {
  offsetTop = 0;
  offsetLeft = 0;
  width = 390;
  height = 800;
  scale = 1;
}

function Probe() {
  const open = useVirtualKeyboard();
  return <output aria-label="Keyboard open">{String(open)}</output>;
}

function stubVisualViewport(onTestFinished: TestContext["onTestFinished"]) {
  const original = Object.getOwnPropertyDescriptor(window, "visualViewport");
  const viewport = new FakeVisualViewport();
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: viewport,
  });
  onTestFinished(() => {
    if (original) {
      Object.defineProperty(window, "visualViewport", original);
    } else {
      Reflect.deleteProperty(window, "visualViewport");
    }
  });
  return viewport;
}

function viewportWriteCalls(
  spy: MockInstance<CSSStyleDeclaration["setProperty"]>,
) {
  return spy.mock.calls.filter(([property]) => property.startsWith("--bn-vv-"));
}

describe("useVirtualKeyboard", () => {
  it("does not write --bn-vv-* root styles on mount or resize when idle without a scroll container", async ({
    onTestFinished,
  }) => {
    const viewport = stubVisualViewport(onTestFinished);
    const setPropertySpy = vi.spyOn(
      document.documentElement.style,
      "setProperty",
    );
    onTestFinished(() => setPropertySpy.mockRestore());

    const { getByRole, unmount } = await render(<Probe />);
    onTestFinished(() => unmount());

    await expect
      .element(getByRole("status", { name: "Keyboard open" }))
      .toHaveTextContent("false");
    expect(viewportWriteCalls(setPropertySpy)).toEqual([]);
    for (const property of VIEWPORT_PROPERTIES) {
      expect(document.documentElement.style.getPropertyValue(property)).toBe(
        "",
      );
    }

    viewport.height = 760;
    viewport.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("resize"));

    expect(viewportWriteCalls(setPropertySpy)).toEqual([]);
  });

  it("writes --bn-vv-* styles for a scroll container and skips unchanged properties on resize", async ({
    onTestFinished,
  }) => {
    const viewport = stubVisualViewport(onTestFinished);
    const container = document.createElement("div");
    container.className = "bn-scroll-container";
    document.body.append(container);
    onTestFinished(() => container.remove());

    const setPropertySpy = vi.spyOn(
      document.documentElement.style,
      "setProperty",
    );
    onTestFinished(() => setPropertySpy.mockRestore());

    const { unmount } = await render(<Probe />);
    onTestFinished(() => unmount());

    expect(document.documentElement.style.getPropertyValue("--bn-vv-top")).toBe(
      "0px",
    );
    expect(
      document.documentElement.style.getPropertyValue("--bn-vv-left"),
    ).toBe("0px");
    expect(
      document.documentElement.style.getPropertyValue("--bn-vv-width"),
    ).toBe("390px");
    expect(
      document.documentElement.style.getPropertyValue("--bn-vv-height"),
    ).toBe("800px");
    expect(
      document.documentElement.style.getPropertyValue("--bn-vv-scale"),
    ).toBe("1");

    setPropertySpy.mockClear();
    viewport.dispatchEvent(new Event("resize"));
    expect(viewportWriteCalls(setPropertySpy)).toEqual([]);

    viewport.height = 760;
    viewport.dispatchEvent(new Event("resize"));
    expect(viewportWriteCalls(setPropertySpy)).toEqual([
      ["--bn-vv-height", "760px"],
    ]);
  });

  it("publishes --bn-vv-* while the virtual keyboard is open and clears them when it closes", async ({
    onTestFinished,
  }) => {
    const viewport = stubVisualViewport(onTestFinished);
    const setPropertySpy = vi.spyOn(
      document.documentElement.style,
      "setProperty",
    );
    const removePropertySpy = vi.spyOn(
      document.documentElement.style,
      "removeProperty",
    );
    onTestFinished(() => {
      setPropertySpy.mockRestore();
      removePropertySpy.mockRestore();
    });

    const { getByRole, unmount } = await render(<Probe />);
    onTestFinished(() => unmount());

    const status = getByRole("status", { name: "Keyboard open" });
    await expect.element(status).toHaveTextContent("false");
    expect(viewportWriteCalls(setPropertySpy)).toEqual([]);

    viewport.height = 450;
    viewport.dispatchEvent(new Event("resize"));
    await expect.element(status).toHaveTextContent("true");
    expect(
      document.documentElement.style.getPropertyValue("--bn-vv-height"),
    ).toBe("450px");

    setPropertySpy.mockClear();
    viewport.dispatchEvent(new Event("resize"));
    expect(viewportWriteCalls(setPropertySpy)).toEqual([]);

    viewport.height = 800;
    viewport.dispatchEvent(new Event("resize"));
    await expect.element(status).toHaveTextContent("false");
    for (const property of VIEWPORT_PROPERTIES) {
      expect(document.documentElement.style.getPropertyValue(property)).toBe(
        "",
      );
    }

    setPropertySpy.mockClear();
    removePropertySpy.mockClear();
    viewport.dispatchEvent(new Event("resize"));
    expect(viewportWriteCalls(setPropertySpy)).toEqual([]);
    expect(removePropertySpy).not.toHaveBeenCalled();
  });
});
