# On a cracked server: you (offline UUID, real account from the launcher) wear your look; Alex
# (found by name) and Steve (named by the live room) wear theirs and play the emotes the live room
# sends for their real UUIDs.
P=VoidTester
cmd "gamerule doDaylightCycle false"
cmd "time set 6000"
cmd "tp $P 0.5 -60 0.5 180 8"
cmd "player Alex spawn at -1.5 -60 -3.5 facing 0 0 in minecraft:overworld in creative"
cmd "player Steve spawn at 2.5 -60 -3.5 facing 0 0 in minecraft:overworld in creative"
sleep 6
key F1
for k in 1 2 3 4 5 6; do shot others-$k 0.6; done
# you, seen from the front
key F5; key F5
shot me-front 2
key F5
grep -a "VoidTester\|UUID of player" "$S/server.log" | head -4 > "$OUT/server-ids.txt"
cp "$OUT/service.log" "$OUT/service.txt" 2>/dev/null
