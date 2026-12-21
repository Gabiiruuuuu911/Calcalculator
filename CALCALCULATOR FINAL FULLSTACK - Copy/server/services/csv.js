/** CSV escaping with spreadsheet formula-injection protection. */
export function csvCell(value) {
  let s = String(value ?? '')
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`
  return s
}

export function gradesCsv(subjects) {
  const rows = [['Subject', 'Professor', 'Assessment', 'Weight', 'Score', 'Max score', 'Percent']]
  for (const s of subjects) {
    for (const a of s.assessments) {
      const pct = a.maxScore > 0 ? ((a.score / a.maxScore) * 100).toFixed(2) : ''
      rows.push([s.name, s.professor, a.name, a.weight, a.score, a.maxScore, pct])
    }
  }
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
