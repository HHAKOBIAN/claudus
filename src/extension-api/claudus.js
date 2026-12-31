// Claudus gives this file to every panel as /claudus.js. It is the only way a panel can reach the app.
(() => {
  let last = 0
  const waiting = new Map()
  const listeners = new Map()

  const call = (method, ...args) => new Promise((resolve, reject) => {
    const id = ++last
    waiting.set(id, { resolve, reject })
    parent.postMessage({ claudus: 1, id, method, args }, '*')
  })

  const paint = (theme) => {
    const root = document.documentElement
    for (const [name, value] of Object.entries(theme.vars)) root.style.setProperty(name, value)
    root.style.colorScheme = theme.type
  }
  // The first theme comes with the address, so the panel is never drawn in the wrong colors.
  try { paint(JSON.parse(new URLSearchParams(location.search).get('theme'))) } catch { /* Keep the default colors. */ }

  addEventListener('message', (e) => {
    const m = e.data
    if (e.source !== parent || !m || m.claudus !== 1) return
    if (m.event === 'theme') paint(m.data)
    if (m.event) return void listeners.get(m.event)?.forEach((fn) => fn(m.data))
    const w = waiting.get(m.id)
    waiting.delete(m.id)
    if (m.error !== undefined) w?.reject(new Error(m.error))
    else w?.resolve(m.result)
  })

  window.claudus = Object.freeze({
    agents: () => call('agents'),
    openAgent: (id, subagent) => call('openAgent', ...(subagent === undefined ? [id] : [id, subagent])),
    changes: () => call('changes'),
    files: () => call('files'),
    readFile: (path) => call('readFile', path),
    openFile: (path, options) => call('openFile', path, options),
    type: (text) => call('type', text),
    newAgent: (agent) => call('newAgent', agent),
    openLink: (url) => call('openLink', url),
    load: () => call('load'),
    save: (value) => call('save', value),
    toast: (text) => call('toast', text),
    /** Runs fn now and after every change. Events: 'agents', 'changes', 'saved' (by another page of this extension), 'theme'. */
    on(event, fn) {
      const first = !listeners.has(event)
      if (first) listeners.set(event, new Set())
      listeners.get(event).add(fn)
      if (event === 'theme') return Promise.resolve()
      return (first ? call('watch', event) : call(event).then(fn)).then(() => {})
    }
  })
})()
