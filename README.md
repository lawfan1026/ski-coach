# Ski coach

A ski coaching simulator that runs in the browser. Pick what you want to work on, or describe what went wrong, and it shows the mistake next to the right way in slow motion on a slope you can change.

![A mogul lesson: the mistake on the left, the right way beside it, and the muscles at work](docs/lesson.jpg)

There are no stored lessons. A physics engine skis the hill in front of you, finds a good way down it, then skis it again with the mistake. Every number, step, timing and muscle on screen is read from those two runs. Make the bumps taller or the snow icier and the advice changes with them.

## What it does

- **Learn.** Moguls, steep ice, short turns, carving, trees, powder and crud, rollers, switch, jumps, 180, 360, boxes and slalom. Mistake and fix side by side or overlaid, from any angle, at any speed. Foot pressure, order of movement, pole touch, and a figure with 43 muscles on each side showing which ones work and how hard.
- **Ride.** Ski the slope yourself with the keyboard, also through the skier's eyes, to practise looking ahead.
- **Build.** Sculpt a slope, add bumps, trees, jumps and boxes, set a challenge, and share it as text. Or turn a photo of a slope into one you can ski.
- **Video.** Compare your own clip with the coach. Ordinary and 360 video both work. The clip never leaves your computer.
- **Real mountains.** Named runs at Whistler, Blackcomb and Grouse, shaped from open height data.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
git clone https://github.com/lawfan1026/ski-coach.git
cd ski-coach/web
npm install
npm run dev
```

Open the address it prints. Chrome or Edge draw it best. `npm install` also downloads the 30 MB body tracker that the Video page uses. If that fails, everything else still works, and `npm run pose` tries again.

`npm run build` writes a finished site to `web/dist`. It uses only relative paths, so any static host will do.

The picture always comes out at your screen's full resolution, or at 4K if you choose that in the settings, and F fills the screen with it. A slower chip draws part of each picture fresh and fills in the rest from the ones before. On a Windows laptop with two graphics chips the browser often picks the slow one. Open Settings, System, Display, Graphics, add your browser, choose Options, then High performance, and restart the browser.

### Your own size and skis

Set them behind the button at the top right. To make them the default for your own copy, put a `web/profile.json` next to `package.json`. Git ignores it.

```json
{
  "pounds": false,
  "spin": -1,
  "box": -1,
  "body": { "height": 1.75, "mass": 72 },
  "gear": { "length": 1.70, "radius": 15, "waist": 0.09 }
}
```

`spin` is -1 for left and 1 for right. `box` is -1 to slide facing left and 1 to slide facing right. Lengths are in metres and mass is in kilograms.

## Share a slope

In Build, "Copy as text" puts the whole slope on the clipboard: its shape, trees, weather and challenge. Someone else pastes it under "Keep it" to open it.

## Add to it

| To add | Edit |
|---|---|
| A slope to the list | `PLACES` in `web/src/hills.ts` |
| A skill | `TOPICS` in `web/src/hills.ts` |
| A mistake | `faults()` in `core/src/coach.cpp` for what the body does, `web/src/text/problems.ts` for the words |
| A step in the order of movement | `web/src/coach.ts` |
| Another resort | `assets/mountains.py`, then `web/src/scene/mountains.ts` |

A mistake is a change to the technique, not an animation. For example, "legs too stiff" turns absorbing off and makes the stance taller, and the engine works out what the bumps then do.

### Where things are

- `core/` is the engine in C++: terrain (`terrain.cpp`), choice of line (`path.cpp`), skis, snow and balance (`sim.cpp`), joints (`pose.cpp`), muscles (`muscles.cpp`) and the search for good technique (`coach.cpp`).
- `web/` is the page: Three.js on WebGPU, or WebGL 2 where that is missing.
- `assets/` holds the Python scripts that made the skier, muscle maps, trees and mountains in `web/public/data`. You need them only to change those files.

After changing `core/`, rebuild the engine. This needs Zig, which comes as a Python package:

```bash
pip install ziglang
./build.sh
```

### Tests

```bash
cd web
npm test
```

They ski every lesson and check that the coach gets down safely, that harder hills ask for different technique, that the right muscles work over a bump and before a jump, and that photo slopes and clip measurements come out right.

## How far to trust it

The skier obeys real forces: gravity, edge grip, drag, balance over the feet, the reach and strength of the legs, and spin that has to come from the take-off. Muscle effort is worked out from the forces at each joint and from published muscle strengths, then shared between the muscles that can do the job. It is an estimate for a healthy adult, not a measurement of you.

Some things are simplified. Heights of real mountains come from a 30 metre grid, so the run has the right shape and steepness, but the bumps, rolls and single trees are made up. Snow is a surface with grip, depth and hardness, not grains. Steepness read from a photo is a guess until you correct it. Numbers from a clip depend on how well the camera sees your body.

It is a way to understand skiing better, not a replacement for a lesson. Learn jumps and spins with a coach, in a park, with a helmet.

## Credits

- Mountain heights: Natural Resources Canada, [Medium Resolution Digital Elevation Model](https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da). Contains information licensed under the Open Government Licence – Canada.
- Forest and water: © ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium, CC BY 4.0.
- Runs, lifts and cliffs: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), through [Overture Maps](https://overturemaps.org), Open Database License. The run and lift data in `web/public/data/whistler.json` and `grouse.json` stays under that licence.
- Body shape: [MakeHuman](http://www.makehumancommunity.org) base mesh, CC0.
- Muscle strengths: Rajagopal and others, 2016, ["Full-Body Musculoskeletal Model for Muscle-Driven Simulation of Human Gait"](https://pmc.ncbi.nlm.nih.gov/articles/PMC5507211/).
- Body tracking in clips: [MediaPipe](https://github.com/google-ai-edge/mediapipe), Apache License 2.0.
- Drawing: [Three.js](https://threejs.org), MIT. Lettering: Barlow, SIL Open Font License.

This project is not connected with Whistler Blackcomb, Grouse Mountain or any ski maker.

The code is under the [MIT License](LICENSE).
