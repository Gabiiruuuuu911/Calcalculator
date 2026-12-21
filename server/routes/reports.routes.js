import { Router } from 'express'
import { repo } from '../repositories/index.js'
import { gradesCsv } from '../services/csv.js'
import { wrap } from '../middleware/errorHandler.js'

const router = Router()

router.get('/grades.csv', wrap(async (req, res) => {
  const csv = gradesCsv(await repo.subjects.list(req.user.id))
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="calcalculator-grades.csv"',
    'Cache-Control': 'no-store',
  })
  res.send(csv)
}))

export default router
