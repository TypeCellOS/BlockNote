import {
  markMediaFocusContainer,
  createVideoBlockConfig,
  videoParse,
} from "@blocknote/core";
import { RiVideoFill } from "react-icons/ri";

import {
  createReactBlockSpec,
  ReactCustomBlockRenderProps,
} from "../../schema/ReactBlockSpec.js";
import { useResolveUrl } from "../File/useResolveUrl.js";
import { FigureWithCaption } from "../File/helpers/toExternalHTML/FigureWithCaption.js";
import { ResizableFileBlockWrapper } from "../File/helpers/render/ResizableFileBlockWrapper.js";

export const VideoPreview = (
  props: Omit<
    ReactCustomBlockRenderProps<typeof createVideoBlockConfig>,
    "contentRef"
  >,
) => {
  const resolved = useResolveUrl(props.block.props.url!);

  return (
    <div
      ref={markMediaFocusContainer}
      role="group"
      aria-label={
        props.block.props.caption ||
        props.block.props.name ||
        props.editor.dictionary.slash_menu.video.title
      }
      style={{ width: "100%" }}
    >
      <video
        className={"bn-visual-media"}
        src={
          resolved.loadingState === "loading"
            ? props.block.props.url
            : resolved.downloadUrl
        }
        controls={true}
        width={props.block.props.previewWidth || undefined}
        contentEditable={false}
        draggable={false}
      />
    </div>
  );
};

export const VideoToExternalHTML = (
  props: Omit<
    ReactCustomBlockRenderProps<typeof createVideoBlockConfig>,
    "contentRef"
  >,
) => {
  // The upload placeholder (no URL) is not in the export.
  if (!props.block.props.url?.trim()) {
    return null;
  }

  const video = (
    <video
      src={props.block.props.url}
      width={props.block.props.previewWidth || undefined}
    />
  );

  if (props.block.props.caption) {
    return (
      <FigureWithCaption caption={props.block.props.caption}>
        {video}
      </FigureWithCaption>
    );
  }

  return video;
};

export const VideoBlock = (
  props: ReactCustomBlockRenderProps<typeof createVideoBlockConfig>,
) => {
  return (
    <ResizableFileBlockWrapper
      {...(props as any)}
      buttonIcon={<RiVideoFill size={24} />}
    >
      <VideoPreview {...(props as any)} />
    </ResizableFileBlockWrapper>
  );
};

export const ReactVideoBlock = createReactBlockSpec(
  createVideoBlockConfig,
  (config) => ({
    meta: {
      fileBlockAccept: ["video/*"],
    },
    render: VideoBlock,
    parse: videoParse(config),
    toExternalHTML: VideoToExternalHTML,
    runsBefore: ["file"],
  }),
);
