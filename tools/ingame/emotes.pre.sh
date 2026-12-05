# Voidscar Cosmetics (the companion mod): your look, a walk style, the wheel and the Amethyst theme.
cat > config/voidscar-cosmetics.json <<JSON
{"api":"","uuid":"$UUID","items":{
 "scarf":{"on":true,"style":"tattered","color":"#120e1f","trim":"#c026d3","glow":85},
 "visor":{"on":true,"style":"rift","color":"#0d0a16","lens":"#c026d3","glow":90},
 "wings":{"on":true,"style":"fallen","color":"#2e2442","glow":80},
 "aura":{"on":true,"style":"runes","color":"#a855f7","accent":"#c084fc","glow":80},
 "walk":{"style":"void-stride","color":"#9333ea","accent":"#c026d3","glow":70},
 "emotes":{"color":"#9333ea","accent":"#c026d3","glow":85,"wheel":["wave","crimson-salute","backflip","void-rift-summon","shadow-meditation",null]}}}
JSON
cat > config/voidscar-theme.json <<'JSON'
{"theme":"amethyst","name":"Voidscar Amethyst","primary":"#9333ea","accent":"#c026d3","particles":"motes","titleScreen":true,"pauseMenu":true,"loadingScreen":true}
JSON
echo '{"looks":false}' > config/voidscar-bench.json
