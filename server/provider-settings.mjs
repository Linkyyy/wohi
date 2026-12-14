import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { createDeepSeek, LookupError } from './deepseek.mjs';

const REDIS_KEY = 'woji:deepseek:settings:v1';

export function openRedisSettings({
  url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
  token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
  request = fetch
} = {}) {
  if (!url || !token) return null;
  const endpoint = URL.parse(url);
  if (!endpoint || endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return null;
  async function command(args) {
    const response = await request(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(3500),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args)
    });
    if (!response.ok) throw new Error('Settings store unavailable');
    const body = await response.json();
    if (body.error) throw new Error('Settings store rejected the operation');
    return body.result;
  }
  return {
    name: 'Redis',
    read: () => command(['GET', REDIS_KEY]),
    write: value => command(['SET', REDIS_KEY, value])
  };
}

export function createProviderSettings({
  store,
  secret = process.env.WOJI_CONFIG_SECRET || process.env.WOJI_ADMIN_PASSWORD,
  environmentKey = process.env.DEEPSEEK_API_KEY,
  defaultModel = process.env.DEEPSEEK_MODEL || 'deepseek-chat',
  baseUrl = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'
} = {}) {
  const encryptionKey = store && secret ? scryptSync(secret, 'woji-provider-settings-v1', 32) : null;
  const writable = Boolean(encryptionKey);

  async function read() {
    if (!writable) return null;
    const stored = await store.read();
    if (!stored) return null;
    const [iv, tag, content] = stored.split('.').map(part => Buffer.from(part, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(content), decipher.final()]);
    return JSON.parse(plaintext.toString('utf8'));
  }

  async function write(data) {
    if (!writable) throw new LookupError(503, 'admin_storage', '保存配置需要可写的后台存储。');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
    await store.write([iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.'));
  }

  function effective(saved) {
    return {
      key: saved?.disabled ? '' : (saved?.apiKey || environmentKey?.trim() || ''),
      model: saved?.model || defaultModel
    };
  }

  function describe(saved) {
    const active = effective(saved);
    return {
      configured: Boolean(active.key),
      model: active.model,
      writable,
      storage: store?.name ?? null
    };
  }

  return {
    async status() {
      return describe(await read());
    },
    async update(input) {
      const model = typeof input?.model === 'string' ? input.model.trim() : '';
      const apiKey = typeof input?.apiKey === 'string' ? input.apiKey.trim() : '';
      if (!/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(model)) {
        throw new LookupError(400, 'admin_model', '请输入有效的模型名称。');
      }
      if (apiKey && (apiKey.length > 300 || /[^!-~]/.test(apiKey))) {
        throw new LookupError(400, 'admin_api_key', '请输入有效的 API 密钥。');
      }
      const previous = apiKey ? null : await read();
      const saved = { apiKey: apiKey || previous?.apiKey || '', model };
      if (!effective(saved).key) throw new LookupError(400, 'admin_api_key', '请填写 API 密钥。');
      await write(saved);
      return describe(saved);
    },
    async disable() {
      const saved = { disabled: true };
      await write(saved);
      return describe(saved);
    },
    async resolveGenerate() {
      try {
        return createDeepSeek({ ...effective(await read()), baseUrl });
      } catch {
        throw new LookupError(503, 'ai_unavailable', '智能释义暂不可用，请稍后重试。');
      }
    }
  };
}
