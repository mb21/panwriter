import { countColumn, Editor as CMEditor } from 'codemirror'
import 'codemirror/addon/dialog/dialog'
import 'codemirror/addon/search/search'
import 'codemirror/addon/search/searchcursor'
import 'codemirror/addon/search/jump-to-line'
import 'codemirror/addon/mode/overlay'
import 'codemirror/mode/markdown/markdown'
import 'codemirror/mode/yaml/yaml'
import 'codemirror/mode/yaml-frontmatter/yaml-frontmatter'
import 'codemirror/addon/edit/continuelist'
import { Controlled as CodeMirror } from 'react-codemirror2'
import { useCallback, useEffect, useRef } from 'react'

import { AppState } from '../../appState/AppState'
import { Action }   from '../../appState/Action'
import { registerScrollEditor, scrollPreview } from '../../renderPreview/scrolling'
import { TextRange } from '../../statistics/textStatistics'

import './Editor.css'

interface Props {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  onSelectionChange?: (markdown: string, ranges: TextRange[]) => void;
}

export const Editor = (props: Props) => {
  const { state, dispatch, onSelectionChange } = props
  const editorRef = useRef<CMEditor>()
  const publishSelection = useCallback((editor: CMEditor) => {
    if (!onSelectionChange) return
    const ranges = editor.listSelections().map(({ anchor, head }) => ({
      from: editor.indexFromPos(anchor), to: editor.indexFromPos(head)
    })).filter(range => range.from !== range.to)
    onSelectionChange(ranges.length ? editor.getValue() : '', ranges)
  }, [onSelectionChange])
  useEffect(() => {
    if (editorRef.current) publishSelection(editorRef.current)
  }, [state.doc.md, publishSelection])
  useEffect(() => {
    editorRef.current?.refresh()
  }, [state.split, state.metaEditorOpen, onSelectionChange])
  return (
    <CodeMirror
      onBeforeChange={ (_ed, _diff, md) =>
        dispatch({ type: 'setMdAndRender', md })
      }
      onScroll={scrollPreview}
      onCursorActivity={publishSelection}
      editorDidMount={editor => {
        editorRef.current = editor
        onEditorDidMount(editor)
      }}
      value={state.doc.md}
      autoCursor={true}
      options={codeMirrorOptions}
      />
  )
}

const codeMirrorOptions = {
  mode: {
    name: 'yaml-frontmatter'
  , base: 'markdown'
  }
, theme: 'paper'
, indentUnit: 4 // because of how numbered lists behave in CommonMark
, tabSize: 4
, lineNumbers: false
, lineWrapping: true
, autofocus: true
, extraKeys: {
    Enter: 'newlineAndIndentContinueMarkdownList'
  , Tab: 'indentMore'
  , 'Shift-Tab': 'indentLess'
  }
}

const onEditorDidMount = (editor: CMEditor) => {
  editor.focus();

  // adapted from https://codemirror.net/demo/indentwrap.html
  const charWidth = editor.defaultCharWidth()
  const basePadding = 4
  // matches markdown list `-`, `+`, `*`, `1.`, `1)` and blockquote `>` markers:
  // eslint-disable-next-line no-useless-escape
  const listRe = /^(([-|\+|\*|\>]|\d+[\.|\)])\s+)(.*)/

  editor.on('renderLine', (cm, line, elt) => {
    const txt = line.text
    const matches = txt.trim().match(listRe)
    if (matches && matches[1]) {
      const extraIndent = matches[1].length
      const columnCount = countColumn(txt, null, cm.getOption('tabSize') || 4)
      const off = (columnCount + extraIndent) * charWidth
      elt.style.textIndent = '-' + off + 'px';
      elt.style.paddingLeft = (basePadding + off) + 'px';
    }
  });
  editor.refresh();

  registerScrollEditor(editor);

  window.ipcApi?.on.find(         () => editor.execCommand('findPersistent'))
  window.ipcApi?.on.findNext(     () => editor.execCommand('findPersistentNext'))
  window.ipcApi?.on.findPrevious( () => editor.execCommand('findPersistentPrev'))


  const replaceSelection = (fn: (s: string) => string) =>
    editor.replaceSelection( fn( editor.getSelection() ) )

  window.ipcApi?.on.addBold(          () => replaceSelection(s => ['**', s, '**'].join('')) )
  window.ipcApi?.on.addItalic(        () => replaceSelection(s => ['_',  s, '_' ].join('')) )
  window.ipcApi?.on.addStrikethrough( () => replaceSelection(s => ['~~', s, '~~'].join('')) )
}
