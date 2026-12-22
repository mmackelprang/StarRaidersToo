/** A button in the look of the ship's computer, which never takes a key away from the game */

/** The game has its own use for these keys, and a browser would press the button that has the focus */
const KEYS_OF_THE_GAME = ['Space', 'Enter', 'NumpadEnter'];

export function createGameButton(text: string, colour = '#0f0', background = '#002200'): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  Object.assign(button.style, {
    boxSizing: 'border-box',
    minWidth: '44px', // As much as a finger needs
    minHeight: '44px',
    padding: '0 2px',
    background,
    color: colour,
    border: `1px solid ${colour}`,
    fontFamily: 'monospace',
    fontSize: '12px',
    cursor: 'pointer',
    touchAction: 'none',
    userSelect: 'none',
    webkitUserSelect: 'none',
  });
  // Some browsers press it when the key goes down, others when it comes up. The game still gets both
  for (const type of ['keydown', 'keyup'] as const) {
    button.addEventListener(type, (e) => {
      if (KEYS_OF_THE_GAME.includes(e.code)) e.preventDefault();
    });
  }
  return button;
}
