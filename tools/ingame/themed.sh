# Voidscar Cosmetics: pause menu, theme switch, emote wheel + an emote, title screen with the theme
# hot-reloaded from the file, the Voidscar screen, and the loading screen (F3+T).
P=VoidTester
where() { grep -a '\[Voidscar\] widget "' "$G/logs/latest.log" | grep -aF "widget \"$1" | tail -1 | sed -E 's/.*" (-?[0-9]+) (-?[0-9]+) ([0-9]+) ([0-9]+).*/\1 \2 \3 \4/'; }
btn() { local r; r=$(where "$1"); if [ -z "$r" ]; then log "no button \"$1\""; return 1; fi; set -- $r; click $(( $1 + $3 / 2 )) $(( $2 + $4 / 2 )); }
xshot() { n=$((n+1)); import -window root "$OUT/$(printf %02d $n)-$1.png"; log "$1 (X)"; }
cmd "tp $P 0 -60 0 0 0"
shot in-game 2
key F5; key F5; sleep 1          # third person, from the front
shot front-look 1
key F5
key Escape
shot pause-amethyst 1.5
tb() { local r; r=$(where "◆ Voidscar Amethyst"); [ -z "$r" ] && { log "no theme button"; return 1; }; set -- $r; click $(( $1 + $3 / 2 )) $(( $2 + $4 / 2 )); }
tb && shot pause-crimson 1.5     # the theme button cycles: Crimson, Abyssal, Obsidian, Amethyst
tb; tb; shot pause-obsidian 1.2
tb
key Escape; sleep 1
# the wheel: hold B, point at the top slot (Wave), let go
xdotool mousemove --window "$WID" 640 360
xdotool keydown b; sleep 1.2
xdotool mousemove --window "$WID" 640 230; sleep 0.6
xshot wheel
xdotool mousemove --window "$WID" 640 200; sleep 0.3
xdotool keyup b; sleep 0.8
shot emote-wave 0.3
# backflip from the wheel with the number key
xdotool keydown b; sleep 0.8; xdotool key 3; xdotool keyup b; sleep 0.45
xshot emote-backflip
sleep 2
# Void Rift Summon
xdotool keydown b; sleep 0.8; xdotool key 4; xdotool keyup b; sleep 1.6
xshot emote-rift
sleep 3
key F5; key F5
# the theme file changes while the game runs: it's picked up by itself
cat > "$G/config/voidscar-theme.json" <<'JSON'
{"theme":"abyssal","name":"Abyssal Cyan","primary":"#22d3ee","accent":"#6366f1","particles":"dust","titleScreen":true,"pauseMenu":true,"loadingScreen":true}
JSON
sleep 2
cmd "kick $P Back to the menu"
sleep 3
key Tab; key Return; sleep 2; key Escape; sleep 3
shot title-abyssal 2
cat > "$G/config/voidscar-theme.json" <<'JSON'
{"theme":"crimson","name":"Crimson Rift","primary":"#f43f5e","accent":"#9333ea","particles":"embers","titleScreen":true,"pauseMenu":true,"loadingScreen":true}
JSON
sleep 2.5
shot title-crimson 2
hover 320 205; shot title-hover 0.8
cat > "$G/config/voidscar-theme.json" <<'JSON'
{"theme":"amethyst","name":"Voidscar Amethyst","primary":"#9333ea","accent":"#c026d3","particles":"motes","titleScreen":true,"pauseMenu":true,"loadingScreen":true}
JSON
sleep 2.5
shot title-amethyst 2
btn "Voidscar Cosmetics & Emotes" && shot voidscar-screen 1.5
key Escape; sleep 1
# the loading screen: reload resources (F3+T) and grab frames while it shows
xdotool keydown F3; xdotool key t; xdotool keyup F3
for i in 1 2 3 4 5; do sleep 0.35; xshot loading-$i; done
sleep 6
grep -aiE 'voidscar' "$G/logs/latest.log" | grep -aiE 'warn|error|exception|failed' | head -30 > "$OUT/themed-errors.txt"
