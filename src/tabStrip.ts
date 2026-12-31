/** Abas que não cabem na tela: a aberta fica sempre à vista, e a borda esmaecida mostra que há mais. */
export function tabStrip(el: HTMLElement | null) {
  if (!el) return;
  const edges = () => { el.toggleAttribute('data-before', el.scrollLeft > 4); el.toggleAttribute('data-after', el.scrollLeft + el.clientWidth < el.scrollWidth - 4); };
  const show = () => {
    const on = el.querySelector<HTMLElement>('[aria-selected=true]');
    if (on && el.scrollWidth > el.clientWidth + 1) {
      const a = on.getBoundingClientRect(), b = el.getBoundingClientRect(), room = 34;
      if (a.left < b.left + room || a.right > b.right - room) el.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
    }
    edges();
  };
  const watch = new MutationObserver(show), size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(show);
  watch.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected'] });
  size?.observe(el); el.addEventListener('scroll', edges, { passive: true }); show();
  return () => { watch.disconnect(); size?.disconnect(); el.removeEventListener('scroll', edges); };
}
