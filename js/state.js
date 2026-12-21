/**
 * Reactive Central State Store
 * Manages active user, selected tabs, subject list, active selections, and UI banners.
 *
 * Data lives on the server. Task/goal/subject changes are applied optimistically,
 * sent to the API, and rolled back (with store.error set) if the request fails.
 */

import { storage } from './storage.js'
import { auth } from './auth.js'

class StateStore {
  constructor() {
    this.currentUser = null
    this.booting = true // true until the first GET /api/auth/me finished
    this.loading = false // true while bootstrap data is being fetched
    this.activeTab = 'dashboard'
    this.subjects = []
    this.tasks = []
    this.goals = []
    this.selectedId = ''
    this.sidebarOpen = false
    this.saving = false
    this.notice = ''
    this.error = ''
    this.listeners = new Set()
    this.pendingTaskIds = new Set()
  }

  /** Called once at startup: restore the session from the server cookie. */
  async init() {
    const user = await auth.getCurrentUser()
    this.booting = false
    await this.setUser(user)
  }

  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  notify() {
    for (const listener of this.listeners) {
      try {
        listener(this)
      } catch (err) {
        console.error('State subscriber error', err)
      }
    }
  }

  async setUser(user) {
    this.currentUser = user
    this.notice = ''
    this.error = ''
    if (!user) {
      this.subjects = []
      this.tasks = []
      this.goals = []
      this.selectedId = ''
      this.activeTab = 'dashboard'
      this.loading = false
      this.notify()
      return
    }
    await this.reload()
  }

  /** Fetch subjects, tasks and goals in a single call. */
  async reload() {
    this.loading = true
    this.notify()
    try {
      const data = await storage.bootstrap()
      this.subjects = data.subjects
      this.tasks = data.tasks
      this.goals = data.goals
      this.selectedId = this.subjects[0]?.id || ''
      this.error = ''
    } catch (err) {
      this.error = err.message
    } finally {
      this.loading = false
      this.notify()
    }
  }

  setTab(tab) {
    this.activeTab = tab
    this.sidebarOpen = false
    this.notice = ''
    this.error = ''
    this.notify()
  }

  setSelectedId(id) {
    this.selectedId = id
    this.notice = ''
    this.error = ''
    this.notify()
  }

  setSidebarOpen(open) {
    this.sidebarOpen = Boolean(open)
    this.notify()
  }

  setSaving(saving) {
    this.saving = Boolean(saving)
    this.notify()
  }

  setFeedback(notice = '', error = '') {
    this.notice = notice
    this.error = error
    this.notify()
  }

  getSelectedSubject() {
    return this.subjects.find((s) => s.id === this.selectedId) || this.subjects[0]
  }

  // `silent` updates the data without re-rendering, used while the student is typing
  // so the focused input (and its cursor) is left untouched. Never touches the network.
  updateSelectedSubject(change, { silent = false } = {}) {
    const selected = this.getSelectedSubject()
    if (!selected) return

    this.subjects = this.subjects.map((item) =>
      item.id === selected.id ? { ...item, ...change } : item,
    )
    if (!silent) this.notify()
  }

  addSubject(newSubject) {
    this.subjects = [...this.subjects, newSubject]
    this.selectedId = newSubject.id
    this.activeTab = 'subjects'
    this.notice = ''
    this.error = ''
    this.notify()
  }

  replaceSubject(savedSubject, previousId = this.selectedId) {
    this.subjects = this.subjects.map((item) =>
      item.id === previousId || item.id === savedSubject.id ? savedSubject : item,
    )
    // A newly created subject gets its server id; tasks/goals reference saved ids only.
    if (this.selectedId === previousId) this.selectedId = savedSubject.id
    this.notify()
  }

  async removeCurrentSubject() {
    const selected = this.getSelectedSubject()
    if (!selected) return

    const snapshot = { subjects: this.subjects, tasks: this.tasks, goals: this.goals, selectedId: this.selectedId }
    const persisted = Boolean(this.currentUser) && !selected.isDraft

    this.subjects = this.subjects.filter((item) => item.id !== selected.id)
    this.selectedId = this.subjects[0]?.id || ''
    if (persisted) this.detachSubjectFromPlanning(selected.id)
    this.notice = ''
    this.error = ''
    this.notify()

    if (!persisted) return
    try {
      await storage.deleteSubject(this.currentUser.id, selected.id)
    } catch (err) {
      Object.assign(this, snapshot)
      this.error = err.message || 'Unable to delete subject.'
      this.notify()
    }
  }

  // ---------------------------------------------------------------------------
  // Shared optimistic helper
  // ---------------------------------------------------------------------------

  async #optimistic(apply, request, finish) {
    const snapshot = { tasks: this.tasks, goals: this.goals }
    apply()
    this.error = ''
    this.notify()
    try {
      const result = await request()
      if (finish) finish(result)
      this.notify()
      return result
    } catch (err) {
      this.tasks = snapshot.tasks
      this.goals = snapshot.goals
      this.error = err.message || 'Something went wrong.'
      this.notify()
      throw err
    }
  }

  // ---------------------------------------------------------------------------
  // Study planner tasks
  // ---------------------------------------------------------------------------

  /** Insert or update a task. Rejects (after rolling back) with the server's message. */
  async saveTask(task) {
    const isNew = !this.tasks.some((t) => t.id === task.id)
    const tempId = task.id
    if (isNew) this.pendingTaskIds.add(tempId)
    try {
      return await this.#optimistic(
        () => {
          this.tasks = isNew ? [...this.tasks, task] : this.tasks.map((t) => (t.id === task.id ? task : t))
        },
        () => storage.saveTask(task, { isNew }),
        (saved) => {
          this.tasks = this.tasks.map((t) => (t.id === tempId ? saved : t))
        },
      )
    } finally {
      this.pendingTaskIds.delete(tempId)
    }
  }

  async toggleTask(id) {
    if (this.pendingTaskIds.has(id)) return // still being created on the server
    return this.#optimistic(
      () => {
        this.tasks = this.tasks.map((t) =>
          t.id === id ? { ...t, completed: !t.completed, completedAt: !t.completed ? Date.now() : null } : t,
        )
      },
      () => storage.toggleTask(id),
      (saved) => {
        this.tasks = this.tasks.map((t) => (t.id === id ? saved : t))
      },
    ).catch(() => {})
  }

  async deleteTask(id) {
    return this.#optimistic(
      () => {
        this.tasks = this.tasks.filter((t) => t.id !== id)
      },
      () => storage.deleteTask(id),
    ).catch(() => {})
  }

  // ---------------------------------------------------------------------------
  // Academic goals
  // ---------------------------------------------------------------------------

  async saveGoal(goal) {
    const isNew = !this.goals.some((g) => g.id === goal.id)
    const tempId = goal.id
    return this.#optimistic(
      () => {
        this.goals = isNew ? [...this.goals, goal] : this.goals.map((g) => (g.id === goal.id ? goal : g))
      },
      () => storage.saveGoal(goal, { isNew }),
      (saved) => {
        this.goals = this.goals.map((g) => (g.id === tempId ? saved : g))
      },
    )
  }

  async deleteGoal(id) {
    return this.#optimistic(
      () => {
        this.goals = this.goals.filter((g) => g.id !== id)
      },
      () => storage.deleteGoal(id),
    ).catch(() => {})
  }

  /**
   * When a subject is deleted its goals are removed and its tasks become unassigned.
   * Local mirror of what the server does, applied optimistically.
   */
  detachSubjectFromPlanning(subjectId) {
    this.goals = this.goals.filter((g) => g.subjectId !== subjectId)
    this.tasks = this.tasks.map((t) => (t.subjectId === subjectId ? { ...t, subjectId: '' } : t))
  }
}

export const store = new StateStore()
