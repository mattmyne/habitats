# Rotating space habitat

A walk-in simulator of a rotating space habitat. It starts as a small test station: 10 m from axis
to floor, 24 m long, turning at 9.46 rpm to give 1 g at the floor. The opening screen lets you change
the radius, from 10 to 250 m, the length, from 24 to 300 m, and the spin. The extra length is lawn with
trees, beyond the garden and the store.

**Try it at https://mattmyne.github.io/habitats/**. It works on computers, and on phones and tablets by touch.

## Running it

```
npm install
npm run dev
```

Then open http://localhost:5173. `npm test` runs the physics tests and `npm run build` makes a
version for a web server in `dist`.

Each push to `main` runs the tests and, if they pass, publishes the page (`.github/workflows/publish.yml`).

The controls are listed on the opening screen; press Esc to see them again.

On a phone or tablet, touch controls appear: a stick under the left thumb to walk, climb and steer the glider,
buttons on the right, and dragging anywhere else to look round. The buttons change with what you can do: Jump and
Walk on the floor, Push off and Let go on the ladder, Jet and Glider in the air. The ••• button has the ladder top, the
outside view (pinch to move it nearer or further), other balls and slow motion, and ☰ pauses. Phones show fewer readings and
no inset view. On a computer with a touch screen, the controls follow whichever of touch and mouse you used last.

The view moves slightly up and down as you walk, and you hear footsteps in time with it. Both follow your weight: in the Moon-weight
habitat your steps are slow and quiet, and sprinting spinward they are quick and heavy. The view never tilts, and your aim is not
affected. Landings and collisions make a thump, louder the harder they are, and your feet scrape while they slide.
Hard ones also shake the view briefly. J turns the bob and the shake off. They start off if your device is set to reduce motion. The wind gets louder with your
speed through the air, so a fall from the axis starts in silence. N turns the sound off.

The compass at the top shows which way you are facing: spinward (SPIN) in red, antispinward (ASP) in
green, and the two ends of the axis, FORE in white and AFT in light blue. Red is a warning that moving
spinward makes you heavier, and green that moving antispinward makes you lighter. Fore is the garden end, so
when you face fore the habitat turns anticlockwise, with spinward on your right. The habitat is not travelling
anywhere, so fore and aft are only a convention. If you float past the axis, SPIN and ASP change sides, because the floor that was above you is now
the one below. They change about 10 cm past it, so that they do not flicker when you float at the centre.

While you are gliding, a gauge to the left of the centre shows your airspeed. The red marker on it is the stall
speed: the slowest you can fly and still hold your height. It moves, because it depends on how much lift you need. It
is higher flying spinward than antispinward, higher near the floor and higher in a banked turn. The bar turns
amber within 15% of the marker, and red, with a white marker, below it or if the wing stalls. Raising the nose sharply can stall the wing
well above the marker, as in any aircraft. A triangle above the bar means that you are flying faster than 25 m/s,
the top of the gauge.

A gauge to the right of the centre shows your vertical speed. A green bar grows upwards
when you climb, and an amber one downwards when you sink. It turns red above 5.5 m/s, which would make a hard
landing. The scale is stretched near the middle, so that a gentle glide still shows. The exact figure is with the
other readings.

## Things to try

- **Compare sizes** with the buttons on the opening screen (Esc to go back to it). In a 224 m habitat,
  walking spinward adds 7% to your weight instead of 33%, and a dropped ball lands 11 cm from the
  point below your hand instead of 64 cm. Changing the radius keeps your weight the same by changing the spin.
- **Stop the spin** (0 rpm) and jump. Nothing brings you back, so you carry on to the far side.
- **Drop a ball** (right mouse) while looking along the axis. At 10 m radius it lands 0.64 m antispinward of the
  point below your hand. If you face spinward instead, it drifts back into your legs.
- **Throw a ball**, then press V. The path curves inside (amber), but is almost
  straight seen from outside (blue).
- **Sprint antispinward** (3, then W) and watch your weight fall to about 0.03 g. Then jump.
- **Watch the whole path** of the last ball, bounces and rolling included: it is drawn until the ball
  stops. Seen from outside, a ball rolling on the floor goes round in circles, because the floor does.
  Where the ball is within 5 cm of the floor, the path is pink inside and purple outside. P hides it.
- **Follow a ball** with its marker. The last ball you released has a larger cross-hair showing its
  distance from you, or an arrow towards it if it is out of view and still moving. M hides the markers.
- **Climb the ladder** (or press L to go straight to the top) and watch the sideways push in the readings. Let go at the axis and you float.
  Throwing a steel ball there pushes you slowly the other way.
- **Jump from the top of the ladder.** Press L, which faces you across the habitat, and push off with Space.
  (If you push off along the axis instead, you stay on it and never come down.) At 10 m radius you reach the floor at about
  8 m/s, nearly all of it sideways, because the floor is moving and you are not. A sideways landing is soft,
  because your legs have little downward speed to stop, and you weigh very little until the floor's
  grip brings you up to its speed. The danger is what you might slide into.
- **Land running.** Before you reach the floor, choose sprint (3) and hold W, facing the way you are going. At 10 m your legs can
  match the floor, so you run on without sliding. At 56 m you land at about 17 m/s, which is faster than you can sprint, but running
  more than halves the slide.
- **Fly the glider.** Choose "56 m, 1 g" for a quick flight, or "224 m, for gliding" for more room to turn. Press L,
  push off with Space and press H. Hold W to dive until you are about halfway down, then let go. The mouse
  or W and S lower and raise the nose, and A and D bank it to turn. The direction matters: at 224 m, flying antispinward near the floor you weigh about 0.6 g, fly at
  10 m/s and sink at 0.5 m/s, so a flight from 100 m up lasts over 4 minutes. Flying spinward you weigh about
  1.8 g, have to fly at 17 m/s and sink at nearly 3 m/s, so it lasts about half a minute. To land, fly
  antispinward and hold S for the last 2 m.
- **Fly spinward** at 224 m for a challenge. One way is to turn right round at the top of the ladder before pushing off,
  open the glider and leave the controls alone: it drops steeply, then levels out. Diving turns it antispinward instead.
  The other is to launch as usual, and after the dive bank until the compass shows SPIN, then level out. At 56 m neither
  works: you meet the floor or an end wall first.
- **Fly it somewhere smaller.** The glider opens at any radius. At 1 g it flies well antispinward if the
  radius is about 40 m or more. Below about 80 m, though, flying spinward means more than 3 g and hitting the
  floor within seconds. At 10 m the wing is half as wide as the habitat, and you manage only short hops,
  unless you fly along the axis in a long one.

## How the physics works

Everything is calculated in the frame that turns with the habitat. There is no gravity in the code.

- **Free flight** is exact. Each step converts to the non-rotating frame, moves in a straight line
  and converts back (`freeFlight` in `src/physics/rotatingFrame.ts`). This is the exact solution for
  centrifugal plus Coriolis acceleration.
- **Air** turns with the habitat, so drag depends on speed relative to the habitat.
- **The glider** has lift and drag that depend on the angle at which it meets the air, with a best
  glide of about 12 m forwards for each metre down in even gravity. Beyond about 18° the wing stalls: it
  loses lift and gains drag. It is based on a typical hang glider with a 14 m² wing, and the
  coefficients are estimates. The change of weight with direction is not put in; it comes from the rotation.
- **Rolling** balls are slowed by a resistance proportional to their weight. It is lowest on the hard
  floor, higher on the running track and much higher on grass. The values are estimates. A ball
  rolling along the axis swings back and forth, because the habitat turns the axis it is spinning about.
- **Bounces** are lower on the running track than on the hard floor, and lowest on grass. These values
  are estimates too.
- **Weight** is the push needed to hold you at your distance from the axis. It uses your centre of
  mass, which is 0.95 m nearer the axis than your feet, so you weigh 0.905 g standing still.
- **Steps** when running are short flights: you push off, and your weight at the time brings you back down, which is when you
  hear the footstep. People push off less hard at low weight, in proportion to its square root
  ([Polet and others, 2018](https://doi.org/10.1242/jeb.162024)), so their steps get slower but not higher. They also change
  from walking to running at a lower speed ([Kram and others, 1997](https://pubmed.ncbi.nlm.nih.gov/9076966/)), so in the
  Moon-weight habitat even the walking pace is a gentle bound. How hard people push off on Earth, and how they
  run when heavier than on Earth, are estimates.
- **Grip** is proportional to weight, which is why an antispinward sprint never quite reaches zero.

The tests compare this with an independent numerical integration, straight-line motion seen from
outside, and the exact formula for where a dropped ball lands.

## Simplifications

- Balls have no lift from spin (Magnus effect).
- In flight your body keeps its orientation relative to the habitat, and you turn your feet to the
  floor automatically as you get near it.
- The glider holds its angle to the air and its bank by itself, and levels out when only slightly
  banked or upside down. A real pilot shifts their weight to do this. It goes back to its best gliding
  angle when you let go of the controls. Only your body touches things, not the wing tips,
  which would hit the floor and furniture in the smallest habitats.
- Only the trunks of the trees are solid.
- Changing the radius, length or spin starts you again in a new habitat. You cannot feel it speed up or slow down.
- The light from the tubes fades more slowly in larger habitats, so that the floor stays equally bright.
- Landings and collisions never injure you or knock you over. You only get a message.
- You always jump at 3 m/s, whatever your weight.
- Your steps only time the sound and the movement of the view. The physics slides you smoothly along.
- You cannot collide with the ladder, only climb it. Furniture does not move.
- The readings show what you would feel. A screen cannot reproduce weight, or the dizziness that
  turning your head at 9.5 rpm would cause.

## Layout

| Path | Contents |
|---|---|
| `src/physics/` | The simulation. Does not use Three.js or the browser. |
| `src/physics/glider.ts` | The glider's lift, drag, stall and steering |
| `src/layout.ts` | Floor zones, furniture, trees, windows and ladder, for any radius, length and spin |
| `src/compass.ts` | The compass at the top of the screen |
| `src/airspeedGauge.ts` | The glider's airspeed gauge, with its stall marker |
| `src/climbGauge.ts` | The glider's vertical speed gauge |
| `src/stride.ts` | The timing of steps, and how far they move the view |
| `src/shake.ts` | The shake of the view after a hard knock |
| `src/sound.ts` | Wind, footsteps, landings and collisions, made as they play |
| `src/settingsPanel.ts` | The radius, length and spin controls |
| `src/random.ts` | Repeatable random numbers for textures, sky and trees |
| `src/view/` | Station model, textures, sky, glider, path lines and ball markers |
| `src/input.ts` | Keyboard and mouse |
| `src/touchControls.ts`, `src/touchMode.ts` | The touch controls, and when to show them |
| `src/start.ts` | Checks that the browser can run the simulator, then loads it |
| `src/main.ts` | Cameras, controls and the main loop |
| `tests/` | Physics tests |
| `public/` | The picture shown when the page is shared |

## Licence

You may use, change and share this code, including commercially, as long as you keep the copyright notice. It is
under the [MIT licence](LICENSE), and so is three.js, which it is built with.
