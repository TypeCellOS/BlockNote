import {
  CheckIcon as MantineCheckIcon,
  Menu as MantineMenu,
  useDirection,
} from "@mantine/core";

import { assertEmpty, mergeCSSClasses } from "@blocknote/core";
import { ComponentProps, useUIMode } from "@blocknote/react";
import { createContext, forwardRef, useContext } from "react";
import { EditorDirectionProvider } from "../EditorDirectionProvider.js";
import { physicalPosition } from "../physicalPosition.js";

const SubMenuContext = createContext<
  | {
      onMenuMouseOver: () => void;
      onMenuMouseLeave: () => void;
    }
  | undefined
>(undefined);

export const Menu = (props: ComponentProps["Generic"]["Menu"]["Root"]) => {
  const { dir } = useDirection();
  const isMobile = useUIMode() === "mobile";
  const {
    children,
    onOpenChange,
    position,
    portalElement,
    preventFocusOnOpen,
    sub,
    ...rest
  } = props;

  assertEmpty(rest);

  const opensAbove = isMobile && position === undefined;

  if (sub) {
    return (
      <MantineMenu.Sub
        transitionProps={{ duration: 250, exitDelay: 250 }}
        middlewares={{
          flip: { fallbackStrategy: "bestFit" },
          shift: true,
          inline: false,
          size: true,
        }}
        onChange={onOpenChange}
        position={physicalPosition(dir, position)}
      >
        {children}
      </MantineMenu.Sub>
    );
  }

  return (
    <EditorDirectionProvider element={portalElement}>
      {(direction) => (
        <MantineMenu
          withinPortal={!!portalElement}
          portalProps={portalElement ? { target: portalElement } : undefined}
          // Do not move focus to the dropdown when requested (mobile), as it blurs
          // the editor's contentEditable and dismisses the on-screen keyboard.
          trapFocus={preventFocusOnOpen ? false : undefined}
          // Size mobile menus to the space above the keyboard. For other
          // menus, keep choosing the roomiest side when neither side fits.
          middlewares={{
            flip: opensAbove ? false : { fallbackStrategy: "bestFit" },
            shift: true,
            inline: false,
            size: true,
          }}
          onChange={onOpenChange}
          position={physicalPosition(
            direction,
            opensAbove ? "top-start" : position,
          )}
          returnFocus={false}
        >
          {children}
        </MantineMenu>
      )}
    </EditorDirectionProvider>
  );
};

export const MenuItem = forwardRef<
  HTMLButtonElement & HTMLDivElement,
  ComponentProps["Generic"]["Menu"]["Item"]
>((props, ref) => {
  const {
    className,
    children,
    icon,
    checked,
    disabled,
    subTrigger,
    onClick,
    ...rest
  } = props;

  // false, because rest props can be added by mantine when button is used as a trigger
  // assertEmpty in this case is only used at typescript level, not runtime level
  assertEmpty(rest, false);

  if (subTrigger) {
    return (
      <MantineMenu.Sub.Item
        className={mergeCSSClasses("bn-menu-item", className)}
        ref={ref}
        leftSection={icon}
        rightSection={
          checked ? (
            <MantineCheckIcon size={10} />
          ) : checked === false ? (
            <div className={"bn-tick-space"} />
          ) : null
        }
        onClick={onClick}
        disabled={disabled}
        {...rest}
      >
        {children}
      </MantineMenu.Sub.Item>
    );
  }

  return (
    <MantineMenu.Item
      className={mergeCSSClasses("bn-menu-item", className)}
      ref={ref}
      leftSection={icon}
      rightSection={
        checked ? (
          <MantineCheckIcon size={10} />
        ) : checked === false ? (
          <div className={"bn-tick-space"} />
        ) : null
      }
      onClick={onClick}
      disabled={disabled}
      {...rest}
    >
      {children}
    </MantineMenu.Item>
  );
});

export const MenuTrigger = (
  props: ComponentProps["Generic"]["Menu"]["Trigger"],
) => {
  const {
    children,
    sub, // unused
    ...rest
  } = props;

  assertEmpty(rest);

  if (sub) {
    return <MantineMenu.Sub.Target>{children}</MantineMenu.Sub.Target>;
  }

  return <MantineMenu.Target>{children}</MantineMenu.Target>;
};

export const MenuDropdown = forwardRef<
  HTMLDivElement,
  ComponentProps["Generic"]["Menu"]["Dropdown"]
>((props, ref) => {
  const {
    className,
    children,
    sub, //unused
    ...rest
  } = props;

  assertEmpty(rest);

  const ctx = useContext(SubMenuContext);

  if (sub) {
    return (
      <MantineMenu.Sub.Dropdown
        className={className}
        ref={ref}
        onMouseOver={ctx?.onMenuMouseOver}
        onMouseLeave={ctx?.onMenuMouseLeave}
      >
        {children}
      </MantineMenu.Sub.Dropdown>
    );
  }

  return (
    <MantineMenu.Dropdown
      className={className}
      ref={ref}
      onMouseOver={ctx?.onMenuMouseOver}
      onMouseLeave={ctx?.onMenuMouseLeave}
    >
      {children}
    </MantineMenu.Dropdown>
  );
});

export const MenuDivider = forwardRef<
  HTMLDivElement,
  ComponentProps["Generic"]["Menu"]["Divider"]
>((props, ref) => {
  const { className, ...rest } = props;

  assertEmpty(rest);

  return <MantineMenu.Divider className={className} ref={ref} />;
});

export const MenuLabel = forwardRef<
  HTMLDivElement,
  ComponentProps["Generic"]["Menu"]["Label"]
>((props, ref) => {
  const { className, children, ...rest } = props;

  assertEmpty(rest);

  return (
    <MantineMenu.Label className={className} ref={ref}>
      {children}
    </MantineMenu.Label>
  );
});
