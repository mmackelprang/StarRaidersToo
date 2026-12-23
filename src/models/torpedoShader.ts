/**
 * The shader of torpedoes. See TorpedoModel, which feeds it.
 *
 * Lengths are counted in radii of the ball, so all numbers are small. It reads the noise 7 times at most, and nothing
 * in it depends on the size of the screen, except that lines never get thinner than a pixel.
 */

/** Of the ball, as large as the plain sphere of iOS */
export const RADIUS = 0.25;
/** How far from the middle anything can be seen, and how much farther flames go behind a torpedo seen from its side */
export const REACH = 4.4;
export const TAIL = 7;
export const ARCS = 5;

const float = (value: number) => value.toFixed(3);

export const VERTEX = `
attribute vec3 position;
uniform mat4 world;
uniform mat4 view;
uniform mat4 projection;
uniform vec3 flight;
uniform float pictureHeight;
varying vec2 vPlace;
varying vec3 vBack;
varying float vPixel;

void main() {
  vec3 middle = (view * (world * vec4(0., 0., 0., 1.))).xyz;
  vec3 front = normalize(-middle);
  vec3 right = normalize(cross(vec3(0., 1., 0.), front));
  vec3 up = cross(front, right);

  // Backwards along the flight as the camera sees it: nothing if it comes straight at us, 1 if it flies past
  vec3 ahead = mat3(view) * flight;
  vec2 back = -vec2(dot(ahead, right), dot(ahead, up));
  float aside = length(back);
  back = aside > .001 ? back / aside : vec2(1., 0.);
  vBack = vec3(back, aside);

  vec2 corner = position.xy / ${float(RADIUS)};
#ifdef FIRE
  float tail = aside * ${float(TAIL)};
  corner.x += tail * step(0., corner.x);
  corner = back * corner.x + vec2(-back.y, back.x) * corner.y;
#endif
  vPlace = corner;
  gl_Position = projection * vec4(middle + (right * corner.x + up * corner.y) * ${float(RADIUS)}, 1.);
  vPixel = 2. * gl_Position.w / (projection[1][1] * pictureHeight * ${float(RADIUS)});
}`;

export const FRAGMENT = `
uniform sampler2D noise;
uniform vec4 drift;
uniform vec2 phases;
uniform vec4 arcs[${ARCS}];
uniform vec2 bends[${ARCS}];
varying vec2 vPlace;
varying vec3 vBack;
varying float vPixel;

#ifdef FIRE

uniform float quiet;

/** The flames at one moment of their way: they move back, and away from the ball when we see it from ahead */
float flames(float phase) {
  vec2 from = vPlace * mix(1.3 - .8 * phase, 1., vBack.z) - vBack.xy * (vBack.z * 6. * phase);
  from -= vBack.xy * (dot(from, vBack.xy) * .55 * vBack.z); // Longer than wide
  float coarse = texture2D(noise, from * .1 + drift.xy + phase * .07).r;
  float fine = texture2D(noise, from * .06 + drift.zw).b;
  return .58 * coarse + .42 * fine;
}

void main() {
  float tail = vBack.z * ${float(TAIL)};
  float along = dot(vPlace, vBack.xy);
  float burnt = clamp(along, 0., tail) / ${float(TAIL)};
  vec2 beside = vPlace - vBack.xy * clamp(along, 0., tail);
  beside += vBack.xy * (min(along, 0.) * vBack.z * .8); // The flight presses the flames in front against the ball
  float away = sqrt(dot(beside, beside) + .1) / mix(mix(2.9, 1.9, vBack.z), .8, burnt);
  away *= 1. + .8 * quiet; // Close to the ball, and all in all smaller

  float turbulence = mix(flames(phases.x), flames(phases.y), abs(2. * phases.x - 1.)) - .5;
  float heat = 1. - away - .4 * burnt + turbulence * (1.3 + 1.7 * min(1., away + burnt));
  float flame = smoothstep(.05, .75, heat);

  float core = smoothstep(1.4, -.1, length(vPlace) - turbulence);
  float hot = clamp(.8 * smoothstep(.15, 1.2, heat) + .72 * core, 0., 1.);
  vec3 colour = mix(vec3(.75, .04, .0), vec3(1., .27, .02), smoothstep(.0, .28, hot));
  colour = mix(colour, vec3(1., .55, .08), smoothstep(.26, .62, hot));
  colour = mix(colour, vec3(1., .86, .4), smoothstep(.55, .85, hot));
  colour = mix(colour, vec3(1., .98, .86), smoothstep(.72, 1., hot));

  float glow = max(0., 1. - away * .62) * (1. - burnt);
  gl_FragColor = vec4(colour * flame + vec3(1., .2, .02) * glow * glow * .4 * (1. - quiet), flame * .85);
}

#else

void main() {
  float middle = length(vPlace);

  // The skin of the ball, on which bright veins crawl. Seen as round: closer together towards the edge
  float edge = max(.08, vPixel);
  float inside = 1. - smoothstep(1. - edge, 1. + edge, middle);
  float bulge = sqrt(max(0., 1. - middle * middle));
  vec2 skin = vPlace * (.2 / (.45 + bulge));
  float first = texture2D(noise, skin + drift.xy).r;
  float second = texture2D(noise, skin * 1.3 + drift.zw + first * .1).g;
  float vein = max(0., 1. - 5. * abs(first + second - 1.));
  float core = 1. - smoothstep(.0, .85, middle);
  vec3 ball = mix(vec3(.0, .3, .8), vec3(.15, .85, 1.), .55 * first + .6 * (1. - bulge));
  ball = mix(ball, vec3(.92, 1., 1.), min(1., vein * vein + core * core * 1.4));

  // Arcs jump off the skin and lean back a little, as if the flight blew them away
  float arc = 0.;
  vec2 blown = vPlace - vBack.xy * (vBack.z * .07 * middle * middle);
  for (int i = 0; i < ${ARCS}; i++) {
    vec4 one = arcs[i];
    float along = dot(blown, one.xy);
    float across = blown.y * one.x - blown.x * one.y;
    vec4 bend = texture2D(noise, bends[i] + vec2(along * .055, 0.)) - .5;
    float free = clamp(along - .8, 0., 1.);
    float line = across + free * (2.2 * bend.r + 1.1 * bend.b);
    float fork = line + max(0., along - 1.7) * (.5 + 2. * bend.a);
    float width = max(.075, .55 * vPixel);
    float light = width / (width + abs(line)) + .6 * width / (width + abs(fork));
    arc += one.w * light * light * smoothstep(.55, .95, along) * (1. - smoothstep(.55 * one.z, one.z, along));
  }
  float glow = max(0., 1. - middle / ${float(REACH)});
  vec3 light = vec3(.12, .62, 1.) * (glow * glow * glow * .55 + .9 * exp(-5. * abs(middle - 1.)) + arc) + vec3(.8, .95, 1.) * max(0., arc - .35);
  light *= smoothstep(0., .12, glow);
  gl_FragColor = vec4(ball * inside + light * (1. - .6 * inside), inside * .9);
}

#endif`;
