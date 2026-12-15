import { defaultProps } from "@blocknote/core";
import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { usePortalElement } from "../../../editor/PortalElementOverride.js";
import { useUIMode } from "../../../editor/UIModeContext.js";
import { useTextAlignment } from "../useTextAlignment.js";

export function TextAlignSelect() {
  const Components = useComponentsContext()!;
  const Menu = Components.Generic.Menu;
  const portalElement = usePortalElement();
  const uiMode = useUIMode();
  const state = useTextAlignment();
  if (!state) {
    return null;
  }

  // Show the first alignment for mixed selections, but highlight only a shared value.
  const { Icon, tooltip } = state.getOption(state.alignments[0]);
  return (
    <Menu.Root
      portalElement={portalElement}
      preventFocusOnOpen={uiMode === "mobile"}
    >
      <Menu.Trigger>
        <Components.FormattingToolbar.Button
          className="bn-toolbar-button"
          data-test="textAlignSelect"
          label={tooltip}
          mainTooltip={tooltip}
          icon={<Icon />}
        />
      </Menu.Trigger>
      <Menu.Dropdown className="bn-menu-dropdown">
        {defaultProps.textAlignment.values.map((alignment) => {
          const { Icon, label, onClick } = state.getOption(alignment);
          return (
            <Menu.Item
              key={alignment}
              className="bn-menu-item"
              icon={<Icon />}
              onClick={onClick}
            >
              {state.alignments.every((value) => value === alignment) ? (
                <strong>{label}</strong>
              ) : (
                label
              )}
            </Menu.Item>
          );
        })}
      </Menu.Dropdown>
    </Menu.Root>
  );
}
