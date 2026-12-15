/**
 * Gets the X_REFRESH_TOKEN setting used for posting articles to X.
 *
 * Run it on your own computer:  node scripts/x-sign-in.js
 *
 * The X app needs OAuth 2.0 turned on, with the callback URL below.
 * Nothing is written to disk. The token goes to the clipboard so it can be
 * pasted into the Azure settings.
 */
const http = require('http')
const crypto = require('crypto')
const readline = require('readline')
const { Writable } = require('stream')
const { spawn, spawnSync } = require('child_process')

const PORT = 8765
const REDIRECT = `http://127.0.0.1:${PORT}/callback`
const SCOPES = 'tweet.read tweet.write users.read offline.access'
const WAIT_MS = 5 * 60 * 1000

const random = () => crypto.randomBytes(32).toString('base64url')

/** Opens the address in the default browser on macOS, Windows or Linux. */
function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : ['xdg-open', [url]]
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true })
  child.on('error', () => {})
  child.unref()
}

/** Puts the text on the clipboard. Returns false if no clipboard tool worked. */
function copyToClipboard(text) {
  const tools =
    process.platform === 'darwin' ? [['pbcopy', []]]
    : process.platform === 'win32' ? [['clip', []]]
    : [['wl-copy', []], ['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]]
  return tools.some(([cmd, args]) => spawnSync(cmd, args, { input: text, stdio: ['pipe', 'ignore', 'ignore'] }).status === 0)
}

/** Reads the answers without showing them on screen. */
async function askHidden(questions) {
  const silent = new Writable({ write: (chunk, enc, done) => done() })
  const rl = readline.createInterface({ input: process.stdin, output: silent, terminal: !!process.stdin.isTTY })
  rl.on('SIGINT', () => process.exit(1))
  const lines = rl[Symbol.asyncIterator]()
  const answers = []
  for (const question of questions) {
    process.stdout.write(question)
    const { value } = await lines.next()
    process.stdout.write('\n')
    answers.push(String(value || '').trim())
  }
  rl.close()
  return answers
}

/** Waits for X to send the browser back with a sign-in code. */
function waitForCode(state, onReady) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, REDIRECT)
      // Ignore anything that is not the answer to this sign-in.
      if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) {
        res.writeHead(404).end()
        return
      }
      const code = url.searchParams.get('code')
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' })
      res.end(code ? 'Done. Go back to the terminal.' : 'Sign-in was not approved. Go back to the terminal.')
      clearTimeout(timer)
      server.close()
      if (code) resolve(code)
      else reject(new Error(`X did not approve the sign-in (${url.searchParams.get('error') || 'no code'}).`))
    })
    const timer = setTimeout(() => {
      server.close()
      reject(new Error('Gave up after 5 minutes. Run the script again.'))
    }, WAIT_MS)
    server.on('error', err => {
      clearTimeout(timer)
      reject(new Error(`Could not listen on port ${PORT}: ${err.message}`))
    })
    server.listen(PORT, '127.0.0.1', onReady)
  })
}

async function main() {
  const [id, secret] = await askHidden(['Paste the Client ID (hidden): ', 'Paste the Client Secret (hidden): '])
  if (!id || !secret) throw new Error('Both the Client ID and the Client Secret are needed.')

  const state = random()
  const verifier = random()
  const authorize = `https://x.com/i/oauth2/authorize?${new URLSearchParams({
    response_type: 'code',
    client_id: id,
    redirect_uri: REDIRECT,
    scope: SCOPES,
    state,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString().replace(/\+/g, '%20')}`

  const code = await waitForCode(state, () => {
    console.log('\nOpening X in your browser. Sign in as the ODIPA account, not a personal one.')
    console.log(`If nothing opens, visit this address:\n${authorize}\n`)
    openBrowser(authorize)
  })

  const res = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
    },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: verifier }).toString(),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`X refused the sign-in (${res.status}): ${data.error_description || data.error || 'no reason given'}`)
  if (!data.refresh_token) throw new Error('X sent no refresh token. Check that the app allows offline.access.')

  if (copyToClipboard(data.refresh_token)) {
    console.log('The refresh token is on your clipboard. Paste it into Azure as X_REFRESH_TOKEN, then copy something else.')
  } else {
    console.log(`Paste this into Azure as X_REFRESH_TOKEN, then clear the screen:\n${data.refresh_token}`)
  }
}

main().catch(err => {
  console.error(err.message)
  process.exit(1)
})
