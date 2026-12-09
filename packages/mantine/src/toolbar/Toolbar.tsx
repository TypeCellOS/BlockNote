import { focusContainerProps } from "../focusContainers.js";
import { Flex } from "@mantine/core";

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
        <Flex
          {...focusContainerProps}
          className={className}
          aria-label={ariaLabel}
          ref={ref}
          role="toolbar"
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          gap={variant === "action-toolbar" ? 2 : undefined}
        >
          {children}
        </Flex>
      </EditorDirectionProvider>
    );
  },
);
