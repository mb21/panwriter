import { createRef, useCallback, useEffect, useMemo, useReducer, useState } from 'react'

import { defaultSettings, AppState }     from '../../appState/AppState'
import { appStateReducer }  from '../../appState/appStateReducer'

import { Editor }       from '../Editor/Editor'
import { MetaEditor }   from '../MetaEditor/MetaEditor'
import { Preview }      from '../Preview/Preview'
import { Toolbar }      from '../Toolbar/Toolbar'
import { IpcApi } from '../../../electron/preload'
import { renderPreview } from '../../renderPreview/renderPreview'
import { StatisticsBar } from '../StatisticsBar/StatisticsBar'
import { loadStatisticsVisibility, saveStatisticsVisibility } from '../StatisticsBar/visibility'
import { TextRange } from '../../statistics/textStatistics'

// eslint-disable-next-line import/no-webpack-loader-syntax
import websiteText from '!!raw-loader!../../website.md'

import './App.css'

declare global {
  interface Window {
    ipcApi?: IpcApi; // optional in order to keep ability to run React app without Electron
  }
}

export const App = () => {
  const [state, dispatch] = useReducer(appStateReducer, initialState)
  const [statisticsOpen, setStatisticsOpen] = useState(loadStatisticsVisibility)
  // CodeMirror offsets use LF even when a newly opened file retains CRLF.
  const statisticsMarkdown = useMemo(() => state.doc.md.replace(/\r\n?/g, '\n'), [state.doc.md])
  const [selection, setSelection] = useState<{ markdown: string; ranges: TextRange[] }>()
  const onSelectionChange = useCallback((markdown: string, ranges: TextRange[]) => {
    setSelection(previous => {
      if (!ranges.length) return undefined
      if (previous?.markdown === markdown && JSON.stringify(previous.ranges) === JSON.stringify(ranges)) return previous
      return { markdown, ranges }
    })
  }, [])
  window.ipcApi?.setStateAndDispatch(state, dispatch)

  useEffect(() => window.ipcApi?.on.toggleStatistics(() => setStatisticsOpen(open => !open)), [])

  useEffect(() => saveStatisticsVisibility(statisticsOpen), [statisticsOpen])

  useEffect(() => {
    if (state.split !== 'onlyEditor') {
      renderPreview(state)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.doc, state.split, state.paginated])

  useEffect(() => {
    if (!window.ipcApi) {
      // website-mode
      dispatch({ type: 'setSplitAndRender', split: 'split' })
    }
  }, [])

  return (
    <div className={`app ${state.split.toLowerCase()}${statisticsOpen ? ' withstatistics' : ''}`}>
      <Toolbar state={state} dispatch={dispatch} />
      <div className='editor'>
        { state.metaEditorOpen
          ? <MetaEditor state={state} dispatch={dispatch} />
          : null }
        <Editor state={state} dispatch={dispatch} onSelectionChange={statisticsOpen ? onSelectionChange : undefined} />
      </div>
      <Preview
        ref={state.previewDivRef}
        paginated={state.paginated}
        />
      { statisticsOpen ? <StatisticsBar markdown={statisticsMarkdown}
        ranges={state.split !== 'onlyPreview' && !state.metaEditorOpen && selection?.markdown === statisticsMarkdown ? selection.ranges : []} /> : null }
    </div>
  );
}

const initialState: AppState = {
  doc: {
    md: window.ipcApi ? '' : websiteText
  , yaml: ''
  , bodyMd: ''
  , meta: {}
  , html: ''
  , fileName: 'Untitled'
  , filePath: undefined
  , fileDirty: false
  }
, metaEditorOpen: false
, settings: defaultSettings
, split: 'onlyEditor'
, paginated: false
, previewDivRef: createRef()
}
