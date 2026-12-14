// Returns what xdkof is playing on Spotify. Login uses PKCE, so there is no client secret.
// Visit /login once to connect (again when Spotify expires the login); the token lives in KV.
const CLIENT_ID = '003ddc6cc530401384ff3644b3f70bd3';
const OWNER = 'vav5ul416dmjkkcx3m2kbmchm';
const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1/me';
const SCOPE = 'user-read-currently-playing user-read-recently-played';
let cached = { body: '', expires: 0 };

const b64url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(48)));

async function requestToken(params) {
  const res = await fetch(`${ACCOUNTS}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  return res.json();
}

// Spotify may rotate the refresh token on every refresh, so always keep the newest one.
const saveToken = (env, data, previous) =>
  env.KV.put('token', JSON.stringify({
    access: data.access_token,
    refresh: data.refresh_token || previous,
    expires: Date.now() + (data.expires_in - 60) * 1000,
  }));

async function accessToken(env) {
  const saved = await env.KV.get('token', 'json');
  if (!saved) throw new Error('not connected, visit /login');
  if (Date.now() < saved.expires) return saved.access;
  const data = await requestToken({ grant_type: 'refresh_token', refresh_token: saved.refresh });
  await saveToken(env, data, saved.refresh);
  return data.access_token;
}

async function nowPlaying(env) {
  const headers = { Authorization: `Bearer ${await accessToken(env)}` };
  const shape = (item, playing) => ({
    playing,
    track: item.name,
    artist: item.artists.map((a) => a.name).join(', '),
  });

  const current = await fetch(`${API}/player/currently-playing`, { headers });
  if (current.status === 200) {
    const data = await current.json();
    if (data.item?.artists) return shape(data.item, data.is_playing);
  } else if (current.status !== 204) {
    throw new Error(`currently-playing ${current.status}`);
  }

  const recent = await fetch(`${API}/player/recently-played?limit=1`, { headers });
  if (!recent.ok) throw new Error(`recently-played ${recent.status}`);
  const last = (await recent.json()).items?.[0];
  return last ? shape(last.track, false) : { playing: false };
}

async function login(url) {
  const state = random();
  const verifier = random();
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: 'code',
    redirect_uri: `${url.origin}/callback`,
    scope: SCOPE,
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  });
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${ACCOUNTS}/authorize?${query}`,
      'Set-Cookie': `pkce=${state}.${verifier}; HttpOnly; Secure; SameSite=Lax; Path=/callback; Max-Age=600`,
    },
  });
}

async function callback(request, url, env) {
  const [state, verifier] = (request.headers.get('Cookie')?.match(/pkce=([\w.-]+)/)?.[1] || '').split('.');
  const code = url.searchParams.get('code');
  if (!code || !state || url.searchParams.get('state') !== state) {
    return new Response('Login failed. Open /login and try again.', { status: 400 });
  }
  const data = await requestToken({
    grant_type: 'authorization_code',
    code,
    redirect_uri: `${url.origin}/callback`,
    code_verifier: verifier,
  });
  // Only the site owner's account may connect, so a stranger cannot replace the song shown.
  const me = await fetch(API, { headers: { Authorization: `Bearer ${data.access_token}` } });
  if (!me.ok || (await me.json()).id !== OWNER) return new Response('Not the owner account.', { status: 403 });
  await saveToken(env, data);
  return new Response('Connected. You can close this tab.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
    try {
      if (url.pathname === '/login') return await login(url);
      if (url.pathname === '/callback') return await callback(request, url, env);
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
