/**
 * Data layer for CalCalculator.
 * All data lives on the server (REST API). The UI still gets everything through this module,
 * so the method names match the old localStorage version, now async.
 *
 * The only localStorage use left is reading the legacy `calcalc_*` keys once, so existing
 * data can be offered for import into the account (see findLegacyData / importLegacy).
 */

import { api } from './api.js'

const LEGACY_PREFIX = 'calcalc_'

export const storage = {
  /** subjects, tasks and goals in one call */
  bootstrap() {
    return api.get('/api/bootstrap')
  },

  async getSubjects() {
    return (await api.get('/api/subjects')).subjects
  },

  /** Creates the subject when it is an unsaved draft, otherwise updates it. */
  async saveSubject(_userId, subject) {
    const isNew = subject.isDraft || String(subject.id).startsWith('draft-')
    const body = { name: subject.name, professor: subject.professor, assessments: subject.assessments }
    const res = isNew ? await api.post('/api/subjects', body) : await api.put(`/api/subjects/${encodeURIComponent(subject.id)}`, body)
    return { ...res.subject, isDraft: false }
  },

  async deleteSubject(_userId, subjectId) {
    await api.delete(`/api/subjects/${encodeURIComponent(subjectId)}`)
  },

  async getTasks() {
    return (await api.get('/api/tasks')).tasks
  },

  async saveTask(task, { isNew }) {
    const body = {
      title: task.title,
      description: task.description,
      subjectId: task.subjectId,
      type: task.type,
      date: task.date,
      time: task.time || '',
    }
    const res = isNew ? await api.post('/api/tasks', body) : await api.put(`/api/tasks/${encodeURIComponent(task.id)}`, body)
    return res.task
  },

  async toggleTask(id) {
    return (await api.patch(`/api/tasks/${encodeURIComponent(id)}/toggle`)).task
  },

  async deleteTask(id) {
    await api.delete(`/api/tasks/${encodeURIComponent(id)}`)
  },

  async getGoals() {
    return (await api.get('/api/goals')).goals
  },

  async saveGoal(goal, { isNew }) {
    const body = { type: goal.type, subjectId: goal.subjectId || '', target: goal.target }
    const res = isNew ? await api.post('/api/goals', body) : await api.put(`/api/goals/${encodeURIComponent(goal.id)}`, body)
    return res.goal
  },

  async deleteGoal(id) {
    await api.delete(`/api/goals/${encodeURIComponent(id)}`)
  },

  getAnalyticsSummary() {
    return api.get('/api/analytics/summary')
  },

  getHealth() {
    return api.get('/api/health')
  },

  // ---------------------------------------------------------------------------
  // One-time migration from the old localStorage version
  // ---------------------------------------------------------------------------

  /** Finds old browser-only data belonging to this email. Returns null when there is nothing to import. */
  findLegacyData(email) {
    try {
      const users = JSON.parse(localStorage.getItem(`${LEGACY_PREFIX}users`) || '[]')
      const legacyUser = Array.isArray(users) ? users.find((u) => u.email === email) : null
      if (!legacyUser) return null
      const read = (name) => {
        try {
          const list = JSON.parse(localStorage.getItem(`${LEGACY_PREFIX}${name}_${legacyUser.id}`) || '[]')
          return Array.isArray(list) ? list : []
        } catch {
          return []
        }
      }
      const data = { subjects: read('subjects'), tasks: read('tasks'), goals: read('goals') }
      const total = data.subjects.length + data.tasks.length + data.goals.length
      return total ? { userId: legacyUser.id, ...data } : null
    } catch {
      return null
    }
  },

  async importLegacy(legacy) {
    const result = await api.post('/api/import', {
      subjects: legacy.subjects,
      tasks: legacy.tasks,
      goals: legacy.goals,
    })
    this.clearLegacy(legacy.userId)
    return result
  },

  /** Removes this user's old data (and their old plaintext credentials) from the browser. */
  clearLegacy(legacyUserId) {
    try {
      for (const name of ['subjects', 'tasks', 'goals']) {
        localStorage.removeItem(`${LEGACY_PREFIX}${name}_${legacyUserId}`)
      }
      const users = JSON.parse(localStorage.getItem(`${LEGACY_PREFIX}users`) || '[]').filter((u) => u.id !== legacyUserId)
      if (users.length) localStorage.setItem(`${LEGACY_PREFIX}users`, JSON.stringify(users))
      else localStorage.removeItem(`${LEGACY_PREFIX}users`)
      const session = JSON.parse(localStorage.getItem(`${LEGACY_PREFIX}session`) || 'null')
      if (session && session.id === legacyUserId) localStorage.removeItem(`${LEGACY_PREFIX}session`)
    } catch {
      // storage unavailable, nothing to clean
    }
  },
}
