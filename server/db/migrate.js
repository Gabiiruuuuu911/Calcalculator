// Applies server/db/schema.sql using the DB_* values from .env:  pnpm db:schema
// The database itself must already exist (CREATE DATABASE calcalculator;).
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { config } from '../config.js'

const sql = await fs.readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql'), 'utf8')
const { host, port, user, password, name } = config.db
const conn = await mysql.createConnection({ host, port: Number(port) || 3306, user, password, database: name, multipleStatements: true })
await conn.query(sql)
const [tables] = await conn.query('SHOW TABLES')
console.log(`Schema applied to "${name}". Tables: ${tables.map((t) => Object.values(t)[0]).join(', ')}`)
await conn.end()
