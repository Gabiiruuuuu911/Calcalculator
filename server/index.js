import express from 'express'
import helmet from 'helmet'
import morgan from 'morgan'
import cookieParser from 'cookie-parser'
import rateLimit from 'express-rate-limit'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from './config.js'
import { requireAuth } from './middleware/requireAuth.js'
import { errorHandler, notFoundApi } from './middleware/errorHandler.js'
import authRoutes from './routes/auth.routes.js'
import subjectsRoutes from './routes/subjects.routes.js'
import tasksRoutes from './routes/tasks.routes.js'
import goalsRoutes from './routes/goals.routes.js'
import dataRoutes from './routes/data.routes.js'
import analyticsRoutes from './routes/analytics.routes.js'
import reportsRoutes from './routes/reports.routes.js'
import healthRoutes from './routes/health.routes.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')

const app = express()
app.disable('x-powered-by')
if (config.isProd) app.set('trust proxy', 1)

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        // Plain-HTTP localhost must not be force-upgraded to https
        upgradeInsecureRequests: config.isProd ? [] : null,
      },
    },
  }),
)
app.use(morgan(config.isProd ? 'combined' : 'dev'))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())

// ---- API ------------------------------------------------------------------
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT) || 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
})

const api = express.Router()
api.use('/health', healthRoutes)
api.use('/auth', authLimiter, authRoutes)
api.use('/subjects', requireAuth, subjectsRoutes)
api.use('/tasks', requireAuth, tasksRoutes)
api.use('/goals', requireAuth, goalsRoutes)
api.use('/analytics', requireAuth, analyticsRoutes)
api.use('/reports', requireAuth, reportsRoutes)
api.use('/', dataRoutes) // /bootstrap, /import (auth applied per route)
api.use(notFoundApi)
app.use('/api', api)

// ---- Frontend: explicit mounts only, the project root is never served -------
const staticOpts = { index: false, dotfiles: 'ignore', etag: true }
app.use('/css', express.static(path.join(root, 'css'), staticOpts))
app.use('/js', express.static(path.join(root, 'js'), staticOpts))
app.use('/public', express.static(path.join(root, 'public'), staticOpts))
app.get('/', (_req, res) => res.sendFile(path.join(root, 'index.html')))
// SPA fallback for other extensionless GET paths (never for asset-looking paths)
app.use((req, res, next) => {
  const hasDotSegment = req.path.split('/').some((seg) => seg.startsWith('.'))
  if (req.method !== 'GET' || path.extname(req.path) || hasDotSegment) return next()
  res.sendFile(path.join(root, 'index.html'))
})
app.use((_req, res) => res.status(404).type('text/plain').send('404 Not Found'))

app.use(errorHandler)

app.listen(config.port, '0.0.0.0', () => {
  console.log(`CalCalculator is running at http://localhost:${config.port}`)
  console.log(`[config] env=${config.nodeEnv} db=${config.dbDriver}`)
})
