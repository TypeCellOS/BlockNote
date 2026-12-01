import { assertEmpty } from "@blocknote/core";
import { ComponentProps } from "@blocknote/react";
import { forwardRef } from "react";

import { cn } from "../lib/utils.js";
import { useShadCNComponentsContext } from "../ShadCNComponentsContext.js";

export const Card = forwardRef<
  HTMLDivElement,
  ComponentProps["Comments"]["Card"]
>((props, ref) => {
  const {
    className,
    children,
    selected,
    headerText,
    onFocus,
    onBlur,
    tabIndex,
    ...rest
  } = props;

  assertEmpty(rest);

  const ShadCNComponents = useShadCNComponentsContext()!;

  return (
    <ShadCNComponents.Card.Card
      className={cn(
        className,
        // The padding and the gap are on the card (16px, as in the Mantine
        // skin), not on its sections: the floating composer puts its editor
        // into the card directly, without a section. `p-4 gap-4` replace the
        // spacing of a Card that an app passes. The bundled Card keeps its
        // `py-(--card-spacing) gap-(--card-spacing)`, which `cn` does not
        // replace, thus `--card-spacing` gives them the same 16px.
        "w-[300px] gap-4 p-4 [--card-spacing:--spacing(4)]",
        selected ? "bg-accent text-accent-foreground" : "",
      )}
      onFocus={onFocus}
      onBlur={onBlur}
      tabIndex={tabIndex}
      ref={ref}
    >
      {headerText && <div className={"text-sm italic"}>{headerText}</div>}
      {children}
    </ShadCNComponents.Card.Card>
  );
});

export const CardSection = forwardRef<
  HTMLDivElement,
  ComponentProps["Comments"]["CardSection"]
>((props, ref) => {
  const { className, children, ...rest } = props;

  assertEmpty(rest);

  return (
    <div
      className={cn(
        className,
        // The line separates the comments from the section after them (the
        // reply field), and a card without that section has no line.
        className?.includes("thread-comments")
          ? "flex flex-col gap-4 not-last:border-b not-last:pb-4"
          : "",
      )}
      ref={ref}
    >
      {children}
    </div>
  );
});

export const ExpandSectionsPrompt = forwardRef<
  HTMLButtonElement,
  ComponentProps["Comments"]["ExpandSectionsPrompt"]
>((props, ref) => {
  const { className, children, ...rest } = props;

  assertEmpty(rest, false);

  const ShadCNComponents = useShadCNComponentsContext()!;

  return (
    <ShadCNComponents.Button.Button
      className={cn(
        className,
        "text-foreground w-fit bg-transparent p-0 hover:bg-transparent",
      )}
      ref={ref}
    >
      {children}
    </ShadCNComponents.Button.Button>
  );
});
