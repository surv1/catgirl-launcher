# Your exact colours, in game: bold, easy-to-tell hex colours on every piece (front, then back),
# to put side by side with the launcher's studio showing the same loadout.
P=VoidTester
cmd "gamerule doDaylightCycle false"
cmd "time set 6000"
cmd "tp $P 0.5 -60 0.5 180 0"
key F1
look() { cat > "$G/config/voidscar-cosmetics.json"; sleep 3; }
look <<EOF
{"api":"","uuid":"$UUID","items":{
 "horns":{"on":true,"style":"ram","color":"#2563eb","tip":"#facc15","glow":80},
 "scarf":{"on":true,"style":"void","color":"#dc2626","trim":"#22c55e","glow":80},
 "wings":{"on":true,"style":"fallen","color":"#db2777","glow":80},
 "aura":{"on":true,"style":"embers","color":"#f97316","accent":"#06b6d4","glow":80}}}
EOF
key F5; key F5
shot a-front 2
key F5; key F5
shot a-back 2
key F5          # third person, facing the camera again
look <<EOF
{"api":"","uuid":"$UUID","items":{
 "cloak":{"on":true,"style":"rift","color":"#0ea5e9","trim":"#f43f5e","glow":80},
 "wings":{"on":true,"style":"seraph","color":"#fde047","glow":80},
 "visor":{"on":true,"style":"shard","color":"#111827","lens":"#10b981","glow":80},
 "crown":{"on":true,"style":"halo","color":"#ffffff","glow":80}}}
EOF
shot b-front 2
key F5; key F5
shot b-back 2
