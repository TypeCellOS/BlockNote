import {
  Button as MantineButton,
  CheckIcon as MantineCheckIcon,
  Menu as MantineMenu,
} from "@mantine/core";

import { assertEmpty, mergeCSSClasses } from "@blocknote/core";
import { ComponentProps, preventFocusOnTap } from "@blocknote/react";
import { forwardRef, useState } from "react";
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
    ...rest
  } = props;

  assertEmpty(rest);

  const [opened, setOpened] = useState(false);

  const selectedItem = items.filter((p) => p.isSelected)[0];

  if (!selectedItem) {
    return null;
  }

  return (
    <EditorDirectionProvider element={portalElement}>
      <MantineMenu
        opened={opened}
        onChange={setOpened}
        withinPortal={!!portalElement}
        portalProps={portalElement ? { target: portalElement } : undefined}
        transitionProps={{
          exitDuration: 0,
        }}
        disabled={isDisabled}
        // Do not move focus to the dropdown when requested (mobile), as it blurs
        // the editor's contentEditable and dismisses the on-screen keyboard.
        trapFocus={preventFocusOnOpen ? false : undefined}
        middlewares={{
          flip: true,
          shift: true,
          inline: false,
          size: true,
        }}
      >
        <MantineMenu.Target>
          <MantineButton
            data-toolbar-toggle=""
            className="bn-toolbar-button"
            // How-to-test: without it, tapping the block type select focuses the button and closes the keyboard (covered by skinFocus, android, mantine: "opening the block type select keeps focus in the editor").
            onMouseDown={preventFocusOnTap}
            onKeyDown={(event) => {
              if (
                (event.key === "ArrowDown" || event.key === "ArrowUp") &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey
              ) {
                event.preventDefault();
                setOpened(true);
              }
            }}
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
