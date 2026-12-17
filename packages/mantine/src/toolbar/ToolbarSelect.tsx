import {
  Button as MantineButton,
  CheckIcon as MantineCheckIcon,
  Menu as MantineMenu,
} from "@mantine/core";

import { assertEmpty, mergeCSSClasses } from "@blocknote/core";
import { ComponentProps, preventFocusOnTap, useUIMode } from "@blocknote/react";
import { forwardRef } from "react";
import { HiChevronDown } from "react-icons/hi";
import { EditorDirectionProvider } from "../EditorDirectionProvider.js";

// TODO: Turn into select?
export const ToolbarSelect = forwardRef<
  HTMLDivElement,
  ComponentProps["FormattingToolbar"]["Select"]
>((props, ref) => {
  const {
    className,
    items,
    isDisabled,
    portalElement,
    preventFocusOnOpen,
    onTriggerClick,
    ...rest
  } = props;

  assertEmpty(rest);

  const isMobile = useUIMode() === "mobile";
  const selectedItem = items.filter((p) => p.isSelected)[0];

  if (!selectedItem) {
    return null;
  }

  return (
    <EditorDirectionProvider element={portalElement}>
      <MantineMenu
        withinPortal={!!portalElement}
        portalProps={portalElement ? { target: portalElement } : undefined}
        transitionProps={{
          exitDuration: 0,
        }}
        disabled={isDisabled}
        // Do not move focus to the dropdown when requested (mobile), as it blurs
        // the editor's contentEditable and dismisses the on-screen keyboard.
        trapFocus={preventFocusOnOpen ? false : undefined}
        position={isMobile ? "top-start" : undefined}
        middlewares={{
          // Let size constrain tall menus above the keyboard, without flipping.
          flip: isMobile ? false : { fallbackStrategy: "bestFit" },
          shift: true,
          inline: false,
          size: true,
        }}
      >
        <MantineMenu.Target>
          <MantineButton
            className="bn-toolbar-button"
            tabIndex={0}
            // How-to-test: without it, tapping the block type select focuses the button and closes the keyboard (covered by skinFocus, android, mantine: "opening the block type select keeps focus in the editor").
            onMouseDown={preventFocusOnTap}
            onClickCapture={onTriggerClick}
            leftSection={selectedItem.icon}
            rightSection={<HiChevronDown />}
            size={"xs"}
            variant={"subtle"}
            disabled={isDisabled}
          >
            {selectedItem.text}
          </MantineButton>
        </MantineMenu.Target>
        <MantineMenu.Dropdown
          className={mergeCSSClasses("bn-toolbar-select", className)}
          ref={ref}
        >
          {items.map((item) => (
            <MantineMenu.Item
              className="bn-menu-item"
              key={item.text}
              onClick={item.onClick}
              leftSection={item.icon}
              rightSection={
                item.isSelected ? (
                  <MantineCheckIcon size={10} className={"bn-tick-icon"} />
                ) : (
                  // Ensures space for tick even if item isn't currently selected.
                  <div className={"bn-tick-space"} />
                )
              }
              disabled={item.isDisabled}
            >
              {item.text}
            </MantineMenu.Item>
          ))}
        </MantineMenu.Dropdown>
      </MantineMenu>
    </EditorDirectionProvider>
  );
});
