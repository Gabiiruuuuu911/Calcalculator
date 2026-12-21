import { config } from '../config.js'
import { createJsonRepository } from './jsonRepository.js'

const drivers = {
  json: createJsonRepository,
  // loaded lazily so the mysql2 package is only needed when DB_DRIVER=mysql
  mysql: async (cfg) => (await import('./mysqlRepository.js')).createMysqlRepository(cfg),
}

const factory = drivers[config.dbDriver]
if (!factory) {
  throw new Error(`Unknown DB_DRIVER "${config.dbDriver}". Available: ${Object.keys(drivers).join(', ')}`)
}

export const repo = await factory(config)
