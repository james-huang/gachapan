// Replacing a dialog's contents removes its focused control. Keep form refreshes
// in place, while giving a newly opened view an explicit reading position.
export function createDialogFocus(dialog, {fallback = () => null} = {}) {
  let opener = null;
  const stableAttributes = ['id', 'data-mode', 'data-bot-pause'];
  const keyFor = element => {
    if (!element || !dialog.contains(element)) return null;
    if (element.matches('.modal-close')) return {attribute: 'class', value: 'modal-close'};
    for (const attribute of stableAttributes) {
      if (element.hasAttribute(attribute)) return {attribute, value: element.getAttribute(attribute)};
    }
    return null;
  };
  const find = key => {
    if (!key) return null;
    if (key.attribute === 'class') return dialog.querySelector('.modal-close');
    return [...dialog.querySelectorAll(`[${key.attribute}]`)]
      .find(element => element.getAttribute(key.attribute) === key.value) ?? null;
  };
  const focus = element => {
    if (!element?.isConnected || element === document.body || element === document.documentElement ||
        element.matches(':disabled, [hidden]')) return false;
    element.focus({preventScroll: true});
    return document.activeElement === element;
  };
  return {
    capture() {
      const active = document.activeElement;
      if (!dialog.open) opener = active;
      return {
        open: dialog.open,
        label: dialog.getAttribute('aria-label'),
        key: keyFor(active),
        value: active?.value,
        start: active?.selectionStart,
        end: active?.selectionEnd,
        direction: active?.selectionDirection,
      };
    },
    restore(previous) {
      if (!dialog.open) return;
      const sameView = previous?.open && previous.label === dialog.getAttribute('aria-label');
      const target = sameView ? find(previous.key) : null;
      if (target && focus(target)) {
        if (typeof previous.start === 'number' && typeof previous.end === 'number' &&
            target.value === previous.value && typeof target.setSelectionRange === 'function') {
          target.setSelectionRange(previous.start, previous.end, previous.direction ?? 'none');
        }
        return;
      }
      const heading = dialog.querySelector('h1, h2, h3');
      if (heading) {
        heading.tabIndex = -1;
        focus(heading);
      } else focus(dialog.querySelector('.modal-close'));
      dialog.scrollTop = 0;
    },
    returnFocus() {
      if (dialog.open) return;
      const previous = opener;
      opener = null;
      const active = document.activeElement;
      // Native dialog restoration or a card-preview handler may already have
      // returned focus to a meaningful control. Do not interrupt that handoff.
      if (active?.isConnected && active !== document.body && active !== document.documentElement &&
          !dialog.contains(active)) return;
      if (!focus(previous)) focus(fallback());
    },
  };
}
