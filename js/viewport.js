// iOS keeps the layout viewport tall while its keyboard shrinks and pans the
// visual viewport. Keep dialogs in the area the player can actually see.
export function trackKeyboardViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  let frame;
  const update = () => {
    frame = null;
    const input = document.activeElement;
    const typing = input?.matches('input:not([type=file]), textarea, [contenteditable=true]');
    const open = typing && viewport.scale === 1 && window.innerHeight - viewport.height > 100;
    root.toggleAttribute('data-keyboard-open', Boolean(open));
    if (!open) return;
    root.style.setProperty('--keyboard-viewport-top', `${viewport.offsetTop}px`);
    root.style.setProperty('--keyboard-viewport-height', `${viewport.height}px`);
    const modal = input.closest('dialog[open]');
    if (modal) {
      const field = input.getBoundingClientRect(), bounds = modal.getBoundingClientRect();
      if (field.bottom > bounds.bottom - 24) modal.scrollTop += field.bottom - bounds.bottom + 24;
      else if (field.top < bounds.top + 56) modal.scrollTop -= bounds.top + 56 - field.top;
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  document.addEventListener('focusin', schedule);
  document.addEventListener('focusout', schedule);
  schedule();
}
