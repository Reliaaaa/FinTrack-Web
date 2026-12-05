import { dash } from '@better-auth/infra';
import { betterAuth } from 'better-auth';
import { appOrigin } from '@/server/auth-providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Keep Dash verification separate from account routes and their database.
function createDashAuth(baseURL: string, secret: string, apiKey: string) {
  return betterAuth({
    baseURL,
    basePath: '/api/auth',
    secret,
    telemetry: { enabled: false },
    plugins: [dash({ apiKey })],
  });
}

let auth: ReturnType<typeof createDashAuth> | undefined;

export async function GET(request: Request) {
  const apiKey = process.env.BETTER_AUTH_API_KEY?.trim();
  const secret = process.env.BETTER_AUTH_SECRET;
  const baseURL = appOrigin(process.env.APP_URL);

  if (!apiKey || !baseURL || !secret || secret.length < 32) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  auth ??= createDashAuth(baseURL, secret, apiKey);
  const response = await auth.handler(request);
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, headers });
}
