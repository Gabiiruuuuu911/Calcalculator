import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DB_FILE = process.env.JSON_DB_FILE || path.join(__dirname, '..', 'data', 'db.json')

const empty = () => ({ users: [], subjects: [], tasks: [], goals: [], resets: [] })
const clone = (v) => JSON.parse(JSON.stringify(v))
const strip = ({ userId: _u, ...rest }) => rest

export async function createJsonRepository() {
  await fs.mkdir(path.dirname(DB_FILE), { recursive: true })
  let db
  try {
    db = { ...empty(), ...JSON.parse(await fs.readFile(DB_FILE, 'utf8')) }
  } catch {
    db = empty()
  }

  // Serialise writes and write atomically (temp file + rename).
  let queue = Promise.resolve()
  const persist = () => {
    queue = queue.then(async () => {
      const tmp = `${DB_FILE}.${process.pid}.tmp`
      await fs.writeFile(tmp, JSON.stringify(db, null, 2))
      await fs.rename(tmp, DB_FILE)
    })
    return queue
  }

  const userOut = (u) => (u ? { id: u.id, email: u.email, passwordHash: u.passwordHash } : null)
  const subjectOut = (s) => ({
    id: s.id,
    name: s.name,
    professor: s.professor,
    assessments: clone(s.assessments),
  })

  return {
    driver: 'json',

    async ping() {
      return true
    },

    users: {
      async findByEmail(email) {
        return userOut(db.users.find((u) => u.email === email))
      },
      async findById(id) {
        return userOut(db.users.find((u) => u.id === id))
      },
      async create({ email, passwordHash }) {
        if (db.users.some((u) => u.email === email)) {
          throw Object.assign(new Error('An account with this email already exists.'), { status: 409 })
        }
        const user = { id: crypto.randomUUID(), email, passwordHash, createdAt: Date.now() }
        db.users.push(user)
        await persist()
        return userOut(user)
      },
      async updatePassword(id, passwordHash) {
        const u = db.users.find((x) => x.id === id)
        if (!u) return false
        u.passwordHash = passwordHash
        await persist()
        return true
      },
    },

    resets: {
      async createResetToken(userId, tokenHash, expiresAt) {
        db.resets = db.resets.filter((r) => r.expiresAt > Date.now() && !r.usedAt)
        db.resets.push({ id: crypto.randomUUID(), userId, tokenHash, expiresAt, usedAt: null })
        await persist()
      },
      /** Returns the userId once, or null if unknown, expired or already used. */
      async consumeResetToken(tokenHash) {
        const r = db.resets.find((x) => x.tokenHash === tokenHash)
        if (!r || r.usedAt || r.expiresAt < Date.now()) return null
        r.usedAt = Date.now()
        await persist()
        return r.userId
      },
    },

    subjects: {
      async list(userId) {
        return db.subjects.filter((s) => s.userId === userId).map(subjectOut)
      },
      async get(userId, id) {
        const s = db.subjects.find((x) => x.userId === userId && x.id === id)
        return s ? subjectOut(s) : null
      },
      /** Creates when the id is unknown, otherwise updates. Returns null for another user's id. */
      async save(userId, subject) {
        let row = db.subjects.find((x) => x.id === subject.id)
        if (row && row.userId !== userId) return null
        const assessments = (subject.assessments || []).map((a) => ({
          id: a.id && !String(a.id).startsWith('draft-') ? a.id : crypto.randomUUID(),
          name: a.name,
          weight: a.weight,
          score: a.score,
          maxScore: a.maxScore,
        }))
        if (row) {
          Object.assign(row, { name: subject.name, professor: subject.professor, assessments, updatedAt: Date.now() })
        } else {
          row = {
            id: subject.id,
            userId,
            name: subject.name,
            professor: subject.professor,
            assessments,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }
          db.subjects.push(row)
        }
        await persist()
        return subjectOut(row)
      },
      async remove(userId, id) {
        const idx = db.subjects.findIndex((x) => x.userId === userId && x.id === id)
        if (idx < 0) return false
        db.subjects.splice(idx, 1)
        db.goals = db.goals.filter((g) => !(g.userId === userId && g.subjectId === id))
        for (const t of db.tasks) if (t.userId === userId && t.subjectId === id) t.subjectId = ''
        await persist()
        return true
      },
    },

    tasks: {
      async list(userId) {
        return db.tasks.filter((t) => t.userId === userId).map(strip)
      },
      async save(userId, task) {
        let row = db.tasks.find((x) => x.id === task.id)
        if (row && row.userId !== userId) return null
        if (row) Object.assign(row, task, { userId })
        else {
          row = { completed: false, completedAt: null, createdAt: Date.now(), ...task, userId }
          db.tasks.push(row)
        }
        await persist()
        return strip(row)
      },
      async toggle(userId, id) {
        const row = db.tasks.find((x) => x.userId === userId && x.id === id)
        if (!row) return null
        row.completed = !row.completed
        row.completedAt = row.completed ? Date.now() : null
        await persist()
        return strip(row)
      },
      async remove(userId, id) {
        const idx = db.tasks.findIndex((x) => x.userId === userId && x.id === id)
        if (idx < 0) return false
        db.tasks.splice(idx, 1)
        await persist()
        return true
      },
    },

    goals: {
      async list(userId) {
        return db.goals.filter((g) => g.userId === userId).map(strip)
      },
      /** Enforces one goal per subject (409), returns null for another user's id. */
      async save(userId, goal) {
        let row = db.goals.find((x) => x.id === goal.id)
        if (row && row.userId !== userId) return null
        if (goal.type === 'subject') {
          const dupe = db.goals.find(
            (g) => g.userId === userId && g.type === 'subject' && g.subjectId === goal.subjectId && g.id !== goal.id,
          )
          if (dupe) throw Object.assign(new Error('This subject already has a goal.'), { status: 409 })
        }
        if (row) Object.assign(row, goal, { userId })
        else {
          row = { createdAt: Date.now(), ...goal, userId }
          db.goals.push(row)
        }
        await persist()
        return strip(row)
      },
      async remove(userId, id) {
        const idx = db.goals.findIndex((x) => x.userId === userId && x.id === id)
        if (idx < 0) return false
        db.goals.splice(idx, 1)
        await persist()
        return true
      },
    },
  }
}
