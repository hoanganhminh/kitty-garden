import { sanitizeMusicQuery, searchYoutubeMusic } from '../systems/ytMusic.ts';

const JSON_HEADERS = { 'Cache-Control': 'no-store' };

/**
 * Vercel compiles `/api` to plain JavaScript and then Node loads it.
 * A `.ts` import crashes that process (`FUNCTION_INVOCATION_FAILED`), so the
 * build bundles this file to `api/ytm/search.js` with the search code inlined.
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

export default { fetch: GET };
