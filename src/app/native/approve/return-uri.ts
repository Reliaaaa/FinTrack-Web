/** Validate the broker response before sending the browser to the desktop loopback listener. */
export function nativeCallbackUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 512) return undefined;
  try {
    const url = new URL(value);
    const code = url.searchParams.getAll('code');
    const state = url.searchParams.getAll('state');
    const keys = [...url.searchParams.keys()];
    const port = Number(url.port);
    if (
      url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
      !url.port || !Number.isInteger(port) || port < 1 || port > 65535 ||
      url.username || url.password || url.pathname !== '/callback' || url.hash ||
      code.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(code[0]) ||
      state.length !== 1 || !/^[A-Za-z0-9_-]{32,128}$/.test(state[0]) ||
      keys.length !== 2 || keys.some(key => key !== 'code' && key !== 'state')
    ) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

/** Consume the JSON response from the consent endpoint and navigate to its checked callback. */
export async function approveNativeReturn(
  response: Pick<Response, 'ok' | 'json'>,
  navigate: (url: string) => void,
): Promise<void> {
  const body = await response.json().catch(() => ({})) as { error?: unknown; redirectUri?: unknown };
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'Persetujuan gagal.');
  }
  const callback = nativeCallbackUrl(body.redirectUri);
  if (!callback) throw new Error('Alamat callback desktop tidak valid.');
  navigate(callback);
}
