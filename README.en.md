# Star Escape

A star is collapsing behind you and its wave climbs a little higher every second. **Star Escape** is a vertical-scrolling space shooter that runs in the browser: slip through enemy fleets, minefields and giant guardians, grow your multiplier by grazing bullets, and get away before the wave catches you.

## Highlights

- **The collapse wave.** An orange wave rises from the bottom of the screen. Boosting pushes it back, moves you faster and earns more points, but burns energy. Your shield and dash draw on the same energy, so when to speed up is your call.
- **Grazing and the multiplier.** Passing right next to bullets earns energy and multiplier. Quick kills push the multiplier up to x8; taking a hit drops it to x1.
- **Phase dash and nova bomb.** A short dash makes you untouchable for a moment; the bomb wipes every bullet off the screen.
- **A 25-level campaign.** Five sectors (Crimson Nebula, Ice Belt, The Rift, Twin Moons, Collapsing Star), each ending in a boss: the Sentinel, the Hive Mother, the Rift Serpent, the Twin Moons and the three-phase Warden of the Collapsing Star. Three stars per level.
- **13 enemy types and hazards.** Weaving drones, hunters, turrets, mine layers, shielded guards that open up to fire, splitting crystals, lancers that mark a line and dive, snipers, asteroids; telegraphed flare columns, gravity wells and proximity mines.
- **Hangar.** Three ships (Sparrow: spread shot, Eagle: piercing lance, Crane: homing missiles) and eight upgrades, paid for with stardust dropped by enemies.
- **Eight power-ups.** Weapon level, shield, bomb, magnet, overdrive, time bender, wing drone and energy.
- **Modes.** Campaign, endless run (a boss every 2.5 minutes), daily challenge (the same seed and two rule modifiers for everyone), boss rush (all five bosses back to back, against the clock).
- **Multiplayer.** Two-player co-op on one device (sharing the keyboard or with two gamepads) and online races for 2-4 players: everyone flies the same seed, rivals appear as faded ships, highest score after 3 minutes wins.
- **Leaderboards, 18 achievements and cloud saves** (for players signed in on game.cayadev.com).
- **Accessibility.** Reduced motion (follows the system setting or can be forced), screen shake toggle, auto-fire, touch sensitivity, menu navigation by keyboard and gamepad.
- **Turkish and English.** The language follows the site and the browser and can be changed in the game.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Move | WASD / arrows | Left stick / d-pad | Drag anywhere on screen |
| Boost (hold) | Shift or K | RT or RB | Boost button |
| Phase dash | Space or J | A | Dash button |
| Nova bomb | Q, E, B or L | B or Y | Bomb button |
| Pause | Esc or P | Start | Top-right button |

Firing is automatic (you can turn it off in Settings and fire with Z). In same-device co-op, player 1 uses WASD, Left Shift, Space and Q; player 2 uses the arrows, Right Shift, Enter and /.

## Development

The game has no dependencies and no build step; it runs from static files.

```bash
# open it with any local server
python3 -m http.server 8080
# then visit http://localhost:8080
```

Outside game.cayadev.com the CaYaGame SDK switches to **standalone mode**: a guest player, local saves and scores. To try an online race, open the game in two tabs of the same browser and create a room in both; messages travel between the tabs. Add `?lang=tr` to the address to try the other language.

```bash
npm test          # simulation, progress, race, translation and manifest tests
npm run art       # regenerates the icon and cover (Python + Pillow)
```

### Files

- `cayagame.json`: the game.cayadev.com manifest (modes, leaderboards, achievements, languages).
- `js/core/`: the rules. `sim.js` is a renderer-independent, fixed-step, seeded simulation (the same seed plays the same game); `data.js` holds ships, enemies, levels and upgrades; `progress.js` the save logic.
- `js/render.js` canvas drawing, `js/audio.js` WebAudio synthesized sound and music (no audio files), `js/input.js` keyboard, gamepad and touch, `js/net.js` online races, `js/app.js` menus and flow.
- `js/boot.js`: loads the site's SDK (`/sdk/v1/cayagame.js`) first, otherwise the copy in `vendor/cayagame.js`. In a frame where browser storage is blocked it uses the SDK's small fallback `js/sdk-lite.js`.
- `locales/tr.json`, `locales/en.json`: all texts.

## Credits

- Made by Çağan Turgut (CaYaDev).
- Typeface: [Geist](https://vercel.com/font) by Vercel and basement.studio, SIL Open Font License 1.1 (`assets/fonts/OFL-Geist.txt`).
- `vendor/cayagame.js`: CaYaGame SDK v1.0.1 (game.cayadev.com).
- All graphics are drawn with canvas and all sound is generated in the browser; there are no third-party images or audio files.

## License

MIT. See `LICENSE`.
