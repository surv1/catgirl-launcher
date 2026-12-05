# Voidscar staff kick and ban (sent from the admin console): the player is disconnected from the
# server and sees why. Uses the test trigger (config/voidscar-test-moderation.json), which goes
# through exactly what a live "moderation" message does.
P=VoidTester
shot in-game 3
echo '{"ban":false,"reason":"Spamming emotes in the lobby"}' > "$G/config/voidscar-test-moderation.json"
shot kicked 3
grep -a "Kicked by Voidscar Staff\|Banned from Voidscar" "$G/logs/latest.log" | tail -3 > "$OUT/moderation.txt"
UNTIL=$(( ($(date +%s) + 86400) * 1000 ))
echo "{\"ban\":true,\"reason\":\"Offensive cape picture (second warning)\",\"until\":$UNTIL}" > "$G/config/voidscar-test-moderation.json"
shot banned 3
cp "$G/config/voidscar-ban.json" "$OUT/voidscar-ban.json" 2>/dev/null
grep -a "Kicked by Voidscar Staff\|Banned from Voidscar" "$G/logs/latest.log" | tail -3 >> "$OUT/moderation.txt"
