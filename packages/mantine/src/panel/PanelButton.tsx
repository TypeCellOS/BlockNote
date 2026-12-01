import { Button as MantineButton } from "@mantine/core";

import { assertEmpty, mergeCSSClasses } from "@blocknote/core";
import { ComponentProps } from "@blocknote/react";
import { forwardRef } from "react";

export const PanelButton = forwardRef<
  HTMLButtonElement,
  ComponentProps["FilePanel"]["Button"]
>((props, ref) => {
  const { className, children, type, onClick, label, ...rest } = props;

  assertEmpty(rest);

  return (
    <MantineButton
      type={type}
      size={"xs"}
      aria-label={label}
      className={mergeCSSClasses("bn-panel-button", className)}
      ref={ref}
      onClick={onClick}
      {...rest}
    >
      {children}
    </MantineButton>
  );
});
