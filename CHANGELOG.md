## 0.59.0 (2026-12-22)

In this version, we have added support for "Block Tables" tables which can hold any number of blocks within their table cell content. This enables much more complex content within Tables like images, lists, and any other block content.

Block Tables is brought to you thanks to the support of [XWiki](https://www.xwiki.org) the advanced open-source wiki solution.

https://github.com/user-attachments/assets/43a21fa3-17d4-4934-99a3-91f870a8a9ab

We've also fixed a number of long-standing bugs thanks to the team over at [OpenProject](https://www.openproject.org/) the open-source project management software.

Thanks to all of our contributors, we've seen an uptick in pull requests which have been great for the polish of our project overall.

### 🚀 Features

- **core:** Add opt-in block tables ([cc4cee0758](https://github.com/TypeCellOS/BlockNote/commit/cc4cee0758))
- **core:** Navigate block table cells with the keyboard ([941b6adaab](https://github.com/TypeCellOS/BlockNote/commit/941b6adaab))
- **core:** Add typed schema.except() ([46b45c892d](https://github.com/TypeCellOS/BlockNote/commit/46b45c892d))

### 🩹 Fixes

- **core:** Keep placeholders in sync with collaborative edits and typing ([#3322](https://github.com/TypeCellOS/BlockNote/pull/3322))
- **react:** Keep the inline math popup unclipped in table cells ([#3002](https://github.com/TypeCellOS/BlockNote/pull/3002))
- **react:** Skip link toolbar DOM lookup while the editor view is detached ([#3535](https://github.com/TypeCellOS/BlockNote/pull/3535))
- **core:** Use the active selection for slash menu actions ([#3538](https://github.com/TypeCellOS/BlockNote/pull/3538))
- **core:** Stop a remote cursor outside text from adding a line ([#3539](https://github.com/TypeCellOS/BlockNote/pull/3539))
- **core:** Keep <mark> highlights when parsing HTML ([#3558](https://github.com/TypeCellOS/BlockNote/pull/3558))
- **react:** Keep the suggestion menu on its trigger after a layout shift ([#3342](https://github.com/TypeCellOS/BlockNote/pull/3342))
- **core:** Allow removing a block together with its nested children ([#3552](https://github.com/TypeCellOS/BlockNote/pull/3552))
- **core:** Keep files dropped in the empty space of a column ([#3556](https://github.com/TypeCellOS/BlockNote/pull/3556))
- **core:** Keep the block in place while the + menu is open ([#3557](https://github.com/TypeCellOS/BlockNote/pull/3557))
- **react:** ⚠️ Pass raw timestamps to comment components and show local times ([714bc59a15](https://github.com/TypeCellOS/BlockNote/commit/714bc59a15))
- **core:** Keep ordinary editing inside block table cells ([4da94791ad](https://github.com/TypeCellOS/BlockNote/commit/4da94791ad))
- **core:** Repair block table cells after removing their last block ([7a853d3201](https://github.com/TypeCellOS/BlockNote/commit/7a853d3201))
- **core:** Suppress the side menu inside block table cells ([9fe1176d1f](https://github.com/TypeCellOS/BlockNote/commit/9fe1176d1f))
- Address block table editing and clipboard regressions ([8b8ef01fe8](https://github.com/TypeCellOS/BlockNote/commit/8b8ef01fe8))
- **editor:** Preserve simple table cell serialization order ([d0dcfcc9ba](https://github.com/TypeCellOS/BlockNote/commit/d0dcfcc9ba))
- Address block table exporter regressions ([c5187187fb](https://github.com/TypeCellOS/BlockNote/commit/c5187187fb))
- **core:** Finish selecting table cell text before selecting the next row ([0c7449f6c6](https://github.com/TypeCellOS/BlockNote/commit/0c7449f6c6))
- **core:** Handle table selection and drag edge cases ([ed1af3be60](https://github.com/TypeCellOS/BlockNote/commit/ed1af3be60))
- **core:** Report queued table drops as successful ([3d2cfd0a18](https://github.com/TypeCellOS/BlockNote/commit/3d2cfd0a18))
- Handle rich table selections and vetoed edge resizes ([7b336bd50b](https://github.com/TypeCellOS/BlockNote/commit/7b336bd50b))
- **core:** Navigate gaps around code blocks, equations and media ([#3565](https://github.com/TypeCellOS/BlockNote/pull/3565))
- **exporters:** Preserve table formatting and isolate ODT document state ([7d0232355b](https://github.com/TypeCellOS/BlockNote/commit/7d0232355b))
- **odt:** Await each archive entry before closing the ZIP stream ([1cd335d4cf](https://github.com/TypeCellOS/BlockNote/commit/1cd335d4cf))
- Keep the IME composition when it types a suggestion menu trigger ([#3568](https://github.com/TypeCellOS/BlockNote/pull/3568))

#### ⚠️ Breaking Changes

- **react:** ⚠️ Pass raw timestamps to comment components and show local times ([714bc59a15](https://github.com/TypeCellOS/BlockNote/commit/714bc59a15))

### ❤️ Thank You

- Suryaprakash ([@imssurya](https://github.com/imssurya))
- Nick The Sick ([@nperez0111](https://github.com/nperez0111))
- Mathe-S ([@Mathe-S](https://github.com/Mathe-S))
- Injamul Islam ([@inj-src](https://github.com/inj-src))
- Emil Wåreus <emil.wareus47@gmail.com>
- Matthew Lipski ([@matthewlipski](https://github.com/matthewlipski))
- Jayesh Kugsiya ([@jkugsiya](https://github.com/jkugsiya))
- GENG YUE ([@yorhagengyue](https://github.com/yorhagengyue))
- Satoren <satoreyo@hotmail.com>
- Amine BOUKERFA ([@maboukerfa](https://github.com/maboukerfa))

## 0.58.0 (2026-12-14)

This release makes it easier to move documents between BlockNote and other tools, edit on mobile, and work in right-to-left languages.

- **Better copy, paste, and export.** More of your formatting survives when you paste from Word, Excel, or Google Sheets, work with Markdown and HTML, or export to Word and PDF.
- **Smoother mobile editing.** The text you’re editing stays visible above the toolbar, formatting menus are easier to reach with the keyboard open, and Backspace works more reliably.
- **Better right-to-left support.** Text alignment, menus, and table controls now follow the reading direction, including when you drag or resize columns.
- **Improved accessibility.** Screen readers can identify lists and announce indentation changes. Comment actions are easier to reach by keyboard, and placeholders and side-menu icons have better contrast.
- **Faster-loading diagrams.** Diagram renderers now load on demand, previews follow your editor’s theme, and you can export diagrams to Word and PDF on the server without a browser.
- **Everyday editing shortcuts.** Type `/` at the start of an existing paragraph to turn it into a heading, list, or another block without retyping it. You can also apply inline code directly from the formatting toolbar.

### Upgrading

If you’ve customized BlockNote, review the [updated theme variables](https://www.blocknotejs.org/docs/react/styling-theming/themes#css-variables) and [diagram renderer changes](https://www.blocknotejs.org/docs/features/blocks/diagrams#renderer-compatibility). Existing Mermaid diagrams don’t need a data migration. Custom media toolbars no longer support `FilePreviewButton` or the `showPreview` block property, and `@blocknote/xl-ai` now uses AI SDK 7.

### 🚀 Features

- **diagram:** Replace Mermaid renderer with Pele for smaller bundles, server rendering, and integrated themes ([#3219](https://github.com/TypeCellOS/BlockNote/pull/3219))
- **ai:** Upgrade to AI SDK 7 ([#3267](https://github.com/TypeCellOS/BlockNote/pull/3267))
- A11y testing setup ([#3177](https://github.com/TypeCellOS/BlockNote/pull/3177))
- File panel input/upload button autofocus (BLO-1220) ([#3220](https://github.com/TypeCellOS/BlockNote/pull/3220))
- CSS variables cleanup ([#3370](https://github.com/TypeCellOS/BlockNote/pull/3370))
- Side menu component tests ([#3417](https://github.com/TypeCellOS/BlockNote/pull/3417))
- A11y lint rules ([#3424](https://github.com/TypeCellOS/BlockNote/pull/3424))
- **core:** Improve paste fidelity for Word, Excel, and Google Sheets ([#3412](https://github.com/TypeCellOS/BlockNote/pull/3412))
- **core:** Add incremental list accessibility ([#3454](https://github.com/TypeCellOS/BlockNote/pull/3454))
- Block image toolbar changes (BLO-1227) ([#3337](https://github.com/TypeCellOS/BlockNote/pull/3337))
- Suggestion menu component tests ([#3444](https://github.com/TypeCellOS/BlockNote/pull/3444))
- File panel component tests ([#3509](https://github.com/TypeCellOS/BlockNote/pull/3509))
- Link toolbar component tests ([#3458](https://github.com/TypeCellOS/BlockNote/pull/3458))
- Remaining formatting toolbar component tests ([#3466](https://github.com/TypeCellOS/BlockNote/pull/3466))
- Mobile formatting toolbar component tests ([#3467](https://github.com/TypeCellOS/BlockNote/pull/3467))
- **docs:** Add dark mode and theme-aware homepage demos ([#3521](https://github.com/TypeCellOS/BlockNote/pull/3521))

### 🩹 Fixes

- **core:** Keep the character before an inline code backtick ([#3280](https://github.com/TypeCellOS/BlockNote/pull/3280))
- **diagram:** Improve math rendering ([a8d343369](https://github.com/TypeCellOS/BlockNote/commit/a8d343369))
- **core:** Validate pasted HTML table spans ([#3282](https://github.com/TypeCellOS/BlockNote/pull/3282))
- **core:** Quote block HTML parse rule selectors ([#3287](https://github.com/TypeCellOS/BlockNote/pull/3287))
- **email-exporter:** Use named stream controller export ([#3301](https://github.com/TypeCellOS/BlockNote/pull/3301))
- **core:** Allow empty table rows so merging every cell doesn't add a column ([#3151](https://github.com/TypeCellOS/BlockNote/pull/3151))
- **core:** Don't throw when the suggestion menu opens while not editable ([#2978](https://github.com/TypeCellOS/BlockNote/pull/2978))
- **react:** Close popovers without re-parsing innerHTML ([#3319](https://github.com/TypeCellOS/BlockNote/pull/3319))
- **docx-exporter:** Preserve mixed list numbering hierarchy ([#3320](https://github.com/TypeCellOS/BlockNote/pull/3320))
- **react:** Preserve selection when custom styles mount ([#3314](https://github.com/TypeCellOS/BlockNote/pull/3314))
- **yjs:** Preserve y-prosemirror undo across view recreation ([#3327](https://github.com/TypeCellOS/BlockNote/pull/3327))
- **core:** Preserve file order when dropping or pasting multiple files ([#3329](https://github.com/TypeCellOS/BlockNote/pull/3329))
- **core:** Normalize imported tables before block conversion ([#3294](https://github.com/TypeCellOS/BlockNote/pull/3294))
- **react:** Preserve text when linking a partial selection ([#3316](https://github.com/TypeCellOS/BlockNote/pull/3316))
- Preserve node-view state and mobile editing content ([#3299](https://github.com/TypeCellOS/BlockNote/pull/3299))
- Show block type dropdown for custom inline blocks ([#3340](https://github.com/TypeCellOS/BlockNote/pull/3340))
- **comments:** Use native emoji picker triggers ([#3331](https://github.com/TypeCellOS/BlockNote/pull/3331))
- Extend selections across inline previews ([#3335](https://github.com/TypeCellOS/BlockNote/pull/3335))
- **react:** Preserve IME composition in menus and version names ([#3330](https://github.com/TypeCellOS/BlockNote/pull/3330))
- **core:** Unify input rules and preserve literal undo history ([#3310](https://github.com/TypeCellOS/BlockNote/pull/3310))
- **mobile:** Toolbar portals and focus tracking in Shadow DOM ([#3306](https://github.com/TypeCellOS/BlockNote/pull/3306))
- Start numbered lists at their start number in DOCX and react-pdf exports ([#3283](https://github.com/TypeCellOS/BlockNote/pull/3283))
- **typst-exporter:** Keep headings with the block that follows them ([#3365](https://github.com/TypeCellOS/BlockNote/pull/3365))
- Insert dropped images after inline content end ([#3353](https://github.com/TypeCellOS/BlockNote/pull/3353))
- **core:** Keep inline source popups closed in read-only editors ([#3293](https://github.com/TypeCellOS/BlockNote/pull/3293))
- **react:** Invalidate node views when editability changes ([#3318](https://github.com/TypeCellOS/BlockNote/pull/3318))
- **core:** Insert paragraphs at gap cursor on Enter ([db45f1625](https://github.com/TypeCellOS/BlockNote/commit/db45f1625))
- **react:** Stabilize selection resets and user loading ([b14108a32](https://github.com/TypeCellOS/BlockNote/commit/b14108a32))
- **core:** Include leading images in select-all copy ([521870373](https://github.com/TypeCellOS/BlockNote/commit/521870373))
- **core:** Convert existing text via slash menu at block start ([#3276](https://github.com/TypeCellOS/BlockNote/pull/3276))
- Action toolbar in comments not keyboard accessible (BLO-1229) ([#3221](https://github.com/TypeCellOS/BlockNote/pull/3221))
- Placeholder & side menu contrast (BLO-1243) ([#3338](https://github.com/TypeCellOS/BlockNote/pull/3338))
- **core:** Announce Tab indentation to screen readers ([#3290](https://github.com/TypeCellOS/BlockNote/pull/3290))
- **core:** Make the link detector take linear time ([#3397](https://github.com/TypeCellOS/BlockNote/pull/3397))
- **core:** Keep HTML characters in code pasted from VS Code ([#3396](https://github.com/TypeCellOS/BlockNote/pull/3396))
- **core:** Autolink does not add links to a change from Yjs ([#3386](https://github.com/TypeCellOS/BlockNote/pull/3386))
- **math-block:** A formula that does not compile exports its source as text ([#3389](https://github.com/TypeCellOS/BlockNote/pull/3389))
- Export a file block without a caption as a paragraph ([#3387](https://github.com/TypeCellOS/BlockNote/pull/3387))
- **core:** The markdown parser adds no space after a hard break ([0bf0ed587](https://github.com/TypeCellOS/BlockNote/commit/0bf0ed587))
- **core:** The markdown parser removes the indent of a continuation line ([3a765b1eb](https://github.com/TypeCellOS/BlockNote/commit/3a765b1eb))
- **core:** The markdown parser reads \r\n and \r as line ends ([473c2289d](https://github.com/TypeCellOS/BlockNote/commit/473c2289d))
- **core:** The markdown parser reads backslash escapes in link URLs ([58ca1c6fc](https://github.com/TypeCellOS/BlockNote/commit/58ca1c6fc))
- **core:** The markdown export writes adjacent italic runs as one run ([22dfe1d37](https://github.com/TypeCellOS/BlockNote/commit/22dfe1d37))
- **core:** The markdown parser does not read a code span as a code fence ([bb118a310](https://github.com/TypeCellOS/BlockNote/commit/bb118a310))
- **core:** The markdown export removes hard breaks at block edges ([da991b8b6](https://github.com/TypeCellOS/BlockNote/commit/da991b8b6))
- **core:** The markdown export keeps the spaces at the edges of a code span ([49b9a9ef0](https://github.com/TypeCellOS/BlockNote/commit/49b9a9ef0))
- **core:** A hard break in a table cell stays in the cell in markdown ([4e7162123](https://github.com/TypeCellOS/BlockNote/commit/4e7162123))
- **core:** The markdown parser keeps the indent of a line in a code span ([da8786467](https://github.com/TypeCellOS/BlockNote/commit/da8786467))
- **core:** A URL with a space survives the markdown round trip ([cb238b714](https://github.com/TypeCellOS/BlockNote/commit/cb238b714))
- **core:** The markdown export escapes the URL of an image and a video ([0d08845bd](https://github.com/TypeCellOS/BlockNote/commit/0d08845bd))
- **core:** The markdown export keeps a hard break in a heading or a list item in its block ([bc4ce4482](https://github.com/TypeCellOS/BlockNote/commit/bc4ce4482))
- **core:** The markdown parser does not hang on a line with many pipes ([424265ce4](https://github.com/TypeCellOS/BlockNote/commit/424265ce4))
- **core:** Do not write an empty colwidth for a merged table cell ([#3383](https://github.com/TypeCellOS/BlockNote/pull/3383))
- **core:** Keep the children of a toggle list item in the HTML export and parse ([#3388](https://github.com/TypeCellOS/BlockNote/pull/3388))
- **core:** Find a y-prosemirror change when the Yjs 14 binding loaded first ([#3418](https://github.com/TypeCellOS/BlockNote/pull/3418))
- Export a file block with a caption as a figure ([#3401](https://github.com/TypeCellOS/BlockNote/pull/3401))
- **core:** The sync binding and the document diff pair blocks by their ID ([#3380](https://github.com/TypeCellOS/BlockNote/pull/3380))
- **core:** Parse the content of a list item outside the active document ([35bd517b2](https://github.com/TypeCellOS/BlockNote/commit/35bd517b2))
- **core:** Parse the children of a details element outside the active document ([c09fd9f80](https://github.com/TypeCellOS/BlockNote/commit/c09fd9f80))
- **core:** Make the elements for nested lists outside the active document ([7282a8abe](https://github.com/TypeCellOS/BlockNote/commit/7282a8abe))
- **core:** Make markdown from the HTML export outside the active document ([929dc280d](https://github.com/TypeCellOS/BlockNote/commit/929dc280d))
- **core:** Keep the list start when the first item has a nested list ([ef07b4115](https://github.com/TypeCellOS/BlockNote/commit/ef07b4115))
- **core:** The children of a list item stay in the list item ([20815e609](https://github.com/TypeCellOS/BlockNote/commit/20815e609))
- **core:** Keep an image that is in the text of a paragraph or a quote ([e2e400b2e](https://github.com/TypeCellOS/BlockNote/commit/e2e400b2e))
- **core:** Keep an image that is in the text of a heading ([adbbb485a](https://github.com/TypeCellOS/BlockNote/commit/adbbb485a))
- **core:** Keep an image that is in a table cell as a link ([51ada4d49](https://github.com/TypeCellOS/BlockNote/commit/51ada4d49))
- **core:** Do not move an image that is in the HTML of BlockNote ([0f64e8abe](https://github.com/TypeCellOS/BlockNote/commit/0f64e8abe))
- **core:** No link for an image in a table cell if its URL cannot be a link ([4ccffc4c9](https://github.com/TypeCellOS/BlockNote/commit/4ccffc4c9))
- **core:** Remove the line break and the space next to an image that splits a block ([495398a6a](https://github.com/TypeCellOS/BlockNote/commit/495398a6a))
- **core:** Keep the time of the image step about linear in jsdom ([af4ebb5ef](https://github.com/TypeCellOS/BlockNote/commit/af4ebb5ef))
- **core:** Do not move an image that is in the summary of a toggle ([f3744fa80](https://github.com/TypeCellOS/BlockNote/commit/f3744fa80))
- **core:** Move an image out of the text before the list steps ([dec95b057](https://github.com/TypeCellOS/BlockNote/commit/dec95b057))
- **core:** Do not move an image that is in a figure caption ([bd9e501cc](https://github.com/TypeCellOS/BlockNote/commit/bd9e501cc))
- **core:** Do not move images if the schema has no image block ([6ab3eb42a](https://github.com/TypeCellOS/BlockNote/commit/6ab3eb42a))
- **core:** Preserve image-only inline content when splitting blocks ([fa036929e](https://github.com/TypeCellOS/BlockNote/commit/fa036929e))
- **core:** Preserve inline avatars in nested lists and speed up image splitting ([91feac428](https://github.com/TypeCellOS/BlockNote/commit/91feac428))
- Do not treat blocks next to a gap cursor as selected ([#3422](https://github.com/TypeCellOS/BlockNote/pull/3422))
- **core:** Keep the side menu's block current while the menu is open ([#3399](https://github.com/TypeCellOS/BlockNote/pull/3399))
- **core:** Preserve Markdown text and structure during round trips ([a8c768a3f](https://github.com/TypeCellOS/BlockNote/commit/a8c768a3f))
- **core:** Ignore suggestion menu scrolls from another realm ([#3398](https://github.com/TypeCellOS/BlockNote/pull/3398))
- **core:** Do not make a block for a media tag without a source ([#3400](https://github.com/TypeCellOS/BlockNote/pull/3400))
- **react:** Restore file block styling ([#3440](https://github.com/TypeCellOS/BlockNote/pull/3440))
- **react:** Prevent a crash while loading the user who resolved a thread ([#3443](https://github.com/TypeCellOS/BlockNote/pull/3443))
- **shadcn:** Correct comment card spacing and sidebar layout ([f5e12a7dc](https://github.com/TypeCellOS/BlockNote/commit/f5e12a7dc))
- **xl-ai:** Show the changes that the AI suggests ([#3460](https://github.com/TypeCellOS/BlockNote/pull/3460))
- **a11y:** Preserve read-only editor semantics and caret navigation ([#3223](https://github.com/TypeCellOS/BlockNote/pull/3223))
- **core:** Keep intraword underscores when parsing Markdown ([#3463](https://github.com/TypeCellOS/BlockNote/pull/3463))
- **core:** Escape leading block markers when exporting Markdown ([#3472](https://github.com/TypeCellOS/BlockNote/pull/3472))
- Add .js extensions to type-only imports for nodenext consumers ([#3474](https://github.com/TypeCellOS/BlockNote/pull/3474))
- Handle invalid table widths in DOCX and PDF export ([#3465](https://github.com/TypeCellOS/BlockNote/pull/3465))
- **email:** Preserve ordered list start values ([#3478](https://github.com/TypeCellOS/BlockNote/pull/3478))
- **code-block:** Alphabetize the language picker ([#3481](https://github.com/TypeCellOS/BlockNote/pull/3481))
- **code-block:** Handle aliases and unknown languages in the picker ([#3487](https://github.com/TypeCellOS/BlockNote/pull/3487))
- **core:** Code block language select should be clickable ([#3496](https://github.com/TypeCellOS/BlockNote/pull/3496))
- Inline emoji picker overflow on narrow screens ([#3498](https://github.com/TypeCellOS/BlockNote/pull/3498))
- **math:** Make overflowing inline equations scrollable ([#3505](https://github.com/TypeCellOS/BlockNote/pull/3505))
- **math:** Constrain inline equation width without default styles ([a1f0d84c8](https://github.com/TypeCellOS/BlockNote/commit/a1f0d84c8))
- **core:** Keep the live region from making the page taller ([#3507](https://github.com/TypeCellOS/BlockNote/pull/3507))
- **clipboard:** Preserve BlockNote formatting when custom MIME is dropped ([#3488](https://github.com/TypeCellOS/BlockNote/pull/3488))
- **mantine:** Keep mobile formatting menus above the keyboard ([#3514](https://github.com/TypeCellOS/BlockNote/pull/3514))
- **exporters:** Improve font embedding and diagnostics ([#3441](https://github.com/TypeCellOS/BlockNote/pull/3441))
- **docx:** Export images with the correct formats ([#3445](https://github.com/TypeCellOS/BlockNote/pull/3445))
- **editor:** Dismiss Android Firefox selection UI on block type tap ([#3513](https://github.com/TypeCellOS/BlockNote/pull/3513))
- Keep mobile editing visible and handle virtual-keyboard Backspace ([#3516](https://github.com/TypeCellOS/BlockNote/pull/3516))

### ❤️ Thank You

- Nick Perez <nick@blocknotejs.org>
- Matthew Lipski ([@matthewlipski](https://github.com/matthewlipski))
- Yousef <yousefdardiry@gmail.com>
- Nick The Sick ([@nperez0111](https://github.com/nperez0111))
- Yucheng Du <yuchengd@usc.edu>
- Suryaprakash ([@imssurya](https://github.com/imssurya))
- Johanes Peter Vincentius ([@JohanesPeterV](https://github.com/JohanesPeterV))
- Michael Lip
- Jake <jakechapa@gmail.com>
- Yousefed <yousefdardiry@gmail.com>
- Gigi Wu ([@helloigig](https://github.com/helloigig))
- Lucas Pulgar-Escobar ([@notluquis](https://github.com/notluquis))
- Diogo Esteves ([@dgesteves](https://github.com/dgesteves))
- Andrey Gabaraty ([@Artyx71](https://github.com/Artyx71))
- Rahul Kashyap ([@itisrmk](https://github.com/itisrmk))
- Adarshsm <adarshmudugal@gmail.com>
- Jayesh Kugsiya ([@jkugsiya](https://github.com/jkugsiya))

## 0.57.1 (2026-12-06)

### Security

- **core:** Prevent CSS injection through remote collaboration cursor and selection colors.

## 0.57.0 (2026-10-30)

This release brings two major features:

- **Version sidebar updates:** See who made changes with clearer author labels, and navigate version history using the keyboard. 💖 Sponsored by DINUM 🇫🇷.
- **Localized emoji picker:** We’ve switched to Frimousse for a better picker experience. Emoji names and search are localized to your language, with keyboard navigation and skin-tone selection. Localized emoji data is loaded on demand, so every locale isn’t included in the initial bundle.

### 🚀 Features

- **core:** Accept extensions in createInlineContentSpec ([#3253](https://github.com/TypeCellOS/BlockNote/pull/3253))
- **core:** Improve Word and Google Docs paste handling ([#3226](https://github.com/TypeCellOS/BlockNote/pull/3226))
- Improve version history authors and keyboard navigation ([#3229](https://github.com/TypeCellOS/BlockNote/pull/3229))
- **server-util:** ⚠️ Allow swappable DOM environments ([#3237](https://github.com/TypeCellOS/BlockNote/pull/3237))
- **react:** Switch to the localized Frimousse emoji picker, with on-demand locale data ([#3120](https://github.com/TypeCellOS/BlockNote/pull/3120), [#3121](https://github.com/TypeCellOS/BlockNote/pull/3121))

### 🔥 Performance

- **core:** faster table building using occupancy grid ([#3262](https://github.com/TypeCellOS/BlockNote/pull/3262))
- **typst:** Reuse content-addressed WASM builds ([#3268](https://github.com/TypeCellOS/BlockNote/pull/3268))

### 🩹 Fixes

- **core:** Restore undo of autoformat conversions ([#3164](https://github.com/TypeCellOS/BlockNote/pull/3164))
- **docx:** Avoid private numbering APIs and simplify layout mappings ([#3225](https://github.com/TypeCellOS/BlockNote/pull/3225))
- **core:** Keep the browser's default link styling under CSS resets ([#3060](https://github.com/TypeCellOS/BlockNote/pull/3060))
- **core:** Register Mod-Alt-c code block shortcut ([#3242](https://github.com/TypeCellOS/BlockNote/pull/3242))
- **math-block:** ⚠️ Move CSS to @blocknote/math-block/style.css ([#3238](https://github.com/TypeCellOS/BlockNote/pull/3238))
- **math:** Native text input and deletion in an empty inline math source ([#3240](https://github.com/TypeCellOS/BlockNote/pull/3240))
- **core:** Keep inline styles valid in md export with spaces ([#3233](https://github.com/TypeCellOS/BlockNote/pull/3233))
- **core:** Register inline content spec extensions and mount their content correctly ([#3251](https://github.com/TypeCellOS/BlockNote/pull/3251))
- **docx:** Preserve XML escaping in math equations ([47915324cf](https://github.com/TypeCellOS/BlockNote/commit/47915324cf))
- **react:** Preserve native input in empty inline content ([#3254](https://github.com/TypeCellOS/BlockNote/pull/3254))
- **core:** Restore file upload button after failed drop or paste ([#3247](https://github.com/TypeCellOS/BlockNote/pull/3247))
- **core:** Formatting toolbar stuck after a tap on iOS Safari's address bar ([#3259](https://github.com/TypeCellOS/BlockNote/pull/3259))
- **core:** Display drag previews in Firefox and Safari ([#3235](https://github.com/TypeCellOS/BlockNote/pull/3235))
- **core:** Insert & upload all files that are dropped or pasted ([#3213](https://github.com/TypeCellOS/BlockNote/pull/3213))
- **core:** Separate blocks with newlines in getSelectedText ([#3210](https://github.com/TypeCellOS/BlockNote/pull/3210))
- **core:** Strip comments from copied text ([#3260](https://github.com/TypeCellOS/BlockNote/pull/3260))
- **core:** Keep the editor focused dropping & moving blocks ([#3231](https://github.com/TypeCellOS/BlockNote/pull/3231))
- **core:** Install nested extension plugins at runtime ([#3236](https://github.com/TypeCellOS/BlockNote/pull/3236))
- **core:** Handle <details> in Markdown list item ([#3194](https://github.com/TypeCellOS/BlockNote/pull/3194))
- **react:** Fast typing no longer breaks suggestion menus ([#3249](https://github.com/TypeCellOS/BlockNote/pull/3249))
- **shadcn:** Better open menu drag dropdown behavior ([#3074](https://github.com/TypeCellOS/BlockNote/pull/3074))
- **math:** Math/diagram errors are now selectable ([#3148](https://github.com/TypeCellOS/BlockNote/pull/3148))

#### ⚠️ Breaking Changes

- **build:** Packages are now ESM-only; CommonJS `require()` is no longer supported. ([#3118](https://github.com/TypeCellOS/BlockNote/pull/3118))
- **server-util:** Pass a DOM `Document` to `ServerBlockNoteEditor.create` when using DOM-dependent operations in Node, unless DOM globals are already available. ([#3237](https://github.com/TypeCellOS/BlockNote/pull/3237))
- **math-block:** Import `@blocknote/math-block/style.css` in your app to style math blocks. ([#3238](https://github.com/TypeCellOS/BlockNote/pull/3238))
- **react:** The legacy grid emoji-picker API has been removed. Use `EmojiPickerController` for emoji selection or `SuggestionMenuController` for custom item collections. ([#3121](https://github.com/TypeCellOS/BlockNote/pull/3121))

### ❤️ Thank You

- Yousef ([@YousefED](https://github.com/YousefED))
- Matthew Lipski ([@matthewlipski](https://github.com/matthewlipski))
- Ben Sauer ([@sauerben](https://github.com/sauerben))
- Safa Oueslati ([@safaweslati](https://github.com/safaweslati))
- Jayesh Kugsiya ([@jkugsiya](https://github.com/jkugsiya))
- Adarshsm ([@adarshsm](https://github.com/adarshsm))
- Fer2d2 ([@fer2d2](https://github.com/fer2d2))
- Nick The Sick ([@nperez0111](https://github.com/nperez0111))
- Rovshan Muradov ([@RovshanMuradov](https://github.com/RovshanMuradov))
- Galthran-wq ([@galthran-wq](https://github.com/galthran-wq))
- Raphael Fakhri ([@RaphaelFakhri](https://github.com/RaphaelFakhri))

## 0.56.0 (2026-10-14)

### 🚀 Features

- Down arrow in block without content at end of doc creates paragraph (BLO-1364) ([#3113](https://github.com/TypeCellOS/BlockNote/pull/3113))
- Update backspace handling in nested blocks (BLO-1326) ([#3124](https://github.com/TypeCellOS/BlockNote/pull/3124))
- **core:** ⚠️ Rewrite side menu hover, add hoverMargin and dropMargin options ([#3179](https://github.com/TypeCellOS/BlockNote/pull/3179))
- ⚠️ Rebuild version history and customize snapshot actions ([#3090](https://github.com/TypeCellOS/BlockNote/pull/3090))
- Mod+A shortcut changes (BLO-1314) ([#2995](https://github.com/TypeCellOS/BlockNote/pull/2995))

### 🔥 Performance

- **core:** Reduce Inter font swap layout shift ([#3130](https://github.com/TypeCellOS/BlockNote/pull/3130))

### 🩹 Fixes

- **xl-email-exporter:** Escape text instead of injecting it as HTML ([#3100](https://github.com/TypeCellOS/BlockNote/pull/3100))
- **core:** Remove unused source preview anchor ([#3099](https://github.com/TypeCellOS/BlockNote/pull/3099))
- **core:** Use the default language for a code block typed without one ([#3024](https://github.com/TypeCellOS/BlockNote/pull/3024))
- Inline code clears comments (BLO-1207) (BLO-1363) ([#2832](https://github.com/TypeCellOS/BlockNote/pull/2832))
- **math-block:** Open math previews on the first click (BLO-1372) ([#3129](https://github.com/TypeCellOS/BlockNote/pull/3129))
- Markdown autolink round trips (BLO-1369) ([#3115](https://github.com/TypeCellOS/BlockNote/pull/3115))
- **math:** Update selected inline content styling ([#2983](https://github.com/TypeCellOS/BlockNote/pull/2983))
- insertInlineContent adding content after cursor (BLO-1356) ([#3112](https://github.com/TypeCellOS/BlockNote/pull/3112))
- **docx:** Align fresh-install snapshots with docx 9.8 ([#3139](https://github.com/TypeCellOS/BlockNote/pull/3139))
- **core:** Don't throw when the placeholder style is already removed ([#3145](https://github.com/TypeCellOS/BlockNote/pull/3145))
- Update DOCX snapshots for fresh dependency installs ([#3170](https://github.com/TypeCellOS/BlockNote/pull/3170))
- **core:** Keep the formatting toolbar hidden when focus returns to editor UI ([#3187](https://github.com/TypeCellOS/BlockNote/pull/3187))
- **core:** Don't reposition the suggestion menu on its own scroll ([#3188](https://github.com/TypeCellOS/BlockNote/pull/3188))
- **react:** Place the suggestion menu below unless cramped, keep its side and width while filtering ([#3190](https://github.com/TypeCellOS/BlockNote/pull/3190))
- **core:** Don't mark block changes from before the view exists ([#3193](https://github.com/TypeCellOS/BlockNote/pull/3193))
- **core:** Dropping a block into a toggle with a real drag ([#3195](https://github.com/TypeCellOS/BlockNote/pull/3195))
- **react:** Show the suggestion menu above its trigger when there is room for fewer than five items below ([#3198](https://github.com/TypeCellOS/BlockNote/pull/3198))
- WebKit scrolling on block drop (BLO-1353) ([#3122](https://github.com/TypeCellOS/BlockNote/pull/3122))

#### ⚠️ Breaking Changes

- **core:** ⚠️ Rewrite side menu hover, add hoverMargin and dropMargin options ([#3179](https://github.com/TypeCellOS/BlockNote/pull/3179))
- ⚠️ Rebuild version history and customize snapshot actions ([#3090](https://github.com/TypeCellOS/BlockNote/pull/3090))

### ❤️ Thank You

- Matthew Lipski
- Yousef <yousefdardiry@gmail.com>
- Nick Perez <nick@blocknotejs.org>
- Adarshsm <adarshmudugal@gmail.com>
- Rovshan Muradov

## 0.55.0 (2026-09-22)

This release, we have promoted the mobile formatting toolbar from experimental to supported. We recommend you to check our [Mobile compatibility getting started guide for more information](https://www.blocknotejs.org/docs/getting-started#mobile-compatibility).

We now have a formattting toolbar that tries to show above the virtual keyboard of your mobile device (ios & android), allowing you to access formating options like changing the block type, bold, italics and more.

### 🚀 Features

- Mobile formatting toolbar (BLO-1292) ([#2939](https://github.com/TypeCellOS/BlockNote/pull/2939))
- Enter saves comment in comment editor ([#3103](https://github.com/TypeCellOS/BlockNote/pull/3103))

### 🩹 Fixes

- **core:** Link lookups at the edges of a link ([#3058](https://github.com/TypeCellOS/BlockNote/pull/3058))
- **a11y:** Commit popover forms through submit, not a key handler ([#3030](https://github.com/TypeCellOS/BlockNote/pull/3030))
- **core:** Enter on Android and iOS, toolbar and side menu fixes on phones ([#3031](https://github.com/TypeCellOS/BlockNote/pull/3031))

### ❤️ Thank You

- Matthew Lipski ([@matthewlipski](https://github.com/matthewlipski))
- Yousef <yousefdardiry@gmail.com>
- Nick The Sick ([@nperez0111](https://github.com/nperez0111))

## 0.54.2 (2026-09-09)

### 🩹 Fixes

- **xl-typst-compiler:** Package wasm without Rust build artifacts ([220544ffd](https://github.com/TypeCellOS/BlockNote/commit/220544ffd))

### ❤️ Thank You

- Nick The Sick ([@nperez0111](https://github.com/nperez0111))

## 0.54.1 (2026-09-09)

### 🚀 Features

- Typst-powered accessible PDF export (PDF/UA-1) ([#2992](https://github.com/TypeCellOS/BlockNote/pull/2992))
- **pdf:** base PDF export on self-hosted Typst compiler ([#3020](https://github.com/TypeCellOS/BlockNote/pull/3020))

### 🔥 Performance

- **core:** Resolve block changes from changed range only ([#2981](https://github.com/TypeCellOS/BlockNote/pull/2981))

### 🩹 Fixes

- **xl-docx-exporter:** Use distinct bullet symbols per nesting level ([#2977](https://github.com/TypeCellOS/BlockNote/pull/2977))
- **core:** Only attach table handles to actual table blocks ([#2972](https://github.com/TypeCellOS/BlockNote/pull/2972))
- **xl-docx-exporter:** Give each list its own numbering instance ([#2976](https://github.com/TypeCellOS/BlockNote/pull/2976))
- **exporters:** Editor-parity rendering fixes + shared-document ground truth tests ([#3021](https://github.com/TypeCellOS/BlockNote/pull/3021))
- **core:** Stop schema.extend() mutating the shared default specs ([#3039](https://github.com/TypeCellOS/BlockNote/pull/3039))
- **mantine:** Restore compact AI menu items ([#3027](https://github.com/TypeCellOS/BlockNote/pull/3027))
- Ignore only Dark Reader's writes in node views ([#3062](https://github.com/TypeCellOS/BlockNote/pull/3062))

### ❤️ Thank You

- Yousef <yousefdardiry@gmail.com>
- Adarshsm <adarshmudugal@gmail.com>
- Nick Perez <nick@blocknotejs.org>

## 0.54.0 (2026-08-13)

### 🚀 Features

- Adds a Math block ([2a34f7d70](https://github.com/TypeCellOS/BlockNote/commit/2a34f7d70))
- Adds a Diagram block ([0fca0ee7a](https://github.com/TypeCellOS/BlockNote/commit/0fca0ee7a))
- **core:** Source-with-preview, syntax highlighting & exporter images ([503c796d3](https://github.com/TypeCellOS/BlockNote/commit/503c796d3))

### 🩹 Fixes

- **ai:** Operations on collaborative documents ([#2952](https://github.com/TypeCellOS/BlockNote/pull/2952))
- **ai:** Operations on blocks containing comments ([#2953](https://github.com/TypeCellOS/BlockNote/pull/2953))
- **pdf:** Add custom font and fontFamily options for CJK ([#2945](https://github.com/TypeCellOS/BlockNote/pull/2945))
- Expose first suggestion as active descendant ([#2965](https://github.com/TypeCellOS/BlockNote/pull/2965))
- **xl-docx-exporter:** Clamp list nesting to the levels DOCX defines ([#2969](https://github.com/TypeCellOS/BlockNote/pull/2969))

### ❤️ Thank You

- Adarshsm <adarshmudugal@gmail.com>
- Nick The Sick ([@nperez0111](https://github.com/nperez0111))
- Pupuking723 <2318857637@qq.com>

## 0.53.0 (2026-08-06)

### 🚀 Features

- **shadcn:** ⚠️ Use base-ui instead of radix (BLO-1279) ([#2913](https://github.com/TypeCellOS/BlockNote/pull/2913))

### 🩹 Fixes

- getCellSelection throwing error in positions (BLO-1193) ([#2911](https://github.com/TypeCellOS/BlockNote/pull/2911))
- Multi-column slash menu items within a column (BLO-905) ([#2914](https://github.com/TypeCellOS/BlockNote/pull/2914))
- Suggestion menu behaviour (BLO-1283, BLO-955) ([#2930](https://github.com/TypeCellOS/BlockNote/pull/2930))
- Ignore useless block/inline content mutations (BLO-1224) ([#2912](https://github.com/TypeCellOS/BlockNote/pull/2912))
- **slash-menu:** Better overflow behavior (BLO-1192) ([#2909](https://github.com/TypeCellOS/BlockNote/pull/2909))
- Slash menu item selection behaviour (BLO-1222) ([#2838](https://github.com/TypeCellOS/BlockNote/pull/2838))
- HTML export/parse round trip ignoring empty blocks (BLO-873) ([#2931](https://github.com/TypeCellOS/BlockNote/pull/2931))
- **core:** Guard getBlock() calls to prevent TypeError on stale blocks ([#2941](https://github.com/TypeCellOS/BlockNote/pull/2941))
- Stop stale node view positions crashing the editor ([#2938](https://github.com/TypeCellOS/BlockNote/pull/2938))
- Multi-column trailing blocks, column hover borders & drop cursor left edge BLO-1226 ([#2885](https://github.com/TypeCellOS/BlockNote/pull/2885))

#### ⚠️ Breaking Changes

- **shadcn:** ⚠️ Use base-ui instead of radix (BLO-1279) ([#2913](https://github.com/TypeCellOS/BlockNote/pull/2913))

### ❤️ Thank You

- Yousef
- Nick Perez <nick@blocknotejs.org>
- Matthew Lipski ([@matthewlipski](https://github.com/matthewlipski))

## 0.52.1 (2026-07-20)

### 🩹 Fixes

- **react:** Avoid importing yjs in the default UI ([#2902](https://github.com/TypeCellOS/BlockNote/pull/2902))

### ❤️ Thank You

- Nick Perez <nick@blocknotejs.org>

## 0.52.0 (2026-07-20)

### 🚀 Features

- Migrate to Vite+ ([#2745](https://github.com/TypeCellOS/BlockNote/pull/2745))
- Decouple yjs from blocknote/core ([#2741](https://github.com/TypeCellOS/BlockNote/pull/2741))
- `moveBlocks` behaviour when leaving empty columns (BLO-1109) ([#2842](https://github.com/TypeCellOS/BlockNote/pull/2842))
- **comments:** Confirm before discarding an unsaved comment (blo-1197) ([#2861](https://github.com/TypeCellOS/BlockNote/pull/2861))
- **core:** Support "plain" block content (BLO-335) ([#2868](https://github.com/TypeCellOS/BlockNote/pull/2868))

### ⚠️ Migration Guide

**Yjs is now decoupled from `@blocknote/core`.** Instead of passing a `collaboration` option directly to the editor, you now wrap your editor options with the `withCollaboration` helper imported from `@blocknote/core/yjs`.

Before (`< 0.52.0`):

```typescript
const editor = useCreateBlockNote({
  // ...other editor options
  collaboration: {
    provider,
    fragment: doc.getXmlFragment("document-store"),
    user: {
      name: "My Username",
      color: "#ff0000",
    },
  },
});
```

After (`>= 0.52.0`):

```typescript
// Import the helper from the decoupled Yjs entrypoint:
import { withCollaboration } from "@blocknote/core/yjs";

const editor = useCreateBlockNote(
  withCollaboration({
    // ...other editor options
    collaboration: {
      provider,
      fragment: doc.getXmlFragment("document-store"),
      user: {
        name: "My Username",
        color: "#ff0000",
      },
    },
  }),
);
```

The `collaboration` object itself (`provider`, `fragment`, `user`, `showCursorLabels`, etc.) is unchanged — you only need to:

1. Import `withCollaboration` from `@blocknote/core/yjs`.
2. Wrap your editor options object with `withCollaboration(...)`, keeping the `collaboration` property inside it.

The same applies when creating an editor with `BlockNoteEditor.create(withCollaboration({ ... }))`.

> **Note:** `@blocknote/core/yjs` uses Yjs v13 (the `yjs` package). There is also a `@blocknote/core/y` entrypoint that targets Yjs v14 (`@y/y`) and adds newer features such as suggestions and version history. Unless you specifically need those, use `@blocknote/core/yjs`.

### 🩹 Fixes

- Align side menu to tables (BLO-1117) ([#2837](https://github.com/TypeCellOS/BlockNote/pull/2837))
- Remove cursor flicker in trailing block ([#2839](https://github.com/TypeCellOS/BlockNote/pull/2839))
- **table:** Guard stale block after changes for table handles ([#2821](https://github.com/TypeCellOS/BlockNote/pull/2821))
- **xl-ai:** Remove 'use client' from server entry (BLO-1235) ([57596cee6](https://github.com/TypeCellOS/BlockNote/commit/57596cee6))
- **tables:** Tab causing indent in last table cell (BLO-1211) ([#2831](https://github.com/TypeCellOS/BlockNote/pull/2831))
- **core:** Use dynamic propSchema when extending default block specs ([#2882](https://github.com/TypeCellOS/BlockNote/pull/2882))
- **xl-pdf-exporter:** Fix emoji rendering for ZWJ sequences in PDF export ([#2871](https://github.com/TypeCellOS/BlockNote/pull/2871))
- **core:** Ignore synthetic mousemove events without coordinates in side menu ([#2895](https://github.com/TypeCellOS/BlockNote/pull/2895))
- **core:** Read hardBreakShortcut from block spec impl ([#2891](https://github.com/TypeCellOS/BlockNote/pull/2891))
- **xl-email-exporter:** Update react-email deps to fix fresh install tests ([#2898](https://github.com/TypeCellOS/BlockNote/pull/2898))
- **core:** Call scrollIntoView() on Enter ([#2802](https://github.com/TypeCellOS/BlockNote/pull/2802))

### ❤️ Thank You

- Nick The Sick ([@nperez0111](https://github.com/nperez0111))
- Luc H <wereld03@gmail.com>
- Nick Perez <nick@blocknotejs.org>
- Yousef <yousefdardiry@gmail.com>
- Matthew Lipski ([@matthewlipski](https://github.com/matthewlipski))
- Alex Yang ([@himself65](https://github.com/himself65))
- Yousefed <yousefdardiry@gmail.com>
- Satoren <satoreyo@hotmail.com>

## 0.51.4 (2026-06-02)

### 🩹 Fixes

- add explicit type annotations for callback params losing contextual typing ([#2815](https://github.com/TypeCellOS/BlockNote/pull/2815))
- Comments emoji picker button issues (BLO-1199) ([#2769](https://github.com/TypeCellOS/BlockNote/pull/2769))
- **core:** add editor cleanup in BlockNoteEditor.test.ts to prevent unhandled DOMObserver errors ([#2816](https://github.com/TypeCellOS/BlockNote/pull/2816))
- **table:** prevent crash when pressing Enter in a table cell ([#2793](https://github.com/TypeCellOS/BlockNote/pull/2793))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez
- Nick the Sick @nperez0111
- Yuki Terashima @y-temp4

## 0.51.3 (2026-05-26)

### 🩹 Fixes

- table cell colors (BLO-1198) ([#2770](https://github.com/TypeCellOS/BlockNote/pull/2770))

### ❤️ Thank You

- Matthew Lipski @matthewlipski

## 0.51.2 (2026-05-20)

### 🩹 Fixes

- color picker icons (BLO-1189) ([#2762](https://github.com/TypeCellOS/BlockNote/pull/2762))

### ❤️ Thank You

- Matthew Lipski @matthewlipski

## 0.51.1 (2026-05-18)

### 🩹 Fixes

- backslash newlines when copying from a code block ([#2709](https://github.com/TypeCellOS/BlockNote/pull/2709))

### ❤️ Thank You

- Claude Opus 4.7 (1M context)
- Nick Perez

## 0.51.0 (2026-05-14)

### 🚀 Features

- Trailing block extension rewrite ([#2733](https://github.com/TypeCellOS/BlockNote/pull/2733))
- **markdown:** replace unified.js with custom markdown parser/serializer ([#2624](https://github.com/TypeCellOS/BlockNote/pull/2624))
- **react:** configurable portal targets for floating UI ([#2729](https://github.com/TypeCellOS/BlockNote/pull/2729), [#2692](https://github.com/TypeCellOS/BlockNote/issues/2692))

### 🩹 Fixes

- Pasting plain text from VSCode (BLO-366) ([#2713](https://github.com/TypeCellOS/BlockNote/pull/2713))
- Parse new lines in `text/plain` as line breaks (BLO-1170) ([#2712](https://github.com/TypeCellOS/BlockNote/pull/2712))
- Code block PDF export (BLO-987) ([#2725](https://github.com/TypeCellOS/BlockNote/pull/2725))
- Formatting toolbar opening when inserting file block with `trailingBlock: false` (BLO-860) ([#2704](https://github.com/TypeCellOS/BlockNote/pull/2704))
- numbered list item decorations missed on initial render ([#2734](https://github.com/TypeCellOS/BlockNote/pull/2734))
- flicker-free mobile formatting toolbar via CSS custom properties ([#2617](https://github.com/TypeCellOS/BlockNote/pull/2617), [#2616](https://github.com/TypeCellOS/BlockNote/issues/2616))
- add `bn-thread-orphaned` CSS class to distinguish orphaned threads ([#2737](https://github.com/TypeCellOS/BlockNote/pull/2737), [#2735](https://github.com/TypeCellOS/BlockNote/issues/2735))
- set width attribute on image and video elements in editor render ([#2740](https://github.com/TypeCellOS/BlockNote/pull/2740), [#2726](https://github.com/TypeCellOS/BlockNote/issues/2726))
- **a11y:** use figure/figcaption for media block captions ([#2717](https://github.com/TypeCellOS/BlockNote/pull/2717))
- **ai:** loosen serialization of blocks in columns ([#2716](https://github.com/TypeCellOS/BlockNote/pull/2716), [#2718](https://github.com/TypeCellOS/BlockNote/pull/2718))
- **core:** trigger codeblock input rule on Enter and place cursor inside ([#2686](https://github.com/TypeCellOS/BlockNote/pull/2686))
- **core:** preserve list item type when pasting into empty list items ([#2722](https://github.com/TypeCellOS/BlockNote/pull/2722), [#2330](https://github.com/TypeCellOS/BlockNote/issues/2330))
- **core:** unmount editors in transformPasted tests to prevent unhandled error ([e62880b21](https://github.com/TypeCellOS/BlockNote/commit/e62880b21))
- **drag-n-drop:** support PDF block drag & drop (BLO-893) ([#2714](https://github.com/TypeCellOS/BlockNote/pull/2714))
- **i18:** improve french translation for empty toggle list ([#2721](https://github.com/TypeCellOS/BlockNote/pull/2721))
- **markdown:** emit tight lists when serializing blocks to markdown ([#2715](https://github.com/TypeCellOS/BlockNote/pull/2715))
- **markdown:** skip placeholder text for empty files ([#434](https://github.com/TypeCellOS/BlockNote/pull/434), [#2719](https://github.com/TypeCellOS/BlockNote/pull/2719))
- **markdown:** stable round-trip for tables, captions, and audio ([#2720](https://github.com/TypeCellOS/BlockNote/pull/2720))
- **tests:** stabilize webkit keyboard handler tests with programmatic cursor positioning ([#2746](https://github.com/TypeCellOS/BlockNote/pull/2746))

### ❤️ Thank You

- Cyril G
- Manuel Raynaud @lunika
- Matthew Lipski @matthewlipski
- Movm
- Nick Perez
- Nick the Sick @nperez0111

## 0.50.0 (2026-05-04)

### 🚀 Features

- Dark mode styling for file block wrapper component (BLO-866) ([#2680](https://github.com/TypeCellOS/BlockNote/pull/2680))
- Drag hendle menu delete button removes all other blocks in selection (BLO-1007) ([#2683](https://github.com/TypeCellOS/BlockNote/pull/2683))
- Enter moves selection to cell below in tables (BLO-1006) ([#2685](https://github.com/TypeCellOS/BlockNote/pull/2685))
- additional heading top padding (BLO-1008) ([#2690](https://github.com/TypeCellOS/BlockNote/pull/2690))
- Code mark input rule edge case (BLO-938) ([#2698](https://github.com/TypeCellOS/BlockNote/pull/2698))
- **mantine:** upgrade @mantine/core and @mantine/hooks to v9.0.2 ([#2655](https://github.com/TypeCellOS/BlockNote/pull/2655))

### 🩹 Fixes

- Hardcoded strings in comment components (BLO-1033) ([#2681](https://github.com/TypeCellOS/BlockNote/pull/2681))
- Color naming & CSS (BLO-946) ([#2684](https://github.com/TypeCellOS/BlockNote/pull/2684))
- link HTML attributes (BLO-915) ([#2687](https://github.com/TypeCellOS/BlockNote/pull/2687))
- guard hideMenuIfNotFrozen against undefined view state ([#2694](https://github.com/TypeCellOS/BlockNote/pull/2694), [#2699](https://github.com/TypeCellOS/BlockNote/pull/2699))
- Clicking comment overlapping link opens link (BLO-1091) ([#2696](https://github.com/TypeCellOS/BlockNote/pull/2696))
- prevent table row drag from moving an extra adjacent row ([#2703](https://github.com/TypeCellOS/BlockNote/pull/2703))
- **clipboard:** use ProseMirror selection state for Shadow DOM compatibility ([#2677](https://github.com/TypeCellOS/BlockNote/pull/2677))

### ❤️ Thank You

- jt_fox @LimChaeJune
- Matthew Lipski @matthewlipski
- Nick Perez
- Wieland Lindenthal
- Yousef

## 0.49.0 (2026-04-24)

### 🚀 Features

- simplify links by inlining it to BlockNote ([#2623](https://github.com/TypeCellOS/BlockNote/pull/2623))
- add Unicode quotation mark input rule for quote blocks ([#2673](https://github.com/TypeCellOS/BlockNote/pull/2673))

### 🩹 Fixes

- Inserting link removes comment & add comment button click buggy ([#2620](https://github.com/TypeCellOS/BlockNote/pull/2620), [#2573](https://github.com/TypeCellOS/BlockNote/issues/2573))
- `useEditorDOMElement` hook ([#2619](https://github.com/TypeCellOS/BlockNote/pull/2619))
- text color was not applying to table block ([#2663](https://github.com/TypeCellOS/BlockNote/pull/2663))
- Drag preview blocking drops when overlapping the editor (BLO-996) ([#2670](https://github.com/TypeCellOS/BlockNote/pull/2670))
- Drag & drop of blocks without inline content opens formatting toolbar (BLO-1116) ([#2628](https://github.com/TypeCellOS/BlockNote/pull/2628), [#2603](https://github.com/TypeCellOS/BlockNote/issues/2603))
- save file caption/name on every keystroke instead of on close ([#2575](https://github.com/TypeCellOS/BlockNote/pull/2575))
- prevent FloatingFocusManager from resetting editor selection ([#2525](https://github.com/TypeCellOS/BlockNote/pull/2525), [#2664](https://github.com/TypeCellOS/BlockNote/pull/2664))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- miadnguyen @miadnguyen
- mianguyen
- Nick Perez
- Yousef

## 0.48.1 (2026-04-16)

### 🩹 Fixes

- make CustomChange compatible with prosemirror-changeset 2.4.1 ([#2647](https://github.com/TypeCellOS/BlockNote/pull/2647))
- **deps:** upgrade nx to 22.6.5 to resolve axios security vulnerability (CVE-2025-62718) ([c1ef3018a](https://github.com/TypeCellOS/BlockNote/commit/c1ef3018a))
- **deps:** upgrade nx to 22.6.5 to resolve axios security vulnerability ([#2653](https://github.com/TypeCellOS/BlockNote/pull/2653))
- **docx-exporter:** omit w:lang when no locale provided instead of defaulting to en-US ([#2651](https://github.com/TypeCellOS/BlockNote/pull/2651))

### ❤️ Thank You

- Claude Opus 4.6 (1M context)
- Nick Perez
- Nick the Sick
- Stephan Meijer @StephanMeijer

## 0.48.0 (2026-04-13)

### 🚀 Features

- upgrade shiki to v4 and prosemirror-highlight to v0.15.1 ([#2625](https://github.com/TypeCellOS/BlockNote/pull/2625))
- upgrade nx to 22.6.4 and liveblocks to 3.17.0 ([#2627](https://github.com/TypeCellOS/BlockNote/pull/2627))

### 🩹 Fixes

- Image block selection clears on mouse leave in Safari ([#2613](https://github.com/TypeCellOS/BlockNote/pull/2613))
- Backspace bug when current block is empty and previous block's last child is empty ([#2610](https://github.com/TypeCellOS/BlockNote/pull/2610))
- allow using latest @tiptap/extension-link version ([1ae8de713](https://github.com/TypeCellOS/BlockNote/commit/1ae8de713))
- restore depth guard in getParentBlockInfo to prevent RangeError (blo-1103) ([#2585](https://github.com/TypeCellOS/BlockNote/pull/2585))
- pin better-auth to ~1.4.x to fix docs build ([bda30458a](https://github.com/TypeCellOS/BlockNote/commit/bda30458a))
- hide side menu on scroll instead of overflow hacks ([#2630](https://github.com/TypeCellOS/BlockNote/pull/2630), [#2043](https://github.com/TypeCellOS/BlockNote/issues/2043))
- disable default UI when no components context is found ([#2611](https://github.com/TypeCellOS/BlockNote/pull/2611))
- add .js extension to fast-deep-equal ESM import ([#2641](https://github.com/TypeCellOS/BlockNote/pull/2641))
- placeholder when overflowing now wraps ([#2291](https://github.com/TypeCellOS/BlockNote/pull/2291))
- **core:** fix unnesting blocks with siblings (BLO-1017) ([#2601](https://github.com/TypeCellOS/BlockNote/pull/2601))
- **core:** backspace mid-text next to columnList moves block BLO-1126 ([#2629](https://github.com/TypeCellOS/BlockNote/pull/2629))

### 🔥 Performance

- optimize plugin traversals for large documents BLO-1111 ([#2600](https://github.com/TypeCellOS/BlockNote/pull/2600))

### ❤️ Thank You

- Claude Opus 4.6
- Claude Opus 4.6 (1M context)
- hedi-ghodhbane @hedi-ghodhbane
- Matthew Lipski @matthewlipski
- Nick Perez
- Nick the Sick @nperez0111
- Yousef

## 0.47.3 (2026-03-25)

### 🩹 Fixes

- **core:** preserve whitespace edge cases but collapse html formatting newlines (BLO-1065) ([#2551](https://github.com/TypeCellOS/BlockNote/pull/2551), [#2230](https://github.com/TypeCellOS/BlockNote/issues/2230))

### ❤️ Thank You

- Yousef

## 0.47.2 (2026-03-20)

### 🩹 Fixes

- use <details>/<summary> for toggle block HTML export ([#2524](https://github.com/TypeCellOS/BlockNote/pull/2524))
- remove @hocuspocus/provider peer dependency by inlining tiptap comment types BLO-1064 ([#2564](https://github.com/TypeCellOS/BlockNote/pull/2564))
- **core:** slash menu fails in custom blocks after space BLO-1036 ([#2553](https://github.com/TypeCellOS/BlockNote/pull/2553))
- **i18n:** fix typo in russian translation ([#2560](https://github.com/TypeCellOS/BlockNote/pull/2560))

### ❤️ Thank You

- Claude Opus 4.6
- Drone
- Yousef

## 0.47.1 (2026-03-02)

### 🩹 Fixes

- typeerror cannot read properties of undefined ([#2522](https://github.com/TypeCellOS/BlockNote/pull/2522))
- handle more delete key cases ([#2126](https://github.com/TypeCellOS/BlockNote/pull/2126))
- add delay for `data-active` in collab cursors ([#2383](https://github.com/TypeCellOS/BlockNote/pull/2383))
- disable slash menu in table content #2408 ([#2504](https://github.com/TypeCellOS/BlockNote/pull/2504), [#2408](https://github.com/TypeCellOS/BlockNote/issues/2408))
- **ai:** selections broken due to floating-ui focus manager ([#2527](https://github.com/TypeCellOS/BlockNote/pull/2527))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez
- Yousef

## 0.47.0 (2026-02-23)

### 🚀 Features

- update suggestion menu component ([#2397](https://github.com/TypeCellOS/BlockNote/pull/2397))
- **i18n:** add Persian (fa) localization support ([#2447](https://github.com/TypeCellOS/BlockNote/pull/2447))
- **i18n:** add Uzbek (uz) localization support ([#2506](https://github.com/TypeCellOS/BlockNote/pull/2506))

### 🩹 Fixes

- prevent nested bullet list icon rendering as emoji on iOS 18+ ([#2394](https://github.com/TypeCellOS/BlockNote/pull/2394), [#2399](https://github.com/TypeCellOS/BlockNote/pull/2399))
- ignore drag & drop from unrelated events #1968 ([#2346](https://github.com/TypeCellOS/BlockNote/pull/2346), [#1968](https://github.com/TypeCellOS/BlockNote/issues/1968))
- disable checkbox when editor is not editable #2406 ([#2448](https://github.com/TypeCellOS/BlockNote/pull/2448), [#2406](https://github.com/TypeCellOS/BlockNote/issues/2406))
- Backspace/enter behaviour in empty block with children ([#2451](https://github.com/TypeCellOS/BlockNote/pull/2451))
- handle pasting into table cells better, by collapsing their content to inline #2410 ([#2449](https://github.com/TypeCellOS/BlockNote/pull/2449), [#2410](https://github.com/TypeCellOS/BlockNote/issues/2410))
- **accessibility:** ai combobox aria-activedescendant ([#2413](https://github.com/TypeCellOS/BlockNote/pull/2413))
- **ai:** no more scrolling to top when opening AI menu ([#2503](https://github.com/TypeCellOS/BlockNote/pull/2503))
- **docs:** unicode char not rendered in bug template ([f13e270be](https://github.com/TypeCellOS/BlockNote/commit/f13e270be))

### ❤️ Thank You

- Cyril G @Ovgodd
- Dex Devlon @bxff
- Matthew Lipski @matthewlipski
- MDSAM05 @MDSAM05
- Mohammad RAHMANI @Mrahmani71
- Nick Perez
- Ogabek @OgabekYuldoshev
- Wouter Vroege
- Yousef

## 0.46.2 (2026-01-27)

### 🩹 Fixes

- deep merge floatingUIOptions using nested spread operators ([#2310](https://github.com/TypeCellOS/BlockNote/pull/2310))
- Visual differences between live editor and rendered exported HTML ([#2348](https://github.com/TypeCellOS/BlockNote/pull/2348))
- `BlockNoteViewEditor` mismatched editable value ([#2357](https://github.com/TypeCellOS/BlockNote/pull/2357))
- add `font-synthesis` for italic & bold in fonts that don't have them specified #2325 ([#2354](https://github.com/TypeCellOS/BlockNote/pull/2354), [#2325](https://github.com/TypeCellOS/BlockNote/issues/2325))
- disable code block language selector when editor is not editable ([#2351](https://github.com/TypeCellOS/BlockNote/pull/2351))
- table handles would crash ([#2384](https://github.com/TypeCellOS/BlockNote/pull/2384))
- update CreateLinkButton to be able to toggle popover visibility ([#2316](https://github.com/TypeCellOS/BlockNote/pull/2316), [#2313](https://github.com/TypeCellOS/BlockNote/issues/2313))
- add context,nestingLevel to toExternalHTML ([#2373](https://github.com/TypeCellOS/BlockNote/pull/2373))
- **ai:** re-enable flipping the AIMenu when there is not enough space #2245 ([#2247](https://github.com/TypeCellOS/BlockNote/pull/2247), [#2245](https://github.com/TypeCellOS/BlockNote/issues/2245))
- **link-toolbar:** prevent Enter from submitting during IME composition ([#2361](https://github.com/TypeCellOS/BlockNote/pull/2361))

### ❤️ Thank You

- hanios123
- Jean-Baptiste PENRATH
- Matthew Lipski @matthewlipski
- Nick Perez
- Shohei Yoshida @ysds
- Yousef

## 0.46.1 (2026-01-10)

This was a version bump only, there were no code changes.

## 0.46.0 (2026-01-08)

### 🚀 Features

- add data-nesting-level to HTML export ([#2329](https://github.com/TypeCellOS/BlockNote/pull/2329))
- migrate to ai sdk 6 ([#2328](https://github.com/TypeCellOS/BlockNote/pull/2328))

### 🩹 Fixes

- emojipicker can sometimes fail to mount ([575b81cec](https://github.com/TypeCellOS/BlockNote/commit/575b81cec))
- LinkToolbar Event Listener leak ([#2335](https://github.com/TypeCellOS/BlockNote/pull/2335))
- when you convert a block into checkListItem via inputRule, it should transfer its content into checkListItem content ([#2331](https://github.com/TypeCellOS/BlockNote/pull/2331))
- do not return focus back to menu ([484d7da36](https://github.com/TypeCellOS/BlockNote/commit/484d7da36))
- arrow up on a checklist item should move to the element above BLO-362 ([#2306](https://github.com/TypeCellOS/BlockNote/pull/2306))
- getPos race condition in React StrictMode ([#2311](https://github.com/TypeCellOS/BlockNote/pull/2311))
- adjust input rules to be more tolerant to starting whitespace ([#2341](https://github.com/TypeCellOS/BlockNote/pull/2341))
- **ai:** make sure ShowSelection works ([#2297](https://github.com/TypeCellOS/BlockNote/pull/2297))
- **xl-email-exporter:** remove redundant sections in email export ([#2323](https://github.com/TypeCellOS/BlockNote/pull/2323))

### ❤️ Thank You

- Nick Perez
- Nick the Sick @nperez0111
- supernova @tmpluto
- Yousef

## 0.45.0 (2025-12-17)

### 🚀 Features

- **ai:** expand selections to contain words ([#2304](https://github.com/TypeCellOS/BlockNote/pull/2304))
- **extensions:** extensions can now include other extensions for grouping into one extension ([#2284](https://github.com/TypeCellOS/BlockNote/pull/2284))

### 🩹 Fixes

- an invalidly specified table should not crash the editor ([#2255](https://github.com/TypeCellOS/BlockNote/pull/2255))
- filter out invalid heading items based on the current block schema in the slash menu #2253 ([#2259](https://github.com/TypeCellOS/BlockNote/pull/2259), [#2253](https://github.com/TypeCellOS/BlockNote/issues/2253))
- relax shiki package requirements #2279 ([#2280](https://github.com/TypeCellOS/BlockNote/pull/2280), [#2279](https://github.com/TypeCellOS/BlockNote/issues/2279))
- filter the default tiptap extensions #2282 ([#2283](https://github.com/TypeCellOS/BlockNote/pull/2283), [#2282](https://github.com/TypeCellOS/BlockNote/issues/2282))
- always include the cursor extension #2244 ([#2260](https://github.com/TypeCellOS/BlockNote/pull/2260), [#2244](https://github.com/TypeCellOS/BlockNote/issues/2244))
- make `onBeforeChange` return the correct type again ([9009369b1](https://github.com/TypeCellOS/BlockNote/commit/9009369b1))
- if there is no table block, there is no table handles to show #1055 ([#2281](https://github.com/TypeCellOS/BlockNote/pull/2281), [#1055](https://github.com/TypeCellOS/BlockNote/issues/1055))
- pass dragHandleMenu prop to DragHandleButton ([#2254](https://github.com/TypeCellOS/BlockNote/pull/2254))
- html diff error with whitespace ([#2230](https://github.com/TypeCellOS/BlockNote/pull/2230))
- update regex for checklist items #2288 ([#2305](https://github.com/TypeCellOS/BlockNote/pull/2305), [#2288](https://github.com/TypeCellOS/BlockNote/issues/2288))
- **email-exporter:** ReadableByteStreamController for safari react-email ([#2295](https://github.com/TypeCellOS/BlockNote/pull/2295))

### ❤️ Thank You

- Max @maqen
- Nick Perez
- Nick the Sick @nperez0111
- Yousef

## 0.44.2 (2025-12-09)

### 🩹 Fixes

- put back `onBeforeChange` method #2221 ([#2243](https://github.com/TypeCellOS/BlockNote/pull/2243), [#2221](https://github.com/TypeCellOS/BlockNote/issues/2221))
- Improper accessing of editor DOM element ([#2234](https://github.com/TypeCellOS/BlockNote/pull/2234))
- make validation errors recoverable by llm ([#2054](https://github.com/TypeCellOS/BlockNote/pull/2054))
- shadowdom support and example ([#2223](https://github.com/TypeCellOS/BlockNote/pull/2223))
- ensure numbered list start property always present ([#2241](https://github.com/TypeCellOS/BlockNote/pull/2241), [#2242](https://github.com/TypeCellOS/BlockNote/pull/2242))
- Suggestion menu positioning ([#2232](https://github.com/TypeCellOS/BlockNote/pull/2232))
- conditionally access the TableHandles extension from React ([#2248](https://github.com/TypeCellOS/BlockNote/pull/2248))
- **ai:** upgrade prosemirror-suggest-changes ([#2235](https://github.com/TypeCellOS/BlockNote/pull/2235))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez
- wcyat @sdip15fa
- Yousef

## 0.44.1 (2025-12-08)

### 🩹 Fixes

- clearing selection was not being called when create link button is no longer rendered ([#2217](https://github.com/TypeCellOS/BlockNote/pull/2217))
- AI menu not updating position on new line ([#2233](https://github.com/TypeCellOS/BlockNote/pull/2233))
- UI elements not scrolling when editor DOM element is scrollable ([#2231](https://github.com/TypeCellOS/BlockNote/pull/2231))

### ❤️ Thank You

- Matthew Lipski @matthewlipski

## 0.44.0 (2025-12-02)

### 🚀 Features

- **ai:** Abort requests ([#2213](https://github.com/TypeCellOS/BlockNote/pull/2213))

### ❤️ Thank You

- Yousef

## 0.43.0 (2025-12-01)

### 🚀 Features

- Major Extensions & UI Refactor ([#2143](https://github.com/TypeCellOS/BlockNote/pull/2143))

### 🩹 Fixes

- allow configuring the email body's styles ([#2182](https://github.com/TypeCellOS/BlockNote/pull/2182))
- **xl-docx-exporter:** improve OOXML interoperability ([#2206](https://github.com/TypeCellOS/BlockNote/pull/2206))

### ❤️ Thank You

- Nick Perez
- Stephan Meijer @StephanMeijer

## 0.42.3 (2025-11-19)

### 🩹 Fixes

- disallow access to the `domElement` or `isFocused` if the editor is unmounted ([#2187](https://github.com/TypeCellOS/BlockNote/pull/2187))

### ❤️ Thank You

- Nick Perez

## 0.42.2 (2025-11-19)

### 🩹 Fixes

- put back mounting system ([#2183](https://github.com/TypeCellOS/BlockNote/pull/2183))

### ❤️ Thank You

- Nick Perez

## 0.42.1 (2025-11-18)

### 🩹 Fixes

- do not error on invalid `backgroundColor` or `textColor` #2176 ([#2179](https://github.com/TypeCellOS/BlockNote/pull/2179), [#2176](https://github.com/TypeCellOS/BlockNote/issues/2176))
- remove dependency array from comments re-rendering ([#2177](https://github.com/TypeCellOS/BlockNote/pull/2177))

### ❤️ Thank You

- Nick Perez

## 0.42.0 (2025-11-11)

### 🚀 Features

- **yjs:** expose Y.js BlockNote conversion primitives #1866 ([#2166](https://github.com/TypeCellOS/BlockNote/pull/2166), [#1866](https://github.com/TypeCellOS/BlockNote/issues/1866))

### 🩹 Fixes

- Emoji picker issues ([#2092](https://github.com/TypeCellOS/BlockNote/pull/2092))
- set a default for `blocksToFullHTML` #2100 ([#2101](https://github.com/TypeCellOS/BlockNote/pull/2101), [#2100](https://github.com/TypeCellOS/BlockNote/issues/2100))
- correctly index blocks that have children fixes #2115 ([#2116](https://github.com/TypeCellOS/BlockNote/pull/2116), [#2115](https://github.com/TypeCellOS/BlockNote/issues/2115))
- add more lenient parsing for code blocks, to accept newlines #2105 ([#2108](https://github.com/TypeCellOS/BlockNote/pull/2108), [#2105](https://github.com/TypeCellOS/BlockNote/issues/2105))
- Firefox invisible text cursor after dropping blocks ([#2128](https://github.com/TypeCellOS/BlockNote/pull/2128))
- parsing `priority` for custom inline content and styles ([#2119](https://github.com/TypeCellOS/BlockNote/pull/2119))
- `BlockTypeSelect` item filtering based on schema ([#2112](https://github.com/TypeCellOS/BlockNote/pull/2112))
- deleting last block in column ([#2110](https://github.com/TypeCellOS/BlockNote/pull/2110))
- **comments:** update the styles for the cursor to be the default cursor ([#2163](https://github.com/TypeCellOS/BlockNote/pull/2163))
- **comments:** always surface the closest mark to the current position ([#2164](https://github.com/TypeCellOS/BlockNote/pull/2164))
- **comments:** scrolling bug when clicking comment marks ([#2165](https://github.com/TypeCellOS/BlockNote/pull/2165))
- **react:** destroy editor instances after two ticks ([#2121](https://github.com/TypeCellOS/BlockNote/pull/2121))
- **schema-migration:** more robust migration of background-color & text-color attributes ([#2154](https://github.com/TypeCellOS/BlockNote/pull/2154))
- **unique-id:** do not attempt to append to y-sync plugin transactions ([#2153](https://github.com/TypeCellOS/BlockNote/pull/2153))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez

## 0.41.1 (2025-10-09)

This was a version bump only, there were no code changes.

## 0.41.0 (2025-10-08)

### 🚀 Features

- AI menu auto scrolling ([#2039](https://github.com/TypeCellOS/BlockNote/pull/2039))
- Shortcut to delete empty table while cells are selected ([#2052](https://github.com/TypeCellOS/BlockNote/pull/2052))
- **divider:** add a divider block ([#2014](https://github.com/TypeCellOS/BlockNote/pull/2014))

### 🩹 Fixes

- Code block language select value not updating properly ([#2050](https://github.com/TypeCellOS/BlockNote/pull/2050))
- disable input rules for numbered headings #1789 ([#2032](https://github.com/TypeCellOS/BlockNote/pull/2032), [#1789](https://github.com/TypeCellOS/BlockNote/issues/1789))
- video parsing and export for markdown ([#1955](https://github.com/TypeCellOS/BlockNote/pull/1955))
- Reaction picker shown for users who can't react ([#2061](https://github.com/TypeCellOS/BlockNote/pull/2061))
- Add Mantine dependency to individual examples ([#2070](https://github.com/TypeCellOS/BlockNote/pull/2070))
- allow listening to `onChange` and other events before the underlying editor is initialized ([#2063](https://github.com/TypeCellOS/BlockNote/pull/2063))
- toggle and check list item blocks ([#2071](https://github.com/TypeCellOS/BlockNote/pull/2071))
- added missing fields to implementations in editor schema block specs ([#2046](https://github.com/TypeCellOS/BlockNote/pull/2046))

### ❤️ Thank You

- Héctor Zhuang @Hector-Zhuang
- Matthew Lipski @matthewlipski
- Nick Perez

## 0.40.0 (2025-09-30)

### 🚀 Features

- Mantine v8 upgrade ([#2028](https://github.com/TypeCellOS/BlockNote/pull/2028), [#2029](https://github.com/TypeCellOS/BlockNote/issues/2029))
- Update Mantine setup ([#2033](https://github.com/TypeCellOS/BlockNote/pull/2033))
- **ai:** SDK 5, tool calling, custom backends ([#2007](https://github.com/TypeCellOS/BlockNote/pull/2007))
- **core:** add the ability to autofocus on the editor element ([#2018](https://github.com/TypeCellOS/BlockNote/pull/2018))

### 🩹 Fixes

- Block colors menu not always showing ([#2027](https://github.com/TypeCellOS/BlockNote/pull/2027))
- Update remianing examples to Mantine v8 ([#2031](https://github.com/TypeCellOS/BlockNote/pull/2031))
- ShadCN example Tailwind setup ([#2042](https://github.com/TypeCellOS/BlockNote/pull/2042))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez
- Yousef

## 0.39.1 (2025-09-19)

### 🩹 Fixes

- cleanup accesses to prosemirrorView to account for tiptap 3 behavior ([#2017](https://github.com/TypeCellOS/BlockNote/pull/2017))
- **core:** input rules can handle when a new block is empty now ([#2013](https://github.com/TypeCellOS/BlockNote/pull/2013))

### ❤️ Thank You

- Nick Perez

## 0.39.0 (2025-09-18)

### 🚀 Features

- move all blocks to use the custom blocks API ([#1904](https://github.com/TypeCellOS/BlockNote/pull/1904))
- **core:** support for Tiptap V3 ([#2001](https://github.com/TypeCellOS/BlockNote/pull/2001))

### ❤️ Thank You

- Nick Perez

## 0.38.0 (2025-09-16)

### 🚀 Features

- Custom schemas for comment editors ([#1976](https://github.com/TypeCellOS/BlockNote/pull/1976))

### 🩹 Fixes

- Suggestion menu positioning ([#1975](https://github.com/TypeCellOS/BlockNote/pull/1975))
- doLLMRequest fails when deleting a non-existent block ([#1982](https://github.com/TypeCellOS/BlockNote/pull/1982))
- file block resize handles not working with touch inputs ([#1981](https://github.com/TypeCellOS/BlockNote/pull/1981))
- get pdf example working again ([a90ae4d58](https://github.com/TypeCellOS/BlockNote/commit/a90ae4d58))
- better markdown & html paste, make methods synchronous ([#1957](https://github.com/TypeCellOS/BlockNote/pull/1957))
- Improve setting text for custom file blocks ([#1984](https://github.com/TypeCellOS/BlockNote/pull/1984))
- **react:** close link popover on submit in static formatting toolbar #1696 ([#1997](https://github.com/TypeCellOS/BlockNote/pull/1997), [#1696](https://github.com/TypeCellOS/BlockNote/issues/1696))

### ❤️ Thank You

- dsriva03 @dsriva03
- Héctor Zhuang @Hector-Zhuang
- Matthew Lipski @matthewlipski
- Nick the Sick

## 0.37.0 (2025-08-29)

### 🚀 Features

- export `ShadCNComponentsContext` ([#1965](https://github.com/TypeCellOS/BlockNote/pull/1965))

### 🩹 Fixes

- Typing in empty table cells ([#1973](https://github.com/TypeCellOS/BlockNote/pull/1973))

### ❤️ Thank You

- Héctor Zhuang @Hector-Zhuang
- Matthew Lipski @matthewlipski

## 0.36.1 (2025-08-27)

### 🩹 Fixes

- table column widths not being set in exported HTML ([#1947](https://github.com/TypeCellOS/BlockNote/pull/1947))
- Minor change to formatting toolbar extension logic ([#1963](https://github.com/TypeCellOS/BlockNote/pull/1963))
- **core:** report block moves in `getBlocksChangedByTransaction` #1924 ([#1960](https://github.com/TypeCellOS/BlockNote/pull/1960), [#1924](https://github.com/TypeCellOS/BlockNote/issues/1924))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez

## 0.36.0 (2025-08-25)

### 🚀 Features

- **docx:** add locale configuration for docx export ([#1937](https://github.com/TypeCellOS/BlockNote/pull/1937))

### 🩹 Fixes

- Editors in comments not inheriting theme ([#1890](https://github.com/TypeCellOS/BlockNote/pull/1890))
- Minor drag & drop changes ([#1891](https://github.com/TypeCellOS/BlockNote/pull/1891))
- Overflow on table blocks ([#1892](https://github.com/TypeCellOS/BlockNote/pull/1892))
- Suggestion menu closing when clicking scroll bar ([#1899](https://github.com/TypeCellOS/BlockNote/pull/1899))
- Table padding ([#1906](https://github.com/TypeCellOS/BlockNote/pull/1906))
- Formatting toolbar getting wrong bounding box when updating React inline content ([#1908](https://github.com/TypeCellOS/BlockNote/pull/1908))
- Vanilla blocks return true for editor.isEditable on initial render ([#1925](https://github.com/TypeCellOS/BlockNote/pull/1925))
- table cell menu styling ([#1945](https://github.com/TypeCellOS/BlockNote/pull/1945))
- Missing internationalization for toggle wrapper ([#1946](https://github.com/TypeCellOS/BlockNote/pull/1946))
- parse image alt text for image blocks ([#1883](https://github.com/TypeCellOS/BlockNote/pull/1883))
- initialize esm deps before copy extension uses it ([#1951](https://github.com/TypeCellOS/BlockNote/pull/1951))
- error when dragging a block from one editor to another with multiple column extension ([#1950](https://github.com/TypeCellOS/BlockNote/pull/1950))
- prevent infinite render loop when selecting all content ([#1956](https://github.com/TypeCellOS/BlockNote/pull/1956))
- **core:** maintain text selection across table updates ([#1894](https://github.com/TypeCellOS/BlockNote/pull/1894))
- **locales:** ko locale fix ([#1902](https://github.com/TypeCellOS/BlockNote/pull/1902))
- **react:** add data attribute for correct react rendering ([#1954](https://github.com/TypeCellOS/BlockNote/pull/1954))
- **xl-email-exporter:** better defaults, customize textStyles, output inline styles ([#1856](https://github.com/TypeCellOS/BlockNote/pull/1856))

### ❤️ Thank You

- Brad Greenlee
- Cyril G @Ovgodd
- Héctor Zhuang @Hector-Zhuang
- Matthew Lipski @matthewlipski
- Nick Perez
- Nick the Sick

## 0.35.0 (2025-07-25)

### 🚀 Features

- use fumadocs for website ([#1654](https://github.com/TypeCellOS/BlockNote/pull/1654))
- llms.mdx routes ([cea93840e](https://github.com/TypeCellOS/BlockNote/commit/cea93840e))

### 🩹 Fixes

- insert file upload before block if it is closer to the top of the block ([#1857](https://github.com/TypeCellOS/BlockNote/pull/1857))
- rename albert model ([3b0ba8d25](https://github.com/TypeCellOS/BlockNote/commit/3b0ba8d25))
- resolve some minor drag & drop regressions ([#1862](https://github.com/TypeCellOS/BlockNote/pull/1862))
- blockquote HTML parsing #1762 ([#1877](https://github.com/TypeCellOS/BlockNote/pull/1877), [#1762](https://github.com/TypeCellOS/BlockNote/issues/1762))

### ❤️ Thank You

- Brad Greenlee
- Nick Perez
- Nick the Sick
- yousefed

## 0.34.0 (2025-07-17)

### 🚀 Features

- support multi-column block in PDF, DOCX & ODT exporters ([#1781](https://github.com/TypeCellOS/BlockNote/pull/1781))
- support react 19 ([f7b3466d3](https://github.com/TypeCellOS/BlockNote/commit/f7b3466d3))
- disable conversion of headings to list items ([#1799](https://github.com/TypeCellOS/BlockNote/pull/1799))
- report `moves` (indents and outdents) as changes when using `getChanges` #1757 ([#1786](https://github.com/TypeCellOS/BlockNote/pull/1786), [#1757](https://github.com/TypeCellOS/BlockNote/issues/1757))
- allow inline content to be `draggable` ([#1818](https://github.com/TypeCellOS/BlockNote/pull/1818))
- added type guards, types, and `editor` prop to custom inline content rendering ([#1736](https://github.com/TypeCellOS/BlockNote/pull/1736))
- **block-change:** adds a new API for blocking changes to editor state, by filtering transactions ([#1750](https://github.com/TypeCellOS/BlockNote/pull/1750))

### 🩹 Fixes

- remove lookbehind regex for browser compat ([#1827](https://github.com/TypeCellOS/BlockNote/pull/1827))
- `ToggleWrapper` button defaulting to `submit` type ([#1823](https://github.com/TypeCellOS/BlockNote/pull/1823))
- disable $ref in AI schemas (html format) ([#1819](https://github.com/TypeCellOS/BlockNote/pull/1819))
- re-evaluate side-menu on scroll ([#1830](https://github.com/TypeCellOS/BlockNote/pull/1830))
- hide table extend buttons when not editable #1848 ([#1850](https://github.com/TypeCellOS/BlockNote/pull/1850), [#1848](https://github.com/TypeCellOS/BlockNote/issues/1848))
- resolve several drag & drop issues ([#1845](https://github.com/TypeCellOS/BlockNote/pull/1845))

### ❤️ Thank You

- Arek Nawo @areknawo
- Gonçalo Basto @gbasto
- Héctor Zhuang @Hector-Zhuang
- Matthew Lipski @matthewlipski
- Nick Perez
- Nick the Sick @nperez0111
- Yousef

## 0.33.0 (2025-07-03)

### 🚀 Features

- FloatingUI options prop for `BlockPositioner` ([#1801](https://github.com/TypeCellOS/BlockNote/pull/1801))
- Support Google Gemini AI ([#1805](https://github.com/TypeCellOS/BlockNote/pull/1805))

### 🩹 Fixes

- support multi-character suggestions ([#1734](https://github.com/TypeCellOS/BlockNote/pull/1734))
- switch foreground color based on selected user color dynamically #1785 ([#1787](https://github.com/TypeCellOS/BlockNote/pull/1787), [#1785](https://github.com/TypeCellOS/BlockNote/issues/1785))
- mark react package as external in email exporter ([#1807](https://github.com/TypeCellOS/BlockNote/pull/1807))
- Duplicate `formatConversionTest` files ([#1798](https://github.com/TypeCellOS/BlockNote/pull/1798))
- AI empty document handling ([#1810](https://github.com/TypeCellOS/BlockNote/pull/1810))
- `bn-inline-content` class name getting duplicated ([#1794](https://github.com/TypeCellOS/BlockNote/pull/1794))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez
- Yousef

## 0.32.0 (2025-06-24)

### 🚀 Features

- toggle blocks ([#1707](https://github.com/TypeCellOS/BlockNote/pull/1707))
- **core:** support h4, h5, and h6 ([#1634](https://github.com/TypeCellOS/BlockNote/pull/1634))
- **xl-email-exporter:** add email exporter ([#1768](https://github.com/TypeCellOS/BlockNote/pull/1768))

### 🩹 Fixes

- react 19 strict mode compatibility ([#1726](https://github.com/TypeCellOS/BlockNote/pull/1726))
- add keys to pdf exporter ([#1739](https://github.com/TypeCellOS/BlockNote/pull/1739))
- only listten for left click on formatting toolbar ([#1774](https://github.com/TypeCellOS/BlockNote/pull/1774))
- prevent formatting toolbar from closing if click was from inside the editor ([#1775](https://github.com/TypeCellOS/BlockNote/pull/1775))
- **locales:** add Hebrew translations for various components ([#1779](https://github.com/TypeCellOS/BlockNote/pull/1779))

### ❤️ Thank You

- Aslam @Aslam97
- Drew Johnson
- Jonathan Marbutt @jmarbutt
- Matthew Lipski @matthewlipski
- Nick Perez
- Samuel Bisberg
- Yousef

## 0.31.3 (2025-06-18)

### 🩹 Fixes

- AI generation with empty document ([#1740](https://github.com/TypeCellOS/BlockNote/pull/1740))
- do not send a welcome email if magic link was used on an account older than a minute ago ([db88fe4aa](https://github.com/TypeCellOS/BlockNote/commit/db88fe4aa))
- AI system messages should always be at start of prompt ([#1741](https://github.com/TypeCellOS/BlockNote/pull/1741))
- Selection clicking editor padding ([#1717](https://github.com/TypeCellOS/BlockNote/pull/1717))
- preserve marks across a shift+enter #1672 ([#1743](https://github.com/TypeCellOS/BlockNote/pull/1743), [#1672](https://github.com/TypeCellOS/BlockNote/issues/1672))
- **ai:** undo-redo after accepting/rejecting changes will undo as expected ([#1752](https://github.com/TypeCellOS/BlockNote/pull/1752))
- **locales:** add translations for some comment strings ([#1764](https://github.com/TypeCellOS/BlockNote/pull/1764))
- **website:** log in bug fixes ([#1742](https://github.com/TypeCellOS/BlockNote/pull/1742))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez
- Nick the Sick
- Vinicius Fernandes @ViniCleFer
- Yousef

## 0.31.2 (2025-06-05)

### 🩹 Fixes

- re-release ([0bc546e18](https://github.com/TypeCellOS/BlockNote/commit/0bc546e18))
- ignore falsy values in boolean prop schema ([#1730](https://github.com/TypeCellOS/BlockNote/pull/1730))

### ❤️ Thank You

- Nick Perez
- Nick the Sick

## 0.31.1 (2025-05-23)

### 🩹 Fixes

- backwards-compat for `_extensions` ([#1708](https://github.com/TypeCellOS/BlockNote/pull/1708))

### ❤️ Thank You

- Nick Perez

## 0.31.0 (2025-05-20)

### 🩹 Fixes

- Playwright flaky keyboard handler test ([#1704](https://github.com/TypeCellOS/BlockNote/pull/1704))

### ❤️ Thank You

- Matthew Lipski @matthewlipski

## 0.30.1 (2025-05-20)

### 🩹 Fixes

- better type-safety ([678086d4d](https://github.com/TypeCellOS/BlockNote/commit/678086d4d))
- do not use `editor.dispatch` ([#1698](https://github.com/TypeCellOS/BlockNote/pull/1698))
- re-added `display: flex` to blocks without inline content ([#1702](https://github.com/TypeCellOS/BlockNote/pull/1702))
- **react:** add missing exports ([#1689](https://github.com/TypeCellOS/BlockNote/pull/1689))

### ❤️ Thank You

- Matthew Lipski @matthewlipski
- Nick Perez
- Nick the Sick

## 0.30.0 (2025-05-09)

### 🚀 Features

- expose `editor.prosemirrorState` again ([#1615](https://github.com/TypeCellOS/BlockNote/pull/1615))
- add `undo` and `redo` methods to editor API ([#1592](https://github.com/TypeCellOS/BlockNote/pull/1592))
- new auth & payment system ([#1617](https://github.com/TypeCellOS/BlockNote/pull/1617))
- re-implement Y.js collaboration as BlockNote plugins ([#1638](https://github.com/TypeCellOS/BlockNote/pull/1638))
- **file:** `previewWidth` prop now defaults to `undefined` ([#1664](https://github.com/TypeCellOS/BlockNote/pull/1664))
- **locales:** add zh-TW i18n ([#1668](https://github.com/TypeCellOS/BlockNote/pull/1668))

### 🩹 Fixes

- Formatting toolbar regression ([#1630](https://github.com/TypeCellOS/BlockNote/pull/1630))
- provide `blockId` to `uploadFile` in UploadTab ([#1641](https://github.com/TypeCellOS/BlockNote/pull/1641))
- do not close the menu on content/selection change ([#1644](https://github.com/TypeCellOS/BlockNote/pull/1644))
- keep file panel open during collaboration ([#1646](https://github.com/TypeCellOS/BlockNote/pull/1646))
- force pasting plain text into code block ([#1663](https://github.com/TypeCellOS/BlockNote/pull/1663))
- updating HTML parsing rules to account for `prosemirror-model@1.25.1` ([#1661](https://github.com/TypeCellOS/BlockNote/pull/1661))
- **code-block:** handle unknown languages better ([#1626](https://github.com/TypeCellOS/BlockNote/pull/1626))
- **locales:** add slovak i18n ([#1649](https://github.com/TypeCellOS/BlockNote/pull/1649))

### ❤️ Thank You

- l0st0 @l0st0
- Lawrence Lin @linyiru
- Matthew Lipski @matthewlipski
- Nick Perez
- Quentin Nativel

## 0.29.1 (2025-04-17)

### 🩹 Fixes

- try not to always use workspace version ([7af344ea9](https://github.com/TypeCellOS/BlockNote/commit/7af344ea9))

### ❤️ Thank You

- Nick the Sick

## 0.29.0 (2025-04-17)

### 🚀 Features

- `change` event allows getting a list of the block changed ([#1585](https://github.com/TypeCellOS/BlockNote/pull/1585))

### 🩹 Fixes

- allow opening another suggestion menu if another is triggered #1473 ([#1591](https://github.com/TypeCellOS/BlockNote/pull/1591), [#1473](https://github.com/TypeCellOS/BlockNote/issues/1473))
- add quote to schema ([aa16b15fe](https://github.com/TypeCellOS/BlockNote/commit/aa16b15fe))
- update y-prosemirror to fix #1462 ([#1608](https://github.com/TypeCellOS/BlockNote/pull/1608), [#1462](https://github.com/TypeCellOS/BlockNote/issues/1462))
- dispatch suggestion menu as a separate transaction ([#1614](https://github.com/TypeCellOS/BlockNote/pull/1614))

### ❤️ Thank You

- Nick Perez
- Nick the Sick

## 0.28.0 (2025-04-07)

### 🚀 Features

- position storage ([#1529](https://github.com/TypeCellOS/BlockNote/pull/1529))

### ❤️ Thank You

- Nick Perez

## 0.27.2 (2025-04-05)

### 🩹 Fixes

- minor update for publishing ([c2820fdac](https://github.com/TypeCellOS/BlockNote/commit/c2820fdac))

### ❤️ Thank You

- Nick the Sick

## 0.27.1 (2025-04-05)

### 🚀 Features

- **nx-cloud:** set up nx workspace ([#1586](https://github.com/TypeCellOS/BlockNote/pull/1586))

### 🩹 Fixes

- update packages to use correct react versions ([ea11ebce0](https://github.com/TypeCellOS/BlockNote/commit/ea11ebce0))

### ❤️ Thank You

- Nick Perez
- Nick the Sick

## 0.27.0 (2025-04-04)

### 🚀 Features

- split out localization files for optimized bundle ([#1533](https://github.com/TypeCellOS/BlockNote/pull/1533))
- remove shiki dep, add new @blocknote/code-block package for slim shiki build ([#1519](https://github.com/TypeCellOS/BlockNote/pull/1519))
- Block quote ([#1563](https://github.com/TypeCellOS/BlockNote/pull/1563))
- markdown pasting & custom paste handlers ([#1490](https://github.com/TypeCellOS/BlockNote/pull/1490))

### 🩹 Fixes

- Backspace in empty block deletes previous block ([#1505](https://github.com/TypeCellOS/BlockNote/pull/1505))
- Selection when clicking past end of inline content ([#1553](https://github.com/TypeCellOS/BlockNote/pull/1553))
- better expose setting a draghandlemenu's items #1525 ([#1526](https://github.com/TypeCellOS/BlockNote/pull/1526), [#1525](https://github.com/TypeCellOS/BlockNote/issues/1525))
- Multi-block links ([#1565](https://github.com/TypeCellOS/BlockNote/pull/1565))
- Hard break keyboard shortcut not working in custom blocks ([#1554](https://github.com/TypeCellOS/BlockNote/pull/1554))
- Overlapping marks in comments ([#1564](https://github.com/TypeCellOS/BlockNote/pull/1564))
- some more sentry fixes ([#1577](https://github.com/TypeCellOS/BlockNote/pull/1577))

### ❤️ Thank You

- Martinrsts @Martinrsts
- Matthew Lipski @matthewlipski
- Nick Perez

## Previous Versions

See [Github Releases](https://github.com/TypeCellOS/BlockNote/releases) for previous versions.
