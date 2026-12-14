import { LookupError } from './deepseek.mjs';

export function openD1({
  account = process.env.CLOUDFLARE_ACCOUNT_ID,
  database = process.env.WOHI_D1_DATABASE_ID,
  token = process.env.CLOUDFLARE_API_TOKEN,
  request = fetch
} = {}) {
  if (!account && !database && !token) return null;
  if (!/^[0-9a-f]{32}$/i.test(account ?? '') || !/^[\da-f-]{36}$/i.test(database ?? '') || !token) {
    return async () => { throw new LookupError(503, 'd1_config', 'Cloudflare D1 配置不完整。'); };
  }
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${database}/query`;
  return async (sql, params = []) => {
    try {
      const response = await request(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql, params }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000)
      });
      const data = await response.json();
      if (response.ok && data.success && data.result?.[0]?.success) return data.result[0].results;
    } catch {
      // The provider response can contain connection or account details.
    }
    throw new LookupError(503, 'd1_unavailable', 'Cloudflare D1 暂不可用，请稍后重试。');
  };
}
