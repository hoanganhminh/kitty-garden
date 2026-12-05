import { sanitizeMusicQuery, searchYoutubeMusic } from '../src/systems/ytMusic.ts';

interface Env {
  ASSETS: { fetch: (input: Request) => Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/ytm/search') {
      return searchResponse(url);
    }
    return env.ASSETS.fetch(request);
  },
};

async function searchResponse(url: URL): Promise<Response> {
  const query = sanitizeMusicQuery(url.searchParams.get('q') ?? '');
  if (!query) {
    return Response.json({ tracks: [] });
  }
  try {
    const tracks = await searchYoutubeMusic(query);
    return Response.json({ tracks }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ tracks: [], error: 'search_failed' }, { status: 502 });
  }
}
