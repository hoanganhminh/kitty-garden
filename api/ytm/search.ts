import { sanitizeMusicQuery, searchYoutubeMusic } from '../../src/systems/ytMusic.ts';

const JSON_HEADERS = { 'Cache-Control': 'no-store' };

/**
 * Vercel does not run the Vite dev middleware or the Cloudflare Worker.
 * This is the same GET /api/ytm/search those two already serve.
 */
export async function GET(request: Request): Promise<Response> {
  const query = sanitizeMusicQuery(new URL(request.url).searchParams.get('q') ?? '');
  if (!query) {
    return Response.json({ tracks: [] }, { headers: JSON_HEADERS });
  }
  try {
    const tracks = await searchYoutubeMusic(query);
    return Response.json({ tracks }, { headers: JSON_HEADERS });
  } catch {
    return Response.json({ tracks: [], error: 'search_failed' }, { status: 502, headers: JSON_HEADERS });
  }
}
