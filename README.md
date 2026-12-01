# Ancient Sri Lanka — A Journey Through a Lost Civilization

An open-world 3D exploration game for the browser, set in a region inspired by
the **Anuradhapura Kingdom** (c. 4th century BCE – 11th century CE). It runs on
desktop and mobile browsers with Three.js and WebGL 2.

You start in a village at golden hour. From there you can walk to the market,
the paddy fields, the reservoir (wewa) and its valve-pit sluice, a forest path, a
Buddhist monastery with a large bubble-shaped stupa and an elephant wall, a
Bodhi tree shrine, an image house, an uposatha hall, a stone bathing pond, a
royal pleasure garden among boulders, and a small shrine on a hill to the west.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173 (also printed with your LAN address for phones)
```

Production build:

```bash
npm run build      # type-checks, then writes static files to dist/
npm run preview    # serves dist/ locally
```

`dist/` is a fully static site. Any static host works (GitHub Pages, Netlify,
Vercel, S3, nginx) because `base: './'` makes all asset paths relative.

To test on a phone, run `npm run dev` and open the **Network** URL that Vite
prints. The phone has to be on the same Wi-Fi network.

## Controls

| Action | Desktop | Touch |
|---|---|---|
| Move | W A S D / arrows | Left-side virtual joystick (appears where you touch) |
| Look | Mouse (click the view to capture the pointer) | Drag on the right side |
| Run | Hold Shift | RUN toggle, or push the joystick to its edge |
| Jump | Space | ⤒ button |
| Interact / talk / continue | E | E button |
| World map | M | ⌖ button |
| First/third-person camera | V | ◉ button |
| Pause | Esc | ❚❚ button |

Movement and camera work at the same time with multi-touch.

## Features

- **World**: a 1.4 km heightfield terrain with splat-mapped painterly ground
  (grass, earth paths, granite paving, sand courtyards, paddy mud, rock on slopes).
  It includes a reservoir with an engineered bund and stone riprap, a canal, 25
  flooded paddy plots with earthen ridges, a stream with slab bridges, and hills
  that close off the region.
- **Architecture**: everything is built procedurally:
  - a stupa with three basal rings, a dome, harmika, spire and gilded pinnacle
  - an elephant wall, vahalkadas and flower altars around the stupa
  - moonstones with flame, animal, creeper, hamsa and lotus bands, flanked by guardstones
  - a Bodhi shrine, an image house with a seated meditating Buddha, a pillared uposatha hall
  - monks' cells, a meditation walk, and a stepped pond with a naga stone
  - 11 wattle-and-daub houses with thatch or cadjan roofs and doors that open
  - a well with a counterweighted sweep, a granary, a rice mortar, a hearth with smoke, and a bullock cart
  - market stalls, a paddy watch hut, a royal garden pavilion and a rock relief, and a hill shrine
- **Vegetation**: GPU-instanced coconut, palmyrah and areca palms, Na, Kumbuk and
  banyan-like trees, bananas, shrubs, a Bodhi tree, rice, water lilies (blue Nil
  Manel) and lotus, plus grass that follows the camera. All of it sways in the wind,
  sits in spatial chunks with distance culling, and switches to a simpler model at range.
- **Lighting**: an analytic sky with anime-style clouds, a sun that moves through
  five presets (sunrise to sunset; the game starts at golden hour), optional
  passing time, soft shadows that follow the player, fog, and bloom with colour
  grading. Oil lamps and the hearth light up at night.
- **Water**: one shader for all water. It reflects the sky, uses fresnel and
  colours by depth from the terrain heightmap. It also has shore foam, flowing
  normals in the stream and canal, and ripples when you touch it.
- **Characters**: GPU-skinned humanoids generated in code, with realistic
  proportions and anime-painted faces that blink. Clothing follows the period:
  wrapped lower cloth, upper cloth (uttariya), monastic robes, jewellery and top
  knots. Animations are procedural:
  - player: idle, walk, run, jump, airborne, land, turning lean, swim, interact
  - NPC work: pounding rice, transplanting, sweeping, meditation, drawing water,
    carrying a pole, selling, talking, praying
- **NPCs**: 19 people. They include monks walking clockwise around the stupa, a
  meditating elder, a novice sweeping, villagers, merchants, farmers, a pole
  carrier and a traveller. Each has short lines of dialogue. Walkers stop when you
  stand in their way.
- **Wildlife**: elephants by the reservoir, a herd of spotted deer that runs from
  you, water buffalo, peafowl that fan their tails, toque macaques, egrets
  hunting in the paddy, and flocks of birds.
- **Interaction**: about 45 points of interest with notes on their history.
  Where the evidence is uncertain, the notes say the scene is an interpretation.
  You can also open doors, raise or lower the sluice gate (the canal's flow
  responds), draw water at the well, touch any water to make ripples, and talk to NPCs.
- **Audio**: everything is synthesised live with the Web Audio API and there are
  no sound files. It includes wind, birdsong, the Asian koel, insects, spatial
  reservoir, stream and canal sounds, market murmur, rice pounding, a monastery
  bell, a crackling hearth, footsteps that change with the surface, animal calls,
  and an original generative score (drone, plucked string, flute voice, hand drum).
  Volumes are adjustable and audio can be muted.
- **UI**: loading screen, cinematic main menu, settings, controls, about,
  credits, pause menu, location indicator, compass, interaction prompts,
  information cards, dialogue box and world map.
- **Mobile**: detects touch devices, shows a dedicated control layout that
  respects safe areas and notches, suggests landscape (portrait still works),
  and blocks page scrolling and zoom gestures.
- **Performance**: chooses Low, Medium or High automatically from the device and
  GPU. It also lowers render resolution on its own when FPS drops, culls each
  chunk by distance, switches trees to simpler models at range, and uses instancing.

## Project structure

```
src/
  main.ts                 boot + fatal error screen
  core/
    Game.ts               orchestrator: renderer, world build, game states, loop, interaction, map
    Quality.ts            presets + device tier detection
    Context.ts            shared build context / interactable types
    noise.ts              seeded noise, maths helpers
  world/
    Layout.ts             single source of truth for the geography
    Heightfield.ts        terrain generation, surface masks, water levels
    Terrain.ts            chunked terrain mesh + splat shader
    Sky.ts                sky dome, sun, time of day, fog
    Water.ts              water shader, planes and ribbons
    Vegetation.ts         tree/palm builders, instancing, LOD, grass, rice, lilies
    Biomes.ts             forest/garden density and exclusion zones
    architecture/
      Kit.ts              materials, geometry helpers, static batcher
      Monastery.ts        stupa, elephant wall, Bodhi shrine, image house, hall, pond…
      Village.ts          houses, doors, well, granary, mortar, hearth, cart, market
      Landscape.ts        bund, sluice, canal, paddy, bridges, royal garden, hill shrine, rocks
  physics/Collision.ts    kinematic collision world (prisms, step-up, ground, camera raycast)
  player/
    Character.ts          skinned procedural humanoid + animation system + props
    Player.ts             character controller
    CameraRig.ts          third/first-person camera with collision
  input/Input.ts          keyboard/mouse + multi-touch joystick/buttons
  npc/NPCs.ts             NPC behaviours and roster
  npc/Wildlife.ts         animals and birds
  audio/AudioEngine.ts    procedural soundscape and music
  ui/UI.ts, styles.css    menus, HUD, settings
  data/lore.ts            historical texts
```

## Technical notes

- **No external art assets.** Every model, texture, face, animal and sound is
  generated in code when the game loads. Nothing has a licence to worry about,
  and the download is under 1 MB of JavaScript. Fonts load from Google Fonts and
  fall back to system serif and sans fonts when offline. The prompt asked for
  GLTF assets where possible. This project builds the meshes in code instead
  (lathes, tubes, skinned meshes, instanced cards). They are real 3D geometry
  rather than placeholder primitives, but they are not artist-made models.
- **Collision** uses vertical prisms (cylinders and oriented boxes) with step-up
  and walkable tops, over the terrain heightfield. It is cheap, it is the same on
  every device, and you cannot walk through walls, trees, rocks, pillars or water
  features.
- Needs **WebGL 2**, which every current desktop and mobile browser has (iOS 15+).
  Without it the game shows an explanatory message.

## Testing status

- Tested in headless Chromium with software WebGL (SwiftShader) for loading,
  rendering, the menu and HUD, interaction, collision and NPC behaviour, using
  screenshots at many locations. Touch controls were also exercised in a
  Chromium mobile emulation profile with touch events.
- **Not yet tested on physical phones or tablets (Android or iOS) or on real
  GPUs.** This sandbox has neither. Frame rates measured under software
  rendering do not show real performance. Please test on real devices. If a
  phone struggles, use the Low preset and a lower render resolution.
