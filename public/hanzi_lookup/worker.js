let readyPromise = null

function ensureLoaded() {
  if (!readyPromise) {
    readyPromise = (async () => {
      if (typeof self.wasm_bindgen !== 'function') {
        importScripts('/hanzi_lookup/hanzi_lookup.js')
      }
      await self.wasm_bindgen('/hanzi_lookup/hanzi_lookup_bg.wasm')
    })().catch((err) => {
      readyPromise = null
      throw err
    })
  }
  return readyPromise
}

self.onmessage = async (event) => {
  const { id, type, strokes, limit = 8 } = event.data || {}
  try {
    await ensureLoaded()
    if (type === 'init' || type === 'ping') {
      self.postMessage({ id, ok: true })
      return
    }
    if (type === 'lookup') {
      if (!Array.isArray(strokes) || strokes.length === 0) {
        self.postMessage({ id, ok: true, matches: [] })
        return
      }
      const json = self.wasm_bindgen.lookup(strokes, limit)
      self.postMessage({ id, ok: true, matches: JSON.parse(json) })
    }
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err && err.message ? err.message : String(err),
    })
  }
}
