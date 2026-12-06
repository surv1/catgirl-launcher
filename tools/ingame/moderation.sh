# Voidscar staff kick and ban (sent from the admin console). Uses the test trigger
# (config/voidscar-test-moderation.json), which goes through exactly what a live "moderation" message does.
# A ban takes you out of the server and locks the game to the banned screen: Esc, the title screen and
# everything else lead back to it.
P=VoidTester
shot in-game 3
UNTIL=$(( ($(date +%s) + 86400 + 3725) * 1000 ))
echo "{\"ban\":true,\"reason\":\"Offensive cape picture (second warning)\",\"until\":$UNTIL}" > "$G/config/voidscar-test-moderation.json"
shot banned 3
key Escape; key Escape
shot banned-after-escape 1.5
# try to get out: Minecraft's own shortcut for the title screen doesn't exist, so open the pause menu key and chat
key t; sleep 0.5; key Escape
shot banned-after-keys 1.5
cp "$G/config/voidscar-ban.json" "$OUT/voidscar-ban.json" 2>/dev/null
grep -a "Banned from Voidscar\|ban has been lifted" "$G/logs/latest.log" | tail -5 > "$OUT/moderation.txt"
grep -a 'widget "Quit Game"' "$G/logs/latest.log" | tail -1 >> "$OUT/moderation.txt"
