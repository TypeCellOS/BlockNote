const clipboardMarker = '<template data-blocknote-clipboard="true"></template>';

export function markBlockNoteClipboardHTML(html: string): string {
  return html ? clipboardMarker + html : html;
}

export function isBlockNoteClipboardHTML(html: string): boolean {
  return html.startsWith(clipboardMarker);
}

export function unwrapBlockNoteClipboardHTML(html: string): string {
  if (!isBlockNoteClipboardHTML(html)) {
    return html;
  }
  return html.slice(clipboardMarker.length);
}
