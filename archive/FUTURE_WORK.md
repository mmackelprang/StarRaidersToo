# Future Work — StarRaidersToo

What the port does not have. iOS has only stubs for the first four, so each needs a design before any code: these are the questions to answer first.

## Fleets that move

iOS: `updateHumonTroopMovements()` in `GalaxyMapModel.swift` counts to 4800 / difficulty frames, and then does nothing but start again.
Here `src/galaxy/TroopMovementManager.ts` counts the same and looks for starbases with enemies on all four sides, but nothing moves.

- How many sectors move in one update, how far, and by what rule: at random, or towards the nearest starbase?
- What happens when a fleet arrives in a sector that has one already, or in the sector of the player during a fight?
- Does the galaxy go on during a warp, on the map, and while a starbase repairs the ship?
- How does the player learn of it: only from the map, or by voice?

## Sieges

iOS: a comment in the same function ("check if it is surrounded, if it is, begin a timer") and nothing else.

- What counts as surrounded at the edge of the galaxy, where a sector has two or three neighbours? Today those are enough.
- How long does a siege last at each difficulty, and does one cleared neighbour end it or only stop the timer?
- Is the player warned, how often, and does the map show it?
- Losing all starbases ends the game. May a siege do that while the player is far away?
- The end of a starbase must go through `GalaxyMapModel.clearSector()`.

## Damage to systems

iOS: `ShipsSystems` in `ZylonShip.swift` has six systems with four states each. Only the shields ever change, from functional to destroyed; the rest of `takeDamage()`, a dice roll for the last two, is commented out.
Here `src/entities/ZylonShip.ts` is the same. 11 voice clips for damage are among the sounds.

- Which hits damage a system: only those on raised shields, since one without them ends the game?
- What does each state do: a lower top speed for the engines, missing dots for the scanner? What do the babelfish and gender identity circuits do, if anything?
- Which clip belongs to which system and state?
- Where does the player see the state? Does anything but a starbase repair it?

## Companion controller

iOS: `MCController.swift` connects a second device in the same network. Here `src/network/` reads its commands, but there is no server, and `ABORT`, `ATTACK` and `TAC` do nothing.

- A browser cannot accept connections. Who runs the server that joins the two devices, for a game that is only static files and asks no other server?
- How do two devices find each other, and who may connect?
- What do ABORT and ATTACK do? iOS never says.
- Is a second screen still wanted, now that the game has touch buttons?

## Smaller things

- **Fly-in of the starbase.** On iOS it grows from a fifth to its full size within 1.5 seconds after it appears (`spawnStarbase()` and `flyIn()`). Here it is there at full size at once. Enemies do grow.
- **Glow of the scanner beam.** iOS blurs it (`Scanner.swift`, radius 5). Here it is a plain line.
- **Picture for the crosshairs.** iOS has one for each view (`xenonHUD` and `xenonHUDAFT` in `HUD.swift`). Here they are two lines.
- **Leaving a game early.** On iOS the pause shows a button that goes back to the menu (`restartGame()`). Here a player has to reload the page.
- **A whole game by gamepad.** As on iOS, no button sets speed or target, warps, opens the tactical display, or skips prologue and result (`src/input/GamepadController.ts`). On a phone a connected gamepad also hides the touch buttons, so speed and tactical display cannot be reached at all without a keyboard. Which buttons should do it, and should the touch buttons stay?
- **Adaptive quality.** `src/core/PerformanceMonitor.ts` counts frames, but nothing reacts to a slow device.
- **Real devices.** Touch, vibration and gamepads are only tested with simulated ones.
