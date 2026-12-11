import { assertEmpty, mergeCSSClasses } from "@blocknote/core";
import { ComponentProps } from "@blocknote/react";
import { forwardRef } from "react";

type AttributionTooltipProps = ComponentProps["AttributionTooltip"]["Root"];

export const AttributionTooltip = forwardRef<
  HTMLSpanElement,
  AttributionTooltipProps
>((props, ref) => {
  const {
    className,
    markClassName,
    backgroundColor,
    dataAttributes,
    children,
    ...rest
  } = props;

  assertEmpty(rest);

  return (
    <span
      className={mergeCSSClasses(className || "", markClassName || "")}
      style={markClassName ? undefined : { backgroundColor }}
      {...dataAttributes}
      ref={ref}
    >
      {children}
    </span>
  );
});
