import { Router } from 'express'
import crypto from 'node:crypto'
import { repo } from '../repositories/index.js'
import { validateSubjectData, validateTask, validateGoal } from '../../js/validators.js'
import { wrap } from '../middleware/errorHandler.js'
import { requireAuth } from '../middleware/requireAuth.js'

// /api/bootstrap and /api/import
const router = Router()

router.get('/bootstrap', requireAuth, wrap(async (req, res) => {
  const [subjects, tasks, goals] = await Promise.all([
    repo.subjects.list(req.user.id),
    repo.tasks.list(req.user.id),
    repo.goals.list(req.user.id),
  ])
  res.json({ subjects, tasks, goals })
}))

const MAX_ITEMS = 500

router.post('/import', requireAuth, wrap(async (req, res) => {
  const body = req.body || {}
  const userId = req.user.id
  const arr = (v) => (Array.isArray(v) ? v.slice(0, MAX_ITEMS) : [])
  const skipped = { subjects: 0, tasks: 0, goals: 0 }
  const idMap = new Map()
  const imported = { subjects: 0, tasks: 0, goals: 0 }

  for (const s of arr(body.subjects)) {
    const v = validateSubjectData(s)
    if (v.error) { skipped.subjects++; continue }
    const id = crypto.randomUUID()
    await repo.subjects.save(userId, { id, ...v.data })
    idMap.set(s.id, id)
    imported.subjects++
  }
  for (const t of arr(body.tasks)) {
    const v = validateTask(t)
    if (v.error) { skipped.tasks++; continue }
    const subjectId = idMap.get(t.subjectId) || ''
    await repo.tasks.save(userId, {
      id: crypto.randomUUID(),
      ...v.data,
      subjectId,
      completed: Boolean(t.completed),
      completedAt: t.completed ? Number(t.completedAt) || Date.now() : null,
      createdAt: Number(t.createdAt) || Date.now(),
    })
    imported.tasks++
  }
  const hasGwa = (await repo.goals.list(userId)).some((g) => g.type === 'gwa')
  let gwaTaken = hasGwa
  for (const g of arr(body.goals)) {
    const v = validateGoal(g)
    if (v.error) { skipped.goals++; continue }
    if (v.data.type === 'gwa') {
      if (gwaTaken) { skipped.goals++; continue }
      gwaTaken = true
    } else {
      const mapped = idMap.get(g.subjectId)
      if (!mapped) { skipped.goals++; continue }
      v.data.subjectId = mapped
    }
    try {
      await repo.goals.save(userId, { id: crypto.randomUUID(), ...v.data, createdAt: Number(g.createdAt) || Date.now() })
      imported.goals++
    } catch {
      skipped.goals++
    }
  }
  res.json({ imported, skipped })
}))

export default router
