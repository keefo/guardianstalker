# Guardian Walker - Project Planning Document

## Project Overview

### Vision
Create a 2D top-down game featuring a Guardian-inspired character from The Legend of Zelda: Breath of the Wild. The Guardian will walk realistically using procedural animation and inverse kinematics for its 6 legs, demonstrating real kinematic mechanisms in a browser-based environment.

### Core Objectives
1. **Realistic Locomotion**: Implement authentic 6-legged walking using inverse kinematics (IK)
2. **Browser-Based**: Fully playable in modern web browsers
3. **Educational Value**: Demonstrate kinematic principles in game development
4. **Simplicity**: Focus on the walking mechanism rather than combat or complex gameplay

---

## Current State (as of April 2026)

All seven milestones are complete. The project has grown from a locomotion tech-demo into a fully playable browser game. The core features delivered:

- **Procedural locomotion** — 6-legged Guardian uses FABRIK IK (14 segments per leg) with per-joint angular constraints and a reactive foot-placement system. Feet step only when they drift beyond a threshold, alternating between two groups of three.
- **Player control** — WASD/Arrows move and rotate the Guardian; Spacebar fires a laser with battery drain/recharge.
- **Enemy AI** — A second Guardian (identical IK system) patrols, detects the player via line-of-sight within an 80° FOV, telegraphs its shot with a 2-second warning flash, then fires.
- **Destructible world** — Procedurally generated brick walls take sustained laser damage, crack visually at 50% health, and explode into particles at death.
- **Procedural sound** — Pure Web Audio API; no external files. Laser drones, brick SFX, and enemy alert siren.
- **Debug tooling** — Toggle-able debug overlay, test mode (mouse-driven IK), and frame-by-frame step-debug mode (G key).

### Files at a glance
| File | Responsibility |
|------|---------------|
| `main.js` | Game loop, initialization, state persistence |
| `guardian.js` | Player Guardian (movement, laser, health, breathing) |
| `enemy.js` | AI Enemy (state machine, vision, laser) |
| `leg.js` | Leg geometry, FABRIK solve, step animation |
| `gait.js` | `LegCoordinator` — reactive foot placement, alternation |
| `kinematics.js` | Pure FABRIK solver + constraint helper |
| `input.js` | Keyboard/mouse input, event emitter |
| `physics.js` | Generic 2D physics engine (ray cast, overlap, push-out) |
| `world.js` | Brick walls, particles — registers bodies with physics |
| `renderer.js` | `DebugRenderer` — crosshairs, circles, vectors |
| `sound.js` | `SoundManager` — Web Audio procedural SFX |
| `utils.js` | `Vector2D` math helpers |

---

## Technology Stack

### Recommended: HTML5 Canvas + Vanilla JavaScript
**Why this stack:**
- ✅ No build tools required - simple to set up and run
- ✅ Direct control over rendering and physics
- ✅ Perfect for learning kinematics and animation
- ✅ Lightweight and fast
- ✅ Easy debugging in browser DevTools

**Alternative consideration:**
- TypeScript version for better type safety (Phase 2 enhancement)

### Core Technologies
- **HTML5**: Document structure and Canvas element
- **CSS3**: Basic styling and layout
- **JavaScript (ES6+)**: Game logic, kinematics, and animation
- **Canvas 2D API**: Rendering graphics

### No External Dependencies Required
All kinematic calculations and rendering will be implemented from scratch for educational purposes and full control.

---

## Development Phases

### Phase 1: Foundation ✅ COMPLETE
**Goal**: Set up project structure and basic rendering

**Deliverables:**
- [x] Project file structure
- [x] HTML page with Canvas setup
- [x] Basic render loop (60 FPS with delta-time cap)
- [x] Guardian body rendering
- [x] Coordinate system and responsive canvas (window resize handling)

---

### Phase 2: Single Leg Kinematics ✅ COMPLETE
**Goal**: Implement and visualize one leg with inverse kinematics

**Deliverables:**
- [x] Leg data structure (14 tapered segments, joints, positions)
- [x] FABRIK IK solver with per-joint angular constraints (`kinematics.js`)
- [x] All 14 segments render with tapered widths
- [x] Mouse-follow test mode (legs follow cursor in test mode)
- [x] Visual debugging via `DebugRenderer` (crosshairs, circles, vectors)

**Notes:**
- Segments divided into three zones: Shoulder (1-3, stiff ±15°), Spine (4-11, flexible ±45°), Claw (12-14, reactive ±30°)
- Segment lengths taper geometrically (×0.92 per step from index 3 onward)
- Z-axis compression simulated via `workingSegLengths` ratio

---

### Phase 3: Multi-Leg System ✅ COMPLETE
**Goal**: Expand to 6 legs with proper positioning

**Deliverables:**
- [x] 6 legs positioned radially around body (60° spacing, offset by half-step so forward falls between legs)
- [x] Individual FABRIK IK for all 6 legs every frame
- [x] Rest pose initialised via `leg.initPlantedPos()`
- [x] Tapered segment widths provide visual distinction per zone

**Configuration:**
```
Leg positions (top-down view):
        L1
    L2      L6
    L3      L5
        L4
```

---

### Phase 4: Gait Pattern & Walking ✅ COMPLETE
**Goal**: Implement hexapod walking gait

**Deliverables:**
- [x] Reactive step system (`LegCoordinator`) — drift-threshold triggers steps, not a fixed timer
- [x] Alternating-group gating: even-index legs and odd-index legs step in turns
- [x] Foot-lift arc animation (configurable `liftHeight`, `stepDuration`)
- [x] Foot overshoot for natural momentum look (`overshootFraction`)
- [x] Wall-aware foot placement — raycasts from body to rest target, clamps foot if wall is in the way
- [x] Idle breathing animation (body sways at 0.6 Hz when stationary, legs flex while feet stay planted)
- [x] Force-order switch when any foot drifts past `maxDrift` threshold

**Gait Details:**
- Even legs (L0, L2, L4) and odd legs (L1, L3, L5) alternate
- Step threshold: 35 px drift; max drift before force-switch: 55 px
- Step duration: 0.15 s; lift height: 18 px; overshoot: 30%

---

### Phase 5: Movement Control ✅ COMPLETE
**Goal**: Add player input and directional movement

**Deliverables:**
- [x] Keyboard input (WASD + Arrow keys) via `InputHandler`
- [x] Forward/backward movement and rotation/turning
- [x] Smooth acceleration/deceleration (velocity-based)
- [x] Spacebar fires laser
- [x] Debug mode toggle (backtick), test mode toggle (T), step-debug mode (G)
- [x] Persistent state saved to `localStorage` (debug/test/step-debug flags survive reload)

---

### Phase 6: Polish & Effects ✅ COMPLETE (+ significant extras)
**Goal**: Enhance visual appeal and realism

**Deliverables:**
- [x] Leg segments with tapered colors/widths
- [x] Particle effects on brick destruction (explosion debris, gravity-affected)
- [x] Animation smoothing (foot arc uses smooth interpolation)
- [x] Guardian eye tracking movement direction

**Extras beyond original plan (see Phase 7 below):**
- Laser weapons, enemy AI, brick world, sound system

---

### Phase 7: Combat & Game Systems ✅ COMPLETE (unplanned extension)
**Goal**: Evolve the locomotion demo into a playable game

**Deliverables:**
- [x] **Laser weapon** (player) — Spacebar fires; beam clips to first wall hit; battery with depletion/recharge logic
- [x] **Enemy Guardian** (`enemy.js`) — Fully procedural legs + `LegCoordinator`, same IK system
  - State machine: `patrol → chase → prepare (2 s flash) → fire (1.5 s beam)`
  - Line-of-sight check (80° FOV, 550 px range) with world raycasting
  - Wander patrol with randomised direction changes every 2–5 s
  - Hit reaction with push-force knockback
- [x] **Health system** — HP bars for player and enemy; death state
- [x] **Destructible brick world** (`world.js`)
  - Procedurally generated brick walls (horizontal + two vertical)
  - Laser sustain damage — bricks crack at 50% durability, explode at 100%
  - Per-brick visual crack patterns (generated once, drawn persistently)
  - Random color variation per brick
- [x] **Raycasting** — `world.castRaySegment()` used by laser, AI line-of-sight, and foot placement
- [x] **Procedural sound** (`sound.js`, Web Audio API, no external files)
  - Sustained laser drone (two detuned sawtooth oscillators + low-pass filter)
  - Brick crack and brick break SFX
  - Enemy alert siren
- [x] **Enemy respawn** — configurable timer in `main.js`
- [x] **Debug & step-debug modes** — step through leg animations one frame at a time (G key)

---

## Project Milestones

| Milestone | Status | Deliverable |
|-----------|--------|-------------|
| M1: Setup Complete | ✅ Done | Canvas renders, loop running at 60 FPS |
| M2: IK Proof of Concept | ✅ Done | One leg (14 segments, FABRIK) follows cursor |
| M3: All Legs Working | ✅ Done | 6 legs with constrained IK and rest pose |
| M4: First Steps | ✅ Done | Reactive gait with alternating-group stepping |
| M5: Player Control | ✅ Done | WASD/Arrow controls, rotation, laser |
| M6: Polished Demo | ✅ Done | Tapered segments, particles, breathing animation |
| M7: Enemy & Combat | ✅ Done | AI enemy, laser combat, destructible world, sound |
| M8: Physics Engine | ✅ Done | Generic PhysicsWorld replacing ad-hoc geometry |
| M9: Infinite World  | 🔄 Planned | Chunk-based map gen, camera viewport, mini-map |

---

## Phase 8: Generic Physics Engine 🔄 In Progress

### Problem with current approach

Three structural problems make the current code hard to extend:

1. **No unified object model.** Bricks are AABBs in `World`. Guardian bodies are bare `{x,y,radius}` structs scattered in `main.js`. The physics system has no idea either exists until `main.js` manually stitches them together.

2. **Geometry fused with game logic.** `world.laserHit()` found AND damaged bricks in the same call. You can't ask "what is here?" without also changing game state — this caused the brick-behind-body bug.

3. **Every new weapon is a new ad-hoc routine.** Adding a grenade, shockwave, or homing missile meant writing new manual geometry in `main.js` with no shared foundation.

### Core model: Bodies + Layers + Pure queries

#### Collision Layer bitmask
```js
const Layer = {
    WALL:   0b0001,   // brick geometry
    PLAYER: 0b0010,   // player guardian
    ENEMY:  0b0100,   // enemy guardian(s)
    // future: SHIELD, PICKUP, HAZARD, ...
};
```
Every collidable object registers a `PhysicsBody` with a layer. Weapons specify a **layer mask** — they never reference specific game objects, only layers.

#### Hit result — pure data, no side effects
```js
RayHit   { body, entity, dist, point, normal }
OverlapHit { body, entity, dist }
```
The physics engine **never** modifies game state. Callers receive hits and decide what effect to apply.

### `PhysicsWorld` API

```js
// Body lifecycle
addCircle(entity, getPos, getRadius, layer)   // dynamic circle (guardian, enemy)
addAABB(entity, getRect, layer)               // static box (brick)
removeBody(body)

// Query 1: Ray cast — sorted nearest-first, pure
castRay(ox, oy, dx, dy, maxDist, layerMask, exclude = [])
castSegment(ax, ay, bx, by, layerMask, exclude = [])  // convenience A→B

// Query 2: Radius overlap — AoE, explosions, proximity
queryRadius(cx, cy, radius, layerMask, exclude = [])

// Query 3: Swept circle — fat projectiles, melee arcs
sweepCircle(ax, ay, bx, by, sweepRadius, layerMask, exclude = [])

// Point queries
isOccupied(px, py, radius, layerMask)
clampPoint(px, py, radius, layerMask, anchorX, anchorY)

// Collision resolution (push-out, not a query)
resolveCircle(cx, cy, radius, layerMask)       // circle vs. static walls
resolveDynamicOverlaps(layerMask)              // circle vs. circle (body-body)
```

### How every current use case maps

| Old code | New API |
|---|---|
| `world.laserHit(…, dt)` — query + damage | `physics.castRay(…)` → caller damages `hits[0].entity` |
| `main.js rayCircle()` | Gone — `castRay` handles circles + AABBs uniformly |
| `world.castRaySegment()` (LOS / foot) | `physics.castSegment(…, Layer.WALL)` |
| `world.resolveCollision()` (body vs bricks) | `physics.resolveCircle(…, Layer.WALL)` |
| `world.isPointInBrick()` | `physics.isOccupied(…, Layer.WALL)` |
| `world.clampPointOutOfBricks()` | `physics.clampPoint(…, Layer.WALL, anchorX, anchorY)` |

### How future weapon types map

| Weapon | Query | Effect |
|---|---|---|
| Laser (sustained) | `castRay` each frame, take `hits[0]` | Damage per `dt` |
| Bullet (instant) | Single `castRay`, take `hits[0]` | Instant damage |
| Grenade explosion | `queryRadius(blastCenter, blastR, ALL)` | Damage + push by `(1 - dist/R) * force` |
| Shockwave | `queryRadius` | Push outward only |
| Melee strike | `sweepCircle` along arc | Damage first hit |
| Homing missile | Move + `castRay` ahead | Trigger explosion on `hits[0]` |
| Pierce shot | `castRay`, iterate ALL hits | Damage each until wall |
| Chain lightning | `castRay` → hit → `queryRadius` → repeat | Bounce N times |

### File changes

| File | Change |
|---|---|
| `physics.js` *(new)* | `PhysicsWorld`, `Layer`, `PhysicsBody` — zero game logic |
| `world.js` | Drops all geometry helpers; registers bricks with physics; adds `brick.applyLaserDamage()` |
| `main.js` | Adds `_resolveLaser()` helper using `castRay`; removes duplicated laser blocks and `rayCircle()` |
| `guardian.js` | `resolveWallCollision` + `tryMove` use `physics.resolveCircle` / `isOccupied` |
| `enemy.js` | Same as guardian; `canSeePlayer` uses `physics.castSegment` |
| `gait.js` | Foot placement uses `physics.castSegment` + `physics.clampPoint` |

---

## Phase 9: Infinite World, Camera Viewport & Mini-map 🔄 Planned

### Problem with current approach

The game currently operates on a **fixed canvas-sized arena** created once in `world.js → buildWalls()`. This limits exploration and replay value to a single room. Three structural problems need solving:

1. **Fixed world boundary.** The entire playfield is whatever fits on screen. There is no sense of exploration or discovery — every run plays on the identical layout.

2. **No camera system.** Rendering is done in raw canvas coordinates — the player and world share the canvas frame. Moving the player to a position outside the canvas means it disappears. A camera/viewport is a prerequisite for any world larger than the screen.

3. **No map overview.** The player can only react to what is immediately visible. A mini-map overlay is needed for spatial awareness in a larger world.

### Core design decisions

#### Chunk-based infinite world
The world is divided into square **chunks** of `CHUNK_SIZE = 1024 px`. Each chunk is independently generated from a deterministic seed derived from its grid coordinates plus a fixed world seed. Chunks are created on demand and evicted when far from the player, so memory usage is bounded regardless of how far the player travels.

#### Deterministic seeding — reproducible and seamless
A chunk at grid position `(cx, cy)` is always seeded by `mulberry32(hash(cx, cy, WORLD_SEED))`. The same chunk coordinates always produce the same layout. **Border doorways** between adjacent chunks are seeded by the shared edge coordinates, so both sides of any border independently compute the same doorway positions — guaranteeing seamless passage without cross-chunk communication during generation.

#### BSP dungeon generation per chunk
Each chunk uses a **Binary Space Partitioning (BSP)** tree of depth 3 to subdivide its interior into rectangular rooms. After leaf rooms are carved, sibling rooms are connected by L-shaped corridors. Finally each edge of the chunk has 1–2 corridor openings at deterministic positions so the chunk plugs into its neighbours. Everything outside rooms and corridors becomes a brick wall registered with `PhysicsWorld`.

#### Camera with smooth follow
A new `Camera` class wraps a canvas-coordinate transform. Each frame it lerps toward the player position with a configurable `lerpFactor`. All world rendering and physics raycasts use world-space coordinates; the camera transform is applied only at the `ctx.save/translate/restore` layer. Screen↔world conversion methods are available for input handling and the mini-map.

#### Mini-map overlay
A `Minimap` class renders a small inset map in the top-right corner. It draws only chunks that have been explored (entered the visible radius at least once), keeping unexplored areas dark. The player, active enemies, and the current viewport rectangle are drawn as overlays.

#### Terrain & biomes
The world is divided into large **biome regions** using two layers of smooth noise evaluated at the chunk's centre. Each biome determines the base floor material, wall material, and which scatter objects can appear inside rooms. The six terrain element types — **grass, dirt, sand, rock, water, tree** — are distributed across four biomes that tile seamlessly across the infinite map.

---

### Map Elements & Terrain

#### Terrain tile types

Every floor tile and solid object is assigned one of the following terrain types. This type drives rendering color, traversability, and physics registration.

| ID | Name | Traversable | Guardian effect | Mini-map color |
|---|---|---|---|---|
| `TERRAIN.GRASS` | Grass | ✅ | None (default) | `#3a7d44` |
| `TERRAIN.DIRT` | Dirt | ✅ | None | `#8b6340` |
| `TERRAIN.SAND` | Sand | ✅ | Speed ×0.75 (soft ground) | `#c8aa6e` |
| `TERRAIN.ROCK_WALL` | Rock / Stone wall | ❌ | Solid — blocks movement & LOS | `#6b6b6b` |
| `TERRAIN.WATER` | Water | ❌ | Impassable — legs cannot step in water | `#2a6fa8` |
| `TERRAIN.TREE` | Tree | ❌ | Solid circular obstacle — blocks movement & LOS; **destructible** | `#1e5c2a` |

*Walls generated by BSP use the biome's wall material (e.g. rock in desert/cave biomes, earth in grassland), so `ROCK_WALL` covers stone/earth walls generically at this stage.*

---

#### Biome system

Biome is assigned at **chunk granularity** using two-octave fractional Brownian motion (fBm) noise evaluated at the chunk centre `(cx, cy)`. Two noise values — `warmth` and `moisture` — are mapped to a 2D biome table:

```
           moisture →
          low        high
warmth  ┌──────────┬──────────┐
 high   │  DESERT  │  SWAMP   │
        ├──────────┼──────────┤
 low    │ GRASSLAND│  CAVE    │
        └──────────┴──────────┘
```

| Biome | Floor tile | Wall material | Water pools | Tree density | Rock density |
|---|---|---|---|---|---|
| **Grassland** | Grass | Dirt/earth | Rare (5%) | Common (15–25 per chunk) | Sparse (2–5) |
| **Desert** | Sand | Rock | None | None | Dense (8–15) |
| **Swamp** | Dirt | Earth | Common (30% room area) | Moderate (8–12) | None |
| **Cave** | Dirt | Rock | Occasional (10%) | None | Very dense (15–25) |

Noise is computed using the same `mulberry32`/`hashCoords` utilities so biome assignment is fully deterministic from `WORLD_SEED`. Adjacent chunks sharing the same biome look seamless; the transition between biomes is a gradual blend zone one tile wide at the chunk border (floor tiles interpolate between the two biome colors).

---

#### water

- **Tile type:** `TERRAIN.WATER` — registered with `PhysicsWorld` as a `Layer.WALL` AABB so guardian legs cannot step into it and body cannot enter.
- **Generation:** Water pools appear inside rooms only (never in corridors, which must stay passable). A pool is a convex blob carved by randomly removing corners from a rectangle — seeded per room.
- **Visual:** Animated shimmer via a per-frame `sin(time + tile_index × 0.3)` brightness oscillation on the fill color (`#2a6fa8` → `#3a8fcc`).
- **Pool size:** 2–8 tiles across; a room never has more than 30% of its floor area as water to prevent total blockage.

---

#### Trees

- **Tile type:** `TERRAIN.TREE` — registered as a **circle body** (`physics.addCircle`) with radius 18 px on `Layer.WALL`.
- **Generation:** Scattered inside room floor areas using Poisson-disk sampling (minimum separation 64 px between tree centres, 80 px from room walls). This prevents trees clustering in unpassable clumps while keeping spacing natural.
- **Visual:** Two-layer render: a dark green filled circle (canopy, radius 18 px) with a lighter `#2e8b4e` highlight arc at top-left for depth; a brown trunk dot (radius 5 px) at the base offset slightly south.
- **LOS:** `physics.castSegment` already blocks on any `Layer.WALL` body, so trees block enemy vision and laser fire automatically.
- **Destructibility:** Trees use the same laser-damage system as bricks. `durability = 0.4 s` (thicker than a single brick). At 50% health the canopy turns dark and scorched (`#3d2b1f`) and a charred-bark crack pattern is drawn on the trunk. At 0% the tree dies — physics body deactivated, tile becomes floor — and explodes into green-leaf + orange-ember particles (18 total). Sound: `Sound.playTreeBurn()` at crack threshold, `Sound.playTreeBreak()` on death.

---

#### Rocks

- **Tile type:** `TERRAIN.ROCK_WALL` — registered as a small AABB (`24 × 24 px`) on `Layer.WALL`.
- **Generation:**  Rocks are placed as **scatter objects** inside rooms (distinct from wall tiles). They use a seeded grid jitter: divide the room into a coarse grid, place a rock in each cell with probability based on biome density, jittered by ±8 px from cell centre.
- **Visual:** Irregular polygon approximated by 6–8 points displaced from a base circle using perlin noise per rock seed; filled `#888` with a darker `#555` shadow offset.
- **Destructibility:** Rocks use the same laser-damage system as bricks. `durability = 0.25 s` (slightly tougher than a brick). At 50% health a procedural crack is drawn across the rock face (white fracture lines). At 0% the rock explodes into grey-stone + brown-dust particles (12 total), physics body deactivated, tile becomes floor. Sound: `Sound.playRockCrack()` at crack threshold, `Sound.playRockBreak()` on death.

---

#### Generation algorithm — updated to include terrain

```
generateChunk(cx, cy):
  seed   = hash(cx × 2654435761 ^ cy × 2246822519 ^ WORLD_SEED)
  rng    = mulberry32(seed)

  0. Biome assignment: evaluate fBm noise at (cx, cy) → biome type
     (grassland / desert / swamp / cave)

  1. BorderDoorways: for each of the 4 edges compute 1–2 doorway centers
     using hash(shared-edge-key, WORLD_SEED) so both sides match

  2. BSP partition: recursively split the 1024×1024 interior at depth ≤ 3,
     minimum partition 240 px — produces 4–8 leaf rooms

  3. Room carve: each BSP leaf room is shrunk by a random margin (20–60 px)
     to produce the actual open floor rectangle

  4. Intra-chunk corridors: connect sibling BSP nodes with a 120 px wide
     L-shaped corridor; corridor floor = biome floor tile (no scatter objects)

  5. Border connections: for each doorway find the nearest room centroid,
     draw a 120 px wide axis-aligned corridor from room centroid to border

  6. Wall fill: rasterise everything at TILE_SIZE = 32 px; wall tiles get
     biome wall material; floor tiles get biome floor material

  7. Water pools (swamp / cave): for each room, carve rng-seeded water blobs
     covering ≤ 30% of room area; register as WALL AABBs

  8. Tree scatter (grassland / swamp): Poisson-disk sample tree positions
     inside rooms; register each as a WALL circle body

  9. Rock scatter (desert / cave): grid-jitter rocks inside rooms at biome
     density; register each as a destructible WALL AABB
```

---

#### Terrain rendering pass

Rendering uses two canvas passes per visible chunk:

1. **Floor pass** — iterate all floor tiles, fill `ctx.fillRect` with biome floor color. Water tiles get the shimmer override. A subtle ±5% brightness noise per tile (seeded from tile position) breaks up the flat-color look.
2. **Object pass** — iterate scatter objects in draw order (south-most drawn last for a painter's-algorithm depth feel). Trees are drawn after rocks.

Wall tiles are rendered as the existing `Brick` class, but `Brick.color` is set from the biome wall palette rather than a single fixed grey.

---

#### Mini-map terrain colors

The mini-map uses terrain-type colors so the player can read biome geography at a glance:

| Tile type | Mini-map fill |
|---|---|
| Grass floor | `#3a7d44` |
| Dirt floor | `#7a5230` |
| Sand floor | `#c8aa6e` |
| Water | `#2a6fa8` |
| Rock wall / earth wall | `#555` |
| Tree | `#1e5c2a` |
| Corridor | biome floor color at 70% brightness |
| Unexplored | `rgba(0,0,0,0.85)` fog of war |

---

### Generation algorithm summary

```
generateChunk(cx, cy):
  seed   = hash(cx × 2654435761 ^ cy × 2246822519 ^ WORLD_SEED)
  rng    = mulberry32(seed)

  1. BorderDoorways: for each of the 4 edges compute 1–2 doorway centers
     using hash(shared-edge-key, WORLD_SEED) so both sides match

  2. BSP partition: recursively split the 1024×1024 interior at depth ≤ 3,
     minimum partition 240 px — produces 4–8 leaf rooms

  3. Room carve: each BSP leaf room is shrunk by a random margin (20–60 px)
     to produce the actual open floor rectangle

  4. Intra-chunk corridors: connect sibling BSP nodes with a 120 px wide
     L-shaped corridor (horizontal leg then vertical leg, or vice-versa)

  5. Border connections: for each doorway find the nearest room centroid,
     draw a 120 px wide axis-aligned corridor from room centroid to border

  6. Wall fill: rasterise everything at TILE_SIZE = 32 px; every tile that
     does not fall inside a carved room or corridor becomes a Brick
```

**Why BSP over pure noise:** Noise-based caves are organic and beautiful but produce dead ends and isolated pockets that frustrate walking-Guardian movement (body radius 50 px, 6 legs extending ~120 px). BSP guarantees that every room is reachable, corridors are always wide enough for the guardian, and generation is O(n) in the number of tiles.

---

### Chunk lifecycle

```
┌──────────────────────────────────────────────┐
│  Load radius  = 2 chunks around player       │
│  Active cache = load² area ≈ 25 chunks max   │ 
│  Unload when  > 3 chunks from player          │
│  Max cached   = 200 chunks (LRU eviction)    │
└──────────────────────────────────────────────┘

                  unload ←── ●●●●●●●●●●
                  active     ●●●□□□●●●●  (□ = visible)
                  load   ──► ●●□□P□□●●
                             ●●□□□□□●●
                             ●●●●●●●●●●
```

1. Each frame: player chunk coordinates computed from `Math.floor(pos / CHUNK_SIZE)`
2. For each chunk in a 5×5 grid centered on player chunk: generate + load if absent
3. Physics bodies registered with `physics.addAABB()` on load
4. Chunks outside 3-chunk radius: `physics.removeBody()` for all bricks, evict from cache

---

### Camera specification

| Property | Value |
|---|---|
| Follow style | Exponential lerp — `cam += (target - cam) × lerpFactor × dt` |
| Lerp factor | 8.0 (tight follow; player never leaves centre by more than ~20 px at max speed) |
| Dead zone | Optional 40 px radius — camera only starts moving when player leaves dead zone |
| Screen shake | `shake(magnitude, duration)` — per-frame random offset decaying exponentially |
| Key methods | `apply(ctx)`, `restore(ctx)`, `worldToScreen(wx, wy)`, `screenToWorld(sx, sy)` |

---

### Mini-map specification

| Property | Value |
|---|---|
| Position | Top-right corner, 16 px inset |
| Size | 200 × 200 px |
| World scale | 1 minimap px = 16 world px (covers ~3200 × 3200 px = ~3 chunks) |
| Fog of war | Unexplored chunks: `rgba(0,0,0,0.85)` overlay; explored: terrain-type colors (see Map Elements section) |
| Entities | Player: cyan dot ⌀ 6 px; Enemies: red dot ⌀ 4 px |
| Viewport rect | White outline showing current camera view bounds |
| Toggle key | `M` (keeps same key convention as other toggles) |

---

### File changes

| File | Change |
|---|---|
| `camera.js` *(new)* | `Camera` class — smooth follow, apply/restore, coordinate conversion, screen shake |
| `mapgen.js` *(new)* | `ChunkGenerator` — BSP, border doorways, biome assignment, terrain fill, water/tree/rock scatter |
| `chunkmanager.js` *(new)* | `ChunkManager` — LRU chunk cache, load/unload lifecycle, physics registration |
| `minimap.js` *(new)* | `Minimap` — terrain-colored explored rendering, entity dots, viewport rect, fog of war |
| `terrain.js` *(new)* | `TERRAIN` enum, biome definitions, fBm noise, Poisson-disk sampler, biome color palette |
| `world.js` | Remove fixed `buildWalls()`; `loadChunk` creates `Brick` + scatter objects; `unloadChunk` tears down physics |
| `main.js` | Instantiate `Camera`, `ChunkManager`, `Minimap`; camera-transformed render loop; mouse world-space fix |
| `renderer.js` | Floor-pass and object-pass tile renderers; tree, rock, water shimmer draw helpers |
| `utils.js` | Add `mulberry32(seed)` seeded RNG, `hashCoords(cx, cy, seed)` hash, `poissonDisk(rect, minDist, rng)` |

---

### Phase 9 milestones

| Milestone | Deliverable |
|---|---|
| M9-A: Camera | `Camera` class; rendering switches to world-space; player stays centred |
| M9-B: Chunk skeleton | `ChunkManager` loads/unloads fixed-layout test chunks; physics bodies register and deregister cleanly |
| M9-C: BSP generation | `ChunkGenerator` produces traversable rooms + corridors; no stuck-guardian dead ends |
| M9-D: Terrain & biomes | `terrain.js` biome table + fBm noise; floor tiles render in biome colors; four distinct biomes visible |
| M9-E: Scatter objects | Water pools, trees (Poisson-disk), rocks (grid-jitter) generated per biome; all registered with physics |
| M9-F: Border stitching | Adjacent chunks connect seamlessly; biome blending at borders; player walks freely between chunks |
| M9-G: Mini-map | `Minimap` with terrain-color explored rendering, fog of war, explored tracking, entity dots |
| M9-H: Polish | Enemy spawning in rooms; tree/rock destruction particles + sound SFX; water shimmer animation |

---

## File Structure

```
guardian/
├── index.html              # Main HTML page
├── css/
│   └── styles.css         # Styling
├── js/
│   ├── main.js            # Entry point, game loop
│   ├── guardian.js        # Guardian class
│   ├── leg.js             # Leg class with IK
│   ├── kinematics.js      # IK/FK algorithms
│   ├── gait.js            # Walking pattern logic
│   ├── input.js           # Keyboard/mouse input
│   ├── renderer.js        # Canvas drawing utilities
│   └── utils.js           # Math helpers (vectors, etc.)
├── assets/                # Future: images, sounds
└── docs/
    ├── PROJECT_PLANNING.md
    └── TECHNICAL_SPECIFICATION.md
```

---

## Success Metrics

### Technical Performance
- Maintains 60 FPS with all legs animating (84 total segments)
- IK solver completes in < 3ms per leg (< 18ms total for 6 legs)
- FABRIK converges in < 10 iterations
- No visual jittering or stuttering

### Visual Quality
- Legs move naturally and believably
- Maintains balance (no unrealistic poses)
- Smooth transitions between states

### User Experience
- Intuitive controls
- Responsive to input
- Interesting to watch walk

---

## Risk Assessment

### Technical Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| IK solver too complex | High | Start with 2-segment analytical solution |
| Performance issues | Medium | Profile early, optimize render loop |
| Gait looks unnatural | Medium | Reference real hexapod videos, iterate |
| Browser compatibility | Low | Use standard Canvas API, test on major browsers |

### Schedule Risks
- **Risk**: Kinematics takes longer than expected
- **Mitigation**: Phase 2 is flexible; can spend extra time here as it's foundational

---

## Learning Resources

### Inverse Kinematics
- [FABRIK: A Fast Iterative Solver](http://www.andreasaristidou.com/FABRIK.html) - Primary method for 14-segment legs
- [Cyclic Coordinate Descent (CCD)](https://sites.google.com/site/auraliusproject/ccd-algorithm) - Alternative IK approach
- [Multi-Segment IK Tutorial](https://www.alanzucconi.com/2017/04/06/implementing-fabrik/)
- Constraint handling for natural joint limits

### Hexapod Gaits
- Tripod gait (most stable and common)
- Tetrapod gait (alternative)
- Wave gait (slow but stable)

### Reference Material
- Real Guardian movement from BOTW videos
- Hexapod robot videos (robotics community)
- Procedural animation talks from GDC

---

## Future Enhancements (Post-MVP)

### Phase 7+ Ideas
- **Laser Targeting**: Guardian tracks and aims at targets
- **Terrain Adaptation**: Legs adjust to uneven ground
- **Climbing**: Guardian scales obstacles
- **Combat**: Shooting mechanics
- **Multiple Guardians**: Pathfinding and AI
- **Physics Integration**: Collision detection
- **WebGL Upgrade**: Better performance, more guardians
- **Mobile Support**: Touch controls
- **Multiplayer**: Socket.io for networked guardians

---

## Development Approach

### Iterative Development
1. **Build Incrementally**: Each phase adds one major feature
2. **Test Continuously**: Validate each component before proceeding
3. **Visual Debugging**: Always show what the code is doing
4. **Refactor Regularly**: Clean up code after each phase

### Code Quality Standards
- Clear variable and function names
- Comments explaining kinematic calculations
- Modular design (separate concerns)
- No premature optimization

### Testing Strategy
- Manual testing in browser
- Visual debugging overlays (show IK targets, joint angles)
- Performance monitoring (FPS counter)
- Cross-browser testing (Chrome, Firefox, Safari)

---

## Timeline Summary

**Total Estimated Time**: 4-6 weeks for polished MVP

- **Fast Track (2-3 weeks)**: Core walking functionality only
- **Standard (4-6 weeks)**: Includes polish and player control
- **Extended (6-8 weeks)**: Additional features and refinements

**Recommended**: Start with Fast Track to validate concept, then extend

---

## Next Steps

1. ✅ Review this planning document
2. ✅ Review technical specification document
3. ⬜ Set up basic project structure (HTML, CSS, JS files)
4. ⬜ Implement render loop and canvas
5. ⬜ Begin Phase 2: Single leg IK implementation

---

## Questions to Consider

Before starting implementation:
- [ ] Do you want TypeScript or vanilla JavaScript?
- [ ] Should we use any libraries (e.g., matter.js for physics)?
- [ ] Target frame rate: 60 FPS or 30 FPS?
- [ ] Visual style: Minimalist/geometric or detailed/artistic?
- [ ] Leg count: Stick with 6 or experiment with 4/8?

---

*Document Version: 1.0*  
*Last Updated: 2026-04-04*
