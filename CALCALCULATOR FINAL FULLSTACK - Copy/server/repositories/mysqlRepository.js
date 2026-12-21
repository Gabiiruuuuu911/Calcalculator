import crypto from 'node:crypto'
import mysql from 'mysql2/promise'

/**
 * MySQL / MariaDB driver. Same interface and behaviour as jsonRepository.js.
 * Cascades and uniqueness come from the foreign keys in server/db/schema.sql.
 *
 * Time handling: every connection runs in UTC (time_zone '+00:00'), Dates are sent as UTC,
 * and timestamps are returned to the app as epoch milliseconds, like the JSON driver.
 */

const conflict = (message) => Object.assign(new Error(message), { status: 409 })
const isDuplicate = (err) => err?.code === 'ER_DUP_ENTRY'
const toDate = (ms) => (ms ? new Date(Number(ms)) : null)
const ms = (v) => (v === null || v === undefined ? null : Math.round(Number(v)))

export async function createMysqlRepository(config) {
  const { host, port, user, password, name } = config.db
  if (!host || !user || !name) {
    throw new Error('DB_DRIVER=mysql needs DB_HOST, DB_USER and DB_NAME (and usually DB_PASSWORD) in .env.')
  }

  const pool = mysql.createPool({
    host,
    port: Number(port) || 3306,
    user,
    password,
    database: name,
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4',
    timezone: 'Z',
    dateStrings: true, // DATE / TIME / DATETIME stay plain strings
    decimalNumbers: true, // DECIMAL comes back as numbers, not strings
  })
  pool.pool.on('connection', (conn) => conn.query("SET time_zone = '+00:00'"))

  // Fail fast with a clear message if the database is unreachable at startup.
  try {
    await pool.query('SELECT 1')
  } catch (err) {
    throw new Error(`Cannot connect to MySQL at ${host}:${Number(port) || 3306} as "${user}" (${err.code || err.message}). Check the DB_* values in .env.`)
  }

  const q = (sql, params) => pool.query(sql, params).then(([rows]) => rows)

  async function tx(fn) {
    const conn = await pool.getConnection()
    try {
      await conn.beginTransaction()
      const result = await fn((sql, params) => conn.query(sql, params).then(([rows]) => rows))
      await conn.commit()
      return result
    } catch (err) {
      await conn.rollback().catch(() => {})
      throw err
    } finally {
      conn.release()
    }
  }

  // ---- row mappers ---------------------------------------------------------
  const mapUser = (r) => (r ? { id: r.id, email: r.email, passwordHash: r.password_hash } : null)

  const mapTask = (r) => ({
    id: r.id,
    title: r.title,
    description: r.description || '',
    subjectId: r.subject_id || '',
    type: r.type,
    date: r.due_date,
    time: r.due_time ? r.due_time.slice(0, 5) : '',
    completed: Boolean(r.completed),
    completedAt: ms(r.completed_ms),
    createdAt: ms(r.created_ms),
  })
  const TASK_COLS = `id, title, description, subject_id, type, due_date, due_time, completed,
    UNIX_TIMESTAMP(completed_at) * 1000 AS completed_ms, UNIX_TIMESTAMP(created_at) * 1000 AS created_ms`

  // JSON driver keeps GWA targets as numbers and subject targets as "2.00" strings; do the same.
  const mapGoal = (r) => ({
    id: r.id,
    type: r.type,
    subjectId: r.subject_id || '',
    target: r.type === 'gwa' ? Number(r.target) : Number(r.target).toFixed(2),
    createdAt: ms(r.created_ms),
  })
  const GOAL_COLS = 'id, type, subject_id, target, UNIX_TIMESTAMP(created_at) * 1000 AS created_ms'

  async function loadSubjects(run, where, params) {
    const subs = await run(`SELECT id, name, professor FROM subjects WHERE ${where} ORDER BY created_at, id`, params)
    if (!subs.length) return []
    const rows = await run(
      'SELECT id, subject_id, name, weight, score, max_score FROM assessments WHERE subject_id IN (?) ORDER BY subject_id, position',
      [subs.map((s) => s.id)],
    )
    const bySubject = new Map(subs.map((s) => [s.id, []]))
    for (const a of rows) {
      bySubject.get(a.subject_id).push({ id: a.id, name: a.name, weight: a.weight, score: a.score, maxScore: a.max_score })
    }
    return subs.map((s) => ({ id: s.id, name: s.name, professor: s.professor, assessments: bySubject.get(s.id) }))
  }

  return {
    driver: 'mysql',

    async ping() {
      await pool.query('SELECT 1')
      return true
    },

    users: {
      async findByEmail(email) {
        return mapUser((await q('SELECT id, email, password_hash FROM users WHERE email = ?', [email]))[0])
      },
      async findById(id) {
        return mapUser((await q('SELECT id, email, password_hash FROM users WHERE id = ?', [id]))[0])
      },
      async create({ email, passwordHash }) {
        const id = crypto.randomUUID()
        try {
          await q('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)', [id, email, passwordHash])
        } catch (err) {
          if (isDuplicate(err)) throw conflict('An account with this email already exists.')
          throw err
        }
        return { id, email, passwordHash }
      },
      async updatePassword(id, passwordHash) {
        const res = await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, id])
        return res[0].affectedRows > 0
      },
    },

    resets: {
      async createResetToken(userId, tokenHash, expiresAt) {
        await q('DELETE FROM password_resets WHERE used_at IS NOT NULL OR expires_at < UTC_TIMESTAMP()')
        await q('INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)', [
          crypto.randomUUID(),
          userId,
          tokenHash,
          new Date(expiresAt),
        ])
      },
      /** Atomic: the UPDATE only matches an unused, unexpired token, so it can succeed once. */
      async consumeResetToken(tokenHash) {
        const [res] = await pool.query(
          'UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()',
          [tokenHash],
        )
        if (res.affectedRows !== 1) return null
        const rows = await q('SELECT user_id FROM password_resets WHERE token_hash = ?', [tokenHash])
        return rows[0]?.user_id || null
      },
    },

    subjects: {
      list(userId) {
        return loadSubjects(q, 'user_id = ?', [userId])
      },
      async get(userId, id) {
        return (await loadSubjects(q, 'user_id = ? AND id = ?', [userId, id]))[0] || null
      },
      async save(userId, subject) {
        return tx(async (run) => {
          const existing = (await run('SELECT user_id FROM subjects WHERE id = ? FOR UPDATE', [subject.id]))[0]
          if (existing && existing.user_id !== userId) return null

          let keep = new Set()
          if (existing) {
            await run('UPDATE subjects SET name = ?, professor = ? WHERE id = ?', [subject.name, subject.professor, subject.id])
            keep = new Set((await run('SELECT id FROM assessments WHERE subject_id = ?', [subject.id])).map((r) => r.id))
            await run('DELETE FROM assessments WHERE subject_id = ?', [subject.id])
          } else {
            await run('INSERT INTO subjects (id, user_id, name, professor) VALUES (?, ?, ?, ?)', [
              subject.id,
              userId,
              subject.name,
              subject.professor,
            ])
          }

          const rows = (subject.assessments || []).map((a, position) => [
            // Keep an id only if it already belonged to this subject, otherwise the primary key could collide.
            keep.has(a.id) ? a.id : crypto.randomUUID(),
            subject.id,
            position,
            a.name,
            a.weight,
            a.score,
            a.maxScore,
          ])
          if (rows.length) {
            await run('INSERT INTO assessments (id, subject_id, position, name, weight, score, max_score) VALUES ?', [rows])
          }
          return (await loadSubjects(run, 'user_id = ? AND id = ?', [userId, subject.id]))[0]
        })
      },
      /** Goals cascade and tasks are set to NULL by the foreign keys. */
      async remove(userId, id) {
        const [res] = await pool.query('DELETE FROM subjects WHERE id = ? AND user_id = ?', [id, userId])
        return res.affectedRows > 0
      },
    },

    tasks: {
      async list(userId) {
        return (await q(`SELECT ${TASK_COLS} FROM tasks WHERE user_id = ? ORDER BY created_at, id`, [userId])).map(mapTask)
      },
      async save(userId, task) {
        return tx(async (run) => {
          const existing = (await run('SELECT user_id FROM tasks WHERE id = ? FOR UPDATE', [task.id]))[0]
          if (existing && existing.user_id !== userId) return null

          const fields = [
            task.title,
            task.description || '',
            task.subjectId || null,
            task.type,
            task.date,
            task.time || null,
          ]
          if (existing) {
            await run(
              'UPDATE tasks SET title = ?, description = ?, subject_id = ?, type = ?, due_date = ?, due_time = ? WHERE id = ?',
              [...fields, task.id],
            )
          } else {
            await run(
              'INSERT INTO tasks (id, user_id, title, description, subject_id, type, due_date, due_time, completed, completed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
              [task.id, userId, ...fields, task.completed ? 1 : 0, task.completed ? toDate(task.completedAt) || new Date() : null, toDate(task.createdAt) || new Date()],
            )
          }
          return mapTask((await run(`SELECT ${TASK_COLS} FROM tasks WHERE id = ?`, [task.id]))[0])
        })
      },
      async toggle(userId, id) {
        return tx(async (run) => {
          const row = (await run('SELECT completed FROM tasks WHERE id = ? AND user_id = ? FOR UPDATE', [id, userId]))[0]
          if (!row) return null
          const done = !row.completed
          await run('UPDATE tasks SET completed = ?, completed_at = ? WHERE id = ?', [done ? 1 : 0, done ? new Date() : null, id])
          return mapTask((await run(`SELECT ${TASK_COLS} FROM tasks WHERE id = ?`, [id]))[0])
        })
      },
      async remove(userId, id) {
        const [res] = await pool.query('DELETE FROM tasks WHERE id = ? AND user_id = ?', [id, userId])
        return res.affectedRows > 0
      },
    },

    goals: {
      async list(userId) {
        return (await q(`SELECT ${GOAL_COLS} FROM goals WHERE user_id = ? ORDER BY created_at, id`, [userId])).map(mapGoal)
      },
      async save(userId, goal) {
        try {
          return await tx(async (run) => {
            const existing = (await run('SELECT user_id FROM goals WHERE id = ? FOR UPDATE', [goal.id]))[0]
            if (existing && existing.user_id !== userId) return null
            const subjectId = goal.type === 'subject' ? goal.subjectId : null
            if (existing) {
              await run('UPDATE goals SET type = ?, subject_id = ?, target = ? WHERE id = ?', [goal.type, subjectId, goal.target, goal.id])
            } else {
              await run('INSERT INTO goals (id, user_id, subject_id, type, target, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
                goal.id,
                userId,
                subjectId,
                goal.type,
                goal.target,
                toDate(goal.createdAt) || new Date(),
              ])
            }
            return mapGoal((await run(`SELECT ${GOAL_COLS} FROM goals WHERE id = ?`, [goal.id]))[0])
          })
        } catch (err) {
          if (isDuplicate(err)) throw conflict('This subject already has a goal.')
          throw err
        }
      },
      async remove(userId, id) {
        const [res] = await pool.query('DELETE FROM goals WHERE id = ? AND user_id = ?', [id, userId])
        return res.affectedRows > 0
      },
    },
  }
}
