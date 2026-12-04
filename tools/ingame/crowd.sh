# Multiplayer cost of Voidscar Cosmetics: 30 Carpet bots around you, walking, with full cosmetics
# (given by the bench hook) and emotes. The mod logs FPS and render-thread allocation every second;
# we compare 20 s with everyone's cosmetics hidden against 20 s with them shown.
P=VoidTester
cmd "tp $P 0 -60 0 0 20"
cmd "gamerule doDaylightCycle false"
cmd "time set 6000"
for i in $(seq 1 30); do
  a=$(( i * 12 )); r=$(( 3 + (i % 10) * 3 ))
  x=$(python3 -c "import math;print(round(math.sin(math.radians($a))*$r,1))"); z=$(python3 -c "import math;print(round(math.cos(math.radians($a))*$r,1))")
  cmd "player bot$i spawn at $x -60 $z facing $(( a + 180 )) 0 in minecraft:overworld in creative"
done
sleep 6
walk() { for i in $(seq 1 30); do [ $((i % 2)) = 0 ] && cmd "player bot$i move $1" || cmd "player bot$i move $2"; done; }
key F5; key F5; sleep 1     # third person facing back: everyone in view
echo '{"looks":false,"emotes":false}' > "$G/config/voidscar-bench.json"
grep -a '\[Voidscar\] bench' "$G/logs/latest.log" | wc -l > /dev/null
echo "== phase off" >> "$OUT/bench.txt"; MARK=$(grep -ac . "$G/logs/latest.log")
for k in 1 2 3 4; do walk left right; sleep 2.5; walk right left; sleep 2.5; done
tail -n +$MARK "$G/logs/latest.log" | grep -a '\[Voidscar\] bench' >> "$OUT/bench.txt"
shot crowd-off 0.5
echo '{"looks":true,"emotes":true}' > "$G/config/voidscar-bench.json"; sleep 2
echo "== phase on" >> "$OUT/bench.txt"; MARK=$(grep -ac . "$G/logs/latest.log")
for k in 1 2 3 4; do walk left right; sleep 2.5; walk right left; sleep 2.5; done
tail -n +$MARK "$G/logs/latest.log" | grep -a '\[Voidscar\] bench' >> "$OUT/bench.txt"
shot crowd-on 0.3
python3 - "$OUT/bench.txt" > "$OUT/bench-summary.txt" <<'PY'
import re, sys, statistics as st
phase, data = None, {}
for line in open(sys.argv[1]):
    if line.startswith('== phase'): phase = line.split()[-1]; data[phase] = []; continue
    m = re.search(r'fps=(\d+) alloc=([\d.]+) frame_max=([\d.]+)', line)
    if m and phase: data[phase].append(tuple(map(float, m.groups())))
for p, rows in data.items():
    rows = rows[3:] or rows   # skip the first seconds of each phase
    if not rows: print(p, 'no samples'); continue
    print(f"{p}: fps median {st.median(r[0] for r in rows):.0f}  min {min(r[0] for r in rows):.0f}  alloc {st.mean(r[1] for r in rows):.1f} MB/s  worst frame {max(r[2] for r in rows):.0f} ms  ({len(rows)} s)")
PY
cat "$OUT/bench-summary.txt"
