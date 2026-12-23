/** The two galactic maps show the same things in the same colours */
export const MAP_COLOURS = {
  enemy: '#ff3333',
  starbase: '#3399ff',
  ship: 'rgba(255, 255, 255, 0.3)',
  target: 'rgba(255, 0, 0, 0.3)',
  /** The rings around a raiding fleet and its starbase. Dashed on the way, closed during the attack, so colour is not the only sign */
  raid: '#ffaa00',
} as const;
