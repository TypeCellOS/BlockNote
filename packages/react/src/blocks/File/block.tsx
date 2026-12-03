import { createFileBlockConfig, fileParse } from "@blocknote/core";

import { createReactBlockSpec } from "../../schema/ReactBlockSpec.js";
import { FileBlockWrapper } from "./helpers/render/FileBlockWrapper.js";
import { LinkWithCaption } from "./helpers/toExternalHTML/LinkWithCaption.js";

export const ReactFileBlock = createReactBlockSpec(createFileBlockConfig, {
  meta: {
    fileBlockAccept: ["*/*"],
  },
  render: (props) => <FileBlockWrapper {...props} />,
  parse: fileParse(),
  toExternalHTML: (props) => {
    // The upload placeholder (no URL) is not in the export.
    if (!props.block.props.url?.trim()) {
      return null;
    }

    return (
      <LinkWithCaption caption={props.block.props.caption}>
        <a href={props.block.props.url}>
          {props.block.props.name || props.block.props.url}
        </a>
      </LinkWithCaption>
    );
  },
});
