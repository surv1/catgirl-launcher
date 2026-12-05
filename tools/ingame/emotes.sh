# Emotes up close: four players in a row in front of you, each starting emotes (the bench hook picks
# them), photographed every 0.4 s, to check limbs stay out of heads and chests and the walk styles look right.
P=VoidTester
cmd "tp $P 0 -60 0 180 10"
cmd "gamerule doDaylightCycle false"
cmd "time set 6000"
for i in 1 2 3 4; do
  x=$(( (i - 1) * 2 - 3 ))
  cmd "player bot$i spawn at $x -60 -4 facing 0 0 in minecraft:overworld in creative"
done
sleep 5
echo '{"looks":true,"emotes":true}' > "$G/config/voidscar-bench.json"; sleep 2
for k in $(seq 1 24); do shot emotes-$k 0.4; done
# then walking towards you and away (walk styles)
echo '{"looks":true,"emotes":false}' > "$G/config/voidscar-bench.json"; sleep 1.5
for i in 1 2 3 4; do cmd "player bot$i move right"; done; sleep 0.6
for k in 1 2 3 4; do shot walk-$k 0.3; done
for i in 1 2 3 4; do cmd "player bot$i stop"; done
grep -a '\[Voidscar\] bench' "$G/logs/latest.log" | tail -12 > "$OUT/bench.txt"
