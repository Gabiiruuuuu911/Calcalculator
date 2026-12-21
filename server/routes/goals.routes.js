import { Router } from 'express'
import crypto from 'node:crypto'
import { repo } from '../repositories/index.js'
import { validateGoal } from '../../js/validators.js'
import { validate } from '../middleware/validate.js'
import { wrap } from '../middleware/errorHandler.js'

const router = Router()
const notFound = (res) => res.status(404).json({ error: 'Goal not found.' })

async function checkSubject(req, res) {
  if (req.valid.type === 'subject' && !(await repo.subjects.get(req.user.id, req.valid.subjectId))) {
    res.status(400).json({ error: 'Choose a subject.' })
    return false
  }
  return true
}

router.get('/', wrap(async (req, res) => {
  res.json({ goals: await repo.goals.list(req.user.id) })
}))

router.post('/', validate(validateGoal), wrap(async (req, res) => {
  if (!(await checkSubject(req, res))) return
  const goal = await repo.goals.save(req.user.id, { id: crypto.randomUUID(), ...req.valid })
  res.status(201).json({ goal })
}))

router.put('/:id', validate(validateGoal), wrap(async (req, res) => {
  const existing = (await repo.goals.list(req.user.id)).find((g) => g.id === req.params.id)
  if (!existing) return notFound(res)
  if (!(await checkSubject(req, res))) return
  const goal = await repo.goals.save(req.user.id, { ...existing, ...req.valid, id: existing.id })
  res.json({ goal })
}))

router.delete('/:id', wrap(async (req, res) => {
  if (!(await repo.goals.remove(req.user.id, req.params.id))) return notFound(res)
  res.json({ ok: true })
}))

export default router
