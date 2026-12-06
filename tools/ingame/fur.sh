# Ears and tails in game: every style in bold colours (front, back), then the tail in motion:
# sprinting away (lifted, trailing, ears back), turning (banked), sneaking (dropped) and a jump.
P=VoidTester
cmd "gamerule doDaylightCycle false"
cmd "time set 6000"
cmd "tp $P 0.5 -60 0.5 180 0"
key F1
look() { cat > "$G/config/voidscar-cosmetics.json"; sleep 3; }
look <<EOF2
{"api":"","uuid":"$UUID","items":{
 "ears":{"on":true,"style":"fox","color":"#e8833a","inner":"#f472b6"},
 "tail":{"on":true,"style":"fluffy","color":"#e8833a","tip":"#fdf4e7"}}}
EOF2
key F5; key F5
shot a-fox-front 2
key F5; key F5
shot a-fox-back 2
key F5
look <<EOF2
{"api":"","uuid":"$UUID","items":{
 "ears":{"on":true,"style":"lynx","color":"#b8956a","inner":"#f3e6d4"},
 "tail":{"on":true,"style":"nine","color":"#f2d7a8","tip":"#22d3ee"}}}
EOF2
shot b-lynx-front 2
key F5; key F5
shot b-nine-back 2
key F5
look <<EOF2
{"api":"","uuid":"$UUID","items":{
 "ears":{"on":true,"style":"wolf","color":"#6b6f7a","inner":"#d9d4cf"},
 "tail":{"on":true,"style":"twin","color":"#f8fafc","tip":"#a855f7"}}}
EOF2
shot c-wolf-front 2
key F5; key F5
shot c-twin-back 2
look <<EOF2
{"api":"","uuid":"$UUID","items":{
 "ears":{"on":true,"style":"fox","color":"#1f1a2b","inner":"#f9a8d4"},
 "tail":{"on":true,"style":"sleek","color":"#1f1a2b","tip":"#1f1a2b"}}}
EOF2
shot d-sleek-back 2
# motion, seen from behind: sprint forward, then a turn, then sneak, then a jump
xdotool keydown ctrl; xdotool keydown w; sleep 1.2
shot e-sprint 0
xdotool mousemove_relative --sync 220 0; sleep 0.15
shot f-turn 0
xdotool keyup w; xdotool keyup ctrl; sleep 1.5
xdotool keydown shift; sleep 1.2
shot g-sneak 0
xdotool keyup shift; sleep 1
xdotool key space; sleep 0.35
shot h-jump 0
sleep 1.2
shot i-landed 0
