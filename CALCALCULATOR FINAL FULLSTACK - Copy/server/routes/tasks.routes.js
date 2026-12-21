import { Router } from 'express'
import crypto from 'node:crypto'
import { repo } from '../repositories/index.js'
import { validateTask } from '../../js/validators.js'
import { validate } from '../middleware/validate.js'
import { wrap } from '../middleware/errorHandler.js'

const router = Router()
const notFound = (res) => res.status(404).json({ error: 'Task not found.' })

async function ownsSubject(userId, subjectId) {
  return !subjectId || Boolean(await repo.subjects.get(userId, subjectId))
}

router.get('/', wrap(async (req, res) => {
  res.json({ tasks: await repo.tasks.list(req.user.id) })
}))

router.post('/', validate(validateTask), wrap(async (req, res) => {
  if (!(await ownsSubject(req.user.id, req.valid.subjectId))) {
    return res.status(400).json({ error: 'Choose a subject for this task.' })
  }
  const task = await repo.tasks.save(req.user.id, { id: crypto.randomUUID(), ...req.valid })
  res.status(201).json({ task })
}))

router.put('/:id', validate(validateTask), wrap(async (req, res) => {
  const existing = (await repo.tasks.list(req.user.id)).find((t) => t.id === req.params.id)
  if (!existing) return notFound(res)
  if (!(await ownsSubject(req.user.id, req.valid.subjectId))) {
    return res.status(400).json({ error: 'Choose a subject for this task.' })
  }
  const task = await repo.tasks.save(req.user.id, { ...existing, ...req.valid, id: existing.id })
  res.json({ task })
}))

router.patch('/:id/toggle', wrap(async (req, res) => {
  const task = await repo.tasks.toggle(req.user.id, req.params.id)
  if (!task) return notFound(res)
  res.json({ task })
}))

router.delete('/:id', wrap(async (req, res) => {
  if (!(await repo.tasks.remove(req.user.id, req.params.id))) return notFound(res)
  res.json({ ok: true })
}))

export default router
