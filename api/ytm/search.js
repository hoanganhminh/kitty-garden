// src/systems/ytMusic.ts
var VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
var YTM_SEARCH_URL = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
var YTM_SONG_PARAMS = "EgWKAQIIAWoKEAMQBBAJEAoQBQ==";
var YTM_CLIENT_VERSION = "1.20261130.07.00";
var MAX_QUERY = 80;
var MAX_TRACKS = 12;
function isYtVideoId(value) {
  return VIDEO_ID.test(value);
}
function sanitizeMusicQuery(raw) {
  return raw.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
}
function parseYtMusicSearch(payload) {
  const tracks = [];
  const seen = /* @__PURE__ */ new Set();
  const tabs = arrayAt(field(field(field(payload, "contents"), "tabbedSearchResultsRenderer"), "tabs"));
  for (const tab of tabs) {
    const sections = arrayAt(
      field(field(field(field(tab, "tabRenderer"), "content"), "sectionListRenderer"), "contents")
    );
    for (const section of sections) {
      const items = arrayAt(field(field(section, "musicShelfRenderer"), "contents"));
      for (const item of items) {
        const row = asRecord(field(item, "musicResponsiveListItemRenderer"));
        const track = row ? parseSongRow(row) : null;
        if (!track || seen.has(track.videoId)) continue;
        seen.add(track.videoId);
        tracks.push(track);
        if (tracks.length >= MAX_TRACKS) return tracks;
      }
    }
  }
  return tracks;
}
async function searchYoutubeMusic(query, fetchImpl = fetch) {
  const q = sanitizeMusicQuery(query);
  if (!q) return [];
  const res = await fetchImpl(YTM_SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://music.youtube.com",
      Referer: "https://music.youtube.com/",
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: "WEB_REMIX",
          clientVersion: YTM_CLIENT_VERSION,
          hl: "en",
          gl: "US"
        }
      },
      query: q,
      params: YTM_SONG_PARAMS
    })
  });
  if (!res.ok) {
    throw new Error(`ytm_${res.status}`);
  }
  const json = await res.json();
  return parseYtMusicSearch(json);
}
function parseSongRow(row) {
  const playlistId = stringField(field(row, "playlistItemData"), "videoId");
  const videoId = isYtVideoId(playlistId) ? playlistId : watchIdFromOverlay(field(row, "overlay"));
  if (!isYtVideoId(videoId)) return null;
  const columns = arrayAt(row.flexColumns);
  const titleRuns = runsOfColumn(columns[0]);
  const title = titleRuns.find((text) => text.trim().length > 0)?.trim() ?? "";
  const meta = splitMeta(runsOfColumn(columns[1]));
  return {
    videoId,
    title: title || "Untitled",
    album: meta.album,
    artist: meta.artists.join(", "),
    duration: meta.duration
  };
}
function splitMeta(runs) {
  const artists = [];
  let album = "";
  let duration = "";
  let phase = 0;
  for (const run of runs) {
    if (run.trim() === "\u2022") {
      phase = phase === 0 ? 1 : 2;
      continue;
    }
    const text = run.trim();
    if (!text || text === "," || text === "&") continue;
    if (phase === 0) artists.push(text);
    else if (phase === 1 && !album) album = text;
    else if (phase === 2 && !duration) duration = text;
  }
  return { artists, album, duration };
}
function runsOfColumn(column) {
  const text = field(field(column, "musicResponsiveListItemFlexColumnRenderer"), "text");
  const runs = arrayAt(field(text, "runs"));
  const out = [];
  for (const run of runs) {
    const value = stringField(run, "text");
    if (value) out.push(value);
  }
  return out;
}
function watchIdFromOverlay(overlay) {
  const button = field(
    field(field(overlay, "musicItemThumbnailOverlayRenderer"), "content"),
    "musicPlayButtonRenderer"
  );
  const endpoint = field(field(button, "playNavigationEndpoint"), "watchEndpoint");
  return stringField(endpoint, "videoId");
}
function asRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}
function field(value, key) {
  return asRecord(value)?.[key];
}
function arrayAt(value) {
  return Array.isArray(value) ? value : [];
}
function stringField(value, key) {
  const found = field(value, key);
  return typeof found === "string" ? found : "";
}

// src/server/vercelSearch.ts
var JSON_HEADERS = { "Cache-Control": "no-store" };
async function GET(request) {
  const query = sanitizeMusicQuery(new URL(request.url).searchParams.get("q") ?? "");
  if (!query) {
    return Response.json({ tracks: [] }, { headers: JSON_HEADERS });
  }
  try {
    const tracks = await searchYoutubeMusic(query);
    return Response.json({ tracks }, { headers: JSON_HEADERS });
  } catch {
    return Response.json({ tracks: [], error: "search_failed" }, { status: 502, headers: JSON_HEADERS });
  }
}
var vercelSearch_default = { fetch: GET };
export {
  GET,
  vercelSearch_default as default
};
