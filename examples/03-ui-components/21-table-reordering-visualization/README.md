# Table Reordering Visualization

BlockNote highlights the rows or columns being moved, marks the drop edge, and shows a preview as you drag. This example uses a Microsoft Loop-inspired palette to style the table and those cues in light and dark mode.

> **Try me out!** Hover a cell and drag one of its handles to rearrange the project plan.

The `.bn-table-drag-preview` wrapper contains the snapshot. Its table picks up the same palette as the editor. Set `--bn-table-drag-source-color` and `--bn-table-drag-source-outline` to style the source highlight, and `--bn-table-drop-cursor-color` to style the drop marker.

**Relevant Docs:**

- [Tables](/docs/features/blocks/tables)
- [Overriding CSS](/docs/react/styling-theming/overriding-css)
