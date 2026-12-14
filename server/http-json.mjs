import { LookupError } from './deepseek.mjs';

const BODY_LIMIT = 2048;

export function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

export async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
    throw new LookupError(415, 'invalid_type', '请求格式应为 JSON。');
  }
  const tooLarge = () => new LookupError(413, 'body_limit', '请求内容过长。');
  if (Number(request.headers['content-length']) > BODY_LIMIT) throw tooLarge();
  if ('body' in request) {
    let body;
    try {
      body = request.body;
    } catch {
      throw new LookupError(400, 'invalid_json', '无法读取请求内容。');
    }
    if (Buffer.byteLength(JSON.stringify(body) ?? '') > BODY_LIMIT) throw tooLarge();
    return body;
  }
  const parts = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw tooLarge();
    parts.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new LookupError(400, 'invalid_json', '无法读取请求内容。');
  }
}
