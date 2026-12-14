#!/usr/bin/env python3
"""One-time setup: log in to Spotify, deploy the Worker, store the keys as Worker secrets."""
import base64, getpass, json, secrets, shutil, subprocess, sys, webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen

REDIRECT = "http://127.0.0.1:8888/callback"
SCOPE = "user-read-currently-playing user-read-recently-played"
HERE = Path(__file__).parent

if not shutil.which("npx"):
    sys.exit("Node.js is needed first: https://nodejs.org")

client_id = input("Spotify Client ID: ").strip()
client_secret = getpass.getpass("Spotify Client secret (hidden while you paste): ").strip()
state = secrets.token_urlsafe(16)
result = {}

class Callback(BaseHTTPRequestHandler):
    def do_GET(self):
        query = parse_qs(urlparse(self.path).query)
        if query.get("state") == [state]:
            result["code"] = query.get("code", [""])[0]
            result["done"] = True
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"Done. Go back to the terminal.")

    def log_message(self, *args):
        pass

server = HTTPServer(("127.0.0.1", 8888), Callback)
url = "https://accounts.spotify.com/authorize?" + urlencode(
    {"client_id": client_id, "response_type": "code", "redirect_uri": REDIRECT, "scope": SCOPE, "state": state}
)
print("Opening Spotify in your browser. If nothing opens, visit:\n" + url)
webbrowser.open(url)
while not result.get("done"):
    server.handle_request()
server.server_close()
if not result["code"]:
    sys.exit("Spotify login was not approved.")

request = Request(
    "https://accounts.spotify.com/api/token",
    data=urlencode({"grant_type": "authorization_code", "code": result["code"], "redirect_uri": REDIRECT}).encode(),
    headers={"Authorization": "Basic " + base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()},
)
with urlopen(request) as response:
    refresh_token = json.load(response)["refresh_token"]

print("\nDeploying the Worker (Cloudflare may ask you to log in)...")
subprocess.run(["npx", "--yes", "wrangler", "deploy"], cwd=HERE, check=True)
subprocess.run(
    ["npx", "--yes", "wrangler", "secret", "bulk"],
    cwd=HERE, check=True, text=True,
    input=json.dumps({
        "SPOTIFY_CLIENT_ID": client_id,
        "SPOTIFY_CLIENT_SECRET": client_secret,
        "SPOTIFY_REFRESH_TOKEN": refresh_token,
    }),
)
print("\nDone. Send Claude the https://...workers.dev address printed above.")
