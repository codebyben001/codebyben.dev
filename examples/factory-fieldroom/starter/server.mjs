import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createSchedule, ensureMember, equipment, members, ScheduleError } from './schedule.mjs';

const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
]);
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16_384) throw new ScheduleError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ScheduleError(400, 'Invalid JSON body.'); }
}

export function createFieldroomServer() {
  const schedule = createSchedule();
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (req.method === 'GET') {
        if (path === '/api/members') return json(res, 200, members);
        if (path === '/api/equipment') return json(res, 200, equipment);
        if (path === '/api/reservations') return json(res, 200, schedule.list());
        if (publicFiles.has(path)) {
          const [name, type] = publicFiles.get(path);
          const data = await readFile(new URL(`./public/${name}`, import.meta.url));
          res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
          return res.end(data);
        }
      }
      if (req.method === 'POST' && path === '/api/reservations') {
        const memberId = ensureMember(req.headers['x-demo-member']);
        return json(res, 201, schedule.reserve(memberId, await readJson(req)));
      }
      const idMatch = path.match(/^\/api\/reservations\/([a-z0-9-]+)$/);
      if (req.method === 'DELETE' && idMatch) {
        return json(res, 200, schedule.cancel(req.headers['x-demo-member'], idMatch[1]));
      }
      return json(res, 404, { error: 'Not found.' });
    } catch (error) {
      if (error instanceof ScheduleError) return json(res, error.status, { error: error.message });
      console.error(error);
      return json(res, 500, { error: 'Unexpected server error.' });
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 4173);
  createFieldroomServer().listen(port, '127.0.0.1', () => console.log(`Fieldroom listening at http://127.0.0.1:${port}`));
}
