import React, { useState, useEffect, useRef } from 'react';
import { 
  Plus, 
  Search, 
  Trash2, 
  X,
  GripVertical,
  FileText,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Pin
} from 'lucide-react';
import { Task, TaskList } from '../types';
import { flattenTasks, isCompletedList, isPinnedList, PINNED_LIST_ID, isDividerTask } from '../utils/taskTree';

interface SidebarListsProps {
  lists: TaskList[];
  tasks: Task[];
  activeListId: string;
  pinnedCount?: number;
  selectedTaskId: string | null;
  searchQuery: string;
  isFocusMode?: boolean;
  isCenterMode?: boolean;
  isLeftOpen?: boolean;
  isRightOpen?: boolean;
  sidePosition?: 'left' | 'right' | 'center';
  onSwapToCenter?: () => void;
  onSearchChange: (query: string) => void;
  onSelectList: (listId: string) => void;
  onSelectTask: (taskId: string | null) => void;
  onAddList: (name: string) => void;
  onDeleteList: (listId: string) => void;
  onRenameList: (listId: string, newName: string) => void;
  onReorderLists: (fromIndex: number, toIndex: number) => void;
}

export const SidebarLists: React.FC<SidebarListsProps> = ({
  lists,
  tasks,
  activeListId,
  pinnedCount = 0,
  selectedTaskId,
  searchQuery,
  isFocusMode = false,
  isCenterMode = false,
  isLeftOpen = true,
  isRightOpen = true,
  sidePosition = 'left',
  onSwapToCenter,
  onSearchChange,
  onSelectList,
  onSelectTask,
  onAddList,
  onDeleteList,
  onRenameList,
  onReorderLists,
}) => {
  const [isAddingList, setIsAddingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const addListInputRef = useRef<HTMLInputElement>(null);

  // Listen to Ctrl+L shortcut
  useEffect(() => {
    const handleTriggerAddList = () => {
      setIsAddingList(true);
      setTimeout(() => addListInputRef.current?.focus(), 50);
    };

    window.addEventListener('nexus:add-list', handleTriggerAddList);
    return () => window.removeEventListener('nexus:add-list', handleTriggerAddList);
  }, []);

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    onAddList(newListName.trim());
    setNewListName('');
    setIsAddingList(false);
  };

  const handleSaveRename = (listId: string) => {
    if (renameValue.trim()) {
      onRenameList(listId, renameValue.trim());
    }
    setRenamingListId(null);
  };

  const renderHighlighted = (text: string) => {
    if (!searchQuery.trim()) return text;
    const escaped = searchQuery.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(`(${escaped})`, 'gi');
    const parts = text.split(regex);

    return parts.map((part, i) =>
      part.toLowerCase() === searchQuery.toLowerCase() ? (
        <span key={i} className="underline decoration-white font-extrabold text-white">
          {part}
        </span>
      ) : (
        part
      )
    );
  };

  const isSearching = searchQuery.trim().length > 0;
  const searchResults = isSearching
    ? flattenTasks(tasks).filter(
        (t) => !isDividerTask(t) && t.title.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : [];

  return (
    <div
      className={`sidebar-lists-area group/panel relative ${
        isCenterMode
          ? `focus-card-area w-full flat-panel rounded-[44px] h-[76vh] min-h-[340px] max-h-[82vh] p-6 sm:p-8 flex flex-col overflow-hidden select-none z-10 transition-[border-color,max-width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isFocusMode ? 'flat-panel-frameless' : ''
            } ${
              !isLeftOpen && !isRightOpen
                ? 'max-w-[880px]'
                : !isLeftOpen || !isRightOpen
                ? 'max-w-[800px]'
                : 'max-w-[740px]'
            }`
          : 'w-full h-[46vh] min-h-[220px] max-h-[48vh] flat-panel rounded-3xl p-4 flex flex-col shrink-0 my-auto overflow-hidden select-none z-20 cursor-pointer'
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
      {/* Centered title when expanded in center */}
      {isCenterMode && (
        <div
          className={`pb-3 border-b transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] mb-4 text-center ${
            isFocusMode ? 'border-transparent' : 'border-white/10'
          }`}
        >
          <h2 className="font-normal text-white text-[clamp(24px,2.4vw,34px)] tracking-tight">
            Lists
          </h2>
        </div>
      )}

      {/* Search bar */}
      <div className="relative mb-3 shrink-0">
        <Search className={`text-white/40 absolute left-3 top-1/2 -translate-y-1/2 ${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
        <input
          type="text"
          placeholder="Search..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          className={`w-full rounded-full font-normal bg-transparent border border-white/35 text-white placeholder-white/30 focus:outline-none focus:border-white transition ${
            isCenterMode ? 'pl-10 pr-8 py-2 text-sm' : 'pl-8 pr-7 py-1.5 text-xs'
          }`}
        />
        {searchQuery && (
          <button
            onClick={() => onSearchChange('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Search Results */}
      {isSearching ? (
        <div className="overflow-y-auto space-y-1 pr-1 flex-1 min-h-0">
          {searchResults.length === 0 ? (
            <div className="text-xs text-white/35 p-3 text-center">
              No matching tasks
            </div>
          ) : (
            searchResults.map(task => (
              <div
                key={task.id}
                onClick={() => onSelectTask(selectedTaskId === task.id ? null : task.id)}
                className={`p-2 rounded-xl cursor-pointer transition text-xs font-normal ${
                  selectedTaskId === task.id
                    ? 'text-white'
                    : 'text-white/40 hover:text-white/80'
                }`}
              >
                <div className="flex items-start gap-2">
                  <div className={`w-1.5 h-1.5 rounded-full shrink-0 mt-1.5 ${task.completed ? 'bg-white/30' : 'bg-white'}`} />
                  <span className={`break-words whitespace-normal leading-snug flex-1 ${task.completed ? 'line-through opacity-40' : ''}`}>
                    {renderHighlighted(task.title)}
                    {task.notes && task.notes.trim().length > 0 && (
                      <FileText className="w-3 h-3 text-white/40 inline ml-1.5 align-middle shrink-0" />
                    )}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        /* Draggable List Collections */
        <div className="overflow-y-auto space-y-1 pr-1 flex-1 min-h-0">
          {/* Dedicated Pinned view tab separated cleanly with a line below */}
          <div
            onClick={() => onSelectList(PINNED_LIST_ID)}
            className={`group flex items-center justify-between rounded-xl transition-all cursor-pointer ${
              isCenterMode ? 'px-4 py-2.5 text-base' : 'px-2 py-1.5 text-xs sm:text-sm'
            } ${
              isPinnedList(activeListId)
                ? 'text-white bg-white/[0.06]'
                : 'text-white/40 hover:text-white/80 font-normal'
            }`}
          >
            <div className="flex items-start gap-2 flex-1 min-w-0 pr-1">
              <div className={`flex items-center justify-center shrink-0 ${isCenterMode ? 'h-7' : 'h-5'}`}>
                <Pin
                  className={`w-3.5 h-3.5 transition-colors ${
                    isPinnedList(activeListId)
                      ? 'text-white'
                      : 'text-white/40 group-hover:text-white/75'
                  }`}
                  strokeWidth={1.75}
                />
              </div>
              <span
                className={`break-words whitespace-normal ${isCenterMode ? 'text-base leading-7' : 'text-xs sm:text-sm leading-5'}`}
                title="All pinned tasks"
              >
                Pinned
              </span>
            </div>
            <div className={`flex items-center justify-center shrink-0 ${isCenterMode ? 'h-7' : 'h-5'}`}>
              {pinnedCount > 0 && (
                <span className="text-[11px] text-white/30 px-1 tabular-nums">{pinnedCount}</span>
              )}
            </div>
          </div>
          <div className="my-2 border-b border-white/15" />

          {lists.map((list, index) => {
            const isLocked = isCompletedList(list);
            const isActive = activeListId === list.id;
            const isDragging = draggedIndex === index;
            const isConfirming = !isLocked && confirmDeleteListId === list.id;
            const isRenaming = !isLocked && renamingListId === list.id;
            const completedCount = isLocked
              ? tasks.filter((t) => t.listId === list.id && !isDividerTask(t)).length
              : 0;

            return (
              <React.Fragment key={list.id}>
                {isLocked && <div className="my-2 border-t border-white/10" />}
                <div
                  draggable={!isLocked && !isConfirming && !isRenaming}
                  onDragStart={(e) => {
                    if (isLocked) {
                      e.preventDefault();
                      return;
                    }
                    setDraggedIndex(index);
                    e.dataTransfer.effectAllowed = 'move';
                    try {
                      e.dataTransfer.setData('text/plain', `list-${index}`);
                    } catch {}
                  }}
                  onDragOver={(e) => {
                    if (isLocked) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!isLocked && draggedIndex !== null && draggedIndex !== index) {
                      onReorderLists(draggedIndex, index);
                    }
                    setDraggedIndex(null);
                  }}
                  onDragEnd={() => setDraggedIndex(null)}
                  onClick={() => onSelectList(list.id)}
                  onContextMenu={(e) => {
                    if (isLocked) return;
                    e.preventDefault();
                    setRenamingListId(list.id);
                    setRenameValue(list.name);
                  }}
                  className={`group flex items-center justify-between rounded-xl transition-all ${
                    isLocked ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                  } ${
                    isCenterMode ? 'px-4 py-2.5 text-base' : 'px-2 py-1.5 text-xs sm:text-sm'
                  } ${
                    isDragging ? 'opacity-30 border border-dashed border-white/40' : ''
                  } ${
                    isActive
                      ? 'text-white bg-white/[0.06]'
                      : 'text-white/40 hover:text-white/80 font-normal'
                  }`}
                >
                  <div className="flex items-start gap-2 flex-1 min-w-0 pr-1">
                    <div className={`flex items-center justify-center shrink-0 ${isCenterMode ? 'h-7' : 'h-5'}`}>
                      {isLocked ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-white/40" strokeWidth={1.75} />
                      ) : (
                        <GripVertical className="w-3 h-3 opacity-0 group-hover:opacity-40 text-white" />
                      )}
                    </div>

                    {/* Right-click to rename list (disabled for locked Completed list) */}
                    {isRenaming ? (
                      <input
                        type="text"
                        autoFocus
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            handleSaveRename(list.id);
                          } else if (e.key === 'Escape') {
                            setRenamingListId(null);
                          }
                        }}
                        onBlur={() => handleSaveRename(list.id)}
                        onClick={(e) => e.stopPropagation()}
                        className={`bg-transparent border-b border-white text-white font-normal focus:outline-none w-full ${
                          isCenterMode ? 'text-base leading-7' : 'text-xs sm:text-sm leading-5'
                        }`}
                      />
                    ) : (
                      <span
                        className={`break-words whitespace-normal ${isCenterMode ? 'text-base leading-7' : 'text-xs sm:text-sm leading-5'}`}
                        title={isLocked ? 'Completed archive (locked)' : 'Right-click to rename'}
                      >
                        {list.name}
                      </span>
                    )}
                  </div>

                  {/* Right side: count for Completed list, or Delete / Confirm for normal lists */}
                  <div className={`flex items-center justify-center shrink-0 ${isCenterMode ? 'h-7' : 'h-5'}`}>
                    {isLocked ? (
                      completedCount > 0 && (
                        <span className="text-[11px] text-white/30 px-1">{completedCount}</span>
                      )
                    ) : isConfirming ? (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1 text-[11px] font-semibold text-white bg-black px-1.5 py-0.5 rounded-lg border border-white/25 shrink-0"
                      >
                        <span className="text-white/60">Delete?</span>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteList(list.id);
                            setConfirmDeleteListId(null);
                          }}
                          className="px-1 py-0.5 rounded text-rose-400 hover:text-rose-300 font-bold transition"
                        >
                          Yes
                        </button>
                        <span className="text-white/30">/</span>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteListId(null)}
                          className="px-1 py-0.5 rounded text-white/60 hover:text-white transition"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteListId(list.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-white/40 hover:text-white transition shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })}

          {isAddingList ? (
            <form onSubmit={handleCreateList} className="pt-1">
              <input
                ref={addListInputRef}
                type="text"
                autoFocus
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                placeholder="New list..."
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                onBlur={() => setIsAddingList(false)}
                className="w-full text-xs font-normal px-2 py-1 rounded-lg bg-transparent border border-white/35 text-white focus:outline-none"
              />
            </form>
          ) : (
            <button
              onClick={() => setIsAddingList(true)}
              className="w-full flex items-center gap-1.5 px-2 py-1 text-xs text-white/35 hover:text-white/80 transition font-normal"
            >
              <Plus className="w-3 h-3" />
              <span>Add List</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
