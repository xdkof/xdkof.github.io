// Returns what xdkof is playing on Spotify. Login uses PKCE, so there is no client secret.
// Visit /login once to connect (again when Spotify expires the login); the token lives in KV.
const CLIENT_ID = '003ddc6cc530401384ff3644b3f70bd3';
const OWNER = 'vav5ul416dmjkkcx3m2kbmchm';
const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1/me';
const SCOPE = 'user-read-currently-playing user-read-recently-played';
let cached = { body: '', expires: 0 };
let activityCache = { body: '', status: 200, expires: 0 };
const CODEFORCES = 'xdkof';
const GITHUB = 'xdkof';
const LEETCODE = 'xdkof';
const CODECHEF = 'xdkof';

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

// Scraped sites can hang, so every request has a deadline; a slow site counts as failed and the rest still show.
const get = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(8000) });

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

// Codeforces: every submission counts as one piece of activity on its day.
async function codeforcesDays() {
  const res = await get(`https://codeforces.com/api/user.status?handle=${CODEFORCES}&from=1&count=5000`);
  if (!res.ok) throw new Error(`codeforces ${res.status}`);
  const data = await res.json();
  if (data.status !== 'OK') throw new Error('codeforces failed');
  const days = {};
  for (const sub of data.result) {
    const day = isoDay(sub.creationTimeSeconds * 1000);
    days[day] = (days[day] || 0) + 1;
  }
  return days;
}

// GitHub: the public contributions calendar. Each day is a cell, and its count sits in a tooltip.
async function githubDays() {
  const res = await get(`https://github.com/users/${GITHUB}/contributions`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`github ${res.status}`);
  return parseGithub(await res.text());
}

export function parseGithub(html) {
  const dateOf = {};
  for (const [tag] of html.matchAll(/<td\b[^>]*>/g)) {
    const date = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    if (date && id) dateOf[id] = date;
  }
  const days = {};
  for (const [, id, count] of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>\s*(\d+) contributions?/g)) {
    if (dateOf[id]) days[dateOf[id]] = Number(count);
  }
  return days;
}

// LeetCode: its public profile has a calendar of submission counts keyed by the day's start in seconds.
async function leetcodeDays() {
  const res = await get('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: 'https://leetcode.com' },
    body: JSON.stringify({
      query: 'query($u: String!) { matchedUser(username: $u) { userCalendar { submissionCalendar } } }',
      variables: { u: LEETCODE },
    }),
  });
  if (!res.ok) throw new Error(`leetcode ${res.status}`);
  const calendar = (await res.json()).data?.matchedUser?.userCalendar?.submissionCalendar;
  if (!calendar) throw new Error('leetcode calendar missing');
  return parseLeetcode(calendar);
}

export function parseLeetcode(calendar) {
  const days = {};
  for (const [seconds, n] of Object.entries(JSON.parse(calendar))) days[isoDay(seconds * 1000)] = n;
  return days;
}

// CodeChef: the profile page carries its daily counts as {"date":"2026-8-26","value":5} entries.
async function codechefDays() {
  const res = await get(`https://www.codechef.com/users/${CODECHEF}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`codechef ${res.status}`);
  return parseCodechef(await res.text());
}

export function parseCodechef(html) {
  const days = {};
  for (const [, y, m, d, n] of html.matchAll(/"date"\s*:\s*"(\d{4})-(\d{1,2})-(\d{1,2})"\s*,\s*"value"\s*:\s*(\d+)/g)) {
    days[`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`] = Number(n);
  }
  if (!Object.keys(days).length) throw new Error('codechef calendar missing');
  return days;
}

// Each day keeps its count per site (cf, gh, lc, cc) so the page can colour days by where the work was.
// A site that fails is skipped so the others still show.
async function activityDays() {
  const names = ['cf', 'gh', 'lc', 'cc'];
  const results = await Promise.allSettled([codeforcesDays(), githubDays(), leetcodeDays(), codechefDays()]);
  if (results.every((r) => r.status === 'rejected')) throw new Error('no activity source');
  const days = {};
  const failed = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      failed.push(names[i]);
      return console.error(r.reason.message);
    }
    for (const [day, n] of Object.entries(r.value)) (days[day] ||= {})[names[i]] = n;
  });
  return { days, failed };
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
      if (url.pathname === '/activity') {
        // Activity changes slowly, so one answer is shared for 5 minutes.
        // A failure is remembered for 30s, so an outage does not send every visitor to all four sites.
        if (Date.now() >= activityCache.expires) {
          try {
            activityCache = { body: JSON.stringify(await activityDays()), status: 200, expires: Date.now() + 5 * 60 * 1000 };
          } catch (error) {
            console.error(error.message);
            activityCache = { body: '{"error":"unavailable"}', status: 502, expires: Date.now() + 30000 };
          }
        }
        return new Response(activityCache.body, { status: activityCache.status, headers });
      }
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
