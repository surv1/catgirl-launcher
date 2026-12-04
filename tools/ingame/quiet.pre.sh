# Every Voidscar Client module off: the game should look and behave like vanilla.
python3 - <<'PY'
import json
mods = ["fps","ping","cps","keystrokes","coords","armor","potions","sprint","zoom","freelook","fullbright","hitcolor"]
json.dump({"grid": 8, "modules": {m: {"on": False} for m in mods}}, open("config/voidscar-client-menu.json", "w"))
PY
