/**
 * Shared validators. Pure functions with no DOM or storage imports,
 * so both the browser and the Node server run the same rules.
 */

export function validateCredentials({ email, password }) {
  if (!email || typeof email !== 'string') {
    return { error: 'Please enter your email address.' }
  }
  const cleanEmail = email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { error: 'Enter a valid email address.' }
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    return { error: 'Password must be at least 8 characters.' }
  }
  return { email: cleanEmail, password }
}

export function validateSubjectData(subject) {
  if (!subject || typeof subject !== 'object') {
    return { error: 'Invalid subject details.' }
  }
  const name = typeof subject.name === 'string' ? subject.name.trim() : ''
  const professor = typeof subject.professor === 'string' ? subject.professor.trim() : ''
  const assessments = Array.isArray(subject.assessments) ? subject.assessments : []

  if (!name || name.length > 100) {
    return { error: 'Enter a subject name under 100 characters.' }
  }
  if (!professor || professor.length > 100) {
    return { error: 'Enter a professor name under 100 characters.' }
  }
  if (assessments.length > 50) {
    return { error: 'A subject can have up to 50 assessments.' }
  }

  const cleanAssessments = []
  for (const item of assessments) {
    const aName = typeof item.name === 'string' ? item.name.trim() : ''
    const weight = Number(item.weight)
    const score = Number(item.score)
    const maxScore = Number(item.maxScore)

    if (!aName || aName.length > 100) {
      return { error: 'Every assessment needs a name under 100 characters.' }
    }
    if (!Number.isFinite(weight) || weight < 0 || weight > 100) {
      return { error: 'Assessment weights must be between 0 and 100.' }
    }
    if (!Number.isFinite(score) || score < 0) {
      return { error: 'Scores cannot be negative.' }
    }
    if (!Number.isFinite(maxScore) || maxScore <= 0) {
      return { error: 'Max scores must be greater than zero.' }
    }
    if (score > maxScore) {
      return { error: 'Your score cannot be greater than the max score.' }
    }

    cleanAssessments.push({
      id: item.id || `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: aName,
      weight,
      score,
      maxScore,
    })
  }

  const totalWeight = cleanAssessments.reduce((sum, a) => sum + a.weight, 0)
  if (totalWeight > 100.001) {
    return { error: 'Total assessment weight cannot exceed 100%.' }
  }

  return { data: { name, professor, assessments: cleanAssessments } }
}

const isValidDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}
const isValidTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '')

export const TASK_TYPE_IDS = ['study', 'assignment', 'project', 'quiz', 'exam']

export function validateTask(task) {
  if (!task || typeof task !== 'object') return { error: 'Invalid task details.' }
  const title = typeof task.title === 'string' ? task.title.trim() : ''
  const description = typeof task.description === 'string' ? task.description.trim() : ''
  if (!title) return { error: 'Give your task a title.' }
  if (title.length > 100) return { error: 'Keep the title under 100 characters.' }
  if (!TASK_TYPE_IDS.includes(task.type)) return { error: 'Choose a valid task type.' }
  if (!isValidDate(task.date)) return { error: 'Choose a valid date.' }
  const time = task.time || ''
  if (time && !isValidTime(time)) return { error: 'Choose a valid time.' }
  if (description.length > 500) return { error: 'Keep the description under 500 characters.' }
  return {
    data: {
      title,
      description,
      subjectId: typeof task.subjectId === 'string' ? task.subjectId : '',
      type: task.type,
      date: task.date,
      time,
    },
  }
}

export function validateGoal(goal) {
  if (!goal || typeof goal !== 'object') return { error: 'Invalid goal details.' }
  const target = Number(goal.target)
  if (goal.target === '' || goal.target == null || !Number.isFinite(target)) {
    return { error: 'Enter a target.' }
  }
  if (goal.type === 'gwa') {
    if (target < 1 || target > 5) return { error: 'Target GWA must be between 1.00 and 5.00.' }
    return { data: { type: 'gwa', subjectId: '', target: Math.round(target * 100) / 100 } }
  }
  if (goal.type === 'subject') {
    if (!goal.subjectId || typeof goal.subjectId !== 'string') return { error: 'Choose a subject.' }
    if (target < 1 || target > 5) return { error: 'Target grade must be between 1.00 and 5.00.' }
    return { data: { type: 'subject', subjectId: goal.subjectId, target: target.toFixed(2) } }
  }
  return { error: 'Invalid goal type.' }
}
