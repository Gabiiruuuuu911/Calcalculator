import { Router } from 'express'
import { repo } from '../repositories/index.js'
import { buildSummary } from '../services/analytics.js'
import { wrap } from '../middleware/errorHandler.js'

const router = Router()

router.get('/summary', wrap(async (req, res) => {
  res.json(buildSummary(await repo.subjects.list(req.user.id)))
}))

export default router
