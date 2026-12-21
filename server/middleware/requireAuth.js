import jwt from 'jsonwebtoken'
import { config } from '../config.js'
import { repo } from '../repositories/index.js'

export const COOKIE_NAME = 'calcalc_token'

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME]
    if (!token) return res.status(401).json({ error: 'Please sign in.' })
    const payload = jwt.verify(token, config.jwtSecret)
    const user = await repo.users.findById(payload.sub)
    if (!user) return res.status(401).json({ error: 'Please sign in.' })
    req.user = { id: user.id, email: user.email }
    next()
  } catch {
    res.status(401).json({ error: 'Please sign in.' })
  }
}
