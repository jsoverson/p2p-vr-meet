type Attrs = Readonly<Record<string, string | ((e: Event) => void)>>;

/** Minimal element builder: string attrs become attributes, `on*` functions become listeners. */
export const h = (
  tag: string,
  attrs: Attrs = {},
  ...children: ReadonlyArray<Node | string>
): HTMLElement => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
};
