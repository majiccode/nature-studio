# Nature Studio

**Paint a little world, one brushstroke at a time.**

A browser-based landscape painter with organic trees, wildflower meadows, reflective water, and skies that change the light across your scene. Built with vanilla JavaScript, Canvas 2D, and WebGL—no third-party libraries or build step.

**[Open Nature Studio →](https://majiccode.github.io/nature-studio/)**

![A landscape painted in Nature Studio: a cherry-blossom tree, wildflowers, and a rocky shoreline beneath a glowing moon and a cloud-streaked, starry purple sky.](nature-studio.png)

*A landscape painted in Nature Studio by Paul Adams.*

## Features

- **Organic trees** — Draw trunks and connected limbs with procedural shape variation, textured bark, and seven bark palettes, including oak, silver birch, maple, and redwood.
- **Living foliage** — Shower branches with summer leaves, autumn colours, cherry blossom, or meadow tones. Send a wind gust through the scene to shake leaves loose.
- **Grass, moss & wildflowers** — Pull upward for grass, sweep across the ground for mossy cover, then shower suitable grass tips with poppies, daisies, buttercups, cosmos, and cornflowers.
- **Layered terrain** — Shape the ground plane, choose soil colours, and draw distant ridgelines with atmospheric depth and surface texture.
- **Rocks & water** — Scatter weathered, moss-covered boulders and paint reflective ponds, lakes, or winding streams with adjustable ripples.
- **Sky & clouds** — Move from starry nights to sunrise and golden hour. Paint volumetric-looking clouds and adjust haze, sun glow, and exposure; scene lighting follows the sky.
- **Camera effects** — Finish with an ordered stack of vignette, film grain, chromatic aberration, saturation, contrast, warm grading, watercolour, oil painting, pointillism, halftone, pencil drawing, and bokeh, alongside HDR bloom and ACES tone mapping.
- **Explore & export** — Zoom and pan around your landscape, fit the entire scene, and save the current view as a PNG.
- **Seasonal cycles** — Deciduous leaves turn warm autumn colours and blow away, then bud again in spring. Wildflowers fall and return; pine foliage remains evergreen.
- **Weather on the landscape** — Rain rings ripple across water, puddles collect and dry, and cold mornings frost the scene. Winter storms accumulate snow; dense summer storms bring lightning and occasional brief tree fires.
- **Wildlife** — Wildflowers attract butterflies, birds perch and hop between branches, dragonflies visit water, and summer evenings glow with fireflies. Regular fly-bys include loose starling flocks and migrating geese in V formations.
- **Shared wind & optional sound** — A gentle breeze connects clouds, foliage, insects, rain, and water. Use **Sound Off / On** for synthesized wind, rain, birds, and delayed thunder.
- **Painting Studio** — Plant complete trees, sweep a perspective forest, or draw a river with banks and stones. Composition guides, guided steps, coordinated lighting looks, and gentle finishing touches help you build a landscape.
- **Editable paintings** — Whole-scene undo/redo, object movement/resizing/removal, JSON save/open, and eight-second animated postcard recording are available in **Painting Studio**.
- **Ground detail & atmosphere** — Paint soft dirt or sand beneath objects, paint fog in Painting Studio, and adjust horizon roughness and mist depth in Ground. Hills can carry tiny forests and snow-capped peaks.
- **Scenery brushes** — Paint bushes, reeds, and ferns; drag fallen logs that become partially submerged driftwood in water. Add animated waterfalls with foam and spray, or brush rapids over water.
- **Happy accidents & palettes** — Select a tree, rock, or scenery object and use **Try Another Shape** without changing its placement. Soft Woodland, Warm Autumn, Pastel Spring, and Moonlit Blue coordinate new brush colours.
- **Painting timelapse** — Record your undo-history steps building the landscape, followed by a few seconds of the living scene. The editable painting is restored after export.

## Get painting

1. Open the [app](https://majiccode.github.io/nature-studio/) and select a tool from the left-hand palette.
2. Set your ground area and sky, then draw hills, water, and rocks to establish the landscape.
3. Use **Tree** to drag upward from the ground for a trunk; start another stroke on an existing limb to branch out. Choose a bark and foliage palette, then use **Leaf Shower**.
4. Use **Folliage** to paint grass and moss. Add a **Wildflower Shower** once your ground cover is in place.
5. Paint clouds, tune the camera effects, and select **Save PNG** to export your view.

### Navigation

| Action | Control |
| --- | --- |
| Paint | Click/touch and drag with a brush selected |
| Zoom | Scroll or pinch |
| Pan | Hold **Cmd** (macOS) or **Ctrl** and drag |
| Fit the landscape | **Show Entire Scene** |
| Close tool panels | **Escape** |

## Run locally

Serve the repository with any static HTTP server. For example, with Python 3 installed:

```sh
git clone https://github.com/majiccode/nature-studio.git
cd nature-studio
python3 -m http.server 8138
```

Then open **http://localhost:8138** in a modern browser. No package installation or compilation is required.

## Under the canopy

The scene is painted into separate Canvas 2D layers for the background, clouds, hills, water, wood, leaves, ground cover, and rocks. A WebGL renderer composites the layers with lighting and post-processing, while a separate view canvas handles the zoomable workspace and PNG export.

| Path | Purpose |
| --- | --- |
| `index.html` | Workspace and tool controls |
| `css/style.css` | App layout and theme |
| `js/engine.js` | Layers, shared lighting, tool API, navigation, and export |
| `js/tree.js` | Branch geometry, bark, leaf showers, and wind |
| `js/folliage.js` | Grass, moss, and wildflowers |
| `js/landscape.js` | Hills, rocks, and reflective water |
| `js/sky.js`, `js/cloud.js` | Sky controls and cloud painting |
| `js/weather.js`, `js/environment.js` | Storms, snow, wind, rain ripples, puddles, and frost |
| `js/wildlife.js`, `js/ambience.js` | Seasonal wildlife and optional synthesized ambient sound |
| `js/studio.js` | Easy brushes, guides, editing, history, scene files, and video export |
| `js/dirt.js`, `js/fog.js` | Dirt/sand ground detail and paintable mist |
| `js/scenery.js` | Bushes, reeds, ferns, logs, driftwood, waterfalls, rapids, foam, and spray |
| `js/hdr.js`, `js/camera.js` | WebGL compositing and camera effects |
| `js/ui.js` | Tool panels and settings |
| `assets/` | Bark textures |
| `tools/gen-bark-textures.js` | Bark texture generator |

---

Created by **[Paul Adams / majiccode](https://majiccode.github.io/)**.
