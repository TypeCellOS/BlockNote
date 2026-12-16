import type { DefaultProps } from "@blocknote/core";
import { useComponentsContext } from "../../../editor/ComponentsContext.js";
import { useTextAlignment } from "../useTextAlignment.js";

export function TextAlignButton(props: {
  textAlignment: DefaultProps["textAlignment"];
}) {
  const Components = useComponentsContext()!;
  const state = useTextAlignment();
  if (!state) {
    return null;
  }
  const { Icon, tooltip, onClick } = state.getOption(props.textAlignment);
  return (
    <Components.FormattingToolbar.Button
      className={"bn-toolbar-button bn-text-align-button"}
      data-test={`alignText${
        props.textAlignment.slice(0, 1).toUpperCase() +
        props.textAlignment.slice(1)
      }`}
      onClick={onClick}
      isSelected={state.alignments.every(
        (alignment) => alignment === props.textAlignment,
      )}
      label={tooltip}
      mainTooltip={tooltip}
      icon={<Icon />}
    />
  );
}
