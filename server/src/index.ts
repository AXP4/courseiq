import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { createPool, migrate } from './db.ts'
import { createEmailSender } from './email.ts'
import { createOutlineReader } from './parse/claude.ts'

const config = loadConfig()
const pool = createPool(config.databaseUrl)
pool.on('error', error => console.error('Database connection lost:', error.message))

const ran = await migrate(pool)
if (ran.length) console.log('Database updated:', ran.join(', '))

createApp({ ...config, pool, sendLoginCode: createEmailSender(config.email), readOutline: createOutlineReader(config.anthropicApiKey) })
  .listen(config.port, error => {
    if (error) throw error
    console.log(`CourseIQ API on http://localhost:${config.port} (login codes: ${config.email ? 'emailed' : 'shown here'})`)
  })
