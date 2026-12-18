// Express adapter. Mount after your authenticated app session middleware.
// Deliberately fail closed until authentication and a shared rate limiter are supplied.
export function mirrorSessionRoute({apiKey, allowedOrigin, authorize, consumeQuota, request = fetch}) {
  if(!apiKey || !allowedOrigin || typeof authorize !== 'function' || typeof consumeQuota !== 'function')
    throw new Error('Configure API key, exact origin, authorization and quota enforcement.');
  return async function(req, res) {
    res.set('Cache-Control','no-store');
    if(req.get('origin') !== allowedOrigin) return res.status(403).json({error:'origin_denied'});
    const user = await authorize(req);
    if(!user) return res.status(401).json({error:'sign_in_required'});
    if(req.body?.capability !== 'tryon' || typeof req.body?.queue !== 'boolean')
      return res.status(400).json({error:'invalid_session_options'});
    const key = req.get('idempotency-key') || '';
    if(!/^[A-Za-z0-9_-]{8,128}$/.test(key)) return res.status(400).json({error:'invalid_request_key'});
    if(!await consumeQuota(user, key)) return res.status(429).json({error:'rate_limited'});
    try {
      const response = await request('https://api.ikawn.com/v1/sessions', {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(25000),
        headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':key},
        body:JSON.stringify({capability:'tryon',queue:req.body.queue})
      });
      const payload = await response.json();
      if(!response.ok) return res.status(response.status === 429 ? 429 : 502).json({error:'session_unavailable'});
      return res.status(response.status).json(payload);
    } catch {
      return res.status(502).json({error:'session_service_unavailable'});
    }
  };
}
