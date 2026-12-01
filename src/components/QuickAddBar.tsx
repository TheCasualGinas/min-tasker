import React, { useState, useEffect } from 'react';
import { Plus } from 'lucide-react';

interface QuickAddBarProps {
  onAddTask: (title: string, addSubtaskImmediately?: boolean) => void;
  placeholder?: string;
}

export const QuickAddBar: React.FC<QuickAddBarProps> = ({ onAddTask, placeholder = 'Add task' }) => {
  const [title, setTitle] = useState('');

  // Listen for direct typing from global keyboard when in blank state
  useEffect(() => {
    const handleTypeAddTask = (e: CustomEvent<{ char: string }>) => {
      const newChar = e.detail?.char || '';
      setTitle((prev) => prev + newChar);
      const input = document.getElementById('quick-add-task-input') as HTMLInputElement | null;
      if (input) {
        input.focus();
        setTimeout(() => {
          input.selectionStart = input.selectionEnd = input.value.length;
        }, 0);
      }
    };

    window.addEventListener('mintasker:type-add-task' as any, handleTypeAddTask);
    return () => window.removeEventListener('mintasker:type-add-task' as any, handleTypeAddTask);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTask(title.trim(), false);
    setTitle('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (!title.trim()) return;
      onAddTask(title.trim(), true);
      setTitle('');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full flex items-center gap-4 sm:gap-5 px-6 sm:px-7 py-3.5 sm:py-4 rounded-full border border-white/35 bg-black focus-within:border-white transition-all duration-300 shrink-0"
    >
      <div className="w-7 h-7 rounded-full border border-white/40 flex items-center justify-center text-white/50 shrink-0 transition-transform active:scale-90">
        <Plus className="w-4 h-4 text-white" />
      </div>

      <input
        id="quick-add-task-input"
        type="text"
        placeholder={placeholder}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={handleKeyDown}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        className="flex-1 bg-transparent text-lg font-normal text-white placeholder-white/30 focus:outline-none [word-spacing:0.18em] tracking-[0.02em]"
      />
    </form>
  );
};
