#!/usr/bin/env python3
"""Build English Footballing Pyramid 3.0 from the 31 Oct base + new modules.
dist/index.html          -> the Claude artifact (three.js from jsDelivr, loaded on demand)
dist-repo/               -> phone-installable web app for GitHub Pages (three.js bundled, offline)"""
import os, re, shutil, json, sys
ROOT = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(ROOT, "original.html"), encoding="utf8").read()

def rep(a, b, count=1):
    global src
    n = src.count(a)
    if n != count:
        sys.exit(f"patch expected {count} got {n}: {a[:90]!r}")
    src = src.replace(a, b)

# ---- storage: one save per mode ----
rep('const KEY = "efp-career-v1";', 'let KEY = "efp-career-v1"; let SAVE_DOC = "save";')
rep('await cloud.base.doc("save").set({updated:S.updated||Date.now(), state:clean(rest)});',
    'await cloud.base.doc(SAVE_DOC).set({updated:S.updated||Date.now(), state:clean(rest)});')
rep('if (rk!==cloud.recKey){ await cloud.base.doc("records")', 'if (MODE==="player" && rk!==cloud.recKey){ await cloud.base.doc("records")')
rep('const [saveSnap, recSnap, hallSnap] = await Promise.all([cloud.base.doc("save").get(),',
    'const [saveSnap, recSnap, hallSnap] = await Promise.all([cloud.base.doc(SAVE_DOC).get(),')
rep('if (S) cloudFlush();\n      render();', 'if (S) cloudFlush();\n      if (!draft) render();')

# ---- normalise: club modes skip the player-only steps; players get ratings ----
rep('function normalize(){\n', 'function normalize(){\n  if (S && S.mode && S.mode!=="player"){ if (S.world) upgradeWorld(S.world); S.newing = false; return; }\n')
rep("  if (S && S.player && S.phase!==\"retired\" && !(S.notes||[]).some(n=>n.ask && n.ask.id===`fr-${seasonLabel(S.season)}`)) scheduleIntl();\n}",
    "  if (S && S.player && S.phase!==\"retired\" && !(S.notes||[]).some(n=>n.ask && n.ask.id===`fr-${seasonLabel(S.season)}`)) scheduleIntl();\n  if (S && S.player){ initAttr(); devTick(); careerExtrasInit(); window.G3_CELEB = S.celeb; }\n}")

# ---- render: hub, club modes, mode button ----
rep('  if (!S || S.newing) renderCreate(); else renderCareer();\n}',
    '  if (showHub) return renderHub();\n  if (MODE!=="player") return renderClub();\n  if (!S || S.newing) renderCreate(); else renderCareer();\n}')
rep('document.documentElement.dataset.window = (!showBoard && S && !S.newing)', 'document.documentElement.dataset.window = (!showBoard && !showHub && MODE==="player" && S && !S.newing)')
rep('$("#bandRight").innerHTML = `<span class="season-tag">${seasonLabel(S.season)}</span><button class="btn ghost" data-act="new">New career</button>`;',
    '$("#bandRight").innerHTML = `<span class="season-tag">${seasonLabel(S.season)}</span><button class="btn ghost" data-act="hub">Modes</button><button class="btn ghost" data-act="new">New career</button>`;')
rep('$("#bandRight").innerHTML = `<button class="btn ghost" data-act="board-open">Legacy</button>` +',
    '$("#bandRight").innerHTML = `<button class="btn ghost" data-act="hub">Modes</button><button class="btn ghost" data-act="board-open">Legacy</button>` +')
rep('<div class="sub">Career mode · from the National League to the Champions League</div>',
    '<div class="sub">Player · Manager · Director of Football · Owner · Version 3.1</div>')
rep('<title>English Footballing Pyramid</title>',
    '<title>English Footballing Pyramid</title>\n<meta name="claude:search" content="A football career game across the English pyramid and Europe. Play as a player, a manager or a director of football, play the big moments of each season in a real-time 3D floodlit stadium, train your ratings and take on skill challenges. Similar to a football manager or career mode game.">')

# ---- player career: ratings on the card, new tabs ----
rep('${portrait(pl, club, pl.number)}<div class="card-pos">${pl.pos}</div>', '${portrait(pl, club, pl.number)}<div class="card-pos">${pl.pos}</div>${ovrBadge()}')
rep('if (!["season","inbox","stats","club","cabinet","legacy"].includes(tab))', 'if (!["season","inbox","stats","club","cabinet","legacy","train","arena"].includes(tab))')
rep('const tabs = [["season","Season","Season"],["inbox","Inbox","Inbox"],["stats","Statistics","Stats"],["club","Club & leagues","Club"],["cabinet","Trophies","Trophies"],["legacy","Legacy","Legacy"]];',
    'const tabs = [["season","Season","Season"],["train","Training & you","You"],["arena","Arena","Arena"],["inbox","Inbox","Inbox"],["stats","Statistics","Stats"],["club","Club & leagues","Club"],["cabinet","Trophies & legacy","Legacy"]];')
rep(': tab==="legacy" ? boardPanel() : cabinetPanel();', ': tab==="train" ? trainingTab() : tab==="arena" ? arenaPanel() : tab==="legacy" ? boardPanel() : cabinetPanel() + boardPanel();')
rep("    legacy: w('<path d=\"M4 17l1.5-9 4.5 4 2-6 2 6 4.5-4 1.5 9z\"/><path d=\"M4 20h16\"/>')\n",
    "    legacy: w('<path d=\"M4 17l1.5-9 4.5 4 2-6 2 6 4.5-4 1.5 9z\"/><path d=\"M4 20h16\"/>'),\n"
    "    train: w('<path d=\"M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10\"/>'),\n"
    "    arena: w('<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><circle cx=\"12\" cy=\"12\" r=\"4.5\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>')\n")
src = src.replace('${TAB_IC[k]}', '${TAB_IC[k]||""}')

# ---- matchday inside the stats panel, results prefill the form ----
rep('    ${fitnessBox()}\n    <form id="seasonForm"', '    ${fitnessBox()}\n    ${matchdayBox()}\n    <form id="seasonForm"')
rep('inputmode="numeric" value="0"></div>\n          <div class="field"><label for="s-${p.code}-g">',
    'inputmode="numeric" value="${mdv(p.code,\'apps\')}"></div>\n          <div class="field"><label for="s-${p.code}-g">')
rep('<input id="s-${p.code}-g" type="number" min="0" inputmode="numeric" value="0">', '<input id="s-${p.code}-g" type="number" min="0" inputmode="numeric" value="${mdv(p.code,\'g\')}">')
rep('<input id="s-${p.code}-a" type="number" min="0" inputmode="numeric" value="0">', '<input id="s-${p.code}-a" type="number" min="0" inputmode="numeric" value="${mdv(p.code,\'a\')}">')
rep('<input id="s-${p.code}-cs" type="number" min="0" inputmode="numeric" value="0">', '<input id="s-${p.code}-cs" type="number" min="0" inputmode="numeric" value="${mdv(p.code,\'cs\')}">')

# ---- hooks so club modes can hand their played season to the world simulation ----
rep('function simLeague(t, boosts){\n', 'function simLeague(t, boosts){\n  if (typeof FORCED_TABLE!=="undefined" && FORCED_TABLE && FORCED_TABLE.t===t) return FORCED_TABLE.rows.map(r=>({...r}));\n')
rep('function runCup({code, name, rounds, entry, my, oppFor, legs=()=>1, group=false, need=0}){\n',
    'function runCup({code, name, rounds, entry, my, oppFor, legs=()=>1, group=false, need=0}){\n  if (typeof FORCED_CUPS!=="undefined" && FORCED_CUPS && FORCED_CUPS[code]) return FORCED_CUPS[code];\n')
rep('function runEurope(code, my, need, our){\n', 'function runEurope(code, my, need, our){\n  if (typeof FORCED_CUPS!=="undefined" && FORCED_CUPS && FORCED_CUPS[code]) return FORCED_CUPS[code];\n')

# ---- boot moves to the end of the new code ----
boot = 'window.claude?.hot?.snapshot?.(()=>({S}));\nwindow.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});\n'
rep(boot, '')
rep('function start(data){\n  if (data && data.S) S = data.S; else load();\n  normalize();',
    'function start(data){\n  if (data && data.S) S = data.S; else load();\n  normalize();\n  if (!S && !localStorage.getItem("efp-mode")) showHub = true;')

css = open(os.path.join(ROOT, "src/plus.css"), encoding="utf8").read()
js = "\n".join(open(os.path.join(ROOT, f"src/{f}"), encoding="utf8").read() for f in ["engine3d.js", "career-plus.js", "club.js", "features.js"])

def build(local_three):
    out = src
    out = out.replace('</style>\n\n<header class="band">', '</style>\n<style>\n' + css + '\n</style>\n\n<header class="band">', 1)
    if local_three:
        pre = ('<script type="importmap">{"imports":{"three":"./vendor/three.module.js","three/addons/":"./vendor/jsm/"}}</script>\n'
               '<script>window.G3_LOCAL = "vendor/three.min.js"; window.G3_ESM = true; window.G3_ASSETS = "assets/";\nif ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(()=>{});</script>\n')
    else:
        pre = ('<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.158.0/examples/jsm/"}}</script>\n'
               '<script>window.G3_ESM = true; window.G3_GLB_URL = "/_blob/228f601ef33b76cac6d5eaf4860666e1";</script>\n')
    out = out.replace('</script>\n\n</body></html>', '</script>\n' + pre + '<script>\n' + js + '\n' + boot + '</script>\n\n</body></html>', 1)
    assert 'G3' in out and 'renderClub' in out
    return out

os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
open(os.path.join(ROOT, "dist/index.html"), "w", encoding="utf8").write(build(False))
rd = os.path.join(ROOT, "dist-repo"); os.makedirs(os.path.join(rd, "vendor"), exist_ok=True)
page = build(True)
page = page.replace('<meta name=viewport', '<link rel="manifest" href="manifest.webmanifest"><meta name="theme-color" content="#070D0C"><link rel="apple-touch-icon" href="icon-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name=viewport', 1)
open(os.path.join(rd, "index.html"), "w", encoding="utf8").write(page)
shutil.copy(os.path.join(ROOT, "vendor/three.min.js"), os.path.join(rd, "vendor/three.min.js"))
shutil.copy(os.path.join(ROOT, "vendor/three.module.js"), os.path.join(rd, "vendor/three.module.js"))
shutil.copytree(os.path.join(ROOT, "vendor/jsm"), os.path.join(rd, "vendor/jsm"), dirs_exist_ok=True)
os.makedirs(os.path.join(rd, "assets"), exist_ok=True)
shutil.copy(os.path.join(ROOT, "assets/footballer.glb"), os.path.join(rd, "assets/footballer.glb"))
os.makedirs(os.path.join(ROOT, "dist/assets"), exist_ok=True)
shutil.copy(os.path.join(ROOT, "assets/footballer.glb"), os.path.join(ROOT, "dist/assets/footballer.glb"))
print("built", len(build(False))//1024, "KB")
