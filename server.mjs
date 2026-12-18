import express from 'express';
import {build} from 'esbuild';
import {mirrorSessionRoute} from './session-route.mjs';

const host = '127.0.0.1:4173';
const origin = 'http://' + host;
const apiKey = process.env.IKAWN_API_KEY?.trim();
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (req.get('host') !== host) return res.sendStatus(403);
  res.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'");
  next();
});
const result = await build({entryPoints:['main.jsx'], bundle:true, format:'esm',
  minify:true, write:false, define:{'process.env.NODE_ENV':'"production"'}});
app.get('/', (_,res) => res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Live try-on · iKawn Mirror</title><link rel="stylesheet" href="/style.css"></head>
<body><main id="root" data-ready="${Boolean(apiKey)}"></main><script type="module" src="/main.js"></script></body></html>`));
app.get('/main.js', (_,res) => res.type('js').send(result.outputFiles[0].text));
app.get('/style.css', (_,res) => res.sendFile('style.css',{root:import.meta.dirname}));
const garments = new Set(['ivory-satin-v-neck-blouse','light-blue-oxford-shirt']);
app.get('/sample/:id', async (req,res) => {
  if (!garments.has(req.params.id)) return res.sendStatus(404);
  try {
    const image = await fetch('https://platform.ikawn.com/samples/mirror-oct-2026-'+req.params.id+'.jpg',
      {redirect:'error',signal:AbortSignal.timeout(8000)});
    if (!image.ok || !image.headers.get('content-type')?.startsWith('image/jpeg')) throw Error();
    res.type('jpg').set('Cache-Control','public, max-age=3600').send(Buffer.from(await image.arrayBuffer()));
  } catch { res.sendStatus(502); }
});
// Local development only. A shared deployment needs authenticated users and a durable per-user quota.
const attempts = new Map();
if (apiKey) app.post('/api/mirror/session', express.json({limit:'2kb'}), mirrorSessionRoute({
  apiKey, allowedOrigin:origin,
  authorize: req => req.socket.remoteAddress === '127.0.0.1' && req.is('application/json'),
  consumeQuota: (_,key) => {
    for (const [id,time] of attempts) if (Date.now()-time >= 60000) attempts.delete(id);
    if (attempts.has(key)) return true;
    if (attempts.size >= 3) return false;
    attempts.set(key, Date.now());
    return true;
  }
}));
app.listen(4173,'127.0.0.1',()=>console.log('Open',origin));
