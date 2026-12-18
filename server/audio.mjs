// Mobile media players may probe the first bytes before requesting the file.
export function sendAudio(request, response, contents, type = 'audio/mpeg') {
  response.setHeader('Content-Type', type);
  response.setHeader('Accept-Ranges', 'bytes');
  response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  const size = contents.length;
  const range = request.method === 'GET' && /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start > end) {
      response.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return response.end();
    }
    response.statusCode = 206;
    response.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    contents = contents.subarray(start, end + 1);
  }
  response.setHeader('Content-Length', contents.length);
  response.end(request.method === 'HEAD' ? undefined : contents);
}
