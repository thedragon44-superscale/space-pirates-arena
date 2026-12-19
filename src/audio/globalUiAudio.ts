// src/audio/globalUiAudio.ts
// Zero-boilerplate global delegated UI SFX listener mounted once at app root.
// Automatically classifies buttons, tabs, switches, menu items, links, and Base UI dialogs
// across Arena, Campaign, Map Builder, and Admin without per-component wiring.
// Opt-out or override any element via data-sfx="none|click|confirm|cancel|tab|toggle|error|hover".
import { spAudio, type UiSfxCue } from './spacePiratesAudio';

const INTERACTIVE_SELECTOR = [
  'button',
  'a[href]',
  '[role="button"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="menuitem"]',
  '[role="option"]',
  'input[type="checkbox"]',
  'input[type="radio"]',
  'select',
  '[data-sfx]',
].join(', ');

function isElementDisabled(el: HTMLElement): boolean {
  if ('disabled' in el && Boolean((el as HTMLButtonElement).disabled)) return true;
  if (el.getAttribute('aria-disabled') === 'true') return true;
  if (el.hasAttribute('data-disabled')) return true;
  return false;
}

function isTextEntryElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type.toLowerCase();
    return type !== 'checkbox' && type !== 'radio' && type !== 'button' && type !== 'submit';
  }
  return (el as HTMLElement).isContentEditable;
}

function findInteractiveTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  if (target.tagName === 'CANVAS') return null;

  const el = target.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
  if (!el) return null;

  // Respect data-sfx="none" on the element or an enclosing container (unless element overrides it)
  const ownAttr = el.getAttribute('data-sfx');
  if (ownAttr === 'none') return null;
  if (!ownAttr && el.closest('[data-sfx="none"]')) return null;

  return el;
}

function resolveToggleCue(el: HTMLElement, willFlip: boolean): UiSfxCue {
  let checked = false;
  if (el instanceof HTMLInputElement) {
    checked = el.checked;
  } else {
    checked =
      el.getAttribute('aria-checked') === 'true' ||
      el.getAttribute('data-checked') !== null;
  }
  const next = willFlip ? !checked : checked;
  return next ? 'ui.toggle.on' : 'ui.toggle.off';
}

function resolveActivationCue(el: HTMLElement): UiSfxCue | null {
  const custom = el.getAttribute('data-sfx')?.trim().toLowerCase();
  if (custom) {
    switch (custom) {
      case 'none':
        return null;
      case 'confirm':
        return 'ui.confirm';
      case 'cancel':
        return 'ui.cancel';
      case 'tab':
        return 'ui.tab';
      case 'toggle':
        return resolveToggleCue(el, true);
      case 'error':
        return 'ui.error';
      case 'hover':
        return 'ui.hover';
      case 'click':
        return 'ui.click';
    }
  }

  if (isElementDisabled(el)) {
    return 'ui.error';
  }

  if (el.getAttribute('data-slot') === 'dialog-close') {
    return 'ui.cancel';
  }

  const role = el.getAttribute('role');
  if (role === 'tab') {
    if (el.getAttribute('aria-selected') === 'true') return null;
    return 'ui.tab';
  }

  if (
    role === 'switch' ||
    (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio'))
  ) {
    return resolveToggleCue(el, true);
  }

  return 'ui.click';
}

/**
 * Installs global passive UI sound listeners + modal open/close portal observer.
 * Returns a cleanup callback suitable for a root React useEffect.
 */
export function installGlobalUiAudio(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  let lastHoveredEl: HTMLElement | null = null;
  let openDialogCount = document.querySelectorAll('[data-slot="dialog-content"]').length;

  const handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const el = findInteractiveTarget(e.target);
    if (!el) return;
    spAudio.unlock();
    const cue = resolveActivationCue(el);
    if (cue) {
      spAudio.playUiCue(cue);
    }
  };

  const handlePointerOver = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const el = findInteractiveTarget(e.target);
    if (el === lastHoveredEl) return;
    lastHoveredEl = el;
    if (!el || isElementDisabled(el)) return;
    if (el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
    if (el.getAttribute('role') === 'tab' && el.getAttribute('aria-selected') === 'true') return;
    spAudio.playUiCue('ui.hover');
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const active = document.activeElement;
    if (isTextEntryElement(active)) return;
    const el = findInteractiveTarget(active);
    if (!el) return;
    spAudio.unlock();
    const cue = resolveActivationCue(el);
    if (cue) {
      spAudio.playUiCue(cue);
    }
  };

  const observer = new MutationObserver(() => {
    const nextCount = document.querySelectorAll('[data-slot="dialog-content"]').length;
    if (nextCount > openDialogCount) {
      spAudio.playUiCue('ui.modal.open');
    } else if (nextCount < openDialogCount) {
      spAudio.playUiCue('ui.modal.close');
    }
    openDialogCount = nextCount;
  });

  document.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
  document.addEventListener('pointerover', handlePointerOver, { passive: true });
  document.addEventListener('keydown', handleKeyDown, { passive: true });
  observer.observe(document.body, { childList: true, subtree: true });

  return () => {
    document.removeEventListener('pointerdown', handlePointerDown, true);
    document.removeEventListener('pointerover', handlePointerOver);
    document.removeEventListener('keydown', handleKeyDown);
    observer.disconnect();
  };
}
