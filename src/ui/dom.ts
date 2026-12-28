interface Options {
  className?: string;
  text?: string;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  { className, text }: Options = {},
  ...children: Node[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  element.append(...children);
  return element;
}
