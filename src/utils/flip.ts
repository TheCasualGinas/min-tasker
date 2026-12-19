// Lightweight zero-dependency FLIP (First, Last, Invert, Play) animator
// Makes checked subtasks smoothly glide down to the completed section (and unchecked ones glide back up!)
// instead of abruptly jumping in the DOM.

let pendingFlipRects: Map<string, number> | null = null;
let pendingHighlightId: string | null = null;
let pendingCapturedAt = 0;

/**
 * Snapshot vertical viewport positions of all currently visible `[data-flip-id]` rows
 * right before committing a React state update that reorders or removes tasks.
 */
export function prepareTaskListFlip(highlightTaskId?: string | null): void {
  if (typeof document === 'undefined') return;
  const map = new Map<string, number>();
  const els = document.querySelectorAll<HTMLElement>('[data-flip-id]');
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (el.closest('.accordion-closed')) continue;
    const id = el.getAttribute('data-flip-id');
    if (!id) continue;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 1) continue;
    map.set(id, rect.top);
  }
  pendingFlipRects = map;
  pendingHighlightId = highlightTaskId || null;
  pendingCapturedAt = Date.now();
}

export function clearPendingTaskListFlip(): void {
  pendingFlipRects = null;
  pendingHighlightId = null;
}

/**
 * Called inside `useLayoutEffect` right after React commits DOM changes (before browser paint).
 * Smoothly slides every moved row from its previous position to its new position via GPU transform.
 */
export function consumeAndPlayTaskListFlip(container: HTMLElement | null): void {
  if (!pendingFlipRects || !container) return;

  // Discard stale snapshots older than 600ms
  if (Date.now() - pendingCapturedAt > 600) {
    pendingFlipRects = null;
    pendingHighlightId = null;
    return;
  }

  const prevRects = pendingFlipRects;
  const highlightId = pendingHighlightId;
  pendingFlipRects = null;
  pendingHighlightId = null;

  const els = container.querySelectorAll<HTMLElement>('[data-flip-id]');
  const animated: { el: HTMLElement; isHighlight: boolean }[] = [];

  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (el.closest('.accordion-closed')) continue;
    const id = el.getAttribute('data-flip-id');
    if (!id) continue;
    const prevTop = prevRects.get(id);
    if (prevTop === undefined) continue;

    // Clear any leftover FLIP transform before measuring target layout rect
    el.style.transition = 'none';
    el.style.transform = '';
    const nextRect = el.getBoundingClientRect();
    if (nextRect.height <= 1) continue;

    const deltaY = prevTop - nextRect.top;
    if (Math.abs(deltaY) < 1.5 || Math.abs(deltaY) > 1400) continue;

    const isHighlight = id === highlightId;
    el.style.willChange = 'transform';
    el.style.transform = `translate3d(0, ${deltaY}px, 0)`;
    if (isHighlight) {
      el.style.zIndex = '20';
    }
    animated.push({ el, isHighlight });
  }

  if (animated.length === 0) return;

  // Force synchronous reflow so the inverted starting transform is committed before transition
  void container.offsetHeight;

  for (const { el, isHighlight } of animated) {
    const duration = isHighlight ? 460 : 420;
    el.style.transition = `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    el.style.transform = 'translate3d(0, 0, 0)';

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      el.style.transition = '';
      el.style.transform = '';
      el.style.willChange = '';
      if (isHighlight) el.style.zIndex = '';
      el.removeEventListener('transitionend', onEnd);
    };
    const onEnd = (e: TransitionEvent) => {
      if (e.target === el && e.propertyName === 'transform') {
        cleanup();
      }
    };
    el.addEventListener('transitionend', onEnd);
    setTimeout(cleanup, duration + 60);
  }
}
