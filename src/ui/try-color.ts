import { hexToHsl, hslToHex, parseHex, type Hsl } from './color-input';
import { el } from './dom';
import type { RecipeResult } from './recipe-client';
import { formatRecipe, strongNote } from './recipe-text';

export const DEFAULT_TARGET = '#87b5e0';

function createSlider(id: string, label: string, max: number) {
  const input = el('input');
  input.type = 'range';
  input.id = id;
  input.min = '0';
  input.max = String(max);
  const labelElement = el('label', { text: label });
  labelElement.htmlFor = id;
  return { input, row: el('div', { className: 'slider-row' }, labelElement, input) };
}

function createColorCard(label: string) {
  const color = el('div', { className: 'swatch' });
  color.setAttribute('aria-hidden', 'true');
  const hex = el('span', { className: 'hex' });
  return {
    element: el('div', { className: 'color-card' }, color, el('span', { text: label }), hex),
    show(value: string) {
      color.style.backgroundColor = value;
      hex.textContent = value;
    },
  };
}

export function createTryColor(request: (hex: string) => void): {
  element: HTMLElement;
  show(result: RecipeResult): void;
  fail(): void;
} {
  const hue = createSlider('hue', 'Hue', 360);
  const saturation = createSlider('saturation', 'Saturation', 100);
  const lightness = createSlider('lightness', 'Lightness', 100);
  const sliders = [hue, saturation, lightness];

  const hexLabel = el('label', { text: 'Hex color' });
  hexLabel.htmlFor = 'hex';
  const hexInput = el('input');
  hexInput.type = 'text';
  hexInput.id = 'hex';
  hexInput.autocomplete = 'off';
  hexInput.spellcheck = false;
  hexInput.setAttribute('autocapitalize', 'none');
  hexInput.setAttribute('enterkeyhint', 'done');
  hexInput.setAttribute('aria-describedby', 'hex-error');
  const hexError = el('p', { className: 'error' });
  hexError.id = 'hex-error';

  function setSliders(hsl: Hsl) {
    sliders.forEach(({ input }, i) => (input.value = String(hsl[i])));
  }

  function setHexError(message: string) {
    hexError.textContent = message;
    if (message) hexInput.setAttribute('aria-invalid', 'true');
    else hexInput.removeAttribute('aria-invalid');
  }

  // The sliders are never recalculated from their own color: at saturation 0 the hue would be lost.
  function onSlide() {
    const [h, s, l] = sliders.map(({ input }) => input.valueAsNumber) as Hsl;
    const hex = hslToHex([h, s, l]);
    hexInput.value = hex;
    setHexError('');
    request(hex);
  }
  for (const { input } of sliders) input.addEventListener('input', onSlide);

  hexInput.addEventListener('change', () => {
    const hex = parseHex(hexInput.value);
    if (!hex) {
      setHexError(`Enter a color like ${DEFAULT_TARGET}`);
      return;
    }
    hexInput.value = hex;
    setHexError('');
    setSliders(hexToHsl(hex));
    request(hex);
  });

  const target = createColorCard('Target');
  const mixed = createColorCard('Mix');
  const comparison = el('div', { className: 'comparison' }, target.element, mixed.element);
  const status = el('div', { className: 'recipe', text: 'Working out the recipe' });
  status.setAttribute('role', 'status');

  hexInput.value = DEFAULT_TARGET;
  setSliders(hexToHsl(DEFAULT_TARGET));

  return {
    element: el(
      'div',
      {},
      el('h2', { text: 'Try a color' }),
      ...sliders.map(s => s.row),
      el('div', { className: 'hex-row' }, hexLabel, hexInput),
      hexError,
      comparison,
      status,
    ),
    // Target and mix change together, so they always belong to each other.
    show({ target: targetHex, solution }) {
      target.show(targetHex);
      mixed.show(solution.hex);
      const lines = [el('p', { className: 'recipe-parts', text: formatRecipe(solution.parts) })];
      if (solution.outOfRange) {
        lines.unshift(
          el('p', { text: "These paints can't reach this color. This is the nearest mix." }),
        );
      }
      const strong = strongNote(solution.parts);
      if (strong) lines.push(el('p', { text: strong }));
      lines.push(
        el('p', {
          className: 'note',
          text: 'Mix, test on scrap, let dry, adjust. Acrylics usually dry darker.',
        }),
      );
      status.replaceChildren(...lines);
    },
    fail() {
      comparison.hidden = true;
      status.textContent = 'Recipes could not be worked out. Reload the page to try again.';
    },
  };
}
