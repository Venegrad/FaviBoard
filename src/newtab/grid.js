// Window the flat flex list by complete rows so the last row stays centered.
// The add button occupies the last slot, even when it needs a row of its own.
export function setupGrid(root, createTile, add) {
  const mounted = new Map();
  let sites;
  let columns, pitch, top, first, end, held;

  function paint(force = false) {
    if (!columns || !sites) return;
    const rows = Math.ceil((sites.length + 1) / columns);
    const y = window.scrollY - top;
    // Keep a spare row on either side for scrolling and keyboard navigation.
    const startRow = Math.max(0, Math.min(rows - 1, Math.floor(y / pitch) - 1));
    const endRow = Math.min(rows, Math.max(startRow + 1, Math.ceil((y + innerHeight) / pitch) + 1));
    if (!force && startRow === first && endRow === end) return;
    first = startRow;
    end = endRow;
    root.style.paddingTop = first * pitch + 'px';
    root.style.paddingBottom = (rows - end) * pitch + 'px';

    const visible = sites.slice(first * columns, end * columns);
    // Detaching the source during native drag-and-drop cancels the drag.
    if (held) {
      const outside = !visible.includes(held);
      mounted.get(held.id).node.classList.toggle('offscreen', outside);
      if (outside) {
        if (sites.indexOf(held) < first * columns) visible.unshift(held);
        else visible.push(held);
      }
    }
    const keep = new Set(visible.map(site => site.id));
    for (const [id, entry] of mounted) {
      if (!keep.has(id)) {
        entry.node.remove();
        mounted.delete(id);
      }
    }
    if (end < rows) add.remove();

    // Keep overlapping rows connected, including their decoded images and focus.
    let cursor = root.firstElementChild;
    for (const site of visible) {
      let entry = mounted.get(site.id);
      if (!entry) {
        entry = createTile(site);
        mounted.set(site.id, entry);
      } else {
        entry.update(site);
      }
      if (cursor === entry.node) cursor = cursor.nextElementSibling;
      else root.insertBefore(entry.node, cursor);
    }
    if (end === rows && !add.isConnected) root.append(add);
  }

  function measure() {
    if (!sites) return;
    const style = getComputedStyle(root);
    const count = Number(style.getPropertyValue('--columns'));
    const offset = root.getBoundingClientRect().top + window.scrollY;
    // Use the browser's actual fractional spacing once two rows are mounted.
    const tiles = root.querySelectorAll('.tile:not(.offscreen)');
    const step = tiles[count]
      ? tiles[count].getBoundingClientRect().top - tiles[0].getBoundingClientRect().top
      : parseFloat(style.getPropertyValue('--tile-height')) + parseFloat(style.rowGap);
    if (columns === count && top === offset && pitch === step) return;
    columns = count;
    pitch = step;
    top = offset;
    paint(true);
  }

  // Scroll events are already delivered before animation frames. Only measure
  // on layout changes, never on each scroll step.
  let scrollTimer;
  window.addEventListener('scroll', () => {
    paint();
    if (!scrollTimer) root.classList.add('scrolling');
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      root.classList.remove('scrolling');
      scrollTimer = null;
    }, 120);
  }, { passive: true });
  window.addEventListener('resize', () => { measure(); paint(); });
  const observer = new ResizeObserver(measure);
  for (const el of document.querySelectorAll('header, #time, nav, #tiles')) observer.observe(el);

  return {
    update(next) {
      sites = next;
      if (!columns) measure();
      else paint(true);
    },
    hold(id) {
      held = sites.find(site => site.id === id);
    },
    release() {
      if (!held) return;
      mounted.get(held.id).node.classList.remove('offscreen');
      held = null;
      paint(true);
    },
    focus(id) {
      if (!mounted.has(id)) {
        const index = sites.findIndex(site => site.id === id);
        if (index < 0) return;
        window.scrollTo(0, top + Math.floor(index / columns) * pitch - innerHeight / 2);
        paint();
      }
      mounted.get(id)?.node.querySelector('a').focus();
    }
  };
}
