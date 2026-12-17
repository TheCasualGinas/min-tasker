import React, { useEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Task, TaskList } from '../types';

interface RightNotesViewProps {
  task: Task | null;
  activeList: TaskList | null;
  isTaskSelected?: boolean;
  isFocusMode?: boolean;
  isCenterMode?: boolean;
  sidePosition?: 'left' | 'right' | 'center';
  onUpdateTaskNotes: (notes: string) => void;
  onUpdateListDescription: (listId: string, description: string) => void;
  onClearSelectedTask?: () => void;
  onSwapToCenter?: () => void;
}

export const RightNotesView: React.FC<RightNotesViewProps> = ({
  task,
  activeList,
  isTaskSelected = false,
  isFocusMode = false,
  isCenterMode = false,
  sidePosition = 'right',
  onUpdateTaskNotes,
  onUpdateListDescription,
  onClearSelectedTask,
  onSwapToCenter,
}) => {
  const isTaskMode = !!task;
  const currentContent = isTaskMode ? (task?.notes || '') : (activeList?.description || '');
  const targetName = isTaskMode ? (task?.title || '') : (activeList?.name || '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleContentChange = (newText: string) => {
    if (isTaskMode && task) {
      onUpdateTaskNotes(newText);
    } else if (!isTaskMode && activeList) {
      onUpdateListDescription(activeList.id, newText);
    }
  };

  // Listen for direct typing from global keyboard when task is selected
  useEffect(() => {
    const handleTypeNote = (e: CustomEvent<{ char: string }>) => {
      if (!task) return;
      const newChar = e.detail?.char || '';
      const current = task.notes || '';
      const updated = current + newChar;
      onUpdateTaskNotes(updated);
      if (textareaRef.current) {
        textareaRef.current.focus();
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = textareaRef.current.selectionEnd = textareaRef.current.value.length;
          }
        }, 0);
      }
    };

    window.addEventListener('mintasker:type-note' as any, handleTypeNote);
    return () => window.removeEventListener('mintasker:type-note' as any, handleTypeNote);
  }, [task, onUpdateTaskNotes]);

  // Focus textarea when user clicks note icon on a task
  useEffect(() => {
    const handleOpenNotes = () => {
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
        }
      }, 50);
    };

    window.addEventListener('mintasker:open-notes' as any, handleOpenNotes);
    return () => window.removeEventListener('mintasker:open-notes' as any, handleOpenNotes);
  }, []);

  const hasContext = isTaskMode || !!activeList;

  return (
    <div
      className={`notes-panel-area group/panel relative ${
        isCenterMode
          ? `focus-card-area w-full flat-panel rounded-[46px] max-w-[880px] max-h-[82vh] p-7 sm:p-10 flex flex-col overflow-hidden select-text z-10 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              isFocusMode ? 'flat-panel-frameless' : ''
            }`
          : 'w-[clamp(240px,22vw,320px)] max-h-[66vh] h-auto flat-panel rounded-3xl p-5 flex flex-col shrink-0 my-auto overflow-hidden transition-all duration-500 cursor-text select-text'
      }`}
    >
      {/* Small swap arrow when hovered on side panel */}
      {!isCenterMode && onSwapToCenter && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSwapToCenter();
          }}
          title="Move to center"
          className={`opacity-0 group-hover/panel:opacity-100 p-1 text-white/40 hover:text-white transition-all duration-200 shrink-0 absolute top-1/2 -translate-y-1/2 z-30 ${
            sidePosition === 'left' ? 'right-2' : 'left-2'
          }`}
        >
          {sidePosition === 'left' ? (
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          ) : (
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
          )}
        </button>
      )}

      {/* Title Header with "Note / TargetName (70% opacity)" */}
      <div
        className={`shrink-0 border-b transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isFocusMode && isCenterMode ? 'border-transparent' : 'border-white/10'
        } ${isCenterMode ? 'pb-4 mb-5 text-center' : 'pb-2.5 mb-3'}`}
      >
        <div className={`flex items-center ${isCenterMode ? 'justify-center' : 'justify-between'} gap-2 min-h-[28px]`}>
          <h3
            className={`font-normal tracking-tight flex items-center gap-1.5 truncate ${
              isCenterMode ? 'text-[clamp(24px,2.4vw,34px)] mx-auto' : 'text-sm'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                if (isTaskSelected && onClearSelectedTask) {
                  e.stopPropagation();
                  onClearSelectedTask();
                }
              }}
              title={isTaskSelected ? 'Quay về Note của list tổng' : undefined}
              className={`text-white font-medium shrink-0 ${
                isTaskSelected && onClearSelectedTask
                  ? 'hover:text-white/70 cursor-pointer transition-colors'
                  : 'cursor-default'
              }`}
            >
              Note
            </button>
            {targetName && (
              <>
                <span className="text-white/30 shrink-0">/</span>
                <span className="text-white/70 font-normal truncate max-w-[155px] sm:max-w-[260px]">
                  {targetName}
                </span>
              </>
            )}
          </h3>
          {isTaskSelected && onClearSelectedTask && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClearSelectedTask();
              }}
              title="Đóng note task, quay về note list"
              className="p-1 text-white/35 hover:text-white transition-colors shrink-0 rounded hover:bg-white/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Clean Plain Text Editor */}
      <div
        className={`flex-1 flex flex-col transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          hasContext ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-1.5 scale-[0.98] pointer-events-none'
        } ${isCenterMode ? 'min-h-[300px]' : 'min-h-[100px]'}`}
      >
        {hasContext && (
          <textarea
            ref={textareaRef}
            value={currentContent}
            onChange={(e) => handleContentChange(e.target.value)}
            placeholder={targetName ? `Type note for "${targetName}"...` : 'Type note...'}
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            className={`w-full flex-1 bg-transparent border-none outline-none focus:outline-none resize-none font-sans font-normal text-white/85 placeholder-white/20 whitespace-pre-wrap break-words overflow-y-auto ${
              isCenterMode
                ? 'text-base sm:text-lg leading-relaxed p-1'
                : 'text-xs sm:text-sm leading-relaxed p-0.5'
            }`}
          />
        )}
      </div>
    </div>
  );
};
