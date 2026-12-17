import { focusContainerProps } from "../focusContainers.js";
import { Toolbar as MantineToolbar } from "@mantine/core";

import { assertEmpty } from "@blocknote/core";
import { ComponentProps } from "@blocknote/react";
import { forwardRef } from "react";
import { EditorDirectionProvider } from "../EditorDirectionProvider.js";

type ToolbarProps = ComponentProps["Generic"]["Toolbar"]["Root"];

export const Toolbar = forwardRef<HTMLDivElement, ToolbarProps>(
  (props, ref) => {
    const {
      className,
      "aria-label": ariaLabel,
      children,
      onMouseEnter,
      onMouseLeave,
      variant,
      trapFocus: _trapFocus,
      ...rest
    } = props;

    assertEmpty(rest);

    return (
      <EditorDirectionProvider>
        <MantineToolbar
          {...focusContainerProps}
          className={className}
          aria-label={ariaLabel}
          ref={ref}
          withBorder={false}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          style={
            variant === "action-toolbar"
              ? { gap: 2, flexWrap: "nowrap" }
              : undefined
          }
        >
          {children}
        </MantineToolbar>
      </EditorDirectionProvider>
    );
  },
);
