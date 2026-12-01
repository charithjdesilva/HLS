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
  Manel) and lotus, plus grass that follows the camera. All of it sways in the wind.
  Each tree type is rendered once at load into an impostor texture. Distant trees
  are drawn as 4-triangle billboards, and only trees near the player use full
  geometry and cast shadows.
- **Ambient life**: drifting motes and butterflies by day, fireflies at night.
- **Lighting**: an analytic sky with anime-style clouds, a sun that moves through
  five presets (sunrise to sunset; the game starts at golden hour), optional
  passing time, soft shadows that follow the player, fog, and bloom with colour
  grading. Oil lamps and the hearth light up at night.
- **Water**: one shader for all water. It reflects the sky, uses fresnel and
  colours by depth from the terrain heightmap. It also has shore foam, flowing
  normals in the stream and canal, and ripples when you touch it.
- **Characters**: smooth, sculpted bodies. Each body is built from overlapping
  anatomical shapes, combined with signed-distance fields and meshed into one
  continuous skinned surface. Heads have a modelled nose, lips, brow and eye
  sockets, with separate eyeballs, lashes and brows. Hands have fingers. Shading
  is toon-style with a soft rim light.
- **Clothing**: garments are fitted to each body by shrink-wrapping, with folds,
  pleats and woven borders. Skin under clothes is removed so it never pokes
  through. Men wear tunics or vests, wrapped lower cloths, sashes and draped
  shawls (uttariya). Women wear blouses with shawls and ankle-length wraps. Monks
  wear robes with the right shoulder bare and a paddy-field panel pattern. There
  are also fitted hair styles (top knot, bun with jasmine, turban), gold
  jewellery and sandals.
- **Animation**: walking and running use two-bone leg IK, so feet plant on the
  ground without sliding. Steps include heel strike, toe-off and a flight phase
  when running. Cadence and stride follow speed, and pelvis height comes from the
  legs' reach. Arms counter-swing, the body leans into turns, and there are
  idle breathing, jump, landing and swimming poses. NPC work poses: pounding
  rice, transplanting, sweeping, meditation, drawing water, carrying a pole,
  selling, talking and praying.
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
  information cards, dialogue box and world map. A **rotating mini map** shows
  nearby people, animals and points of interest, with pointers to distant
  landmarks. Click or tap it to open the full map.
- **Mobile**: detects touch devices, shows a dedicated control layout that
  respects safe areas and notches, suggests landscape (portrait still works),
  and blocks page scrolling and zoom gestures.
- **Performance**: chooses Low, Medium or High automatically from the device and
  GPU, and lowers render resolution on its own when FPS drops. Distant terrain
  chunks use a quarter-resolution mesh with skirts, and trees use impostors.
  Static props are merged into one mesh per material, NPCs only cast shadows up
  close, and repeated objects are instanced. On Low, a typical view is about
  300–450k triangles including the shadow pass. All of that is CPU-side
  accounting. Frame rate has not been measured on a real GPU (see Testing status).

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
    sdf.ts                signed-distance primitives, surface-nets mesher, shrink-wrap rays
    Anatomy.ts            skeleton proportions, sculpted bodies/heads/hands, skin weights
    Wardrobe.ts           fitted garments (wraps, tunics, blouses, robes, shawls, sashes)
    Character.ts          character assembly, eyes/hair/jewellery, IK animation, props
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

Tested automatically in headless Chromium with software WebGL (SwiftShader):

- Boots to the menu with no console errors or warnings. Low, Medium and High
  presets all render, including the bloom/grading composer used on Medium and High.
- Screenshots were checked at about 30 locations, from sunrise to night.
- Simulated physics runs at 60 Hz. Walk and run speeds are correct. Village
  walls, the monastery wall, the stupa terrace and building plinths block the
  player. Stairs climb onto the terrace. Jumping reaches a 1 m ledge. Deep water
  switches to swimming. Stream bridges can be crossed.
- UI flows were exercised: settings, interaction prompts, info cards, NPC
  dialogue, doors, map and pause/resume.
- On an emulated Pixel 7 (touch events), the joystick moves the player while a
  second finger turns the camera. Jump, run and pause buttons work, and the
  portrait layout was checked.

**Not tested on physical phones or tablets (Android or iOS) or on any real
GPU.** This sandbox has neither, and software rendering runs at about 1–3 FPS, so
it says nothing about real frame rates. Under software rendering the first frame
after pressing Explore can stay blank for a few seconds while shaders compile. On
real GPUs this should be a brief hitch, but that is untested. Please try it on
real devices. If a phone struggles, choose Low and a lower render resolution in
Settings.

## Known limitations / ideas for later

- Characters and buildings are generated in code rather than made by an artist.
  The bodies are smooth and dressed, but faces stay simple, and hair is a fitted
  cap rather than individual strands.
- Animation is procedural, using IK for the legs, not motion capture.
- Character meshes are about 18k triangles each on Low and ~48k on High. Only
  NPCs within the quality's visibility range are drawn.
- Trees use a quality-dependent number of variants. A full tree-density change
  needs a page reload after switching presets.
- There is no save system. Exploration always starts at the village.
