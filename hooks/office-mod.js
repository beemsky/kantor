// Kantor mod: lets the office page send a prompt into this running Claude Code
// session. Every two seconds it asks the local bridge whether a prompt is waiting for this
// session, and submits it as if you had typed it. It talks only to 127.0.0.1.

let token = null
let busy = false
let sessionId = null

// Variable names are written out in full: Claude Code lists what a mod reads from them.
async function loadToken($) {
  const custom = (await $.env.get('KANTOR_HOME')) || (await $.env.get('AGENT_OFFICE_HOME'))
  const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))
  // ~/.agent-office is where installs from before the rename keep it until the folder is moved.
  const dirs = custom ? [custom] : home ? [home + '/.kantor', home + '/.agent-office'] : []
  for (const dir of dirs) {
    try {
      const text = String(await $.fs.read(dir + '/token')).trim()
      if (text.length >= 32) return text
    } catch {
      // try the next folder
    }
  }
  return null
}

async function poll($) {
  if (busy || !sessionId) return
  busy = true
  try {
    if (!token) token = await loadToken($)
    if (!token) return
    const port = (await $.env.get('KANTOR_PORT')) || (await $.env.get('AGENT_OFFICE_PORT')) || '7777'
    const res = await $.http.fetch('http://127.0.0.1:' + port + '/api/inbox?session=' + encodeURIComponent(sessionId), {
      headers: { 'x-kantor-token': token },
    })
    if (res.status === 401) { token = null; return }
    if (!res.ok) return
    const prompts = JSON.parse(res.text || '{}').prompts || []
    for (const p of prompts) {
      $.ui.toast('Kantor: prompt dari kantor')
      await $.prompt.submit({ text: String(p.text), asUser: true })
    }
  } catch {
    // bridge not running: try again next tick
  } finally {
    busy = false
  }
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    if (e.isInteractive) {
      sessionId = await $.session.id()
      $.clock.every(2000, () => poll($))
    }
    return next(e)
  })
}
