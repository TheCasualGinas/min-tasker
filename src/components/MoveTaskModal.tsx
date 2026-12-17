import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Search, X, ChevronRight, FolderInput } from 'lucide-react';
import { Task, TaskList } from '../types';
import { LShapeIcon } from './CenterTaskView';
import { findSiblingContext, isDescendantOrSelf, isCompletedList, isDividerTask } from '../utils/taskTree';

interface MoveTaskModalProps {
  movingTask: Task;
  lists: TaskList[];
  allTasks: Task[];
  activeListId: string;
  onMove: (targetListId: string, targetParentTaskId: string | null, destinationLabel: string) => void;
  onClose: () => void;
}

interface SearchDestination {
  key: string;
  targetListId: string;
  targetParentTaskId: string | null;
  title: string;
  breadcrumb: string;
  isCurrent: boolean;
}

export const MoveTaskModal: React.FC<MoveTaskModalProps> = ({
  movingTask,
  lists,
  allTasks,
  activeListId,
  onMove,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    if (movingTask.listId) initial.add(movingTask.listId);
    if (activeListId) initial.add(activeListId);
    return initial;
  });
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const currentCtx = useMemo(
    () => findSiblingContext(allTasks, movingTask.id),
    [allTasks, movingTask.id]
  );

  // Close on Escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onClose]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const isCurrentDestination = (listId: string, parentTaskId: string | null): boolean => {
    if (!currentCtx) return false;
    return currentCtx.listId === listId && currentCtx.parentId === parentTaskId;
  };

  // Build flat searchable list of all valid destinations (Lists + valid non-descendant Tasks)
  const searchDestinations = useMemo<SearchDestination[]>(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return [];

    const results: SearchDestination[] = [];

    const walkTasks = (nodes: Task[], list: TaskList, ancestors: string[]) => {
      for (const node of nodes) {
        if (
          isDividerTask(node) ||
          node.id === movingTask.id ||
          isDescendantOrSelf(allTasks, movingTask.id, node.id)
        ) {
          continue;
        }
        const pathStr = [list.name, ...ancestors].join(' / ');
        const matches =
          node.title.toLowerCase().includes(trimmed) ||
          pathStr.toLowerCase().includes(trimmed);
        if (matches) {
          results.push({
            key: `task-${node.id}`,
            targetListId: list.id,
            targetParentTaskId: node.id,
            title: node.title,
            breadcrumb: pathStr,
            isCurrent: isCurrentDestination(list.id, node.id),
          });
        }
        if (node.subtasks && node.subtasks.length > 0) {
          walkTasks(node.subtasks, list, [...ancestors, node.title]);
        }
      }
    };

    for (const list of lists) {
      if (isCompletedList(list)) continue;
      if (list.name.toLowerCase().includes(trimmed)) {
        results.push({
          key: `list-${list.id}`,
          targetListId: list.id,
          targetParentTaskId: null,
          title: list.name,
          breadcrumb: 'List',
          isCurrent: isCurrentDestination(list.id, null),
        });
      }
      const listRootTasks = allTasks.filter((t) => t.listId === list.id);
      walkTasks(listRootTasks, list, []);
    }

    return results;
  }, [query, lists, allTasks, movingTask.id, currentCtx]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!query.trim() || searchDestinations.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % searchDestinations.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + searchDestinations.length) % searchDestinations.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = searchDestinations[highlightedIndex];
      if (target && !target.isCurrent) {
        onMove(target.targetListId, target.targetParentTaskId, target.title);
      }
    }
  };

  const renderTaskTargets = (listId: string, nodes: Task[], depth: number): React.ReactNode => {
    const validNodes = nodes.filter(
      (n) => !isDividerTask(n) && n.id !== movingTask.id && !isDescendantOrSelf(allTasks, movingTask.id, n.id)
    );
    if (validNodes.length === 0) return null;

    return (
      <div className="space-y-0.5 mt-0.5">
        {validNodes.map((node) => {
          const validChildren = (node.subtasks || []).filter(
            (c) => !isDividerTask(c) && c.id !== movingTask.id && !isDescendantOrSelf(allTasks, movingTask.id, c.id)
          );
          const hasChildren = validChildren.length > 0;
          const isExpanded = expandedIds.has(node.id);
          const isCurrent = isCurrentDestination(listId, node.id);

          return (
            <div key={node.id} className="flex flex-col">
              <div
                onClick={() => {
                  if (isCurrent) return;
                  onMove(listId, node.id, node.title);
                }}
                style={{ paddingLeft: `${Math.min(depth, 5) * 16 + 10}px` }}
                className={`flex items-center justify-between pr-3 py-1.5 rounded-xl transition-colors ${
                  isCurrent
                    ? 'text-white/30 cursor-default'
                    : 'text-white/65 hover:text-white hover:bg-white/[0.06] cursor-pointer'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <LShapeIcon className="w-3 h-3 text-white/30 shrink-0" />
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(node.id);
                      }}
                      className="p-0.5 text-white/40 hover:text-white shrink-0"
                    >
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          isExpanded ? 'rotate-90 text-white/80' : ''
                        }`}
                      />
                    </button>
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-white/25 shrink-0 ml-1 mr-0.5" />
                  )}
                  <span
                    className={`text-sm font-normal truncate ${
                      node.completed ? 'line-through opacity-50' : ''
                    }`}
                  >
                    {node.title}
                  </span>
                </div>
                {isCurrent && (
                  <span className="text-[11px] text-white/30 shrink-0 ml-2">current</span>
                )}
              </div>

              {hasChildren && isExpanded && renderTaskTargets(listId, validChildren, depth + 1)}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 font-sans select-none animate-app-in"
    >
      <div className="w-full max-w-[440px] max-h-[75vh] bg-black border border-white/30 rounded-[28px] p-5 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FolderInput className="w-4 h-4 text-white/60 shrink-0" strokeWidth={1.7} />
            <span className="text-sm font-medium text-white shrink-0">Move to</span>
            <span className="text-white/30 shrink-0">/</span>
            <span className="text-sm font-normal text-white/65 truncate">{movingTask.title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-white/40 hover:text-white transition-colors shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="relative mb-3 shrink-0">
          <Search className="w-3.5 h-3.5 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            ref={inputRef}
            type="text"
            autoFocus
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search list or task..."
            className="w-full bg-black border border-white/25 focus:border-white/55 rounded-full pl-9 pr-8 py-1.5 text-sm text-white placeholder-white/30 focus:outline-none transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Destinations Tree / Search Results */}
        <div className="flex-1 overflow-y-auto space-y-1 pr-1 min-h-[160px]">
          {query.trim() ? (
            searchDestinations.length === 0 ? (
              <div className="py-10 text-center text-xs text-white/30">No matching destination</div>
            ) : (
              searchDestinations.map((dest, idx) => (
                <button
                  key={dest.key}
                  type="button"
                  disabled={dest.isCurrent}
                  onClick={() => {
                    if (!dest.isCurrent) {
                      onMove(dest.targetListId, dest.targetParentTaskId, dest.title);
                    }
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors ${
                    dest.isCurrent
                      ? 'text-white/30 cursor-default'
                      : idx === highlightedIndex
                      ? 'bg-white/[0.08] text-white'
                      : 'text-white/75 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="text-sm font-normal truncate">{dest.title}</span>
                    <span className="text-[11px] text-white/35 truncate">{dest.breadcrumb}</span>
                  </div>
                  {dest.isCurrent && (
                    <span className="text-[11px] text-white/30 shrink-0">current</span>
                  )}
                </button>
              ))
            )
          ) : (
            lists
              .filter((list) => !isCompletedList(list))
              .map((list) => {
                const listRootTasks = allTasks.filter(
                  (t) =>
                    t.listId === list.id &&
                    !isDividerTask(t) &&
                    t.id !== movingTask.id &&
                    !isDescendantOrSelf(allTasks, movingTask.id, t.id)
                );
              const hasTasks = listRootTasks.length > 0;
              const isExpanded = expandedIds.has(list.id);
              const isCurrent = isCurrentDestination(list.id, null);

              return (
                <div key={list.id} className="flex flex-col">
                  <div
                    onClick={() => {
                      if (isCurrent) return;
                      onMove(list.id, null, list.name);
                    }}
                    className={`flex items-center justify-between px-2.5 py-2 rounded-xl transition-colors ${
                      isCurrent
                        ? 'text-white/35 cursor-default'
                        : 'text-white/80 hover:text-white hover:bg-white/[0.06] cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      {hasTasks ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpand(list.id);
                          }}
                          className="p-0.5 text-white/40 hover:text-white shrink-0"
                        >
                          <ChevronRight
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${
                              isExpanded ? 'rotate-90 text-white/80' : ''
                            }`}
                          />
                        </button>
                      ) : (
                        <span className="w-4.5 shrink-0" />
                      )}
                      <span className="text-[15px] font-normal truncate">{list.name}</span>
                    </div>
                    {isCurrent && (
                      <span className="text-[11px] text-white/30 shrink-0 ml-2">current</span>
                    )}
                  </div>

                  {hasTasks && isExpanded && renderTaskTargets(list.id, listRootTasks, 1)}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
