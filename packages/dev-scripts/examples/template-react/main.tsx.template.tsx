import type { Project } from "../util.js";

const template = (
  project: Project,
) => `// AUTO-GENERATED FILE, DO NOT EDIT DIRECTLY
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./src/App.jsx";
${
  project.config.tailwind
    ? `import "./tailwind.css";
`
    : ""
}
const root = createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`;

export default template;
