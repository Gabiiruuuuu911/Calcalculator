/**
 * Reports View
 * Bar chart of subject averages (inline SVG), risk breakdown, CSV export, print,
 * and a live "System status" card showing the Browser -> API -> Repository -> Mailer chain.
 */

import { icons } from '../icons.js'
import { percent, riskBadgeClass, PASSING_PERCENT } from '../calculations.js'
import { escapeHtml } from '../utils.js'
import { storage } from '../storage.js'
import { renderEmptyState } from './dashboardView.js'

// status: 'idle' | 'loading' | 'done'. Reset to 'idle' whenever another tab is opened.
export const reportsUI = { status: 'idle', summary: null, health: null, healthError: false, summaryError: '' }

const RISK_COLOR = { Safe: '#3a9d78', 'At risk': '#e0a526', 'High risk': '#e36552' }

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Rows for the chart. Numbers come from the server's analytics when loaded (they match the client's). */
function chartRows(analyzed) {
  const server = new Map((reportsUI.summary?.perSubject || []).map((s) => [s.id, s]))
  return analyzed
    .map(({ subject, metrics }) => {
      const remote = server.get(subject.id)
      const hasData = metrics.totalWeight > 0
      return {
        name: subject.name || 'Untitled subject',
        hasData,
        average: remote ? remote.average : metrics.currentAverage,
        grade: remote ? remote.grade : metrics.grade,
        risk: remote ? remote.risk : metrics.risk,
      }
    })
    .sort((a, b) => b.average - a.average)
}

function renderBarChart(rows) {
  const W = 420
  const left = 12
  const right = 12
  const barW = W - left - right
  const rowH = 46
  const top = 22
  const H = top + rows.length * rowH + 8
  const passX = left + (PASSING_PERCENT / 100) * barW

  const bars = rows
    .map((row, i) => {
      const y = top + i * rowH
      const w = row.hasData ? Math.max(2, (Math.min(100, row.average) / 100) * barW) : 0
      const color = RISK_COLOR[row.risk] || '#8b98a9'
      const value = row.hasData ? `${percent(row.average)} · ${row.grade}` : 'No grades yet'
      return `
        <text x="${left}" y="${y + 12}" class="chart-label">${escapeHtml(truncate(row.name, 34))}</text>
        <text x="${W - right}" y="${y + 12}" text-anchor="end" class="chart-value">${escapeHtml(value)}</text>
        <rect x="${left}" y="${y + 18}" width="${barW}" height="14" rx="7" class="chart-track"></rect>
        ${row.hasData ? `<rect x="${left}" y="${y + 18}" width="${w}" height="14" rx="7" fill="${color}"></rect>` : ''}`
    })
    .join('')

  const desc = rows.map((r) => `${r.name}: ${r.hasData ? percent(r.average) : 'no grades yet'}`).join('; ')
  return `
    <svg class="bar-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Subject averages. ${escapeHtml(desc)}">
      ${bars}
      <line x1="${passX}" y1="${top - 6}" x2="${passX}" y2="${H - 6}" class="chart-pass-line"></line>
      <text x="${passX}" y="10" text-anchor="middle" class="chart-pass-label">${PASSING_PERCENT}% passing</text>
    </svg>`
}

function dot(state) {
  return `<span class="status-dot ${state}" aria-hidden="true"></span>`
}

function renderSystemStatus() {
  const h = reportsUI.health
  const loading = reportsUI.status === 'loading' && !h && !reportsUI.healthError
  const apiState = loading ? 'wait' : h ? 'ok' : 'bad'
  const dbState = loading ? 'wait' : h?.db?.ok ? 'ok' : 'bad'
  const mailState = loading ? 'wait' : h?.mailer?.ok ? 'ok' : 'bad'
  const label = (state) => (state === 'ok' ? 'Online' : state === 'wait' ? 'Checking…' : 'Unavailable')

  const node = (title, detail, state) => `
    <li class="chain-node">
      <div class="chain-node-head">${dot(state)}<strong>${title}</strong></div>
      <p class="muted-small">${detail}</p>
      <span class="sr-only">${label(state)}</span>
    </li>`
  const arrow = `<li class="chain-arrow" aria-hidden="true">${icons.arrowRight({ size: 16 })}</li>`

  return `
    <section class="clay-card system-status" aria-labelledby="system-status-title">
      <div class="toolbar">
        <div>
          <p class="eyebrow-coral">System status</p>
          <h3 id="system-status-title" style="margin-top: 0.375rem; font-size: 1.125rem; font-weight: 700;">How your data flows</h3>
        </div>
        <button id="refresh-status-btn" class="clay-button-light btn-secondary" type="button">Refresh</button>
      </div>
      <ol class="chain" aria-live="polite">
        ${node('Browser', 'This app', 'ok')}
        ${arrow}
        ${node('Express API', h ? `Up ${h.uptime}s` : label(apiState), apiState)}
        ${arrow}
        ${node('Repository', h ? `Driver: ${escapeHtml(h.db.driver)}` : label(dbState), dbState)}
        ${arrow}
        ${node('Mailer', h ? `Mode: ${escapeHtml(h.mailer.mode)}` : label(mailState), mailState)}
      </ol>
    </section>`
}

export function renderReportsView({ analyzed, insights }) {
  const status = renderSystemStatus()

  if (!analyzed.length) {
    return `<div class="reports-container">${renderEmptyState({
      title: 'Reports need your grades',
      copy: 'Add a subject and some assessment results, then come back to chart, export, and print your progress.',
    })}${status}</div>`
  }

  const rows = chartRows(analyzed)
  const count = (risk) => analyzed.filter((a) => a.metrics.risk === risk).length
  const s = reportsUI.summary
  const gwa = s ? s.gwa : insights.gwa
  const avg = s ? s.average : insights.average
  const standing = s ? s.standing : insights.standing

  return `
    <div class="reports-container">
      <section class="clay-card report-actions">
        <div>
          <p class="eyebrow-coral">Semester report</p>
          <h2 style="margin-top: 0.375rem; font-size: 1.375rem; font-weight: 700;">Your grades at a glance</h2>
          <p class="muted-small" style="margin-top: 0.375rem;">${s ? 'Figures calculated by the server analytics service.' : reportsUI.status === 'loading' ? 'Loading server analytics…' : 'Figures calculated in your browser.'}</p>
        </div>
        <div class="report-buttons no-print">
          <a class="clay-button btn-primary" href="/api/reports/grades.csv" download>${icons.download({ size: 16 })}<span>Download CSV</span></a>
          <button id="print-report-btn" class="clay-button-light btn-secondary" type="button">${icons.printer({ size: 16 })}<span>Print report</span></button>
        </div>
      </section>

      <section class="report-summary" aria-label="Summary">
        <div class="clay-card-soft summary-tile blue"><span>${gwa === null ? '—' : Number(gwa).toFixed(2)}</span><p>GWA</p></div>
        <div class="clay-card-soft summary-tile blue"><span>${avg === null ? '—' : percent(avg)}</span><p>Average</p></div>
        <div class="clay-card-soft summary-tile ${standing.tone === 'safe' ? 'good' : standing.tone === 'warn' ? 'warn' : standing.tone === 'danger' ? 'bad' : 'blue'}"><span style="font-size: 1.125rem;">${escapeHtml(standing.label)}</span><p>Standing</p></div>
      </section>

      <section class="clay-card chart-card">
        <h3 class="section-title">Subject averages</h3>
        ${renderBarChart(rows)}
        ${reportsUI.summaryError ? `<p class="muted-small" role="status">Showing browser figures: ${escapeHtml(reportsUI.summaryError)}</p>` : ''}
      </section>

      <section class="clay-card">
        <h3 class="section-title">Risk breakdown</h3>
        <div class="risk-summary-grid">
          <div class="clay-card-soft risk-summary-card green"><div><p style="font-size: 0.75rem; font-weight: 600; opacity: 0.65;">Safe</p><p style="margin-top: 0.5rem; font-size: 2rem; font-weight: 700;">${count('Safe')}</p></div></div>
          <div class="clay-card-soft risk-summary-card amber"><div><p style="font-size: 0.75rem; font-weight: 600; opacity: 0.65;">At risk</p><p style="margin-top: 0.5rem; font-size: 2rem; font-weight: 700;">${count('At risk')}</p></div></div>
          <div class="clay-card-soft risk-summary-card coral"><div><p style="font-size: 0.75rem; font-weight: 600; opacity: 0.65;">High risk</p><p style="margin-top: 0.5rem; font-size: 2rem; font-weight: 700;">${count('High risk')}</p></div></div>
        </div>
        <div class="table-scroll" style="margin-top: 1.25rem;">
          <table class="report-table">
            <thead><tr><th scope="col">Subject</th><th scope="col">Average</th><th scope="col">Grade</th><th scope="col">Needed to pass</th><th scope="col">Risk</th></tr></thead>
            <tbody>
              ${analyzed
                .map(({ subject, metrics }) => {
                  const remote = (s?.perSubject || []).find((p) => p.id === subject.id)
                  const needed = remote ? remote.requiredToPass : metrics.requiredToPass
                  const has = metrics.totalWeight > 0
                  return `<tr>
                    <td>${escapeHtml(subject.name || 'Untitled subject')}</td>
                    <td>${has ? percent(remote ? remote.average : metrics.currentAverage) : '—'}</td>
                    <td>${has ? remote ? remote.grade : metrics.grade : '—'}</td>
                    <td>${metrics.remainingWeight > 0 ? percent(needed) : '—'}</td>
                    <td><span class="${riskBadgeClass(remote ? remote.risk : metrics.risk)}">${remote ? remote.risk : metrics.risk}</span></td>
                  </tr>`
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </section>

      <div class="no-print">${status}</div>
    </div>`
}

async function load(store) {
  reportsUI.status = 'loading'
  reportsUI.healthError = false
  reportsUI.summaryError = ''
  const [summary, health] = await Promise.allSettled([storage.getAnalyticsSummary(), storage.getHealth()])
  reportsUI.summary = summary.status === 'fulfilled' ? summary.value : null
  reportsUI.summaryError = summary.status === 'rejected' ? summary.reason.message : ''
  reportsUI.health = health.status === 'fulfilled' ? health.value : null
  reportsUI.healthError = health.status === 'rejected'
  reportsUI.status = 'done'
  // The user may have left the tab while the requests were in flight
  if (store.activeTab === 'reports') store.notify()
}

export function bindReportsEvents(store) {
  document.getElementById('print-report-btn')?.addEventListener('click', () => window.print())
  document.getElementById('refresh-status-btn')?.addEventListener('click', () => {
    reportsUI.health = null
    load(store)
    store.notify()
  })
  if (reportsUI.status === 'idle') {
    load(store)
    // show the "Checking…" state right away
    queueMicrotask(() => store.notify())
  }
}
