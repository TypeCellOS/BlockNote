import { Modal as MantineModal } from "@mantine/core";
import { type ComponentProps, usePortalElement } from "@blocknote/react";
import { EditorDirectionProvider } from "../EditorDirectionProvider.js";

export function Modal({
  children,
  label,
  className,
  fullScreen,
  onClose,
}: ComponentProps["Generic"]["Modal"]["Root"]) {
  const target = usePortalElement();
  if (!target) {
    return null;
  }
  return (
    <EditorDirectionProvider element={target}>
      <MantineModal.Root
        opened
        onClose={onClose}
        fullScreen={fullScreen}
        portalProps={{ target }}
      >
        <MantineModal.Overlay backgroundOpacity={0.8} />
        <MantineModal.Content aria-label={label} className={className}>
          {children}
        </MantineModal.Content>
      </MantineModal.Root>
    </EditorDirectionProvider>
  );
}
