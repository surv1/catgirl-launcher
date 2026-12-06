"""A stand-in Voidscar service for the cracked-server test: the cosmetics lookup (by UUID and by name)
and the live room. Everything it is asked and told is written to $OUT/service.log."""
import asyncio, json, os, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
import websockets
from websockets.asyncio.server import serve

OUT = os.environ.get('OUT', '.')
LOG = open(os.path.join(OUT, 'service.log'), 'a', buffering=1)
def log(*a): LOG.write(time.strftime('%H:%M:%S ') + ' '.join(str(x) for x in a) + '\n')

ALEX = 'aaaaaaaabbbb4ccc8dddeeeeeeeeeeee'   # Alex's "real" account (found by name over HTTP)
STEVE = '123456789abc4def8123456789abcdef'  # Steve's (found only by the name the live room gives)
ALEX_LOOK = {"wings": {"on": True, "style": "seraph", "color": "#f5d061", "glow": 90},
             "ears": {"on": True, "style": "fox", "color": "#e8833a", "inner": "#f6c9b3"},
             "tail": {"on": True, "style": "nine", "color": "#f2d7a8", "tip": "#22d3ee"}}
STEVE_LOOK = {"horns": {"on": True, "style": "swept", "color": "#1a1524", "tip": "#22d3ee", "glow": 90},
              "cloak": {"on": True, "style": "rift", "color": "#0e2a3a", "trim": "#22d3ee", "glow": 80},
              "aura": {"on": True, "style": "runes", "color": "#22d3ee", "accent": "#a5f3fc", "glow": 80}}

class Api(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        u = urlparse(self.path); q = parse_qs(u.query)
        log('GET', self.path)
        out = {}
        if u.path == '/v1/cosmetics':
            uuids = (q.get('uuids', [''])[0]).split(',')
            names = [n for n in (q.get('names', [''])[0]).split(',') if n]
            if ALEX in uuids: out[ALEX] = ALEX_LOOK
            if names:
                out['names'] = {}
                if 'alex' in names: out['names']['alex'] = ALEX; out[ALEX] = ALEX_LOOK
        elif u.path == '/api/ban-status':
            out = {"banned": False, "reason": "", "expiresAt": None}
        body = json.dumps(out).encode()
        self.send_response(200); self.send_header('content-type', 'application/json'); self.send_header('content-length', str(len(body))); self.end_headers(); self.wfile.write(body)

async def room(ws):
    log('LIVE connect', ws.request.path)
    await ws.send(json.dumps({"t": "peers", "looks": {STEVE: STEVE_LOOK}, "names": {STEVE: "Steve"}}))
    async def talk():
        n = 0
        while True:
            await asyncio.sleep(3)
            n += 1
            # no name for Alex here: the game has to find him by name over HTTP first
            await ws.send(json.dumps({"t": "emote", "u": ALEX, "id": "wave" if n % 2 else "backflip", "at": int(time.time() * 1000)}))
            await ws.send(json.dumps({"t": "emote", "u": STEVE, "n": "Steve", "id": "crimson-salute" if n % 2 else "wave", "at": int(time.time() * 1000)}))
            log('LIVE sent emotes', n)
    task = asyncio.create_task(talk())
    try:
        async for m in ws: log('LIVE got', m[:300])
    except websockets.ConnectionClosed: pass
    finally: task.cancel(); log('LIVE closed')

async def main():
    threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', 8787), Api).serve_forever, daemon=True).start()
    async with serve(room, '127.0.0.1', 8788):
        log('service up'); await asyncio.Future()

asyncio.run(main())
