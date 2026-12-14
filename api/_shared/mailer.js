/**
 * ODIPA Shared Mailer — Communication Services
 * All email is sent via ACS — fully Azure-native, no third party ever
 * stores or processes form submissions.
 **/

const { EmailClient } = require('@azure/communication-email')

function getClient() {
  const connectionString = process.env.COMMUNICATION_SERVICES_CONNECTION_STRING
  if (!connectionString) {
    throw new Error(
      'COMMUNICATION_SERVICES_CONNECTION_STRING is not set. '
    )
  }
  return new EmailClient(connectionString)
}

// For list sends. The SDK must not wait and retry by itself: a long wait is cut off by
// the 45 second API limit, and a retried request can deliver the same email twice.
const BULK_OPTIONS = { retryOptions: { maxRetries: 0 } }
const ACCEPT_WAIT_MS = 10000
const CONFIRM_WAIT_MS = 5000

/**
 * Send one message of a list send. Returns once Azure has accepted it. A thrown error
 * has maybeSent set when the message may have gone out anyway, and the caller must
 * then not send it again on its own.
 *
 * The SDK's beginSend also asks for the send status, so an error from it does not mean
 * the email was refused. The responses themselves are watched instead: once the send
 * request is accepted, only an explicit Failed or Canceled status counts as not sent.
 */
async function sendOnce(client, message) {
  let accepted = false, failed = ''
  const onResponse = response => {
    if (response.request.method === 'POST') { if (response.status === 202) accepted = true; return }
    try {
      const status = JSON.parse(response.bodyAsText).status
      if (/^(failed|canceled)$/i.test(status)) failed = status
    } catch (e) { /* no readable status */ }
  }
  const notSent = () => Object.assign(new Error(`Email was not sent. status ${failed}`), { code: 'EMAIL_NOT_SENT' })
  try {
    const poller = await client.beginSend(message, { onResponse, abortSignal: AbortSignal.timeout(ACCEPT_WAIT_MS) })
    const result = await poller.pollUntilDone({ abortSignal: AbortSignal.timeout(CONFIRM_WAIT_MS) })
    if (failed) throw notSent()
    return result && result.id
  } catch (e) {
    if (failed) throw notSent()
    // Accepted, so it is on its way even though the status could not be read.
    if (accepted) return null
    // A 4xx answer is a clear refusal. A time out, dropped connection or server error is not.
    if (!(e && e.statusCode >= 400 && e.statusCode < 500)) e.maybeSent = true
    throw e
  }
}

function getSender() {
  const sender = process.env.ACS_SENDER_EMAIL
  if (!sender) {
    throw new Error(
      'ACS_SENDER_EMAIL is not set. '
    )
  }
  return sender
}

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function clean(val, max = 2000) {
  if (val == null) return ''
  return String(val).replace(/<[^>]*>/g, '').trim().slice(0, max)
}

/**
 * Send a message and confirm Azure accepted it. pollUntilDone() does NOT throw when
 * the send ends as Failed or Canceled, it returns a result with that status, so
 * every send must check the result or a failed email looks like a successful one.
 * Succeeded means Azure accepted the message for delivery. It does not guarantee the
 * inbox, a receiving server can still filter it to spam.
 * Returns the Azure message id. Throws with code EMAIL_NOT_SENT otherwise.
 */
async function sendAndVerify(client, message) {
  const poller = await client.beginSend(message)
  const result = await poller.pollUntilDone()
  if (!result || result.status !== 'Succeeded') {
    const status = result && result.status
    const acsCode = (result && result.error && result.error.code) || 'unknown'
    const detail = (result && result.error && result.error.message) || `status ${status}`
    const err = new Error(`Email was not sent. ${acsCode}. ${detail}`)
    err.code = 'EMAIL_NOT_SENT'
    err.acsCode = acsCode
    err.messageId = result && result.id
    throw err
  }
  return result.id
}

async function sendFormEmail({ to, subject, replyTo, fields }) {
  const client = getClient()
  const sender = getSender()

  const text = [
    subject,
    '─'.repeat(60),
    ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`),
    '─'.repeat(60),
    `Submitted: ${new Date().toUTCString()}`,
    'Delivered by ODIPA\'s Communication Services. No third party processed this submission.',
  ].join('\n')

  const rows = Object.entries(fields)
    .map(([k, v]) => `
      <tr>
        <td style="padding:8px 12px;font-family:monospace;font-size:11px;font-weight:600;
                   text-transform:uppercase;letter-spacing:1px;color:#0B1F3A;width:28%;
                   vertical-align:top;border-bottom:1px solid #f0f0f0;">${esc(k)}</td>
        <td style="padding:8px 12px;font-size:13px;color:#333;vertical-align:top;
                   border-bottom:1px solid #f0f0f0;white-space:pre-wrap;line-height:1.6;">${esc(String(v))}</td>
      </tr>`)
    .join('')

  const html = `<!DOCTYPE html><html lang="en">
<head><meta charset="UTF-8"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f4f1;font-family:-apple-system,BlinkMacSystemFont,sans-serif;">
<div style="max-width:660px;margin:32px auto;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.08);">
  <div style="background:#0B1F3A;padding:20px 28px;">
    <div style="color:#C8920A;font-family:monospace;font-size:10px;letter-spacing:3px;text-transform:uppercase;margin-bottom:6px;">ODIPA · Communication Services</div>
    <div style="color:#fff;font-size:18px;font-weight:700;">${esc(subject)}</div>
  </div>
  <div style="padding:20px 28px 4px;">
    <p style="margin:0;font-family:monospace;font-size:11px;color:#999;">
      ${new Date().toUTCString()} &nbsp;·&nbsp; reply-to: ${esc(replyTo || 'not provided')}
    </p>
  </div>
  <table style="width:100%;border-collapse:collapse;margin:12px 0 20px;">${rows}</table>
  <div style="padding:14px 28px;background:#f5f4f1;border-top:1px solid #eee;">
    <p style="margin:0;font-size:11px;color:#aaa;font-family:monospace;">
      Delivered by ODIPA&apos;s Communication Services. No third party processed or stored this submission.
    </p>
  </div>
</div></body></html>`

  const message = {
    senderAddress: sender,
    content: { subject, plainText: text, html },
    recipients: { to: [{ address: to }] },
    ...(replyTo && { replyTo: [{ address: replyTo }] }),
  }

  return sendAndVerify(client, message)
}

function respond(context, status, body) {
  context.res = {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN || 'https://odipa.org',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
    body: JSON.stringify(body),
  }
}

async function sendHtmlEmail({ to, subject, html, plainText, replyTo, bcc, bulk }) {
  const client = bulk ? new EmailClient(process.env.COMMUNICATION_SERVICES_CONNECTION_STRING, BULK_OPTIONS) : getClient()
  const sender = getSender()
  const content = { subject, html }
  if (plainText) content.plainText = plainText
  const message = {
    senderAddress: sender,
    content,
    recipients: { to: [{ address: to }] },
  }
  // Optional hidden copy, so the team keeps a record it can open. Skipped when
  // it would copy the recipient to themselves.
  if (bcc && String(bcc).toLowerCase() !== String(to).toLowerCase())
    message.recipients.bcc = [{ address: bcc }]
  if (replyTo) message.replyTo = [{ address: replyTo }]
  return bulk ? sendOnce(client, message) : sendAndVerify(client, message)
}

module.exports = { sendFormEmail, sendHtmlEmail, respond, clean, sendOnce, BULK_OPTIONS }
