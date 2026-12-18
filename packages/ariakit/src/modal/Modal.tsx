import { Dialog } from "@ariakit/react";
import { mergeCSSClasses } from "@blocknote/core";
import { type ComponentProps, usePortalElement } from "@blocknote/react";

export function Modal({
  children,
  label,
  className,
  fullScreen,
  onClose,
}: ComponentProps["Generic"]["Modal"]["Root"]) {
  const portalElement = usePortalElement();
  if (!portalElement) {
    return null;
  }
  return (
    <Dialog
      open
      onClose={onClose}
      portalElement={portalElement}
      aria-label={label}
      className={mergeCSSClasses("bn-ak-modal", className ?? "")}
      data-full-screen={fullScreen || undefined}
      backdrop={<div className="bn-ak-modal-backdrop" />}
    >
      {children}
    </Dialog>
  );
}
