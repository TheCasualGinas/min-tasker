import React, { useRef, useEffect } from 'react';

interface ObsidianEditorProps {
  content: string;
  placeholder?: string;
  isCenterMode?: boolean;
  onChange: (newContent: string) => void;
}

export const ObsidianEditor: React.FC<ObsidianEditorProps> = ({
  content,
  placeholder = 'Type # for heading, - for bullet, - [ ] for checklist...',
  isCenterMode = false,
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRefs = useRef<(HTMLTextAreaElement | null)[]>([]);

  // Split content into lines safely. Always ensure at least one line exists.
  const safeContent = typeof content === 'string' ? content : '';
  const lines = safeContent.length > 0 ? safeContent.split('\n') : [''];

  // Auto-fit height of textareas so wrapped lines show fully and adjust dynamically on resize
  const adjustHeights = () => {
    inputRefs.current.forEach((el) => {
      if (el) {
        el.style.height = 'auto';
        el.style.height = el.scrollHeight + 'px';
      }
    });
  };

  useEffect(() => {
    adjustHeights();
  }, [content]);

  // Recalculate heights on any width/panel transition (e.g. entering/exiting focus mode or panel swapping)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let rafId: number;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        adjustHeights();
      });
    });

    observer.observe(container);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const updateLine = (index: number, newText: string) => {
    const nextLines = [...lines];
    nextLines[index] = newText;
    onChange(nextLines.join('\n'));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, index: number) => {
    const line = lines[index] || '';
    const input = inputRefs.current[index];
    const cursor = input ? input.selectionStart || 0 : 0;

    // ENTER: create new line
    if (e.key === 'Enter') {
      e.preventDefault();

      // If current line is an empty checklist '- [ ] ' or empty bullet '- ', convert to plain line
      if (line === '- [ ] ' || line === '- [x] ' || line === '- ' || line === '* ') {
        updateLine(index, '');
        return;
      }

      // Carry forward prefix if checklist or bullet
      let prefix = '';
      if (line.startsWith('- [ ] ') || line.startsWith('- [x] ')) {
        prefix = '- [ ] ';
      } else if (line.startsWith('- ') || line.startsWith('* ')) {
        prefix = '- ';
      }

      const textBefore = line.slice(0, cursor);
      const textAfter = line.slice(cursor);

      const nextLines = [...lines];
      nextLines[index] = textBefore;
      nextLines.splice(index + 1, 0, prefix + textAfter);

      onChange(nextLines.join('\n'));

      // Focus next line
      setTimeout(() => {
        const nextInput = inputRefs.current[index + 1];
        if (nextInput) {
          nextInput.focus();
          nextInput.selectionStart = nextInput.selectionEnd = prefix.length;
          nextInput.style.height = 'auto';
          nextInput.style.height = nextInput.scrollHeight + 'px';
        }
      }, 0);
      return;
    }

    // BACKSPACE on cursor 0
    if (e.key === 'Backspace' && cursor === 0) {
      if (line.startsWith('- [ ] ') || line.startsWith('- [x] ')) {
        e.preventDefault();
        updateLine(index, line.replace(/^- \[[ xX]\]\s*/, ''));
        return;
      }
      if (line.startsWith('### ')) {
        e.preventDefault();
        updateLine(index, line.slice(4));
        return;
      }
      if (line.startsWith('## ')) {
        e.preventDefault();
        updateLine(index, line.slice(3));
        return;
      }
      if (line.startsWith('# ')) {
        e.preventDefault();
        updateLine(index, line.slice(2));
        return;
      }
      if (line.startsWith('> ')) {
        e.preventDefault();
        updateLine(index, line.slice(2));
        return;
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        e.preventDefault();
        updateLine(index, line.slice(2));
        return;
      }

      // Merge with previous line if index > 0
      if (index > 0) {
        e.preventDefault();
        const prevLine = lines[index - 1] || '';
        const prevLength = prevLine.length;

        const nextLines = [...lines];
        nextLines[index - 1] = prevLine + line;
        nextLines.splice(index, 1);

        onChange(nextLines.join('\n'));

        setTimeout(() => {
          const prevInput = inputRefs.current[index - 1];
          if (prevInput) {
            prevInput.focus();
            prevInput.selectionStart = prevInput.selectionEnd = prevLength;
            prevInput.style.height = 'auto';
            prevInput.style.height = prevInput.scrollHeight + 'px';
          }
        }, 0);
      }
      return;
    }

    // UP ARROW: Move to previous line
    if (e.key === 'ArrowUp' && index > 0 && cursor === 0) {
      e.preventDefault();
      const prevInput = inputRefs.current[index - 1];
      if (prevInput) {
        prevInput.focus();
        prevInput.selectionStart = prevInput.selectionEnd = prevInput.value.length;
      }
      return;
    }

    // DOWN ARROW: Move to next line
    if (e.key === 'ArrowDown' && index < lines.length - 1 && cursor === line.length) {
      e.preventDefault();
      const nextInput = inputRefs.current[index + 1];
      if (nextInput) {
        nextInput.focus();
        nextInput.selectionStart = nextInput.selectionEnd = 0;
      }
      return;
    }
  };

  const handlePaste = (e: React.ClipboardEvent, index: number) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted.includes('\n')) return;

    e.preventDefault();
    const pastedLines = pasted.replace(/\r\n/g, '\n').split('\n');
    const line = lines[index] || '';
    const input = inputRefs.current[index];
    const cursor = input ? input.selectionStart || 0 : 0;

    const textBefore = line.slice(0, cursor);
    const textAfter = line.slice(cursor);

    const merged = [
      textBefore + pastedLines[0],
      ...pastedLines.slice(1, -1),
      pastedLines[pastedLines.length - 1] + textAfter,
    ];

    const nextLines = [...lines];
    nextLines.splice(index, 1, ...merged);
    onChange(nextLines.join('\n'));

    setTimeout(() => {
      const targetIndex = index + pastedLines.length - 1;
      const targetInput = inputRefs.current[targetIndex];
      if (targetInput) {
        targetInput.focus();
        targetInput.selectionStart = targetInput.selectionEnd = targetInput.value.length;
        targetInput.style.height = 'auto';
        targetInput.style.height = targetInput.scrollHeight + 'px';
      }
    }, 0);
  };

  const toggleCheckbox = (index: number) => {
    const line = lines[index] || '';
    if (line.startsWith('- [ ]')) {
      updateLine(index, line.replace('- [ ]', '- [x]'));
    } else if (line.startsWith('- [x]') || line.startsWith('- [X]')) {
      updateLine(index, line.replace(/- \[[xX]\]/, '- [ ]'));
    }
  };

  return (
    <div
      ref={containerRef}
      className={`w-full flex-1 flex flex-col font-sans select-text cursor-text ${
        isCenterMode ? 'space-y-3 sm:space-y-4' : 'space-y-2'
      }`}
      onClick={(e) => {
        // If clicking on empty bottom area of editor, focus the last line
        if (e.target === containerRef.current) {
          const lastIndex = lines.length - 1;
          const lastInput = inputRefs.current[lastIndex];
          if (lastInput) {
            lastInput.focus();
            lastInput.selectionStart = lastInput.selectionEnd = lastInput.value.length;
          }
        }
      }}
    >
      {lines.map((rawLine, idx) => {
        const isH1 = rawLine.startsWith('# ');
        const isH2 = rawLine.startsWith('## ');
        const isH3 = rawLine.startsWith('### ');
        const isChecklist = rawLine.match(/^[-*]\s+\[([ xX])\]/);
        const isChecked = rawLine.match(/^[-*]\s+\[[xX]\]/) !== null;
        const isBullet = !isChecklist && (rawLine.startsWith('- ') || rawLine.startsWith('* '));
        const isQuote = rawLine.startsWith('> ');

        // Styling with full word wrapping (never cuts off or truncates)
        let lineClass = 'font-sans text-white/90 placeholder-white/20 whitespace-pre-wrap break-words';
        let containerClass = 'flex items-start gap-2.5 w-full';

        if (isH1) {
          lineClass = isCenterMode
            ? 'text-2xl sm:text-3xl font-bold tracking-tight text-white border-b border-white/20 pb-1 whitespace-pre-wrap break-words'
            : 'text-lg sm:text-xl font-bold tracking-tight text-white border-b border-white/20 pb-0.5 whitespace-pre-wrap break-words';
        } else if (isH2) {
          lineClass = isCenterMode
            ? 'text-xl sm:text-2xl font-bold tracking-tight text-white mt-1 whitespace-pre-wrap break-words'
            : 'text-base sm:text-lg font-bold tracking-tight text-white mt-1 whitespace-pre-wrap break-words';
        } else if (isH3) {
          lineClass = isCenterMode
            ? 'text-lg sm:text-xl font-semibold tracking-tight text-white/95 whitespace-pre-wrap break-words'
            : 'text-sm sm:text-base font-semibold tracking-tight text-white/95 whitespace-pre-wrap break-words';
        } else if (isQuote) {
          containerClass = 'flex items-start gap-2 pl-3 border-l-2 border-white/40 my-0.5';
          lineClass = isCenterMode
            ? 'text-base text-white/60 italic whitespace-pre-wrap break-words'
            : 'text-xs sm:text-sm text-white/60 italic whitespace-pre-wrap break-words';
        } else if (isBullet) {
          containerClass = 'flex items-start gap-2.5 pl-2';
          lineClass = isCenterMode
            ? 'text-base text-white/90 whitespace-pre-wrap break-words'
            : 'text-xs sm:text-sm text-white/90 whitespace-pre-wrap break-words';
        } else if (isChecklist) {
          containerClass = 'flex items-start gap-2.5 pl-1';
          lineClass = isCenterMode
            ? `text-base whitespace-pre-wrap break-words transition-colors ${isChecked ? 'line-through text-white/35' : 'text-white/90'}`
            : `text-xs sm:text-sm whitespace-pre-wrap break-words transition-colors ${isChecked ? 'line-through text-white/35' : 'text-white/90'}`;
        } else {
          lineClass = isCenterMode
            ? 'text-base sm:text-lg leading-relaxed text-white/85 whitespace-pre-wrap break-words'
            : 'text-xs sm:text-sm leading-relaxed text-white/85 whitespace-pre-wrap break-words';
        }

        return (
          <div key={idx} className={containerClass}>
            {/* Live Interactive Checkbox */}
            {isChecklist && (
              <div className={`shrink-0 flex items-center justify-center ${isCenterMode ? 'h-7 sm:h-8' : 'h-5 sm:h-6'}`}>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => toggleCheckbox(idx)}
                  className={`rounded-full border flex items-center justify-center shrink-0 transition-all ${
                    isCenterMode ? 'w-5 h-5' : 'w-4 h-4'
                  } ${
                    isChecked
                      ? 'bg-white border-white text-black'
                      : 'border-white/45 hover:border-white bg-transparent'
                  }`}
                >
                  {isChecked && (
                    <span className={`font-black leading-none ${isCenterMode ? 'text-xs' : 'text-[10px]'}`}>
                      ✓
                    </span>
                  )}
                </button>
              </div>
            )}

            {/* Bullet Point Dot */}
            {isBullet && (
              <div className={`shrink-0 flex items-center justify-center ${isCenterMode ? 'h-7 sm:h-8' : 'h-5 sm:h-6'}`}>
                <span className={`text-white/40 shrink-0 select-none ${isCenterMode ? 'text-lg' : 'text-sm'}`}>
                  •
                </span>
              </div>
            )}

            {/* Auto-wrapping multi-line live textarea */}
            <textarea
              ref={(el) => (inputRefs.current[idx] = el)}
              rows={1}
              value={rawLine}
              placeholder={idx === 0 && lines.length === 1 && !rawLine ? placeholder : ''}
              onChange={(e) => {
                updateLine(idx, e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = e.target.scrollHeight + 'px';
              }}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              onPaste={(e) => handlePaste(e, idx)}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              className={`flex-1 bg-transparent border-none outline-none focus:outline-none p-0 m-0 resize-none overflow-hidden ${lineClass}`}
            />
          </div>
        );
      })}
    </div>
  );
};
