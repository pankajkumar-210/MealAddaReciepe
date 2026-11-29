// Vercel Serverless Function — narrowly proxies approved Spoonacular routes

export default async function handler(req, res) {
  const API_KEY = process.env.SPOONACULAR_API_KEY;

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!API_KEY) {
    return res.status(500).json({ error: 'API key not configured' });
  }

  const origin = req.headers.origin;
  if (origin) {
    const host = req.headers.host;
    const allowedOrigin = host
      ? `${req.headers['x-forwarded-proto'] === 'http' ? 'http' : 'https'}://${host}`
      : null;
    if (!allowedOrigin || origin !== allowedOrigin) {
      return res.status(403).json({ error: 'Forbidden origin' });
    }
  }

  const { path, ...params } = req.query;

  if (!path) {
    return res.status(400).json({ error: 'Missing "path" parameter' });
  }

  let allowedParams;
  if (path === '/recipes/complexSearch') {
    allowedParams = ['query', 'number', 'addRecipeInformation', 'cuisine', 'diet', 'type', 'maxReadyTime'];
  } else if (path === '/recipes/random') {
    allowedParams = ['number'];
  } else if (/^\/recipes\/[1-9]\d*\/information$/.test(path)) {
    allowedParams = [];
  } else {
    return res.status(400).json({ error: 'Unsupported API route' });
  }

  for (const [key, value] of Object.entries(params)) {
    if (!allowedParams.includes(key) || Array.isArray(value) || typeof value !== 'string') {
      return res.status(400).json({ error: 'Invalid request parameter' });
    }
    if (value.length > 200 || /[\r\n]/.test(value)) {
      return res.status(400).json({ error: 'Invalid request parameter' });
    }
  }

  if (path === '/recipes/complexSearch') {
    if (params.number && (!/^\d+$/.test(params.number) || Number(params.number) > 12 || Number(params.number) < 1)) {
      return res.status(400).json({ error: 'Invalid result count' });
    }
    if (params.maxReadyTime && (!/^\d+$/.test(params.maxReadyTime) || Number(params.maxReadyTime) > 180)) {
      return res.status(400).json({ error: 'Invalid preparation time' });
    }
    if (params.addRecipeInformation && params.addRecipeInformation !== 'true') {
      return res.status(400).json({ error: 'Invalid recipe information parameter' });
    }
  } else if (path === '/recipes/random') {
    if (params.number && params.number !== '1') {
      return res.status(400).json({ error: 'Invalid result count' });
    }
  }

  const url = new URL(`https://api.spoonacular.com${path}`);
  url.searchParams.set('apiKey', API_KEY);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }

  try {
    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(10000),
    });
    res.setHeader('Cache-Control', 'private, max-age=300');
    const data = await response.json();
    res.status(response.status).json(data);
  } catch {
    res.status(500).json({ error: 'Failed to fetch from Spoonacular' });
  }
}
