# Voidscar Cosmetics next to Essential: the title screen and pause menu must not overlap Essential's panels.
P=VoidTester
xshot() { n=$((n+1)); import -window root "$OUT/$(printf %02d $n)-$1.png"; log "$1 (X)"; }
shot in-game 3
key Escape
shot pause 2
key Escape; sleep 1
cmd "kick $P Back to the menu"
sleep 3
key Tab; key Return; sleep 2; key Escape; sleep 4
shot title 3
grep -a '\[Voidscar\] widget "' "$G/logs/latest.log" | tail -40 > "$OUT/widgets.txt"
grep -aiE 'voidscar|essential' "$G/logs/latest.log" | grep -aiE 'warn|error|exception|failed' | head -30 > "$OUT/essential-errors.txt"
