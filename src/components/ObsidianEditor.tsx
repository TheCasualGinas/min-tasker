import React, { useRef, useEffect, useState, forwardRef, useImperativeHandle } from 'react';
import { flushSync } from 'react-dom';

export interface ObsidianEditorHandle {
  focusEnd: () => void;
}

interface ObsidianEditorProps {
  content: string;
  placeholder?: string;
  isCenterMode?: boolean;
  onChange: (newContent: string) => void;
}

// Render inline Markdown (**bold**, *italic*, `code`, ~~strike~~) using the single unified font
function renderInlineMarkdown(text: string): React.ReactNode {
  if (!text) return '\u00A0';
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={keyIdx++} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      tokens.push(
        <span key={keyIdx++} className="line-through text-white/40">
          {token.slice(2, -2)}
        </span>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={keyIdx++}
          className="font-sans font-medium text-[0.94em] px-1.5 py-0.5 rounded bg-white/[0.08] text-white/95"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={keyIdx++} className="italic text-white/95">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens.length > 0 ? tokens : '\u00A0';
}

export const ObsidianEditor = forwardRef<ObsidianEditorHandle, ObsidianEditorProps>(({
  content,
  placeholder = 'Write a note...',
  isCenterMode = false,
  onChange,
}, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRefs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  const safeContent = typeof content === 'string' ? content : '';
  const lines = safeContent.length > 0 ? safeContent.split('\n') : [''];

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
  }, [content, focusedIndex]);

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

  // Synchronous focus via flushSync so mobile virtual keyboard opens immediately on any tap!
  const focusLine = (index: number, cursorPos?: number) => {
    flushSync(() => {
      setFocusedIndex(index);
    });
    const targetInput = inputRefs.current[index];
    if (targetInput) {
      targetInput.focus();
      const pos = cursorPos !== undefined ? cursorPos : targetInput.value.length;
      targetInput.selectionStart = targetInput.selectionEnd = pos;
      targetInput.style.height = 'auto';
      targetInput.style.height = targetInput.scrollHeight + 'px';
    }
  };

  useImperativeHandle(ref, () => ({
    focusEnd: () => {
      const lastIndex = lines.length - 1;
      focusLine(lastIndex);
    },
  }));

  const updateLine = (index: number, newText: string) => {
    const nextLines = [...lines];
    nextLines[index] = newText;
    onChange(nextLines.join('\n'));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, index: number) => {
    const line = lines[index] || '';
    const input = inputRefs.current[index];
    const cursor = input ? input.selectionStart || 0 : 0;

    if (e.key === 'Enter') {
      e.preventDefault();

      if (line === '- [ ] ' || line === '- [x] ' || line === '- ' || line === '* ' || line === '> ') {
        updateLine(index, '');
        return;
      }

      let prefix = '';
      if (line.startsWith('- [ ] ') || line.startsWith('- [x] ') || line.startsWith('- [X] ')) {
        prefix = '- [ ] ';
      } else if (line.startsWith('- ') || line.startsWith('* ')) {
        prefix = '- ';
      } else if (line.startsWith('> ')) {
        prefix = '> ';
      }

      const textBefore = line.slice(0, cursor);
      const textAfter = line.slice(cursor);

      const nextLines = [...lines];
      nextLines[index] = textBefore;
      nextLines.splice(index + 1, 0, prefix + textAfter);

      flushSync(() => {
        onChange(nextLines.join('\n'));
      });
      focusLine(index + 1, prefix.length);
      return;
    }

    if (e.key === 'Backspace' && cursor === 0) {
      if (line.startsWith('- [ ] ') || line.startsWith('- [x] ') || line.startsWith('- [X] ')) {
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

      if (index > 0) {
        e.preventDefault();
        const prevLine = lines[index - 1] || '';
        const prevLength = prevLine.length;

        const nextLines = [...lines];
        nextLines[index - 1] = prevLine + line;
        nextLines.splice(index, 1);

        flushSync(() => {
          onChange(nextLines.join('\n'));
        });
        focusLine(index - 1, prevLength);
      }
      return;
    }

    if (e.key === 'ArrowUp' && index > 0 && cursor === 0) {
      e.preventDefault();
      focusLine(index - 1);
      return;
    }

    if (e.key === 'ArrowDown' && index < lines.length - 1 && cursor === line.length) {
      e.preventDefault();
      focusLine(index + 1, 0);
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
    flushSync(() => {
      onChange(nextLines.join('\n'));
    });
    focusLine(index + pastedLines.length - 1);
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
      className={`w-full min-h-full flex-1 flex flex-col font-sans select-text cursor-text ${
        isCenterMode ? 'space-y-2.5' : 'space-y-2'
      }`}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (!target.closest('button, textarea, [data-md-line="true"]')) {
          focusLine(lines.length - 1);
        }
      }}
    >
      {lines.map((rawLine, idx) => {
        const isFocused = focusedIndex === idx;
        const isDivider = rawLine.trim() === '---' || rawLine.trim() === '***';
        const isH1 = rawLine.startsWith('# ');
        const isH2 = rawLine.startsWith('## ');
        const isH3 = rawLine.startsWith('### ');
        const isChecklist = rawLine.match(/^[-*]\s+\[([ xX])\]\s*/);
        const isChecked = rawLine.match(/^[-*]\s+\[[xX]\]/) !== null;
        const isBullet = !isChecklist && (rawLine.startsWith('- ') || rawLine.startsWith('* '));
        const isQuote = rawLine.startsWith('> ');

        let lineClass = 'font-sans text-white/85 placeholder-white/25 whitespace-pre-wrap break-words';
        let containerClass = 'flex items-start gap-2.5 w-full min-h-[24px]';

        if (isH1) {
          lineClass = isCenterMode
            ? 'text-2xl font-semibold text-white border-b border-white/15 pb-1 whitespace-pre-wrap break-words'
            : 'text-xl font-semibold text-white border-b border-white/15 pb-0.5 whitespace-pre-wrap break-words';
        } else if (isH2) {
          lineClass = isCenterMode
            ? 'text-xl font-semibold text-white mt-1 whitespace-pre-wrap break-words'
            : 'text-lg font-semibold text-white mt-0.5 whitespace-pre-wrap break-words';
        } else if (isH3) {
          lineClass = isCenterMode
            ? 'text-lg font-medium text-white/95 whitespace-pre-wrap break-words'
            : 'text-base font-medium text-white/95 whitespace-pre-wrap break-words';
        } else if (isQuote) {
          containerClass = 'flex items-start gap-2 pl-3 border-l-2 border-white/35 my-0.5 min-h-[24px]';
          lineClass = isCenterMode
            ? 'text-base text-white/60 italic whitespace-pre-wrap break-words leading-relaxed'
            : 'text-sm text-white/60 italic whitespace-pre-wrap break-words leading-relaxed';
        } else if (isBullet) {
          containerClass = 'flex items-start gap-2.5 pl-1.5 min-h-[24px]';
          lineClass = isCenterMode
            ? 'text-base text-white/88 whitespace-pre-wrap break-words leading-relaxed'
            : 'text-sm text-white/88 whitespace-pre-wrap break-words leading-relaxed';
        } else if (isChecklist) {
          containerClass = 'flex items-start gap-2.5 pl-0.5 min-h-[24px]';
          lineClass = isCenterMode
            ? `text-base whitespace-pre-wrap break-words leading-relaxed transition-colors ${isChecked ? 'line-through text-white/35' : 'text-white/90'}`
            : `text-sm whitespace-pre-wrap break-words leading-relaxed transition-colors ${isChecked ? 'line-through text-white/35' : 'text-white/90'}`;
        } else {
          lineClass = isCenterMode
            ? 'text-base leading-relaxed text-white/85 whitespace-pre-wrap break-words'
            : 'text-sm leading-relaxed text-white/85 whitespace-pre-wrap break-words';
        }

        let previewText = rawLine;
        if (isH1) previewText = rawLine.slice(2);
        else if (isH2) previewText = rawLine.slice(3);
        else if (isH3) previewText = rawLine.slice(4);
        else if (isChecklist) previewText = rawLine.replace(/^[-*]\s+\[[ xX]\]\s*/, '');
        else if (isBullet) previewText = rawLine.slice(2);
        else if (isQuote) previewText = rawLine.slice(2);

        const isEmptySinglePlaceholder = idx === 0 && lines.length === 1 && !rawLine;

        return (
          <div key={idx} className={containerClass}>
            {isChecklist && (
              <div className="shrink-0 flex items-center justify-center h-6">
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCheckbox(idx);
                  }}
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                    isChecked
                      ? 'bg-white border-white text-black'
                      : 'border-white/45 hover:border-white bg-transparent'
                  }`}
                >
                  {isChecked && <span className="font-bold leading-none text-[10px]">✓</span>}
                </button>
              </div>
            )}

            {isBullet && (
              <div className="shrink-0 flex items-center justify-center h-6">
                <span className="text-white/45 shrink-0 select-none text-base leading-none">•</span>
              </div>
            )}

            {isFocused || isEmptySinglePlaceholder ? (
              <textarea
                ref={(el) => {
                  inputRefs.current[idx] = el;
                }}
                rows={1}
                value={rawLine}
                placeholder={isEmptySinglePlaceholder ? placeholder : ''}
                onFocus={() => setFocusedIndex(idx)}
                onBlur={() => {
                  setFocusedIndex((prev) => (prev === idx ? null : prev));
                }}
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
            ) : isDivider ? (
              <div
                data-md-line="true"
                onClick={(e) => {
                  e.stopPropagation();
                  focusLine(idx);
                }}
                className="flex-1 py-2.5 cursor-text"
              >
                <div className="w-full h-px bg-white/20" />
              </div>
            ) : (
              <div
                data-md-line="true"
                onClick={(e) => {
                  e.stopPropagation();
                  focusLine(idx);
                }}
                className={`flex-1 cursor-text ${lineClass}`}
              >
                {renderInlineMarkdown(previewText)}
              </div>
            )}
          </div>
        );
      })}

      {/* Flexible empty tap-zone below lines so tapping anywhere immediately focuses & opens keyboard */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          focusLine(lines.length - 1);
        }}
        className="flex-1 min-h-[120px] w-full cursor-text"
      />
    </div>
  );
});

ObsidianEditor.displayName = 'ObsidianEditor';
