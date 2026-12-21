import { getMetrics, buildInsights } from '../../js/calculations.js'

export function analyze(subjects) {
  return subjects.map((subject) => ({ subject, metrics: getMetrics(subject) }))
}

export function buildSummary(subjects) {
  const analyzed = analyze(subjects)
  const insights = buildInsights(analyzed)
  const brief = (item) =>
    item ? { id: item.subject.id, name: item.subject.name, average: item.metrics.currentAverage, grade: item.metrics.grade } : null

  return {
    gwa: insights.gwa,
    average: insights.average,
    standing: insights.standing,
    semesterProgress: insights.semesterProgress,
    best: brief(insights.best),
    worst: brief(insights.worst),
    needsImprovement: insights.needsImprovement.map(brief),
    perSubject: analyzed.map(({ subject, metrics }) => ({
      id: subject.id,
      name: subject.name,
      average: metrics.currentAverage,
      grade: metrics.grade,
      risk: metrics.risk,
      requiredToPass: metrics.requiredToPass,
    })),
  }
}
