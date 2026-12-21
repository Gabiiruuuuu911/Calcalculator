import { Router } from 'express'
import crypto from 'node:crypto'
import { repo } from '../repositories/index.js'
import { validateSubjectData } from '../../js/validators.js'
import { validate } from '../middleware/validate.js'
import { wrap } from '../middleware/errorHandler.js'

const router = Router()
const notFound = (res) => res.status(404).json({ error: 'Subject not found.' })

router.get('/', wrap(async (req, res) => {
  res.json({ subjects: await repo.subjects.list(req.user.id) })
}))

router.post('/', validate(validateSubjectData), wrap(async (req, res) => {
  const subject = await repo.subjects.save(req.user.id, { id: crypto.randomUUID(), ...req.valid })
  res.status(201).json({ subject })
}))

router.put('/:id', validate(validateSubjectData), wrap(async (req, res) => {
  if (!(await repo.subjects.get(req.user.id, req.params.id))) return notFound(res)
  const subject = await repo.subjects.save(req.user.id, { id: req.params.id, ...req.valid })
  res.json({ subject })
}))

router.delete('/:id', wrap(async (req, res) => {
  if (!(await repo.subjects.remove(req.user.id, req.params.id))) return notFound(res)
  res.json({ ok: true })
}))

export default router
