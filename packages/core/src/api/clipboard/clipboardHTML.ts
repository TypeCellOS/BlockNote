const clipboardTemplateStart = '<template data-blocknote-clipboard="true">';
const clipboardTemplateEnd = "</template>";

export function markBlockNoteClipboardHTML(html: string): string {
  return html ? clipboardTemplateStart + html + clipboardTemplateEnd : html;
}

export function isBlockNoteClipboardHTML(html: string): boolean {
  return html.startsWith(clipboardTemplateStart);
}

export function unwrapBlockNoteClipboardHTML(html: string): string {
  if (!isBlockNoteClipboardHTML(html) || !html.endsWith(clipboardTemplateEnd)) {
    return html;
  }
  return html.slice(
    clipboardTemplateStart.length,
    -clipboardTemplateEnd.length,
  );
}
