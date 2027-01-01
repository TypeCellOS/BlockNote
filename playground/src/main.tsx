import {
  AppShell,
  MantineProvider,
  ScrollArea,
  TextInput,
} from "@mantine/core";
import React from "react";
import { createRoot } from "react-dom/client";
import {
  Link,
  Outlet,
  RouterProvider,
  createBrowserRouter,
} from "react-router-dom";

// Import the hook directly so opening the menu in dev doesn't load the editor.
import { usePrefersColorScheme } from "../../packages/react/src/hooks/usePrefersColorScheme.js";
import { examples } from "./examples.gen.js";
import "./style.css";

window.React = React;

const links = examples.map(({ title, fullSlug }) => ({
  label: title.toLowerCase(),
  row: (
    <div key={fullSlug}>
      <Link to={fullSlug}>{title}</Link>
    </div>
  ),
}));

function ExampleMenu() {
  const [searchQuery, setSearchQuery] = React.useState("");
  const query = searchQuery.toLowerCase();

  return (
    <AppShell.Navbar p="xs">
      <TextInput
        placeholder="Search examples..."
        value={searchQuery}
        onChange={(event) => setSearchQuery(event.currentTarget.value)}
        mb="md"
      />
      <AppShell.Section grow component={ScrollArea} mx="-xs" px="xs">
        {links
          .filter(({ label }) => label.includes(query))
          .map(({ row }) => row)}
      </AppShell.Section>
    </AppShell.Navbar>
  );
}

function Root() {
  const themePreference = usePrefersColorScheme();
  const hideMenu = window.location.search.includes("hideMenu");

  return (
    <MantineProvider
      forceColorScheme={
        themePreference === "no-preference" ? undefined : themePreference
      }
    >
      <AppShell
        navbar={
          hideMenu
            ? undefined
            : {
                width: 300,
                breakpoint: 0,
              }
        }
        padding={0}
      >
        {!hideMenu && <ExampleMenu />}
        <AppShell.Main>
          <Outlet />
        </AppShell.Main>
      </AppShell>
    </MantineProvider>
  );
}

function App({
  load,
}: {
  load: () => Promise<{ default: React.ComponentType }>;
}) {
  const [Example, setExample] = React.useState<
    React.ComponentType | "loading" | "failed"
  >("loading");

  React.useEffect(() => {
    void load().then(
      (module) => setExample(() => module.default),
      (error: unknown) => {
        setExample("failed");
        window.reportError(error);
      },
    );
  }, [load]);

  if (Example === "failed") {
    return (
      <div role="alert">
        Couldn’t load this example. <a href={window.location.href}>Reload</a>
      </div>
    );
  }
  return Example === "loading" ? <div>Loading...</div> : <Example />;
}

const router = createBrowserRouter([
  {
    path: "/",
    element: <Root />,
    children: examples.map(({ fullSlug, load }) => ({
      path: fullSlug,
      element: <App key={fullSlug} load={load} />,
    })),
  },
]);

const root = createRoot(document.getElementById("root")!);
root.render(<RouterProvider router={router} />);
