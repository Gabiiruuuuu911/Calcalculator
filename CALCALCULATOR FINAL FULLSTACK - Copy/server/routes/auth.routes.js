import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import crypto from 'node:crypto'
import { config } from '../config.js'
import { repo } from '../repositories/index.js'
import { validateCredentials } from '../../js/validators.js'
import { COOKIE_NAME, requireAuth } from '../middleware/requireAuth.js'
import { wrap } from '../middleware/errorHandler.js'
import { sendPasswordReset } from '../services/mailer.js'

const router = Router()
const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex')
// Compared against when the email is unknown so login timing does not reveal accounts.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10)

function setSession(res, user) {
  const token = jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '7d' })
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: WEEK_MS,
    path: '/',
  })
}

const publicUser = (u) => ({ id: u.id, email: u.email })

router.post('/signup', wrap(async (req, res) => {
  const v = validateCredentials(req.body || {})
  if (v.error) return res.status(400).json({ error: v.error })
  if (await repo.users.findByEmail(v.email)) {
    return res.status(409).json({ error: 'An account with this email already exists.' })
  }
  const user = await repo.users.create({ email: v.email, passwordHash: await bcrypt.hash(v.password, 10) })
  setSession(res, user)
  res.status(201).json({ user: publicUser(user) })
}))

router.post('/login', wrap(async (req, res) => {
  const v = validateCredentials(req.body || {})
  if (v.error) return res.status(400).json({ error: v.error })
  const user = await repo.users.findByEmail(v.email)
  const ok = await bcrypt.compare(v.password, user?.passwordHash || DUMMY_HASH)
  if (!user || !ok) return res.status(401).json({ error: 'The email or password is incorrect.' })
  setSession(res, user)
  res.json({ user: publicUser(user) })
}))

router.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE_NAME, { path: '/' })
  res.json({ ok: true })
})

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }))

const GENERIC = 'If an account exists for that email, a reset link has been sent.'

router.post('/forgot-password', wrap(async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' })
  }
  const user = await repo.users.findByEmail(email)
  if (user) {
    const token = crypto.randomBytes(32).toString('hex')
    await repo.resets.createResetToken(user.id, sha256(token), Date.now() + 30 * 60 * 1000)
    // Mail failures must not reveal whether the account exists.
    sendPasswordReset(user.email, token).catch((err) => console.error('[mailer] failed:', err.message))
  }
  res.json({ message: GENERIC })
}))

router.post('/reset-password', wrap(async (req, res) => {
  const { token, password } = req.body || {}
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
    return res.status(400).json({ error: 'This reset link is invalid or has expired.' })
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' })
  }
  const userId = await repo.resets.consumeResetToken(sha256(token))
  if (!userId) return res.status(400).json({ error: 'This reset link is invalid or has expired.' })
  await repo.users.updatePassword(userId, await bcrypt.hash(password, 10))
  res.json({ message: 'Your password has been updated. You can sign in now.' })
}))

export default router
