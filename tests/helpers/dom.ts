/** As much of the browser as the input classes and overlays need. The tests run without one */

import { vi } from 'vitest';

export class FakeElement extends EventTarget {
  style: Record<string, string> = {};
  className = '';
  id = '';
  textContent = '';
  private readonly input = { type: '', min: '', max: '', value: '' };
  readonly attributes: Record<string, string> = {};
  offsetWidth = 150;
  scrollTop = 0;
  scrollHeight = 0;
  clientHeight = 0;
  children: FakeElement[] = [];
  parentElement: FakeElement | null = null;

  constructor(readonly tag = 'div') {
    super();
  }

  get type() { return this.input.type; }
  set type(type: string) { this.setInput({ type }); }
  get min() { return this.input.min; }
  set min(min: string) { this.setInput({ min }); }
  get max() { return this.input.max; }
  set max(max: string) { this.setInput({ max }); }
  get value() { return this.input.value; }
  set value(value: string) { this.setInput({ value }); }

  /** As a browser does, a slider keeps its value between min and max, whichever of them changes */
  private setInput(change: Partial<FakeElement['input']>): void {
    const input = Object.assign(this.input, change);
    if (input.type !== 'range') return;
    const min = Number(input.min || 0);
    input.value = String(Math.max(min, Math.min(Number(input.max || 100), Number(input.value))));
  }

  appendChild(child: FakeElement): void {
    this.children.push(child);
    child.parentElement = this;
  }
  remove(): void {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }
  setAttribute(name: string, value: string): void { this.attributes[name] = value; }
  setPointerCapture(): void {}
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.offsetWidth, height: this.offsetWidth };
  }
  /** One for each line of a text */
  getClientRects() {
    return [{ ...this.getBoundingClientRect(), bottom: this.offsetWidth }];
  }

  /** A canvas on which nothing can be seen */
  getContext(): object {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }

  /** The text of this element and of everything in it, apart from what is hidden. Only inline parts stand on one line */
  visibleText(): string {
    if (this.style.display === 'none' || this.style.visibility === 'hidden') return '';
    return this.children.reduce((text, child) =>
      `${text}${['#text', 'span'].includes(child.tag) ? '' : '\n'}${child.visibleText()}`, this.textContent);
  }

  /** This element and everything in it */
  all(): FakeElement[] {
    return [this, ...this.children.flatMap((child) => child.all())];
  }

  asHtml(): HTMLElement {
    return this as unknown as HTMLElement;
  }
}

/** Answers to matchMedia(). They can change, as when a tablet gets a mouse */
export const media = {
  matching: [] as string[],
  queries: new Map<string, EventTarget & { matches: boolean }>(),
  set(...matching: string[]): void {
    media.matching = matching;
    for (const [query, list] of media.queries) {
      list.matches = matching.includes(query);
      list.dispatchEvent(new Event('change'));
    }
  },
};

/** Gives the test its own window and document. Undo it with vi.unstubAllGlobals() */
export function stubBrowser(): EventTarget {
  media.matching = [];
  media.queries.clear();
  const matchMedia = (query: string) => {
    if (!media.queries.has(query)) {
      media.queries.set(query, Object.assign(new EventTarget(), { matches: media.matching.includes(query) }));
    }
    return media.queries.get(query)!;
  };
  const window = Object.assign(new EventTarget(), { matchMedia });
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', Object.assign(new EventTarget(), {
    createElement: (tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => Object.assign(new FakeElement('#text'), { textContent: text }),
    body: new FakeElement('body'),
    hidden: false,
  }));
  return window;
}

/** An event with some extra fields, such as { code: 'KeyW' } */
export function fakeEvent(type: string, fields: object = {}): Event {
  return Object.assign(new Event(type, { cancelable: true, bubbles: true }), fields);
}
