---
title: PanWriter Manual
---

## Text statistics

The compact statistics bar shows live document word and character counts, plus
counts for selected text. Multiple selections are combined without counting
overlapping source ranges twice. Use `View → Toggle Status Bar` to hide or
show it in the current window. The choice is saved locally and restored for new
windows and app launches. Existing windows keep their current visibility until
toggled; the last saved choice is used for new windows. If local storage is
unavailable, the bar defaults to visible and can still be toggled.
Hover over either count (or focus it with a screen reader) for characters without
whitespace, sentences, and paragraphs. Selection counts disappear when the
selection collapses or the editor is hidden.

Counts describe readable Markdown, not source length: headings, list text, link
labels, inline code, and footnote prose contribute. YAML front matter, fenced and
indented code blocks, link destinations/titles, formatting markers, images, HTML
blocks, and `$…$`, `$$…$$`, `\(…\)`, or `\[…\]` math do not. HTML tags are never
executed for analysis.
Whitespace within a readable block is normalized to one space, and blocks are
separated by two newlines. Thus indentation and Markdown's hard-break spaces do
not increase the counts. “Characters” includes these spaces and block separators;
“without whitespace” excludes spaces, tabs, newlines, and other Unicode whitespace.

Characters are Unicode code points, not UTF-16 units or grapheme clusters: `📝`
counts as one, while a letter followed by a combining accent counts as two.
Words contain Unicode letters/numbers and combining marks; contractions and
internally hyphenated words count as one. Punctuation and emoji alone are not
words. Scripts that do not separate words with spaces use contiguous letter runs;
this is not a language-specific word segmenter. Sentence boundaries use the
runtime's English `Intl.Segmenter` heuristic; abbreviations and ellipses can be
ambiguous. A trailing fragment containing words counts as a sentence. Paragraphs
are nonempty readable blocks, including headings, list items, and table cells.
Disjoint selections are counted separately, so separate fragments do not join
into a word or add artificial separators between ranges.

### Statistics implementation notes

`src/statistics/textStatistics.ts` is independent of React, CodeMirror, Electron,
and the DOM. It uses a private instance of the existing Markdown/Pandoc parser
and retains source positions through inline parsing. This lets selection counts
exclude code, math, and link destinations even when only their contents are
selected, without reparsing incomplete selected Markdown. Source offsets use
CodeMirror's UTF-16 convention; displayed characters use Unicode code points.
The UI normalizes line endings only for analysis so CodeMirror's LF offsets
also work with newly opened CRLF files; the saved document is not normalized.
Decoded entities contribute their visible character even if only part of their
source is selected. The parser's inline token loop/collapse integration is
version-sensitive and covered by Markdown/Pandoc regression fixtures; review
those fixtures when updating the parser. No new dependency is required; the
adapted MIT-licensed markdown-it loop retains its copyright and permission notice.

Document analysis is debounced by 120 ms and cached for selection updates.
Hiding the bar cancels pending work; statistics never modify document state,
the dirty flag, saved Markdown, preview rendering, or export output. Very large
documents still require a full synchronous analysis after the debounce; no worker
or incremental parser is introduced. macOS/Windows menu, display, and selection
behavior should also be checked natively before release.

Run `npm test -- --watchAll=false --runInBand`, `npm run lint`,
`npm run tsc -- --noEmit`, and `npm exec -- tsc -p electron --noEmit`.
Existing React/CodeMirror and React Scripts/TypeScript peer conflicts require
`npm ci --legacy-peer-deps`; dependency versions remain unchanged.

Development verification on Linux used Node 24.12.0: 43 unit/component tests,
renderer/Electron TypeScript and ESLint, and a minified production build passed.
A real Electron/CodeMirror smoke check covered live counts, overlapping and
multiple selections, unchanged source/dirty state, the View menu toggle, CRLF
selection offsets, preview-only mode, and light/dark/narrow layouts. A 106,250-character Node benchmark took about
149 ms for document analysis and 11 ms for 50 selection ranges; timings depend
on the machine and document. Production checks use `GENERATE_SOURCEMAP=false`
to avoid existing missing-source-map warnings in markdown-it-gridtables without
changing dependency versions. The contributor reported successful installer and
feature testing on macOS and Windows 11 using fork builds containing statistics
and the separately proposed readability feature.

## Export preview to PDF

Select `File -> 'Print / PDF'` and `PDF -> 'Save as PDF'` in the print dialog (exact naming might depend on your OS).

This will export exactly what’s shown in the preview, and not use pandoc at all.

You can change the styling of the preview and immediately see the changes.

![](https://github.com/mb21/panwriter/raw/master/screenshot-css.png)

## Export via pandoc

First, install the [latest pandoc version](http://pandoc.org/installing.html), then:

Select `File -> Export` and choose a format.

![](https://github.com/mb21/panwriter/raw/master/screenshot-export.png)

If you have a YAML metadata block, like in the following example, PanWriter will look at the extension of the filename you chose in the dialog, and look up the corresponding key in the `output` YAML metadata, for example when exporting the following markdown to `test.html`:

    ---
    title: my document
    fontsize: 18px
    pdf-format: latex  # optional
    output:
      html:
        katex: true  # for math output
        include-in-header:
          - foo.css
          - bar.js
      latex:
        pdf-engine: xelatex
        toc: true
        toc-depth: 3
        template: letter.tex
        metadata:
          fontsize: 12pt
      epub:
        to: epub2  # default would be epub3
    ---

    # my document

this command will be executed:

    pandoc --toc --include-in-header foo.css --include-in-header bar.js --output test.html --to html --standalone

See the [pandoc user's guide](http://pandoc.org/MANUAL.html) for available options.

There are two exceptions to the rule that the key in the `output` YAML is the file extension:

1. When exporting to a `.tex` file, the key should be named `latex`.
2. When exporting to a `.pdf` file, the key for PanWriter to look up in the `output` YAML can be specified with the `pdf-format` key (see example above). Default is also `latex`, but you can also use `context`, `html`, `ms`, `beamer`, etc.  See also [Creating a PDF with pandoc](http://pandoc.org/MANUAL.html#creating-a-pdf).

Note how in the example above, we use `to: epub2`, to overwrite pandoc's default format for the `.epub` file extensions. The same approach can be used for other ambiguous file extensions like `.html` (e.g. `to: html4`, `to: revealjs`, etc.).

## User Data Directory

You can place certain files in the PanWriter user directory, which [should be](https://electronjs.org/docs/api/app#appgetpathname):

- macOS: `/Users/your-user-name/Library/Application Support/PanWriterUserData`
- Linux: `~/.config/PanWriterUserData`
- Windows: `%APPDATA%`, which in Windows 10/11 is `C:\Users\your-user-name\AppData\Roaming\PanWriterUserData`

If the directory does not exist, you can create it.

## Settings

If you put a `settings.yaml` file in the data directory, PanWriter will read it on startup. Possible fields are currently only:

    autoUpdateApp: true

## Default CSS and YAML

If you put a `default.yaml` file in the data directory, PanWriter will merge this with the YAML in your input file (to determine the command-line arguments to call pandoc with) and add the `--metadata-file` option. The YAML should be in the same format as above.

To include CSS in your `default.yaml`, you can also use the same format as in-document metadata, for example:

    header-includes: |-
      <style>
      blockquote {
        font-style: italic;
      }
      </style>

Note that when exporting via pandoc, [pandoc's template](https://pandoc.org/MANUAL.html#templates) with its own [document-css](https://pandoc.org/MANUAL.html#variables-for-html) is applied as well. You can turn it off by adding the following to your YAML metadata:

```
document-css: false
```

## Document types / themes

You can e.g. put `type: letter` in the YAML of your input document. In that case, PanWriter will look for `letter.yaml` instead of `default.yaml` in the user data directory.

## Markdown syntax

We use `markdown-it` for the preview pane, which is fully [CommonMark](https://commonmark.org/)-compliant. It supports [GFM](https://github.github.com/gfm/) tables (basically pandoc `pipe_tables`) and GFM Strikethrough (`strikeout`) out of the box. We also added a [bunch of plugins](https://github.com/mb21/markdown-it-pandoc), to make the preview behave as much as pandoc as possible (including attributes, [`fenced_divs`](http://pandoc.org/MANUAL.html#extension-fenced_divs), `definition_lists`, `footnotes`, `grid_tables`, `implicit_figures`, `subscript`, `superscript`, `yaml_metadata_block` and `tex_math_dollars`). We explicitly don't support `raw_html` or `raw_tex`, since everything should be doable with the `fenced_divs`, `bracketed_spans` and `raw_attribute` extensions.

However, there might still be minor differences between the preview and `File -> 'Print / PDF'` on one hand, and `File -> Export` on the other.

Things we should emulate in the preview, but for which there are [no markdown-it plugins yet](https://github.com/atom-community/markdown-preview-plus/wiki/markdown-it-vs.-pandoc):

- [`raw_attribute`](http://pandoc.org/MANUAL.html#extension-raw_attribute): we should probably just strip them from preview
- backslash at end of paragraph, e.g. `![](foo.png) \` An ugly workaround that already works is `![](foo.png) &nbsp;`

Pandoc markdown supports a few more things which will not render correctly in the preview, but which are not so commonly used. However, you can still use them in your markdown file, and export via pandoc will work.

## Launching from the command-line

You can set up your system to launch PanWriter with:

    panwriter myfile.md

On macOS, you should put the following in your `~/.bash_profile` or similar:

    function panwriter(){ open -a PanWriter "$@"; }

On Linux and Windows, you can make an alias to the correct location of the `panwriter` executable.


# About CSS for print

Unfortunately, still no browser fully implements the CSS specs for paged media (paged media are e.g. print or PDF). Therefore, PanWriter's preview is powered by [pagedjs](https://gitlab.pagedmedia.org/tools/pagedjs) – a collection of paged media polyfills by [pagedmedia.org](https://pagedmedia.org). Some background on using CSS for print:

- [Motivating article on A List Apart](https://alistapart.com/article/building-books-with-css3)
- [Print-CSS resources, tools](https://print-css.rocks)
- [W3C Paged Media Module](https://www.w3.org/TR/css-page-3/)
- [W3C Generated Content for Paged Media](https://www.w3.org/TR/css-gcpm-3/)

