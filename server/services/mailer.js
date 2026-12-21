import nodemailer from 'nodemailer'
import { config } from '../config.js'

const useSmtp = Boolean(config.smtp.host)

const transport = useSmtp
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : nodemailer.createTransport({ jsonTransport: true })

export const mailerMode = useSmtp ? 'smtp' : 'console'

export async function sendMail({ to, subject, text }) {
  const info = await transport.sendMail({ from: config.smtp.from, to, subject, text })
  if (!useSmtp) {
    console.log(`[mailer:console] To: ${to}\n[mailer:console] Subject: ${subject}\n${text}\n`)
  } else {
    console.log(`[mailer:smtp] sent "${subject}" to ${to} (${info.messageId})`)
  }
  return info
}

export function sendPasswordReset(to, token) {
  const link = `${config.appUrl}/#reset=${token}`
  return sendMail({
    to,
    subject: 'Reset your CalCalculator password',
    text: `We received a request to reset your password.\n\nOpen this link within 30 minutes:\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
  })
}

export async function mailerStatus() {
  if (!useSmtp) return { mode: 'console', ok: true }
  try {
    await transport.verify()
    return { mode: 'smtp', ok: true }
  } catch {
    return { mode: 'smtp', ok: false }
  }
}
