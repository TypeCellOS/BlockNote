import { ReactCustomBlockRenderProps } from "@blocknote/react";
import type { ComponentType } from "react";

import { plainContentToString } from "@blocknote/core";
import type { MathRenderer } from "../../../helpers/MathRenderExtension.js";
import { mathMLExportContent } from "../../../helpers/toExternalHTML/mathMLExportContent.js";
import { MathBlockConfig } from "../../createReactMathBlockSpec.js";

export const BlockMathMLElement = ({
  block,
  editor,
}: ReactCustomBlockRenderProps<MathBlockConfig>) => {
  const source = plainContentToString(block.content);
  const render = editor.getExtension<MathRenderer>("math-render")?.render;

  // `math` isn't part of React's built-in JSX types, so we alias it to a
  // component type to render it as a JSX element.
  const Math = "math" as unknown as ComponentType<{
    xmlns: string;
    display: string;
    alttext: string;
    dangerouslySetInnerHTML: { __html: string };
  }>;

  return (
    <Math
      xmlns="http://www.w3.org/1998/Math/MathML"
      display="block"
      alttext={source}
      dangerouslySetInnerHTML={{
        __html: mathMLExportContent(source, false, render),
      }}
    />
  );
};
