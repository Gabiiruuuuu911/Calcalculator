import { Router } from 'express'
import { repo } from '../repositories/index.js'
import { mailerStatus } from '../services/mailer.js'
import { wrap } from '../middleware/errorHandler.js'

const router = Router()

router.get('/', wrap(async (_req, res) => {
  let dbOk = false
  try { dbOk = Boolean(await repo.ping()) } catch { dbOk = false }
  const mailer = await mailerStatus()
  res.json({
    status: dbOk && mailer.ok ? 'ok' : 'degraded',
    uptime: Math.round(process.uptime()),
    db: { driver: repo.driver, ok: dbOk },
    mailer,
  })
}))

export default router
