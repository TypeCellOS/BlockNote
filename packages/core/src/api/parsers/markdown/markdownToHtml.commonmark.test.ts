import { describe, expect } from "vite-plus/test";
import { markdownToHtml } from "./markdownToHtml.js";

// Examples adapted from CommonMark 0.31.2: https://spec.commonmark.org/0.31.2/spec.json
// Copyright (C) 2014-16 John MacFarlane. The examples below are licensed
// CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/.
// Expected HTML uses BlockNote's compact markup, including <br> for soft
// breaks, paragraphs in tight lists, and editor-specific fenced code markup.
describe("markdownToHtml CommonMark 0.31.2 examples", () => {
  describe("escapes and line breaks", () => {
    it.each([
      [
        12,
        "\\!\\\"\\#\\$\\%\\&\\'\\(\\)\\*\\+\\,\\-\\.\\/\\:\\;\\<\\=\\>\\?\\@\\[\\\\\\]\\^\\_\\`\\{\\|\\}\\~\n",
        "<p>!&quot;#$%&amp;'()*+,-./:;&lt;=&gt;?@[\\]^_`{|}~</p>",
      ],
      [13, "\\\t\\A\\a\\ \\3\\φ\\«\n", "<p>\\\t\\A\\a\\ \\3\\φ\\«</p>"],
      [15, "\\\\*emphasis*\n", "<p>\\<em>emphasis</em></p>"],
      [16, "foo\\\nbar\n", "<p>foo<br>bar</p>"],
      [19, "~~~\n\\[\\]\n~~~\n", "<pre><code>\\[\\]</code></pre>"],
      [
        20,
        "<https://example.com?find=\\*>\n",
        '<p><a href="https://example.com?find=\\*">https://example.com?find=\\*</a></p>',
      ],
      [638, "*foo  \nbar*\n", "<p><em>foo<br>bar</em></p>"],
      [640, "`code  \nspan`\n", "<p><code>code   span</code></p>"],
      [641, "`code\\\nspan`\n", "<p><code>code\\ span</code></p>"],
      [644, "foo\\\n", "<p>foo\\</p>"],
      [646, "### foo\\\n", "<h3>foo\\</h3>"],
      [648, "foo\nbaz\n", "<p>foo<br>baz</p>"],
    ])("example #%i", (_, markdown, html) => {
      expect(markdownToHtml(markdown)).toBe(html);
    });
  });

  describe("headings and thematic breaks", () => {
    it.each([
      [51, " - - -\n", "<hr>"],
      [
        55,
        "_ _ _ _ a\n\na------\n\n---a---\n",
        "<p>_ _ _ _ a</p><p>a------</p><p>---a---</p>",
      ],
      [
        57,
        "- foo\n***\n- bar\n",
        "<ul><li><p>foo</p></li></ul><hr><ul><li><p>bar</p></li></ul>",
      ],
      [59, "Foo\n---\nbar\n", "<h2>Foo</h2><p>bar</p>"],
      [64, "#5 bolt\n\n#hashtag\n", "<p>#5 bolt</p><p>#hashtag</p>"],
      [66, "# foo *bar* \\*baz\\*\n", "<h1>foo <em>bar</em> *baz*</h1>"],
      [74, "### foo ### b\n", "<h3>foo ### b</h3>"],
      [
        76,
        "### foo \\###\n## foo #\\##\n# foo \\#\n",
        "<h3>foo ###</h3><h2>foo ###</h2><h1>foo #</h1>",
      ],
      [
        80,
        "Foo *bar*\n=========\n\nFoo *bar*\n---------\n",
        "<h1>Foo <em>bar</em></h1><h2>Foo <em>bar</em></h2>",
      ],
      [87, "Foo\n    ---\n", "<p>Foo<br>---</p>"],
      [102, "\\> foo\n------\n", "<h2>&gt; foo</h2>"],
      [104, "Foo\nbar\n\n---\n\nbaz\n", "<p>Foo<br>bar</p><hr><p>baz</p>"],
    ])("example #%i", (_, markdown, html) => {
      expect(markdownToHtml(markdown)).toBe(html);
    });
  });

  describe("fenced code", () => {
    it.each([
      [119, "```\n<\n >\n```\n", "<pre><code>&lt;\n &gt;</code></pre>"],
      [121, "``\nfoo\n``\n", "<p><code>foo</code></p>"],
      [122, "```\naaa\n~~~\n```\n", "<pre><code>aaa\n~~~</code></pre>"],
      [124, "````\naaa\n```\n``````\n", "<pre><code>aaa\n```</code></pre>"],
      [125, "~~~~\naaa\n~~~\n~~~~\n", "<pre><code>aaa\n~~~</code></pre>"],
      [
        128,
        "> ```\n> aaa\n\nbbb\n",
        "<blockquote><pre><code>aaa</code></pre></blockquote><p>bbb</p>",
      ],
      [135, "```\naaa\n  ```\n", "<pre><code>aaa</code></pre>"],
      [138, "``` ```\naaa\n", "<p><code> </code><br>aaa</p>"],
      [
        140,
        "foo\n```\nbar\n```\nbaz\n",
        "<p>foo</p><pre><code>bar</code></pre><p>baz</p>",
      ],
      [
        142,
        "```ruby\ndef foo(x)\n  return 3\nend\n```\n",
        '<pre><code data-language="ruby">def foo(x)\n  return 3\nend</code></pre>',
      ],
      [147, "```\n``` aaa\n```\n", "<pre><code>``` aaa</code></pre>"],
    ])("example #%i", (_, markdown, html) => {
      expect(markdownToHtml(markdown)).toBe(html);
    });
  });

  describe("quotes and lists", () => {
    it.each([
      [
        232,
        "> # Foo\n> bar\nbaz\n",
        "<blockquote><h1>Foo</h1><p>bar<br>baz</p></blockquote>",
      ],
      [
        233,
        "> bar\nbaz\n> foo\n",
        "<blockquote><p>bar<br>baz<br>foo</p></blockquote>",
      ],
      [
        235,
        "> - foo\n- bar\n",
        "<blockquote><ul><li><p>foo</p></li></ul></blockquote><ul><li><p>bar</p></li></ul>",
      ],
      [
        237,
        "> ```\nfoo\n```\n",
        "<blockquote><pre><code></code></pre></blockquote><p>foo</p><pre><code></code></pre>",
      ],
      [
        244,
        "> foo\n>\n> bar\n",
        "<blockquote><p>foo</p><p>bar</p></blockquote>",
      ],
      [249, "> bar\n>\nbaz\n", "<blockquote><p>bar</p></blockquote><p>baz</p>"],
      [
        250,
        "> > > foo\nbar\n",
        "<blockquote><blockquote><blockquote><p>foo<br>bar</p></blockquote></blockquote></blockquote>",
      ],
      [255, "- one\n\n two\n", "<ul><li><p>one</p></li></ul><p>two</p>"],
      [256, "- one\n\n  two\n", "<ul><li><p>one</p><p>two</p></li></ul>"],
      [
        259,
        "   > > 1.  one\n>>\n>>     two\n",
        "<blockquote><blockquote><ol><li><p>one</p><p>two</p></li></ol></blockquote></blockquote>",
      ],
      [262, "- foo\n\n\n  bar\n", "<ul><li><p>foo</p><p>bar</p></li></ul>"],
      [
        263,
        "1.  foo\n\n    ```\n    bar\n    ```\n\n    baz\n\n    > bam\n",
        "<ol><li><p>foo</p><pre><code>bar</code></pre><p>baz</p><blockquote><p>bam</p></blockquote></li></ol>",
      ],
      [267, "0. ok\n", '<ol start="0"><li><p>ok</p></li></ol>'],
      [268, "003. ok\n", '<ol start="3"><li><p>ok</p></li></ol>'],
      [277, "-  foo\n\n   bar\n", "<ul><li><p>foo</p><p>bar</p></li></ul>"],
      [
        281,
        "- foo\n-\n- bar\n",
        "<ul><li><p>foo</p></li><li><p></p></li><li><p>bar</p></li></ul>",
      ],
      [
        283,
        "1. foo\n2.\n3. bar\n",
        "<ol><li><p>foo</p></li><li><p></p></li><li><p>bar</p></li></ol>",
      ],
      [284, "*\n", "<ul><li><p></p></li></ul>"],
      [285, "foo\n*\n\nfoo\n1.\n", "<p>foo<br>*</p><p>foo<br>1.</p>"],
      [
        291,
        "  1.  A paragraph\n    with two lines.\n",
        "<ol><li><p>A paragraph<br>with two lines.</p></li></ol>",
      ],
      [
        305,
        "The number of windows in my house is\n1.  The number of doors is 6.\n",
        "<p>The number of windows in my house is</p><ol><li><p>The number of doors is 6.</p></li></ol>",
      ],
    ])("example #%i", (_, markdown, html) => {
      expect(markdownToHtml(markdown)).toBe(html);
    });
  });

  describe("code spans", () => {
    it.each([
      [329, "`` foo ` bar ``\n", "<p><code>foo ` bar</code></p>"],
      [331, "`  ``  `\n", "<p><code> `` </code></p>"],
      [333, "`\u00a0b\u00a0`\n", "<p><code>\u00a0b\u00a0</code></p>"],
      [
        334,
        "`\u00a0`\n`  `\n",
        "<p><code>\u00a0</code><br><code>  </code></p>",
      ],
      [335, "``\nfoo\nbar  \nbaz\n``\n", "<p><code>foo bar   baz</code></p>"],
      [338, "`foo\\`bar`\n", "<p><code>foo\\</code>bar`</p>"],
      [340, "` foo `` bar `\n", "<p><code>foo `` bar</code></p>"],
      [341, "*foo`*`\n", "<p>*foo<code>*</code></p>"],
      [342, "[not a `link](/foo`)\n", "<p>[not a <code>link](/foo</code>)</p>"],
      [
        343,
        '`<a href="`">`\n',
        "<p><code>&lt;a href=&quot;</code>&quot;&gt;`</p>",
      ],
      [344, '<a href="`">`\n', '<p><a href="`">`</p>'],
      [
        345,
        "`<https://foo.bar.`baz>`\n",
        "<p><code>&lt;https://foo.bar.</code>baz&gt;`</p>",
      ],
      [
        346,
        "<https://foo.bar.`baz>`\n",
        '<p><a href="https://foo.bar.`baz">https://foo.bar.`baz</a>`</p>',
      ],
      [347, "```foo``\n", "<p>```foo``</p>"],
      [349, "`foo``bar``\n", "<p>`foo<code>bar</code></p>"],
    ])("example #%i", (_, markdown, html) => {
      expect(markdownToHtml(markdown)).toBe(html);
    });
  });

  describe("emphasis", () => {
    it.each([
      [355, "foo*bar*\n", "<p>foo<em>bar</em></p>"],
      [359, 'a_"foo"_\n', "<p>a_&quot;foo&quot;_</p>"],
      [362, "пристаням_стремятся_\n", "<p>пристаням_стремятся_</p>"],
      [363, 'aa_"bb"_cc\n', "<p>aa_&quot;bb&quot;_cc</p>"],
      [364, "foo-_(bar)_\n", "<p>foo-<em>(bar)</em></p>"],
      [372, "_(_foo)\n", "<p>_(_foo)</p>"],
      [374, "_foo_bar\n", "<p>_foo_bar</p>"],
      [375, "_пристаням_стремятся\n", "<p>_пристаням_стремятся</p>"],
      [376, "_foo_bar_baz_\n", "<p><em>foo_bar_baz</em></p>"],
      [384, "__\nfoo bar__\n", "<p>__<br>foo bar__</p>"],
      [385, 'a__"foo"__\n', "<p>a__&quot;foo&quot;__</p>"],
      [388, "пристаням__стремятся__\n", "<p>пристаням__стремятся__</p>"],
      [398, "__(__foo)\n", "<p>__(__foo)</p>"],
      [400, "__foo__bar\n", "<p>__foo__bar</p>"],
      [401, "__пристаням__стремятся\n", "<p>__пристаням__стремятся</p>"],
      [402, "__foo__bar__baz__\n", "<p><strong>foo__bar__baz</strong></p>"],
      [
        406,
        "_foo __bar__ baz_\n",
        "<p><em>foo <strong>bar</strong> baz</em></p>",
      ],
      [411, "*foo**bar**baz*\n", "<p><em>foo<strong>bar</strong>baz</em></p>"],
      [
        424,
        "__foo _bar_ baz__\n",
        "<p><strong>foo <em>bar</em> baz</strong></p>",
      ],
      [
        435,
        "____ is not an empty strong emphasis\n",
        "<p>____ is not an empty strong emphasis</p>",
      ],
      [449, "foo _\\__\n", "<p>foo <em>_</em></p>"],
      [451, "foo _____\n", "<p>foo _____</p>"],
      [452, "foo __\\___\n", "<p>foo <strong>_</strong></p>"],
      [458, "__foo___\n", "<p><strong>foo</strong>_</p>"],
      [469, "*foo _bar* baz_\n", "<p><em>foo _bar</em> baz_</p>"],
      [477, '__<a href="__">\n', '<p>__<a href="__"></p>'],
      [479, "_a `_`_\n", "<p><em>a <code>_</code></em></p>"],
    ])("example #%i", (_, markdown, html) => {
      expect(markdownToHtml(markdown)).toBe(html);
    });
  });

  describe("links, images and autolinks", () => {
    it.each([
      [492, "[a](<b)c>)\n", '<p><a href="b)c">a</a></p>'],
      [
        496,
        "[link](foo(and(bar)))\n",
        '<p><a href="foo(and(bar))">link</a></p>',
      ],
      [497, "[link](foo(and(bar))\n", "<p>[link](foo(and(bar))</p>"],
      [500, "[link](foo\\)\\:)\n", '<p><a href="foo):">link</a></p>'],
      [
        505,
        "[link](/url \"title\")\n[link](/url 'title')\n[link](/url (title))\n",
        '<p><a href="/url" title="title">link</a><br><a href="/url" title="title">link</a><br><a href="/url" title="title">link</a></p>',
      ],
      [
        510,
        '[link](   /uri\n  "title"  )\n',
        '<p><a href="/uri" title="title">link</a></p>',
      ],
      [511, "[link] (/uri)\n", "<p>[link] (/uri)</p>"],
      [
        512,
        "[link [foo [bar]]](/uri)\n",
        '<p><a href="/uri">link [foo [bar]]</a></p>',
      ],
      [514, "[link [bar](/uri)\n", '<p>[link <a href="/uri">bar</a></p>'],
      [515, "[link \\[bar](/uri)\n", '<p><a href="/uri">link [bar</a></p>'],
      [
        516,
        "[link *foo **bar** `#`*](/uri)\n",
        '<p><a href="/uri">link <em>foo <strong>bar</strong> <code>#</code></em></a></p>',
      ],
      [
        517,
        "[![moon](moon.jpg)](/uri)\n",
        '<p><a href="/uri"><img src="moon.jpg" alt="moon"></a></p>',
      ],
      [521, "*[foo*](/uri)\n", '<p>*<a href="/uri">foo*</a></p>'],
      [522, "[foo *bar](baz*)\n", '<p><a href="baz*">foo *bar</a></p>'],
      [524, '[foo <bar attr="](baz)">\n', '<p>[foo <bar attr="](baz)"></p>'],
      [525, "[foo`](/uri)`\n", "<p>[foo<code>](/uri)</code></p>"],
      [
        579,
        'My ![foo bar](/path/to/train.jpg  "title"   )\n',
        '<p>My <img src="/path/to/train.jpg" alt="foo bar" title="title"></p>',
      ],
      [581, "![](/url)\n", '<p><img src="/url" alt=""></p>'],
      [
        595,
        "<https://foo.bar.baz/test?q=hello&id=22&boolean>\n",
        '<p><a href="https://foo.bar.baz/test?q=hello&amp;id=22&amp;boolean">https://foo.bar.baz/test?q=hello&amp;id=22&amp;boolean</a></p>',
      ],
      [
        605,
        "<foo+special@Bar.baz-bar0.com>\n",
        '<p><a href="mailto:foo+special@Bar.baz-bar0.com">foo+special@Bar.baz-bar0.com</a></p>',
      ],
      [
        606,
        "<foo\\+@bar.example.com>\n",
        "<p>&lt;foo+@bar.example.com&gt;</p>",
      ],
      [607, "<>\n", "<p>&lt;&gt;</p>"],
    ])("example #%i", (_, markdown, html) => {
      expect(markdownToHtml(markdown)).toBe(html);
    });
  });
});
