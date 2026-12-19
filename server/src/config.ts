function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing setting: ${name} (see server/.env.example)`)
  return value
}

const list = (name: string) => (process.env[name] ?? '').split(',').map(s => s.trim()).filter(Boolean)

export function loadConfig() {
  const production = process.env.NODE_ENV === 'production'
  const email = process.env.ACS_CONNECTION_STRING
    ? { connectionString: process.env.ACS_CONNECTION_STRING, sender: required('ACS_SENDER') }
    : null
  if (production && !email) throw new Error('ACS_CONNECTION_STRING is required in production')
  const monthlyCapUsd = Number(process.env.MONTHLY_CAP_USD || 3)
  if (Number.isNaN(monthlyCapUsd)) throw new Error('MONTHLY_CAP_USD must be a number')
  return {
    port: Number(process.env.PORT ?? 3001),
    databaseUrl: required('DATABASE_URL'),
    codePepper: required('CODE_PEPPER'),
    adminEmails: list('ADMIN_EMAILS').map(e => e.toLowerCase()),
    allowedOrigins: list('ALLOWED_ORIGINS'),
    trustProxy: production, // App Service puts one proxy in front of us
    anthropicApiKey: required('ANTHROPIC_API_KEY'),
    monthlyCapUsd, // 0 switches paid parsing off
    email, // null = print codes in the terminal (development only)
  }
}
