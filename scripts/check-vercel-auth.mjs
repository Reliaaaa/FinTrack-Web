// Online deployments need a canonical origin and a working email configuration.
if (process.env.VERCEL_ENV === 'production' || process.env.DATABASE_URL) {
  const required = ['DATABASE_URL', 'APP_URL', 'BETTER_AUTH_SECRET', 'RESEND_API_KEY', 'RESET_FROM_EMAIL'];
  const missing = required.filter(key => !process.env[key]?.trim());
  if (missing.length) throw new Error(`Set these Vercel environment variables before deployment: ${missing.join(', ')}`);

  const origin = URL.parse(process.env.APP_URL);
  if (!origin || origin.protocol !== 'https:' || origin.pathname !== '/' || origin.username || origin.password || origin.search || origin.hash) {
    throw new Error('APP_URL must be the canonical HTTPS origin, with no path or query.');
  }
  if (process.env.BETTER_AUTH_SECRET.trim().length < 32) throw new Error('BETTER_AUTH_SECRET must be at least 32 characters.');
}
