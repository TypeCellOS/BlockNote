import { type ComponentProps, usePortalElement } from "@blocknote/react";
import { EditorDirectionProvider } from "../EditorDirectionProvider.js";
import { cn } from "../lib/utils.js";
import { useShadCNComponentsContext } from "../ShadCNComponentsContext.js";

export function Modal({
  children,
  label,
  className,
  fullScreen,
  onClose,
}: ComponentProps["Generic"]["Modal"]["Root"]) {
  const { Dialog, DialogContent } = useShadCNComponentsContext()!.Dialog;
  const container = usePortalElement();
  if (!container) {
    return null;
  }
  return (
    <EditorDirectionProvider element={container}>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) {
            onClose();
          }
        }}
      >
        <DialogContent
          container={container}
          aria-label={label}
          className={cn(fullScreen && "h-full w-full rounded-none", className)}
        >
          {children}
        </DialogContent>
      </Dialog>
    </EditorDirectionProvider>
  );
}
