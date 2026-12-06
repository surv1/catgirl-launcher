# Cracked / offline-mode server (this test server is one: online-mode=false). The game calls you
# VoidTester with an "OfflinePlayer:" UUID, but the launcher signed you in as your real account (ME
# below), and other Voidscar players are only known by name. A stand-in service answers lookups and
# runs the live room: Alex is found by name, Steve only through the live room's names.
ME=11111111-2222-4333-8444-555555555555
pip install --quiet websockets==13.1 >/dev/null 2>&1 || pip install --quiet --break-system-packages websockets==13.1 >/dev/null 2>&1
OUT="$OUT" python3 "$HERE/cracked-service.py" > "$OUT/service.err" 2>&1 &
sleep 2
cat > config/voidscar-cosmetics.json <<JSON
{"api":"http://127.0.0.1:8787","uuid":"$ME",
 "live":{"url":"ws://127.0.0.1:8788/v1/live","token":"test-pass","expires":9999999999999},
 "items":{
 "scarf":{"on":true,"style":"tattered","color":"#120e1f","trim":"#c026d3","glow":85},
 "horns":{"on":true,"style":"swept","color":"#1a1524","tip":"#c026d3","glow":80},
 "wings":{"on":true,"style":"fallen","color":"#2e2442","glow":80},
 "emotes":{"color":"#9333ea","accent":"#c026d3","glow":85}}}
JSON
