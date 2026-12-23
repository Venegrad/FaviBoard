import { element, icon } from '../shared/common.js';

// The popover stays inside the modal for focus and accessibility, but Chrome
// paints it above the dialog's scroll container.
export function setupSelect(trigger, titleFor, onChange) {
  const list = trigger.popoverTargetElement;
  const dialog = trigger.closest('dialog');
  const options = list.children;
  let selected, current;
  let prefix = '', lastKey = 0;

  function choose(index, notify = true) {
    options[selected]?.setAttribute('aria-selected', 'false');
    selected = index;
    const option = options[index];
    option.ariaSelected = 'true';
    trigger.value = option.dataset.id;
    trigger.firstElementChild.textContent = option.textContent;
    if (notify) onChange?.(trigger.value);
  }

  function highlight(index, reveal = true) {
    options[current]?.classList.remove('current');
    current = Math.max(0, Math.min(index, options.length - 1));
    const option = options[current];
    option.classList.add('current');
    trigger.setAttribute('aria-activedescendant', option.id);
    if (!reveal) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  }

  function position() {
    if (!list.matches(':popover-open')) return;
    const rect = trigger.getBoundingClientRect();
    const bounds = dialog.getBoundingClientRect();
    if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) return list.hidePopover();
    const view = window.visualViewport;
    const edge = 12, gap = 7;
    const width = Math.min(rect.width, view.width - edge * 2);
    const left = Math.max(view.offsetLeft + edge, Math.min(rect.left, view.offsetLeft + view.width - edge - width));
    const above = rect.top - view.offsetTop - edge - gap;
    const below = view.offsetTop + view.height - rect.bottom - edge - gap;
    list.style.width = width + 'px';
    // A short list can open below. A long one uses the roomier side.
    const up = above > below && below < list.scrollHeight + 2;
    list.classList.toggle('above', up);
    list.style.left = left + 'px';
    list.style.top = (up ? rect.top - gap : rect.bottom + gap) + 'px';
    list.style.setProperty('--available', Math.max(0, up ? above : below) + 'px');
    highlight(current);
  }

  list.onbeforetoggle = event => {
    const open = event.newState === 'open';
    trigger.ariaExpanded = String(open);
    prefix = '';
    if (open) {
      current = selected;
      requestAnimationFrame(position);
    } else {
      options[current]?.classList.remove('current');
      trigger.removeAttribute('aria-activedescendant');
    }
  };
  dialog.addEventListener('scroll', position);
  // Dragging the scrollbar can move focus onto the dialog in Chrome.
  dialog.addEventListener('focusin', event => {
    if ((event.target === dialog || event.target === list) && list.matches(':popover-open')) {
      trigger.focus({ preventScroll: true });
    }
  });
  dialog.addEventListener('close', () => list.hidePopover());
  window.visualViewport.addEventListener('resize', position);
  window.visualViewport.addEventListener('scroll', position);

  list.onmousedown = event => {
    if (event.target.closest('[role=option]')) event.preventDefault();
  };
  list.onpointermove = event => {
    const option = event.target.closest('[role=option]');
    if (option && event.pointerType !== 'touch' && option !== options[current]) {
      highlight(Number(option.dataset.index), false);
    }
  };
  list.onclick = event => {
    const option = event.target.closest('[role=option]');
    if (!option) return;
    choose(Number(option.dataset.index));
    list.hidePopover();
    trigger.focus({ preventScroll: true });
  };

  // Keep DOM focus on the combobox. Navigation previews a choice until Enter
  // or Space. The auto popover handles Escape and clicks outside the list.
  trigger.onkeydown = event => {
    const { key } = event;
    const open = list.matches(':popover-open');
    if (key === 'Tab' || (open && key === 'ArrowUp' && event.altKey)) {
      if (open) list.hidePopover();
      return;
    }
    if (key === 'Enter' || key === ' ') {
      if (!open) return;
      event.preventDefault();
      choose(current);
      list.hidePopover();
      return;
    }
    const typing = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (!typing && !['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(key)) return;
    event.preventDefault();
    if (!open) list.showPopover();
    if (typing) {
      if (event.timeStamp - lastKey > 700) prefix = '';
      prefix += key.toLocaleLowerCase();
      lastKey = event.timeStamp;
      const match = Array.from(options).findIndex(option => option.textContent.toLocaleLowerCase().startsWith(prefix));
      if (match >= 0) highlight(match);
      return;
    }
    prefix = '';
    const page = Math.max(1, Math.floor(list.clientHeight / options[current].offsetHeight));
    const steps = { ArrowDown: 1, ArrowUp: -1, Home: -current, End: options.length, PageDown: page, PageUp: -page };
    highlight(current + steps[key]);
  };

  return {
    get value() { return trigger.value; },
    set(items, id) {
      list.hidePopover();
      list.replaceChildren(...items.map((item, i) => {
        const option = element('div');
        option.id = trigger.id + '-option-' + i;
        option.role = 'option';
        option.ariaSelected = 'false';
        option.dataset.id = item.id;
        option.dataset.index = i;
        const label = element('span', '', titleFor(item));
        if (item.lang) label.lang = item.lang;
        label.dir = 'auto';
        option.append(label, icon('check'));
        return option;
      }));
      choose(Math.max(0, items.findIndex(item => item.id === id)), false);
    }
  };
}
