// Returns what xdkof is playing on Spotify. Keys live in Worker secrets, never in this file.
const API = 'https://api.spotify.com/v1/me/player';
let token = { value: '', expires: 0 };
let cached = { body: '', expires: 0 };

async function accessToken(env) {
  if (Date.now() < token.expires) return token.value;
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: env.SPOTIFY_REFRESH_TOKEN }),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  const data = await res.json();
  token = { value: data.access_token, expires: Date.now() + (data.expires_in - 60) * 1000 };
  return token.value;
}

async function nowPlaying(env) {
  const headers = { Authorization: `Bearer ${await accessToken(env)}` };
  const shape = (item, playing) => ({
    playing,
    track: item.name,
    artist: item.artists.map((a) => a.name).join(', '),
  });

  const current = await fetch(`${API}/currently-playing`, { headers });
  if (current.status === 200) {
    const data = await current.json();
    if (data.item) return shape(data.item, data.is_playing);
  } else if (current.status !== 204) {
    throw new Error(`currently-playing ${current.status}`);
  }

  const recent = await fetch(`${API}/recently-played?limit=1`, { headers });
  if (!recent.ok) throw new Error(`recently-played ${recent.status}`);
  const last = (await recent.json()).items?.[0];
  return last ? shape(last.track, false) : { playing: false };
}

export default {
  async fetch(request, env) {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
    try {
      // Visitors share one answer for 15s, so traffic does not multiply Spotify calls.
      if (Date.now() >= cached.expires) {
        cached = { body: JSON.stringify(await nowPlaying(env)), expires: Date.now() + 15000 };
      }
      return new Response(cached.body, { headers });
    } catch (error) {
      console.error(error.message);
      return new Response('{"error":"unavailable"}', { status: 502, headers });
    }
  },
};
