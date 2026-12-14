/**
 * The lazy Client chunk for the local Excalidraw editor.
 *
 * React and React DOM resolve from the DSH page's shared module table. The
 * build replaces every Excalidraw font URL with inline bytes, so the editor
 * never attempts to leave the local page for a font or locale.
 */

import React, { useEffect, useRef } from 'react'
import { Excalidraw, exportToBlob, serializeAsJSON } from '@excalidraw/excalidraw'
import cssText from '@excalidraw/excalidraw/index.css'

const MAX_EXPORT_EDGE = 4096
const FALLBACK_EXPORT_EDGE = 2048
const MAX_PNG_BYTES = 8 * 1024 * 1024

function exportFailed(code) {
  const error = new Error(code)
  error.code = code
  return error
}

function liveElements(api) {
  return api.getSceneElements().filter((element) => !element.isDeleted)
}

async function exportPng(api) {
  const elements = liveElements(api)
  if (elements.length === 0) throw exportFailed('empty')
  const appState = {
    ...api.getAppState(),
    exportBackground: true,
    exportWithDarkMode: false,
    viewBackgroundColor: '#ffffff',
  }
  const files = api.getFiles()
  const options = {
    elements,
    appState,
    files,
    mimeType: 'image/png',
    exportPadding: 16,
  }
  let blob = await exportToBlob({ ...options, maxWidthOrHeight: MAX_EXPORT_EDGE })
  if (blob.size > MAX_PNG_BYTES) {
    blob = await exportToBlob({ ...options, maxWidthOrHeight: FALLBACK_EXPORT_EDGE })
  }
  if (blob.size > MAX_PNG_BYTES) throw exportFailed('export')
  return blob
}

/**
 * The Excalidraw surface plus a small imperative bridge used by the parent
 * panel for autosave and PNG export.
 */
export function ExcalidrawEditor({ initialData, apiRef, onSceneChange, langCode }) {
  const excalidraw = useRef(null)
  const latestScene = useRef(null)

  function sceneFrom(api) {
    return {
      elements: api.getSceneElements(),
      appState: api.getAppState(),
      files: api.getFiles(),
    }
  }

  function sceneJson() {
    const scene = latestScene.current
    if (scene !== null) {
      return serializeAsJSON(scene.elements, scene.appState, scene.files, 'local')
    }
    const api = excalidraw.current
    if (api === null) return null
    return serializeAsJSON(
      api.getSceneElements(),
      api.getAppState(),
      api.getFiles(),
      'local',
    )
  }

  useEffect(() => {
    if (apiRef === undefined || apiRef === null) return
    const handle = {
      isBlank() {
        const scene = latestScene.current
        if (scene !== null) {
          return !scene.elements.some((element) => !element.isDeleted)
        }
        const api = excalidraw.current
        return api === null || liveElements(api).length === 0
      },
      getSceneJson() {
        return sceneJson()
      },
      async getPngBlob() {
        const api = excalidraw.current
        if (api === null) throw exportFailed('export')
        return exportPng(api)
      },
    }
    // Intentionally not cleared on unmount: the parent's own unmount flush may
    // still ask for the last scene while its children are being torn down.
    apiRef.current = handle
  }, [apiRef])

  function handleChange(elements, appState, files) {
    // Keep immutable references to the last real scene. React can unmount the
    // Excalidraw child before the parent's cleanup asks for the final JSON, and
    // an unmounted editor must not be mistaken for an empty canvas.
    latestScene.current = { elements, appState, files }
    if (onSceneChange === undefined) return
    onSceneChange({ blank: !elements.some((element) => !element.isDeleted) })
  }

  function attachApi(api) {
    excalidraw.current = api
    if (api !== null && latestScene.current === null) {
      latestScene.current = sceneFrom(api)
    }
  }

  return (
    <div className="dshdw-excalidrawHost" data-dsh-drawing-excalidraw="">
      <Excalidraw
        initialData={initialData}
        excalidrawAPI={attachApi}
        onChange={handleChange}
        theme="light"
        langCode={langCode}
        handleKeyboardGlobally={false}
        autoFocus={false}
      />
    </div>
  )
}

export { cssText }
