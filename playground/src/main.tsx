import { usePrefersColorScheme } from "@blocknote/react";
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

import { examples } from "./examples.gen.js";
import "./style.css";

window.React = React;

const modules = import.meta.glob("../../examples/**/*/App.tsx");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const editors = examples as any;

const previewRoot = document.querySelector<HTMLMetaElement>(
  'meta[name="blocknote-playground-root"]',
);
const previewUrl = previewRoot
  ? new URL(previewRoot.content, window.location.href)
  : undefined;
const reportUrl =
  previewUrl && previewRoot?.hasAttribute("data-e2e-report")
    ? new URL("e2e/", previewUrl).href
    : undefined;

function Root() {
  // const linkStyles = (theme) => ({
  //   root: {
  //     // background: "red",
  //     ...theme.fn.hover({
  //       backgroundColor: "#dfdfdd",
  //     }),

  //     "&[data-active]": {
  //       backgroundColor: "rgba(0, 0, 0, 0.04)",
  //     },
  //   },
  //   // "root:hover": { background: "blue" },
  // });

  const [searchQuery, setSearchQuery] = React.useState("");
  const themePreference = usePrefersColorScheme();

  return (
    <MantineProvider
      forceColorScheme={
        themePreference === "no-preference"
          ? undefined
          : (themePreference as "light" | "dark")
      }
    >
      <AppShell
        navbar={
          window.location.search.includes("hideMenu")
            ? undefined
            : {
                width: 300,
                breakpoint: 0,
              }
        }
        padding={0}
        //   header={<Header height={60} p="xs">
        //   {/* Header content */}
        // </Header>}
      >
        {window.location.search.includes("hideMenu") ? undefined : (
          <AppShell.Navbar p="xs">
            <TextInput
              placeholder="Search examples..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              mb="md"
            />
            <AppShell.Section grow component={ScrollArea} mx="-xs" px="xs">
              {Object.values(editors)
                .flatMap((g: any) => g.projects)
                .filter((editor) =>
                  editor.title
                    .toLowerCase()
                    .includes(searchQuery.toLowerCase()),
                )
                .map((editor, i) => (
                  <div key={i}>
                    <Link to={editor.fullSlug}>{editor.title}</Link>
                  </div>
                ))}

              {/* manitne <NavLink
              styles={linkStyles}
              label="Simple"

              onClick={navi}
              // icon={<IconGauge size={16} stroke={1.5} />}
              // rightSection={<IconChevronRight size={12} stroke={1.5} />}
            />
            <NavLink
              styles={linkStyles}
              label="Two"
              // icon={<IconGauge size={16} stroke={1.5} />}
              // rightSection={<IconChevronRight size={12} stroke={1.5} />}
            /> */}
            </AppShell.Section>
            {reportUrl && (
              <AppShell.Section pt="xs">
                <a href={reportUrl}>Browser test report</a>
              </AppShell.Section>
            )}
          </AppShell.Navbar>
        )}
        <AppShell.Main>
          <Outlet />
        </AppShell.Main>
      </AppShell>
    </MantineProvider>
  );
}

const App = (props: { project: (typeof examples.basic)["projects"][0] }) => {
  const [ExampleComponent, setExampleComponent] = React.useState<any>(null);

  React.useEffect(() => {
    void (async () => {
      // load app async
      const moduleName = "../../" + props.project.pathFromRoot + "/src/App.tsx";
      const module = modules[moduleName];
      const c: any = await module();
      setExampleComponent(c);
    })();
  }, [props.project.pathFromRoot]);

  if (!ExampleComponent) {
    return <div>Loading...</div>;
  }
  // eslint-disable-next-line react/jsx-pascal-case
  return <ExampleComponent.default />;
};

const router = createBrowserRouter(
  [
    {
      path: "/",
      element: <Root />,
      children: Object.values(editors)
        .flatMap((g: any) => g.projects)
        .map((editor) => ({
          path: editor.fullSlug,
          element: <App project={editor} />,
        })),
    },
  ],
  {
    basename: previewUrl?.pathname ?? "/",
  },
);

const root = createRoot(document.getElementById("root")!);
root.render(<RouterProvider router={router} />);
