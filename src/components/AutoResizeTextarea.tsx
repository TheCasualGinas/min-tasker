import React, { useEffect, useLayoutEffect, useRef } from 'react';

interface AutoResizeTextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  maxHeightPx?: number;
  placeCaretAtEnd?: boolean;
}

/**
 * Multi-line wrapping textarea that grows smoothly to match its content height with zero clipping
 * or horizontal scrolling — so renaming or typing long tasks wraps identically to normal task text.
 */
export const AutoResizeTextarea = React.forwardRef<
  HTMLTextAreaElement,
  AutoResizeTextareaProps
>(({ maxHeightPx, placeCaretAtEnd = false, className = '', value, onInput, style, ...rest }, ref) => {
  const innerRef = useRef<HTMLTextAreaElement | null>(null);

  const setRefs = (el: HTMLTextAreaElement | null) => {
    innerRef.current = el;
    if (typeof ref === 'function') {
      ref(el);
    } else if (ref) {
      (ref as React.MutableRefObject<HTMLTextAreaElement | null>).current = el;
    }
  };

  const syncHeight = () => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = el.scrollHeight;
    if (maxHeightPx && nextHeight > maxHeightPx) {
      el.style.height = `${maxHeightPx}px`;
      el.style.overflowY = 'auto';
    } else {
      el.style.height = `${Math.max(nextHeight, 0)}px`;
      el.style.overflowY = 'hidden';
    }
  };

  useLayoutEffect(() => {
    syncHeight();
  }, [value, maxHeightPx]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      syncHeight();
      if (placeCaretAtEnd && innerRef.current) {
        const len = innerRef.current.value.length;
        try {
          innerRef.current.setSelectionRange(len, len);
        } catch {}
      }
    });
    const handleResize = () => syncHeight();
    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', handleResize);
    };
  }, [placeCaretAtEnd]);

  return (
    <textarea
      ref={setRefs}
      rows={1}
      value={value}
      onInput={(e) => {
        syncHeight();
        onInput?.(e);
      }}
      style={{ ...style }}
      className={`resize-none overflow-hidden whitespace-pre-wrap break-words block ${className}`}
      {...rest}
    />
  );
});

AutoResizeTextarea.displayName = 'AutoResizeTextarea';
