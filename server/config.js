import 'dotenv/config'
import crypto from 'node:crypto'

const env = process.env
const isProd = env.NODE_ENV === 'production'

let jwtSecret = env.JWT_SECRET
if (!jwtSecret) {
  if (isProd) throw new Error('JWT_SECRET must be set in production.')
  // Dev only: random per-process secret, sessions reset on restart.
  jwtSecret = crypto.randomBytes(32).toString('hex')
  console.warn('[config] JWT_SECRET not set, using a temporary dev secret.')
}

export const config = {
  port: Number(env.PORT) || 3000,
  nodeEnv: env.NODE_ENV || 'development',
  isProd,
  jwtSecret,
  appUrl: (env.APP_URL || `http://localhost:${Number(env.PORT) || 3000}`).replace(/\/$/, ''),
  dbDriver: env.DB_DRIVER || 'json',
  db: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    name: env.DB_NAME,
  },
  smtp: {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT) || 587,
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.SMTP_FROM || 'CalCalculator <no-reply@calcalculator.local>',
  },
}
