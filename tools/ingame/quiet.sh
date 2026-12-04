# The shots, run by shots.sh (cmd = server console command, key = press a key, shot = screenshot).
P=VoidTester
G1='[enchantment_glint_override=true]'
cmd "gamerule doDaylightCycle false"; cmd "gamerule doWeatherCycle false"; cmd "time set 6000"; cmd "weather clear"
cmd "gamerule sendCommandFeedback false"; cmd "gamerule doImmediateRespawn true"
# (1.21.11 renamed some game rules; try both spellings)
cmd "gamerule advance_time false"; cmd "gamerule advance_weather false"; cmd "gamerule send_command_feedback false"
cmd "tp $P 0.5 -60 0.5 180 10"
cmd "clear $P"
cmd "item replace entity $P hotbar.0 with diamond_sword$G1"
cmd "item replace entity $P hotbar.1 with netherite_sword"
cmd "item replace entity $P hotbar.2 with golden_sword"
cmd "item replace entity $P hotbar.3 with diamond_axe"
cmd "item replace entity $P hotbar.4 with iron_axe"
cmd "item replace entity $P hotbar.5 with mace"
cmd "item replace entity $P hotbar.6 with totem_of_undying"
cmd "item replace entity $P hotbar.7 with copper_sword"
cmd "item replace entity $P hotbar.8 with wooden_sword"
cmd "item replace entity $P weapon.offhand with totem_of_undying"
shot hand 3
cmd "item replace entity $P hotbar.0 with netherite_sword$G1"
shot hand-netherite 2
# effects in front of the camera, one kind at a time, kept coming while the picture is taken
burst() { for i in $(seq 1 30); do echo "execute as $P at @s anchored eyes run particle $1" >&3; sleep 0.15; done; }
burst "minecraft:sweep_attack ^ ^ ^2.5 0 0 0 0 1 force" & B=$!; shot sweep 1.2; wait $B
burst "minecraft:crit ^ ^ ^3 0.4 0.3 0.4 0 6 force" & B=$!; shot crit 1.2; wait $B
burst "minecraft:enchanted_hit ^ ^ ^3 0.4 0.3 0.4 0 6 force" & B=$!; shot enchanted-hit 1.2; wait $B
burst "minecraft:totem_of_undying ^ ^ ^3 0.6 0.4 0.6 0 12 force" & B=$!; shot totem-particles 1.2; wait $B
burst "minecraft:damage_indicator ^ ^ ^3 0.4 0.3 0.4 0 4 force" & B=$!; shot damage-hearts 1.2; wait $B
# a real totem pop (survival, then enough damage to die)
cmd "gamemode survival $P"
cmd "effect give $P minecraft:instant_health 1 5"
sleep 1
cmd "damage $P 100 minecraft:generic"
shot totem-pop-a 0.2
shot totem-pop-b 0.1
cmd "gamemode creative $P"
cmd "effect clear $P"
cmd "item replace entity $P weapon.offhand with totem_of_undying"
cmd "item replace entity $P hotbar.0 with diamond_sword$G1"
# third person: cosmetics with no armour
key F1
key F5
xdotool keydown c   # hold zoom for the close-ups (tests the zoom too)
cmd "tp $P 0.5 -60 0.5 180 0"
shot back 3
key F5
shot front 3
# the other styles: ram horns, halo, fallen wings, the scarf and ember aura (the mod re-reads the file)
cat > "$G/config/voidscar-cosmetics.json" <<EOF
{"api":"","uuid":"$UUID","items":{
 "horns":{"on":true,"style":"ram"},"crown":{"on":true,"style":"halo"},
 "wings":{"on":true,"style":"fallen"},"scarf":{"on":true,"style":"tattered"},
 "aura":{"on":true,"style":"embers"}}}
EOF
sleep 3
shot front-styles 1
key F5; key F5
shot back-styles 2
cat > "$G/config/voidscar-cosmetics.json" <<EOF
{"api":"","uuid":"$UUID","items":{
 "wings":{"on":true,"style":"seraph","color":"#f8fafc"},"cloak":{"on":true,"style":"sigil"},
 "aura":{"on":true,"style":"rift"}}}
EOF
sleep 3
shot back-seraph 1
cat > "$G/config/voidscar-cosmetics.json" <<EOF
{"api":"","uuid":"$UUID","items":{
 "scarf":{"on":true,"style":"crimson","color":"#5b0f1f","trim":"#f43f5e"},"aura":{"on":true,"style":"sparks","glow":100},
 "horns":{"on":true,"style":"ram","glow":100}}}
EOF
sleep 3
shot back-crimson 1
key F5
shot front-crimson 1
key F5; key F5
key F5
# armour (glint on), front then back
for m in diamond netherite golden iron; do
  cmd "item replace entity $P armor.head with ${m}_helmet$G1"
  cmd "item replace entity $P armor.chest with ${m}_chestplate$G1"
  cmd "item replace entity $P armor.legs with ${m}_leggings$G1"
  cmd "item replace entity $P armor.feet with ${m}_boots$G1"
  shot front-$m 3
done
key F5; key F5
shot back-iron 3
cmd "item replace entity $P armor.head with chainmail_helmet"
cmd "item replace entity $P armor.chest with copper_chestplate"
cmd "item replace entity $P armor.legs with chainmail_leggings"
cmd "item replace entity $P armor.feet with copper_boots"
key F5
shot front-chain-copper 3
cmd "item replace entity $P weapon.mainhand with totem_of_undying"
shot front-totem-both-hands 3
xdotool keyup c

# ---------------------------------------------------------------- the same items and effects, every module off
key F5
key F1
cmd "item replace entity $P armor.head with diamond_helmet"
cmd "item replace entity $P armor.chest with diamond_chestplate"
cmd "item replace entity $P weapon.mainhand with diamond_sword"
cmd "effect give $P minecraft:speed 600 1"
cmd "effect give $P minecraft:strength 90 0"
for n in 1 2 3 4 5 6 7 8 9 10; do shot quiet-$n 1.5; done
