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
  return {
    port: Number(process.env.PORT ?? 3001),
    databaseUrl: required('DATABASE_URL'),
    codePepper: required('CODE_PEPPER'),
    adminEmails: list('ADMIN_EMAILS').map(e => e.toLowerCase()),
    allowedOrigins: list('ALLOWED_ORIGINS'),
    trustProxy: production, // App Service puts one proxy in front of us
    email, // null = print codes in the terminal (development only)
  }
}
