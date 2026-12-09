# English Footballing Pyramid · 3.1

A football career game you can play on your phone from a link, and install like an app.

**Four modes, one living football world**
- **Player Career:** create a player and play the big moments of every season in a real-time 3D stadium (one-on-ones, volleys, headers, free kicks, through balls, skill moves, tackles and saves). Ratings, training, playstyles, transfers, international football, the Ballon d'Or.
- **Manager Career:** squads, formations, playing styles, live matches with half-time calls, transfer windows, contracts, youth intakes, the board and a manager market that moves around you.
- **Director of Football:** hire and sack the head coach, buy and sell, fund the academy, scouting and medical departments, and balance the books.
- **Club Owner:** ticket prices, stadium expansions, investors, running costs, backing or sacking your manager. Go bust and you lose the club.
- **The Arena:** ten 3D skill challenges with stars, personal bests and a daily challenge.

## What changed in 3.1
Motion-captured players (Quaternius Universal Animation Library, CC0) in team kits, bloom lighting, instant replays, commentary, keyboard controls, a calmer aim and a fairer keeper, the ball leaving the boot on contact, online leaderboards, pass-and-play and live two-device shootouts, press conferences and a fan feed, agents, sponsors, boots and sleeves, a career-long rival, training plans, set pieces, 3D penalty calls for managers, two-legged European knockouts and transfers between other clubs.

## Put it on your phone
1. In this repo on GitHub: **Settings → Pages → Build and deployment → Deploy from a branch**, pick `main` and `/ (root)`, save.
2. Open the address GitHub gives you (like `https://jbinc7.github.io/the-mobile-game/`) on your phone.
3. iPhone: Share → **Add to Home Screen**. Android: menu → **Install app**.
It works offline after the first visit. Saves live in the phone's browser; use Legacy → backup to move them.

## What's in here
- `index.html`: the whole game (built file).
- `vendor/`: the 3D engine (three.js r158 plus its loaders and bloom), bundled so it works offline.
- `assets/footballer.glb`: the animated player model (CC0, by Quaternius).
- `sw.js`, `manifest.webmanifest`, `icon-*.png`: what makes it installable.
- `source/`: the code to work on. `original.html` is the 31 Oct game, `src/` holds the 3.0 modules (`engine3d.js`, `career-plus.js`, `club.js`, `features.js`, `plus.css`), and `build.py` stitches them together.
