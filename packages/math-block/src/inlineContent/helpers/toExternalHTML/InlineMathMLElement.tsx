import { StyleSchema } from "@blocknote/core";
import { ReactCustomInlineContentRenderProps } from "@blocknote/react";
import type { ComponentType } from "react";

import type { MathRenderer } from "../../../helpers/MathRenderExtension.js";
import { mathMLExportContent } from "../../../helpers/toExternalHTML/mathMLExportContent.js";
import { MathInlineContentConfig } from "../../createReactMathInlineContentSpec.js";

export const InlineMathMLElement = ({
  inlineContent,
  editor,
}: ReactCustomInlineContentRenderProps<
  MathInlineContentConfig,
  StyleSchema
>) => {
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
      display="inline"
      alttext={inlineContent.content}
      dangerouslySetInnerHTML={{
        __html: mathMLExportContent(inlineContent.content, true, render),
      }}
    />
  );
};
