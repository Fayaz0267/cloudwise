import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const port = Number(process.env.PORT || 4173);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

let apiHandler = null;
let apiImportError = null;
try {
  ({ handler: apiHandler } = await import('./backend/src/index.mjs'));
  console.log('CloudWise local Bedrock API loaded.');
} catch (error) {
  apiImportError = error;
  console.warn('CloudWise API dependencies are not installed yet. Run: cd backend && npm install');
}

async function readRequestBody(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Request body is too large. Maximum size is 256 KB.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function handleApi(req, res, pathname) {
  if (!apiHandler) {
    res.writeHead(503, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      message: 'The CloudWise backend dependencies are not installed. Open PowerShell in the project folder, run "cd backend" then "npm install", return to the project root, and restart the server.',
      detail: String(apiImportError?.message || '').slice(0, 180)
    }));
    return;
  }

  let body;
  try {
    body = req.method === 'GET' || req.method === 'OPTIONS' ? undefined : await readRequestBody(req);
  } catch (error) {
    res.writeHead(413, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ message: error.message }));
    return;
  }

  const event = {
    rawPath: pathname,
    path: pathname,
    httpMethod: req.method,
    requestContext: { http: { method: req.method } },
    headers: { host: req.headers.host, origin: req.headers.origin },
    body
  };

  try {
    const result = await apiHandler(event);
    res.writeHead(result.statusCode || 200, result.headers || { 'content-type': 'application/json; charset=utf-8' });
    res.end(result.body || '');
  } catch (error) {
    console.error('Local API route failed:', error);
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ message: 'The local CloudWise API encountered an unexpected error.' }));
  }
}

createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const requestPath = decodeURIComponent(requestUrl.pathname);

    if (requestPath.startsWith('/api/')) {
      await handleApi(req, res, requestPath);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' });
      res.end('Method not allowed');
      return;
    }

    const relative = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
    let filePath = resolve(root, relative);
    if (filePath !== root && !filePath.startsWith(root + sep)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    try {
      if ((await stat(filePath)).isDirectory()) filePath = join(filePath, 'index.html');
    } catch {
      filePath = join(root, 'index.html');
    }

    const content = await readFile(filePath);
    res.writeHead(200, {
      'content-type': types[extname(filePath)] || 'application/octet-stream',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    });
    if (req.method === 'HEAD') res.end();
    else res.end(content);
  } catch (error) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('CloudWise local server error');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`CloudWise is running at http://localhost:${port}`);
  console.log(`Model: ${process.env.BEDROCK_MODEL_ID || 'apac.amazon.nova-lite-v1:0'} | Workload region: ${process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1'}`);
  console.log(`AWS Price List endpoint: ${process.env.AWS_PRICING_API_REGION || 'us-east-1'} | Product location: Asia Pacific (Mumbai)`);
});
