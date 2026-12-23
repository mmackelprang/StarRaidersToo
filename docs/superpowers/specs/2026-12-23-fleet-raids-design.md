# Fleet raids on starbases

First part of D9. System damage and the companion controller come later, each with a design of its own.

## Why

In the owner's words: "If a starbase were about to be attacked, I'd want to go defend it. The enemy movements should be slow enough to still be playable, but fast enough to create urgency."

Today the galaxy stands still. `TroopMovementManager` counts to 4800 / difficulty steps, and nothing follows. A starbase is lost only if the player shoots it.

## Goals

- The player always learns of a threat in time, and from it where to go and how long there is.
- Going there at once leaves enough time to save the starbase, at every difficulty, for a player who can win that fight at all.
- Ignoring a raid costs a starbase.

**Not goals:** encirclement by many fleets; a battle in the sector of the starbase; starbases that shoot; fleets that join, split or grow; saved games; new voice recordings.

**It has failed if** a starbase falls without a warning, if the player spends the whole game running from raid to raid, or if a fleet slips away while the player warps to it.

## Approaches

| | What | Verdict |
|---|---|---|
| A | Encirclement as in the original Star Raiders: all fleets drift, a starbase with enemies on every side falls | Rare at Novice, with at most 12 fleets on 128 sectors, and feels like bad luck |
| **B** | **Raids: one fleet sets out for a starbase and attacks it from the next sector** | **Chosen by the owner.** Always a clear threat, a place and a deadline |
| C | As B, but the battle is in the sector of the starbase | Most dramatic, but a sector holds a starbase or enemies today, not both |

## The rules

Approved by the owner on 2026-12-23, with raids in god mode added.

**Pace.** All times are seconds of the game (`GameClock`), kept in one table to tune them:

| | Novice | Pilot | Commander | Warrior | Lord |
|---|---|---|---|---|---|
| A raiding fleet moves every | 80 | 40 | 27 | 20 | 16 |
| Countdown of an attack: 45, and for each ship of the fleet | 15 | 15 | 12 | 10 | 10 |
| Quiet after an attack, at least | 120 | 100 | 80 | 60 | 45 |
| Raiding fleets at the same time, at most | 1 | 1 | 2 | 2 | 3 |

The first row is the interval that iOS has already (4800 / difficulty at 60 steps a second). A warp takes 6 seconds to any sector, and the enemies are there a second later. With 5 seconds
to choose the sector, and 6 more if the player has just begun another warp, 18 of the 45 seconds are gone before the fight. So the largest raid
leaves 72 seconds for 3 ships at Novice and 67 seconds for 4 ships at Lord. This is calculated, not played.

**Only one attack at a time.** A second fleet that arrives next to its starbase waits there, seen on the map, until the first attack has ended
and the quiet time is over. The player may destroy it meanwhile.

**A raid begins** one interval after the start of the game, and then one interval after the last raid began or ended, whichever was later, if there may be
one more. The goal of a fleet is always the nearest starbase that no other raid has. The fleet is chosen at random among those with at most 4 ships
that reach their goal in 2 to 4 moves; if there are none, the one with at most 4 ships and the shortest way of at least 2 moves, and only then one that is
nearer. Without a fleet or a free starbase no raid begins, and the game tries again an interval later.

**A move** goes one sector up, down, left or right, along the shortest way through empty sectors to a free sector next to the starbase. The map has edges and does not wrap around. The fleet moves as a whole, with its type and its ships. The way is found anew before each move. If there is none, the fleet waits; after three waits in a row the raid is over and the fleet stays where it is. Waiting because of the player (below) does not count.

**The player's sector.** A fleet does not leave the sector where the player is or to which the player is warping, and none enters it. So whoever warps to a fleet finds it, and nobody appears out of nothing.

**The attack.** Once the fleet is next to the starbase, and no other attack or quiet time is in the way, the countdown begins. A fleet that was next to it
from the start first waits one interval, so that the map can warn of it. The number of ships at the beginning of the countdown decides how long it is.
It runs on in flight, during a warp, on the map, during a repair and during the fight with that very fleet, and stops only while the game is paused.

**The end of a raid.**
- All ships of the fleet are destroyed, before or during the attack: the starbase is saved. Destroying only some of them does not stop the countdown.
- The countdown ends: the starbase is destroyed through `GalaxyMapModel.clearSector()`, and the fleet stays where it is, free for a later raid. If the player is at that starbase, it explodes in view and a repair is aborted, as when the player shoots it, but without the voice that scolds the player for that. If it was the last one, the game is lost, as today.
- The starbase is lost in another way: the raid is over.

**Winning** stays the same: no enemies left anywhere. Moves change neither the number of fleets nor the rank.

**God mode.** Raids go on in it, but no starbase can be destroyed (ruling of the owner). When a countdown ends, the starbase stands, the line says
`STARBASE GAMMA 7 IS SAFE`, the raid is over, and the fleet stays where it is, free for a later raid.

## What the player sees and hears

**A fleet sets out:** only the map shows it. Both maps mark the raiding fleet and the starbase it wants. Whoever looks at the map can intercept it.

**The attack begins:** the sound `alert` once, and a line at the top of the screen, which also stays readable over the open map:

```
        STARBASE GAMMA 7 UNDER ATTACK FROM GAMMA 8   1:30
```

It names the sector of the fleet, because that is where to go. It does not blink, and it stays until the raid ends. In the last 15 seconds it turns red. It does not replace SHIELD FAILURE; both can be there.

**On the map** the attacked starbase and the attacking fleet are marked more strongly than a fleet on its way. The game does not change the target of the warp by itself.

**Saved:** `STARBASE GAMMA 7 IS SAFE` for 4 seconds, if it was under attack.

**Lost:** the clip for its quadrant ("Gamma station destroyed", among the sounds and never used until now) and `STARBASE GAMMA 7 DESTROYED` for 4 seconds. Nothing changes when the player shoots a starbase.

Any flashing must keep the rule of the game for flicker (WCAG 2.3.1, half of the limit), and colour is never the only sign. All of it works by touch as well.

## Constraints

- No new dependency and no request to another server.
- `TroopMovementManager` is replaced, not kept beside the new code. Its class comment and `archive/FUTURE_WORK.md` are brought up to date.
- The rules have no knowledge of the screen, so that tests can play them without a browser and with a given random sequence.
- The browser tests can start a raid of a given fleet on a given starbase, and get a galaxy in which none begins by itself, or the existing journeys would become unreliable.

## How we know that it works

- Tests of the rules: each rule above, at every difficulty, and over many random galaxies: a fleet never enters a starbase, another fleet or the player's sector, no ship is ever lost or made by a move, no starbase falls without a full countdown, and never do two countdowns run at once.
- Browser journeys: a raid that is beaten off, one that is ignored, one intercepted on its way, the last starbase lost while the player is elsewhere, and the display over both maps on a desktop and a phone.
- The owner plays it at two difficulties, and the table is tuned from that.

## Left to the builder

Names, files, the exact look of the marks, and where precisely the line stands so that it covers neither the alert nor the number of enemies.
