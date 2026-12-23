import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Trash2, GripVertical, FileText, Paperclip, ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight, Copy, FolderInput, Plus, Pin } from 'lucide-react';
import { Task } from '../types';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { saveTaskScrollTop } from '../utils/storage';
import { consumeAndPlayTaskListFlip } from '../utils/flip';
import {
  isDescendantOrSelf,
  DropPlacement,
  isDividerTask,
  getDividerLabel,
  isCompletedList,
  isPinnedList,
  findFirstCompletedIndex,
  PinnedTaskEntry,
  PinnedListGroup,
} from '../utils/taskTree';

// Animated monochrome SVG checkmark with exact pathLength=1 stroke draw
export const AnimatedCheckIcon: React.FC<{ className?: string; animate?: boolean }> = ({
  className = 'w-3 h-3',
  animate = false,
}) => (
  <svg
    className={`${className} ${animate ? 'animate-check-pop' : ''}`}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.6"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path
      d="M3.5 8.5L6.5 11.5L12.5 4.8"
      pathLength={1}
      className={animate ? 'animate-check-draw' : ''}
    />
  </svg>
);

// Minimalist L-shaped tree connector line (pure line, no arrow)
export const LShapeIcon: React.FC<{ className?: string }> = ({
  className = 'w-3.5 h-3.5 text-white/35 shrink-0',
}) => (
  <svg
    className={className}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
  >
    <path d="M4 0 V10 H13" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// Minimalist Full View icon: rounded card frame with internal drill arrow
export const FullViewIcon: React.FC<{ className?: string }> = ({
  className = 'w-3.5 h-3.5',
}) => (
  <svg
    className={className}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" />
    <path d="M5.5 8h5M8.5 5.5l2.5 2.5-2.5 2.5" />
  </svg>
);

interface CenterTaskViewProps {
  tasks: Task[];
  activeListId?: string;
  activeListName: string;
  selectedTaskId: string | null;
  drillDownTasks?: Task[];
  expandedTaskIds?: Set<string>;
  onExpandedTaskIdsChange?: React.Dispatch<React.SetStateAction<Set<string>>>;
  collapsedCompletedIds?: Set<string>;
  onToggleCompletedCollapsed?: (scopeId: string) => void;
  scopedPinnedEntries?: PinnedTaskEntry[];
  pinnedListGroups?: PinnedListGroup[];
  collapsedPinnedScopes?: Set<string>;
  onTogglePinnedCollapsed?: (scopeKey: string) => void;
  locatedTaskId?: string | null;
  completingTaskIds?: Set<string>;
  uncheckingTaskIds?: Set<string>;
  exitingTaskIds?: Set<string>;
  initialScrollTop?: number;
  isFocusMode?: boolean;
  isCenterMode?: boolean;
  isLeftOpen?: boolean;
  isRightOpen?: boolean;
  sidePosition?: 'left' | 'right' | 'center';
  onSwapToCenter?: () => void;
  onSelectTask: (taskId: string | null) => void;
  onDrillDown: (taskId: string) => void;
  onNavigateBack: () => void;
  onNavigateToCrumb: (taskId: string | null) => void;
  onToggleTaskComplete: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onAddTask: (title: string, addSubtaskImmediately?: boolean) => void;
  onAddSubtask: (taskId: string, title: string, openChildImmediately?: boolean) => void;
  onRenameTask: (taskId: string, newTitle: string) => void;
  onRenameList?: (listId: string, newName: string) => void;
  onReorderTasks: (fromIndex: number, toIndex: number) => void;
  onReorderSubtasks: (parentTaskId: string, fromIndex: number, toIndex: number) => void;
  onMoveTaskRelative?: (draggedId: string, targetId: string, placement: DropPlacement) => void;
  onPromoteTaskToScopeEnd?: (draggedId: string) => void;
  onShiftEnterFallback?: () => void;
  onInsertDivider?: (targetTaskId?: string | null, placement?: 'before' | 'after' | 'end') => void;
  onCopyTask?: (taskId: string) => void;
  onMoveTask?: (taskId: string) => void;
  onPasteListText?: (rawText: string, parentTaskId?: string | null) => boolean;
  onTogglePinTask?: (taskId: string) => void;
  onLocateTask?: (taskId: string) => void;
  onSelectList?: (listId: string) => void;
  onOverflowChange?: (isOverflowing: boolean) => void;
}

export const CenterTaskView: React.FC<CenterTaskViewProps> = ({
  tasks,
  activeListId,
  activeListName,
  selectedTaskId,
  drillDownTasks = [],
  expandedTaskIds: expandedTaskIdsProp,
  onExpandedTaskIdsChange,
  collapsedCompletedIds,
  onToggleCompletedCollapsed,
  scopedPinnedEntries = [],
  pinnedListGroups = [],
  collapsedPinnedScopes,
  onTogglePinnedCollapsed,
  locatedTaskId,
  completingTaskIds,
  uncheckingTaskIds,
  exitingTaskIds,
  initialScrollTop = 0,
  isFocusMode = false,
  isCenterMode = true,
  isLeftOpen = true,
  isRightOpen = true,
  sidePosition = 'center',
  onSwapToCenter,
  onSelectTask,
  onDrillDown,
  onNavigateBack,
  onNavigateToCrumb,
  onToggleTaskComplete,
  onDeleteTask,
  onAddTask,
  onAddSubtask,
  onRenameTask,
  onRenameList,
  onReorderTasks,
  onReorderSubtasks,
  onMoveTaskRelative,
  onPromoteTaskToScopeEnd,
  onShiftEnterFallback,
  onInsertDivider,
  onCopyTask,
  onMoveTask,
  onPasteListText,
  onTogglePinTask,
  onLocateTask,
  onSelectList,
  onOverflowChange,
}) => {
  const [inlineSubtaskTaskId, setInlineSubtaskTaskId] = useState<string | null>(null);
  const inlineSubtaskTaskIdRef = useRef<string | null>(inlineSubtaskTaskId);
  inlineSubtaskTaskIdRef.current = inlineSubtaskTaskId;
  const [subtaskText, setSubtaskText] = useState('');
  const subtaskTextRef = useRef(subtaskText);
  subtaskTextRef.current = subtaskText;

  // Unified cross-level drag & drop state (supports reordering, nesting into any task, and promoting out of a level)
  type DropTargetState = { taskId: string; placement: DropPlacement } | { scopeEnd: true } | null;
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const draggedTaskIdRef = useRef<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTargetState>(null);
  const dropTargetRef = useRef<DropTargetState>(null);
  const dragCommittedRef = useRef(false);

  const taskStreamRef = useRef<HTMLDivElement>(null);

  // Right-click horizontal slice gesture state (cut horizontally while holding right mouse button -> inserts Divider!)
  interface SlicePreviewState {
    x1: number;
    x2: number;
    y: number;
    targetId: string | null;
    placement: 'before' | 'after' | 'end';
    snapY: number;
    snapLeft: number;
  }
  const [slicePreview, setSlicePreview] = useState<SlicePreviewState | null>(null);
  const slicePreviewRef = useRef<SlicePreviewState | null>(null);
  slicePreviewRef.current = slicePreview;
  const suppressNextContextMenuRef = useRef(false);

  const isLockedCompletedView = Boolean(isCompletedList(activeListId) && drillDownTasks.length === 0);
  const isPinnedView = Boolean(isPinnedList(activeListId) && drillDownTasks.length === 0);
  const isReadOnlyRootView = isLockedCompletedView || isPinnedView;

  const computeSliceSnapTarget = (sliceY: number): {
    targetId: string | null;
    placement: 'before' | 'after' | 'end';
    snapY: number;
    snapLeft: number;
  } => {
    const container = taskStreamRef.current;
    if (!container) return { targetId: null, placement: 'end', snapY: sliceY, snapLeft: 16 };
    const cRect = container.getBoundingClientRect();
    const els = Array.from(container.querySelectorAll('[data-slice-id]')) as HTMLElement[];
    if (els.length === 0) {
      return { targetId: null, placement: 'end', snapY: sliceY, snapLeft: cRect.left + 20 };
    }

    type RowBox = { id: string; depth: number; top: number; bottom: number; mid: number; left: number; height: number };
    const boxes: RowBox[] = els
      .filter((el) => !el.closest('.accordion-closed'))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute('data-slice-id') || '',
          depth: Number(el.getAttribute('data-slice-depth') || '0'),
          top: r.top,
          bottom: r.bottom,
          mid: r.top + r.height / 2,
          left: r.left,
          height: r.height,
        };
      })
      .filter((b) => b.id && b.height > 2 && b.bottom > cRect.top - 10 && b.top < cRect.bottom + 10)
      .sort((a, b) => a.top - b.top);

    if (boxes.length === 0) {
      return { targetId: null, placement: 'end', snapY: sliceY, snapLeft: cRect.left + 20 };
    }

    let above: RowBox | null = null;
    let below: RowBox | null = null;
    for (const b of boxes) {
      if (b.mid <= sliceY) {
        above = b;
      } else if (!below) {
        below = b;
      }
    }

    if (!above && below) {
      return { targetId: below.id, placement: 'before', snapY: below.top - 2, snapLeft: below.left + 12 };
    }
    if (above && !below) {
      return {
        targetId: above.depth > 0 ? above.id : null,
        placement: above.depth > 0 ? 'after' : 'end',
        snapY: above.bottom + 2,
        snapLeft: above.left + 12,
      };
    }
    if (above && below) {
      if (below.depth !== above.depth) {
        return { targetId: below.id, placement: 'before', snapY: below.top - 2, snapLeft: below.left + 12 };
      }
      return {
        targetId: above.id,
        placement: 'after',
        snapY: (above.bottom + below.top) / 2,
        snapLeft: above.left + 12,
      };
    }
    return { targetId: null, placement: 'end', snapY: sliceY, snapLeft: cRect.left + 20 };
  };

  const handleStreamRightMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 2 || isReadOnlyRootView || !onInsertDivider) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let activated = false;

    const handleMove = (mv: MouseEvent) => {
      const dx = Math.abs(mv.clientX - startX);
      const dy = Math.abs(mv.clientY - startY);
      if (!activated && dx >= 26 && dx > dy * 1.35) {
        activated = true;
        suppressNextContextMenuRef.current = true;
      }
      if (activated) {
        const midY = (startY + mv.clientY) / 2;
        const snap = computeSliceSnapTarget(midY);
        const next: SlicePreviewState = {
          x1: startX,
          x2: mv.clientX,
          y: mv.clientY,
          targetId: snap.targetId,
          placement: snap.placement,
          snapY: snap.snapY,
          snapLeft: snap.snapLeft,
        };
        slicePreviewRef.current = next;
        setSlicePreview(next);
      }
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      window.removeEventListener('blur', handleCancel);
    };

    const handleCancel = () => {
      cleanup();
      slicePreviewRef.current = null;
      setSlicePreview(null);
      if (activated) {
        suppressNextContextMenuRef.current = true;
        setTimeout(() => {
          suppressNextContextMenuRef.current = false;
        }, 120);
      }
    };

    const handleUp = (up: MouseEvent) => {
      cleanup();
      const preview = slicePreviewRef.current;
      slicePreviewRef.current = null;
      setSlicePreview(null);

      if (activated && preview && Math.abs(up.clientX - startX) >= 34) {
        onInsertDivider(preview.targetId, preview.placement);
        suppressNextContextMenuRef.current = true;
        setTimeout(() => {
          suppressNextContextMenuRef.current = false;
        }, 160);
      } else if (activated) {
        suppressNextContextMenuRef.current = true;
        setTimeout(() => {
          suppressNextContextMenuRef.current = false;
        }, 120);
      }
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('blur', handleCancel);
  };

  // Enable mouse wheel scrolling while dragging any task or subtask
  useEffect(() => {
    if (!draggedTaskId) return;

    const handleWheelDuringDrag = (e: WheelEvent) => {
      const container = taskStreamRef.current;
      if (container) {
        container.scrollTop += e.deltaY;
      }
    };

    window.addEventListener('wheel', handleWheelDuringDrag, { passive: true });
    return () => window.removeEventListener('wheel', handleWheelDuringDrag);
  }, [draggedTaskId]);

  const clearDragState = () => {
    draggedTaskIdRef.current = null;
    dropTargetRef.current = null;
    setDraggedTaskId(null);
    setDropTarget(null);
  };

  const handleUniversalDragStart = (e: React.DragEvent, taskId: string) => {
    e.stopPropagation();
    dragCommittedRef.current = false;
    draggedTaskIdRef.current = taskId;
    dropTargetRef.current = null;
    setDraggedTaskId(taskId);
    setDropTarget(null);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', taskId);
    } catch {}
  };

  const handleUniversalRowDragOver = (
    e: React.DragEvent<HTMLElement>,
    targetTaskId: string,
    targetIsDivider = false
  ) => {
    const activeDragged = draggedTaskIdRef.current;
    if (!activeDragged) return;
    e.preventDefault();
    e.stopPropagation();

    if (activeDragged === targetTaskId || isDescendantOrSelf(tasks, activeDragged, targetTaskId)) {
      e.dataTransfer.dropEffect = 'none';
      if (dropTargetRef.current !== null) {
        dropTargetRef.current = null;
        setDropTarget(null);
      }
      return;
    }

    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
    let placement: DropPlacement;
    if (targetIsDivider) {
      // Dividers cannot hold nested children; drop cleanly above or below
      placement = ratio < 0.5 ? 'before' : 'after';
    } else if (ratio < 0.28) {
      placement = 'before';
    } else if (ratio > 0.72) {
      placement = 'after';
    } else {
      placement = 'inside';
    }

    const prev = dropTargetRef.current;
    if (!prev || !('taskId' in prev) || prev.taskId !== targetTaskId || prev.placement !== placement) {
      const next: DropTargetState = { taskId: targetTaskId, placement };
      dropTargetRef.current = next;
      setDropTarget(next);
    }
  };

  const commitUniversalDrop = (explicitTarget?: DropTargetState) => {
    if (dragCommittedRef.current) {
      clearDragState();
      return;
    }
    const activeDragged = draggedTaskIdRef.current;
    const resolvedTarget = explicitTarget !== undefined ? explicitTarget : dropTargetRef.current;
    dragCommittedRef.current = true;
    clearDragState();

    if (!activeDragged || !resolvedTarget) return;

    if ('scopeEnd' in resolvedTarget) {
      onPromoteTaskToScopeEnd?.(activeDragged);
      return;
    }

    if (
      activeDragged !== resolvedTarget.taskId &&
      !isDescendantOrSelf(tasks, activeDragged, resolvedTarget.taskId)
    ) {
      if (resolvedTarget.placement === 'inside') {
        setExpandedTaskIds((prev) => new Set(prev).add(resolvedTarget.taskId));
      }
      onMoveTaskRelative?.(activeDragged, resolvedTarget.taskId, resolvedTarget.placement);
    }
  };

  const openInlineSubtaskForParent = (parentId: string) => {
    onSelectTask(parentId);
    setExpandedTaskIds((prev) => new Set(prev).add(parentId));
    setInlineSubtaskTaskId(parentId);
    subtaskTextRef.current = '';
    setSubtaskText('');
    setTimeout(() => {
      const input = document.getElementById(`inline-subtask-input-${parentId}`) as HTMLTextAreaElement | null;
      if (input) {
        input.focus({ preventScroll: true });
        scrollIntoViewIfOffscreen(input);
      }
    }, 40);
  };

  // Smoothly scroll down to an element only if it's currently offscreen within the container
  const scrollIntoViewIfOffscreen = (element: HTMLElement | null) => {
    if (!element) return;
    const container = taskStreamRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const elemRect = element.getBoundingClientRect();

    if (elemRect.bottom > containerRect.bottom - 8) {
      const offset = elemRect.bottom - containerRect.bottom + 24;
      container.scrollTo({ top: container.scrollTop + offset, behavior: 'smooth' });
    } else if (elemRect.top < containerRect.top + 8) {
      const offset = containerRect.top - elemRect.top + 24;
      container.scrollTo({ top: Math.max(0, container.scrollTop - offset), behavior: 'smooth' });
    }
  };

  // Inline new task creation at the bottom of the list
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const newTaskTitleRef = useRef(newTaskTitle);
  newTaskTitleRef.current = newTaskTitle;

  // Set of task IDs whose subtasks are currently expanded in-place (controlled by App for persistence across restarts)
  const [localExpandedTaskIds, setLocalExpandedTaskIds] = useState<Set<string>>(new Set());
  const expandedTaskIds = expandedTaskIdsProp ?? localExpandedTaskIds;
  const setExpandedTaskIds = onExpandedTaskIdsChange ?? setLocalExpandedTaskIds;

  // Header Rename state (for either list or current drilled task)
  const [isRenamingHeader, setIsRenamingHeader] = useState(false);
  const [renameHeaderValue, setRenameHeaderValue] = useState('');

  // Task inline rename state
  const [renamingTaskId, setRenamingTaskId] = useState<string | null>(null);
  const [renamingInPinned, setRenamingInPinned] = useState(false);
  const renamingTaskIdRef = useRef<string | null>(renamingTaskId);
  renamingTaskIdRef.current = renamingTaskId;
  const [renameTaskValue, setRenameTaskValue] = useState('');
  const renameTaskValueRef = useRef<string>(renameTaskValue);
  renameTaskValueRef.current = renameTaskValue;

  // Focus a task in inline-rename mode with cursor at the end (used when Backspace pushes up)
  const startRenamingTaskAtEnd = (targetTask: Task) => {
    if (isDividerTask(targetTask)) {
      // Dividers have no text to edit — Backspace removes the divider cleanly
      onDeleteTask(targetTask.id);
      return;
    }
    renamingTaskIdRef.current = targetTask.id;
    renameTaskValueRef.current = targetTask.title;
    setRenamingInPinned(false);
    setRenamingTaskId(targetTask.id);
    setRenameTaskValue(targetTask.title);
    onSelectTask(targetTask.id);
    setTimeout(() => {
      const input = document.getElementById(`rename-task-input-${targetTask.id}`) as HTMLTextAreaElement | null;
      if (input) {
        input.focus({ preventScroll: true });
        input.selectionStart = input.selectionEnd = input.value.length;
        scrollIntoViewIfOffscreen(input);
      }
    }, 30);
  };

  const isDrilledDown = drillDownTasks.length > 0;
  const currentDrilledTask = isDrilledDown ? drillDownTasks[drillDownTasks.length - 1] : null;

  // Detect whether task list is overflowing/scrollable and notify parent
  useEffect(() => {
    const checkOverflow = () => {
      const el = taskStreamRef.current;
      if (el) {
        const hasOverflow = el.scrollHeight > el.clientHeight + 4;
        onOverflowChange?.(hasOverflow);
      }
    };
    checkOverflow();
    const timer = setTimeout(checkOverflow, 400);
    window.addEventListener('resize', checkOverflow);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', checkOverflow);
    };
  }, [tasks, expandedTaskIds, isCreatingTask, inlineSubtaskTaskId, isDrilledDown, onOverflowChange]);

  // Play smooth FLIP vertical slide whenever tasks/subtasks reorder or archive/restore
  useLayoutEffect(() => {
    consumeAndPlayTaskListFlip(taskStreamRef.current);
  }, [tasks]);

  // Smoothly scroll directly to the original task row when jumping from a Pinned shortcut
  useEffect(() => {
    const scrollToLocated = (targetId: string) => {
      const scrollOnce = () => {
        const container = taskStreamRef.current;
        if (!container) return;
        const el = container.querySelector<HTMLElement>(
          `[data-origin-task-id="${CSS.escape ? CSS.escape(targetId) : targetId}"]`
        );
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      };
      const t1 = setTimeout(scrollOnce, 70);
      const t2 = setTimeout(scrollOnce, 360);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    };

    let cleanupTimers: (() => void) | undefined;
    if (locatedTaskId) {
      cleanupTimers = scrollToLocated(locatedTaskId);
    }

    const handleLocateEvent = (e: CustomEvent<{ taskId?: string }>) => {
      const id = e.detail?.taskId;
      if (!id) return;
      cleanupTimers?.();
      cleanupTimers = scrollToLocated(id);
    };

    window.addEventListener('mintasker:locate-task' as any, handleLocateEvent);
    return () => {
      cleanupTimers?.();
      window.removeEventListener('mintasker:locate-task' as any, handleLocateEvent);
    };
  }, [locatedTaskId, activeListId, drillDownTasks.length]);

  // Restore saved scroll position once on startup & persist scrollTop on scroll/background/exit
  const streamScopeKey = `${activeListId || ''}::${currentDrilledTask?.id || ''}`;
  const prevStreamScopeKeyRef = useRef(streamScopeKey);
  const hasRestoredScrollRef = useRef(false);
  const userScrolledRef = useRef(false);
  const ignoreScrollUntilRef = useRef(0);
  const scrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingScrollTopRef = useRef<number | null>(null);

  const flushPendingScrollSave = () => {
    if (scrollSaveTimerRef.current) {
      clearTimeout(scrollSaveTimerRef.current);
      scrollSaveTimerRef.current = null;
    }
    if (pendingScrollTopRef.current !== null) {
      saveTaskScrollTop(pendingScrollTopRef.current);
      pendingScrollTopRef.current = null;
    }
  };

  useEffect(() => {
    if (hasRestoredScrollRef.current) return;
    hasRestoredScrollRef.current = true;
    const targetScroll = initialScrollTop || 0;
    if (targetScroll <= 0) return;

    const applyInstantScroll = () => {
      if (userScrolledRef.current) return;
      const el = taskStreamRef.current;
      if (!el) return;
      ignoreScrollUntilRef.current = Date.now() + 80;
      const prevBehavior = el.style.scrollBehavior;
      el.style.scrollBehavior = 'auto';
      el.scrollTop = targetScroll;
      el.style.scrollBehavior = prevBehavior;
    };

    const rafId = requestAnimationFrame(applyInstantScroll);
    const settleTimer = setTimeout(applyInstantScroll, 90);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(settleTimer);
    };
  }, [initialScrollTop]);

  useEffect(() => {
    const handleVisibilityOrExit = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingScrollSave();
      }
    };
    const handlePageHide = () => {
      flushPendingScrollSave();
    };
    document.addEventListener('visibilitychange', handleVisibilityOrExit);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrExit);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      flushPendingScrollSave();
    };
  }, []);

  // Auto-scroll when new task is added (skip when switching lists or drilling in/out)
  const prevTasksCountRef = useRef(tasks.length);
  useEffect(() => {
    if (prevStreamScopeKeyRef.current !== streamScopeKey) {
      prevStreamScopeKeyRef.current = streamScopeKey;
      prevTasksCountRef.current = tasks.length;
      userScrolledRef.current = true;
      pendingScrollTopRef.current = null;
      if (scrollSaveTimerRef.current) {
        clearTimeout(scrollSaveTimerRef.current);
        scrollSaveTimerRef.current = null;
      }
      saveTaskScrollTop(0);
      return;
    }
    if (tasks.length > prevTasksCountRef.current) {
      setTimeout(() => {
        const rows = taskStreamRef.current?.querySelectorAll('.task-item-row');
        if (rows && rows.length > 0) {
          const lastRow = rows[rows.length - 1] as HTMLElement;
          scrollIntoViewIfOffscreen(lastRow);
        }
      }, 50);
    }
    prevTasksCountRef.current = tasks.length;
  }, [tasks.length, streamScopeKey]);

  // Listen for direct typing from anywhere to jump into creating a task
  useEffect(() => {
    const handleTypeAddTask = (e: CustomEvent<{ char: string }>) => {
      if ((isCompletedList(activeListId) || isPinnedList(activeListId)) && !isDrilledDown) return;
      if (inlineSubtaskTaskIdRef.current || renamingTaskIdRef.current) return;
      const ch = e.detail?.char || '';
      setIsCreatingTask(true);
      newTaskTitleRef.current = newTaskTitleRef.current + ch;
      setNewTaskTitle((prev) => prev + ch);
      setTimeout(() => {
        const input = document.getElementById('new-task-inline-input') as HTMLTextAreaElement | null;
        if (input) {
          input.focus({ preventScroll: true });
          input.selectionStart = input.selectionEnd = input.value.length;
          scrollIntoViewIfOffscreen(input);
        }
      }, 30);
    };

    const handleStartAddTask = () => {
      if ((isCompletedList(activeListId) || isPinnedList(activeListId)) && !isDrilledDown) return;
      if (inlineSubtaskTaskIdRef.current || renamingTaskIdRef.current) return;
      setIsCreatingTask(true);
      newTaskTitleRef.current = '';
      setNewTaskTitle('');
      setTimeout(() => {
        const input = document.getElementById('new-task-inline-input') as HTMLTextAreaElement | null;
        if (input) {
          input.focus({ preventScroll: true });
          scrollIntoViewIfOffscreen(input);
        }
      }, 30);
    };

    window.addEventListener('mintasker:type-add-task' as any, handleTypeAddTask);
    window.addEventListener('mintasker:start-add-task' as any, handleStartAddTask);
    return () => {
      window.removeEventListener('mintasker:type-add-task' as any, handleTypeAddTask);
      window.removeEventListener('mintasker:start-add-task' as any, handleStartAddTask);
    };
  }, [activeListId, isDrilledDown]);

  const handleNewTaskKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      e.stopPropagation();
      e.preventDefault();
      const trimmed = newTaskTitleRef.current.trim();
      newTaskTitleRef.current = '';
      setNewTaskTitle('');
      if (e.shiftKey) {
        // Shift + Enter: if text typed, creates task and immediately opens child subtask input under it;
        // if empty, jumps directly into adding a subtask on the most recently edited main task!
        setIsCreatingTask(false);
        if (trimmed) {
          onAddTask(trimmed, true);
        } else {
          onShiftEnterFallback?.();
        }
      } else {
        // Enter: creates task, and keeps input open right below for next task!
        if (trimmed) {
          onAddTask(trimmed, false);
          setTimeout(() => {
            const input = document.getElementById('new-task-inline-input') as HTMLTextAreaElement | null;
            if (input) {
              input.focus({ preventScroll: true });
              scrollIntoViewIfOffscreen(input);
            }
          }, 40);
        } else {
          setIsCreatingTask(false);
        }
      }
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      newTaskTitleRef.current = '';
      setNewTaskTitle('');
      setIsCreatingTask(false);
    }
  };

  const handleNewTaskBlur = () => {
    // Auto-save what was typed even when clicking anywhere else without pressing Enter
    const trimmed = newTaskTitleRef.current.trim();
    newTaskTitleRef.current = '';
    setNewTaskTitle('');
    setIsCreatingTask(false);
    if (trimmed) {
      onAddTask(trimmed, false);
    }
  };

  // Listen for global event to add subtask to selected task
  useEffect(() => {
    const handleAddSubtaskEvent = (e: CustomEvent<{ taskId: string }>) => {
      const targetId = e.detail?.taskId;
      if (!targetId) return;
      onSelectTask(targetId);
      setExpandedTaskIds((prev) => new Set(prev).add(targetId));
      setInlineSubtaskTaskId(targetId);
      subtaskTextRef.current = '';
      setSubtaskText('');
      setTimeout(() => {
        const input = document.getElementById(`inline-subtask-input-${targetId}`) as HTMLTextAreaElement | null;
        if (input) {
          input.focus({ preventScroll: true });
          scrollIntoViewIfOffscreen(input);
        }
      }, 50);
    };

    window.addEventListener('mintasker:add-subtask-to-selected' as any, handleAddSubtaskEvent);
    return () =>
      window.removeEventListener('mintasker:add-subtask-to-selected' as any, handleAddSubtaskEvent);
  }, [onSelectTask]);

  // Single task click: select task for notes (or deselect if already selected) and toggle expansion
  const handleTaskClick = (e: React.MouseEvent, taskId: string) => {
    if (e.detail > 1) return;
    if (renamingTaskId) return;

    // Point 4: Khi ấn 1 lần nữa thì sẽ bỏ chọn task đó
    if (selectedTaskId === taskId) {
      onSelectTask(null);
    } else {
      onSelectTask(taskId);
    }

    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent, taskId: string) => {
    if (e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      onSelectTask(taskId);
      setExpandedTaskIds((prev) => new Set(prev).add(taskId));
      setInlineSubtaskTaskId(taskId);
      subtaskTextRef.current = '';
      setSubtaskText('');
    }
  };

  const handleMiddleClickTask = (taskId: string) => {
    onSelectTask(taskId);
    setExpandedTaskIds((prev) => new Set(prev).add(taskId));
    setInlineSubtaskTaskId(taskId);
    subtaskTextRef.current = '';
    setSubtaskText('');
  };

  // Continuous subtask creation:
  // - Enter: saves task and keeps an empty input right below for next sibling task (cùng cấp)
  // - Shift + Enter: saves task and immediately creates a child subtask under it (nhỏ cấp hơn task vừa tạo)
  // - Backspace when empty: removes empty subtask input and pushes cursor up to last same-level subtask
  const handleSubtaskKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, parentTask: Task) => {
    const parentTaskId = parentTask.id;
    if (e.key === 'Enter') {
      e.stopPropagation();
      e.preventDefault();
      const trimmed = subtaskTextRef.current.trim();
      subtaskTextRef.current = '';
      setSubtaskText('');

      if (e.shiftKey) {
        // Shift + Enter: Tạo một task nhỏ cấp hơn task vừa xong (child subtask)
        if (trimmed) {
          setInlineSubtaskTaskId(null);
          onAddSubtask(parentTaskId, trimmed, true);
        }
      } else {
        // Enter: Tạo một task cùng cấp (sibling subtask)
        if (trimmed) {
          onAddSubtask(parentTaskId, trimmed, false);
          setExpandedTaskIds((prev) => new Set(prev).add(parentTaskId));
          setTimeout(() => {
            const input = document.getElementById(`inline-subtask-input-${parentTaskId}`) as HTMLTextAreaElement | null;
            if (input) {
              input.focus({ preventScroll: true });
              scrollIntoViewIfOffscreen(input);
            }
          }, 40);
        } else {
          setInlineSubtaskTaskId(null);
        }
      }
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      subtaskTextRef.current = '';
      setSubtaskText('');
      setInlineSubtaskTaskId(null);
    }
  };

  const handleSubtaskBlur = (parentTaskId: string) => {
    // Auto-save typed subtask even when clicking elsewhere without pressing Enter
    const trimmed = subtaskTextRef.current.trim();
    subtaskTextRef.current = '';
    setSubtaskText('');
    setInlineSubtaskTaskId((current) => (current === parentTaskId ? null : current));
    if (trimmed) {
      setExpandedTaskIds((prev) => new Set(prev).add(parentTaskId));
      onAddSubtask(parentTaskId, trimmed, false);
    }
  };

  const handleSaveTaskRename = (taskId: string, allowEmpty = false) => {
    // Guard against stale blur firing after Backspace already shifted rename focus to previous sibling
    if (renamingTaskIdRef.current !== taskId) return;
    const trimmed = renameTaskValueRef.current.trim();
    if (trimmed || allowEmpty) {
      onRenameTask(taskId, trimmed);
    }
    renamingTaskIdRef.current = null;
    setRenamingTaskId(null);
  };

  const startRenamingDivider = (divider: Task) => {
    const label = getDividerLabel(divider);
    renamingTaskIdRef.current = divider.id;
    renameTaskValueRef.current = label;
    setRenamingTaskId(divider.id);
    setRenameTaskValue(label);
    setTimeout(() => {
      const input = document.getElementById(`rename-divider-input-${divider.id}`) as HTMLInputElement | null;
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
      }
    }, 20);
  };

  const handleRenameTaskKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    task: Task,
    _siblings: Task[],
    _index: number
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleSaveTaskRename(task.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      renamingTaskIdRef.current = null;
      setRenamingTaskId(null);
    }
  };

  const startRenameHeader = () => {
    if (isReadOnlyRootView) return;
    setIsRenamingHeader(true);
    if (isDrilledDown && currentDrilledTask) {
      setRenameHeaderValue(currentDrilledTask.title);
    } else {
      setRenameHeaderValue(activeListName || 'Tasks');
    }
  };

  const handleSaveHeaderRename = () => {
    const trimmed = renameHeaderValue.trim();
    if (trimmed) {
      if (isDrilledDown && currentDrilledTask) {
        onRenameTask(currentDrilledTask.id, trimmed);
      } else if (activeListId && onRenameList) {
        onRenameList(activeListId, trimmed);
      }
    }
    setIsRenamingHeader(false);
  };

  // Render nested subtasks recursively with silky-smooth accordion transition
  const renderSubtasks = (parentTask: Task, depth = 1): React.ReactNode => {
    const subtasks = parentTask.subtasks || [];
    const isExpanded = expandedTaskIds.has(parentTask.id);
    const hasInlineInput = inlineSubtaskTaskId === parentTask.id;

    if (subtasks.length === 0 && !hasInlineInput) return null;

    const firstCompletedIdx = findFirstCompletedIndex(subtasks);
    const activeSubtasks = firstCompletedIdx === -1 ? subtasks : subtasks.slice(0, firstCompletedIdx);
    const completedSubtasks = firstCompletedIdx === -1 ? [] : subtasks.slice(firstCompletedIdx);
    const completedRealCount = completedSubtasks.filter((c) => !isDividerTask(c)).length;
    const isCompletedHidden = Boolean(collapsedCompletedIds?.has(parentTask.id));
    const subIndentPx = isCenterMode ? depth * 20 + 8 : Math.min(depth, 3) * 12 + 4;

    const renderAddSubtaskControl = () =>
      hasInlineInput ? (
        <div
          className="pt-2 pb-1 flex items-start gap-2.5 animate-task-in"
          style={{ paddingLeft: `${subIndentPx}px` }}
        >
          <div className="h-6 flex items-center justify-center shrink-0">
            <LShapeIcon className="w-3.5 h-3.5 text-white/40 shrink-0" />
          </div>
          <AutoResizeTextarea
            id={`inline-subtask-input-${parentTask.id}`}
            autoFocus
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            placeholder="New subtask..."
            value={subtaskText}
            onChange={(e) => {
              const val = e.target.value.replace(/\r?\n/g, ' ');
              subtaskTextRef.current = val;
              setSubtaskText(val);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData?.getData('text/plain') || '';
              if (pasted && onPasteListText?.(pasted, parentTask.id)) {
                e.preventDefault();
                subtaskTextRef.current = '';
                setSubtaskText('');
                setInlineSubtaskTaskId(null);
              }
            }}
            onKeyDown={(e) => handleSubtaskKeyDown(e, parentTask)}
            onBlur={() => handleSubtaskBlur(parentTask.id)}
            className="flex-1 text-[15px] leading-6 bg-transparent border-b border-white/35 text-white placeholder-white/30 focus:outline-none pb-0.5 [word-spacing:0.12em] tracking-[0.018em]"
          />
        </div>
      ) : isExpanded && subtasks.length > 0 ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openInlineSubtaskForParent(parentTask.id);
          }}
          style={{ paddingLeft: `${subIndentPx}px` }}
          aria-label="Add new subtask"
          title="Add new subtask"
          className="group/addsub w-full flex items-center gap-2.5 py-2 pr-3 text-white/25 hover:text-white/65 active:scale-[0.99] transition-all cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <div className="flex-1 h-[1px] bg-white/15 group-hover/addsub:bg-white/30 transition-colors" />
        </button>
      ) : null;

    const renderSubtaskNode = (st: Task, subIndex: number) => {
          const isDivider = isDividerTask(st);
          const isDragging = draggedTaskId === st.id;
          const isRenaming = !isDivider && renamingTaskId === st.id && !renamingInPinned;
          const hasChildren = !isDivider && (st.subtasks || []).length > 0;
          const isCompleting = Boolean(completingTaskIds?.has(st.id));
          const isUnchecking = Boolean(uncheckingTaskIds?.has(st.id));
          const isExiting = Boolean(exitingTaskIds?.has(st.id));
          const visualCompleted = isUnchecking ? false : st.completed || isCompleting;
          const activeDropPlacement =
            dropTarget && 'taskId' in dropTarget && dropTarget.taskId === st.id
              ? dropTarget.placement
              : null;

          if (isDivider) {
            const dividerLabel = getDividerLabel(st);
            const isRenamingDivider = renamingTaskId === st.id;
            return (
              <div key={st.id} className="flex flex-col relative">
                {activeDropPlacement === 'before' && (
                  <div
                    className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                    style={{ marginLeft: `${subIndentPx}px`, marginRight: '8px' }}
                  />
                )}
                <div
                  data-slice-id={st.id}
                  data-slice-depth={depth}
                  draggable={!isRenamingDivider}
                  onDragStart={(e) => handleUniversalDragStart(e, st.id)}
                  onDragOver={(e) => handleUniversalRowDragOver(e, st.id, true)}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    commitUniversalDrop();
                  }}
                  onDragEnd={(e) => {
                    e.stopPropagation();
                    commitUniversalDrop();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!isRenamingDivider) {
                      onSelectTask(selectedTaskId === st.id ? null : st.id);
                    }
                  }}
                  onContextMenu={(e) => {
                    if (suppressNextContextMenuRef.current) {
                      e.preventDefault();
                      return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    startRenamingDivider(st);
                  }}
                  title="Right-click to name divider"
                  style={{ paddingLeft: `${subIndentPx}px` }}
                  className={`group/div flex items-end gap-2.5 py-2 pr-2.5 rounded-2xl cursor-grab active:cursor-grabbing transition-opacity ${
                    isDragging ? 'opacity-30' : ''
                  }`}
                >
                  <LShapeIcon className="w-3.5 h-3.5 text-white/25 shrink-0 mb-[-3px]" />
                  <div className="flex-1 flex flex-col min-w-0">
                    {isRenamingDivider ? (
                      <input
                        id={`rename-divider-input-${st.id}`}
                        type="text"
                        autoFocus
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        value={renameTaskValue}
                        placeholder="Divider name..."
                        onChange={(e) => {
                          renameTaskValueRef.current = e.target.value;
                          setRenameTaskValue(e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            handleSaveTaskRename(st.id, true);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            renamingTaskIdRef.current = null;
                            setRenamingTaskId(null);
                          }
                        }}
                        onBlur={() => handleSaveTaskRename(st.id, true)}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-transparent text-left text-[10.5px] font-normal text-white/60 placeholder-white/25 tracking-wide leading-tight mb-1 focus:outline-none w-full max-w-[240px]"
                      />
                    ) : dividerLabel ? (
                      <span className="text-left text-[10.5px] font-normal text-white/30 group-hover/div:text-white/55 tracking-wide leading-tight mb-1 truncate transition-colors">
                        {dividerLabel}
                      </span>
                    ) : null}
                    <div className="w-full h-[1px] bg-white/25 group-hover/div:bg-white/55 transition-colors" />
                  </div>
                  <div className="opacity-0 group-hover/div:opacity-100 flex items-center gap-1 transition-opacity shrink-0 mb-[-5px]">
                    {onMoveTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveTask(st.id);
                        }}
                        title="Move divider to..."
                        className="p-0.5 text-white/40 hover:text-white transition rounded hover:bg-white/10"
                      >
                        <FolderInput className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <GripVertical className="w-3 h-3 text-white/40 cursor-grab shrink-0" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTask(st.id);
                      }}
                      title="Delete divider"
                      className="p-0.5 text-white/40 hover:text-white transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {activeDropPlacement === 'after' && (
                  <div
                    className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                    style={{ marginLeft: `${subIndentPx}px`, marginRight: '8px' }}
                  />
                )}
              </div>
            );
          }

          return (
            <div key={st.id} data-flip-id={st.id} className="flex flex-col relative animate-task-in">
              <div
                className={`flex flex-col transition-all duration-[220ms] ease-out ${
                  isExiting ? 'opacity-0 translate-y-3 pointer-events-none' : 'opacity-100 translate-y-0'
                }`}
              >
              {activeDropPlacement === 'before' && (
                <div
                  className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                  style={{ marginLeft: `${subIndentPx}px`, marginRight: '8px' }}
                />
              )}
              <div
                data-origin-task-id={st.id}
                data-slice-id={st.id}
                data-slice-depth={depth}
                draggable={!isRenaming}
                onDragStart={(e) => handleUniversalDragStart(e, st.id)}
                onDragOver={(e) => handleUniversalRowDragOver(e, st.id, false)}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  commitUniversalDrop();
                }}
                onDragEnd={(e) => {
                  e.stopPropagation();
                  commitUniversalDrop();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleTaskClick(e, st.id);
                }}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleMiddleClickTask(st.id);
                  }
                }}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleMiddleClickTask(st.id);
                  }
                }}
                tabIndex={0}
                onKeyDown={(e) => handleKeyDown(e, st.id)}
                className={`group/st flex items-center justify-between py-1 px-2.5 rounded-full cursor-pointer outline-none transition-colors duration-150 ${
                  locatedTaskId === st.id ? 'animate-locate-flash' : ''
                } ${
                  isDragging
                    ? 'opacity-30 border border-dashed border-white/30'
                    : activeDropPlacement === 'inside'
                    ? 'border border-white/60 bg-white/[0.06]'
                    : 'hover:bg-white/[0.03]'
                }`}
                style={{
                  paddingLeft: `${subIndentPx}px`,
                }}
              >
                <div className="flex items-start gap-3 flex-1 min-w-0 pr-2">
                  {/* Clean L-shaped branch connector */}
                  <div className="h-6 flex items-center justify-center shrink-0">
                    <LShapeIcon className="w-3.5 h-3.5 text-white/35" />
                  </div>

                  {/* Circular check box */}
                  <div className="h-6 flex items-center justify-center shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleTaskComplete(st.id);
                      }}
                      className={`relative w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-all duration-[250ms] active:scale-[0.85] ${
                        visualCompleted
                          ? 'bg-white/30 border-transparent text-black/90 hover:bg-white/40'
                          : 'border-white/45 hover:border-white bg-transparent'
                      } ${isUnchecking ? 'animate-uncheck-pop' : ''}`}
                    >
                      {isCompleting && (
                        <span className="pointer-events-none absolute inset-0 rounded-full border border-white/45 animate-check-ring" />
                      )}
                      {visualCompleted ? (
                        <AnimatedCheckIcon className="w-3 h-3" animate={isCompleting} />
                      ) : hasChildren ? (
                        <span className="w-2 h-2 rounded-full border border-white/25 pointer-events-none" />
                      ) : null}
                    </button>
                  </div>

                  {/* Title / Inline Rename */}
                  {isRenaming ? (
                    <AutoResizeTextarea
                      id={`rename-task-input-${st.id}`}
                      autoFocus
                      placeCaretAtEnd
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="off"
                      value={renameTaskValue}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\r?\n/g, ' ');
                        renameTaskValueRef.current = val;
                        setRenameTaskValue(val);
                      }}
                      onKeyDown={(e) => handleRenameTaskKeyDown(e, st, subtasks, subIndex)}
                      onBlur={() => handleSaveTaskRename(st.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="bg-transparent border-b border-white text-white text-[15px] leading-6 font-normal focus:outline-none w-full [word-spacing:0.12em] tracking-[0.018em]"
                    />
                  ) : (
                    <span
                      onContextMenu={(e) => {
                        if (suppressNextContextMenuRef.current) {
                          e.preventDefault();
                          return;
                        }
                        e.preventDefault();
                        e.stopPropagation();
                        renamingTaskIdRef.current = st.id;
                        renameTaskValueRef.current = st.title;
                        setRenamingInPinned(false);
                        setRenamingTaskId(st.id);
                        setRenameTaskValue(st.title);
                      }}
                      title="Right-click to rename"
                      className={`text-[15px] font-normal break-words whitespace-normal leading-6 transition-all duration-300 [word-spacing:0.12em] tracking-[0.018em] ${
                        visualCompleted
                          ? 'line-through text-white/30'
                          : 'text-white/70 group-hover/st:text-white'
                      }`}
                    >
                      {st.title}
                      {st.pinned && (
                        <span
                          title="Pinned task"
                          className="inline-flex items-center ml-1.5 text-white/35 align-middle"
                        >
                          <Pin className="w-3 h-3 inline shrink-0" strokeWidth={1.75} />
                        </span>
                      )}
                      {st.notes && st.notes.trim().length > 0 && (
                        <span
                          title="Open note for this subtask"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTask(st.id);
                            window.dispatchEvent(new CustomEvent('mintasker:open-notes'));
                          }}
                          className="inline-flex items-center ml-1.5 text-white/40 hover:text-white transition-colors cursor-pointer align-middle p-0.5 rounded hover:bg-white/10"
                        >
                          <FileText className="w-3 h-3 inline shrink-0" />
                        </span>
                      )}
                      {st.attachments && st.attachments.length > 0 && (
                        <span
                          title={`${st.attachments.length} attachment${st.attachments.length > 1 ? 's' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTask(st.id);
                            window.dispatchEvent(new CustomEvent('mintasker:open-notes'));
                          }}
                          className="inline-flex items-center ml-1 text-white/40 hover:text-white transition-colors cursor-pointer align-middle p-0.5 rounded hover:bg-white/10"
                        >
                          <Paperclip className="w-3 h-3 inline shrink-0" />
                        </span>
                      )}
                    </span>
                  )}
                </div>

                {/* Right actions: Pin + FullView + Copy + Move + Grip + Delete on hover */}
                <div className="flex items-center justify-end shrink-0 ml-2 min-w-[28px]">
                  <div className="hidden group-hover/st:flex items-center gap-1 transition-opacity">
                    {!isLockedCompletedView && onTogglePinTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePinTask(st.id);
                        }}
                        title={st.pinned ? 'Unpin task' : 'Pin task'}
                        className={`p-0.5 transition shrink-0 rounded hover:bg-white/10 ${
                          st.pinned ? 'text-white' : 'text-white/40 hover:text-white'
                        }`}
                      >
                        <Pin
                          className="w-3.5 h-3.5"
                          strokeWidth={1.75}
                          fill={st.pinned ? 'currentColor' : 'none'}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDrillDown(st.id);
                      }}
                      title="Open full view"
                      className="p-0.5 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                    >
                      <FullViewIcon className="w-3.5 h-3.5" />
                    </button>
                    {onCopyTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopyTask(st.id);
                        }}
                        title="Copy task (Ctrl+C)"
                        className="p-0.5 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onMoveTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveTask(st.id);
                        }}
                        title="Move task to... (Ctrl+M)"
                        className="p-0.5 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                      >
                        <FolderInput className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <GripVertical className="w-3 h-3 text-white/40 cursor-grab transition shrink-0" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTask(st.id);
                      }}
                      title="Delete subtask"
                      className="p-0.5 text-white/40 hover:text-white transition shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Drop indicator directly below subtask */}
              {activeDropPlacement === 'after' && (
                <div
                  className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                  style={{ marginLeft: `${subIndentPx}px`, marginRight: '8px' }}
                />
              )}

              {/* Recursive child subtasks if any */}
              {(hasChildren || inlineSubtaskTaskId === st.id) && renderSubtasks(st, depth + 1)}
              </div>
            </div>
          );
    };

    return (
      <div
        className={`accordion-wrapper ${
          isExpanded || hasInlineInput ? 'accordion-open pt-2 pb-1' : 'accordion-closed'
        }`}
      >
        <div className="accordion-inner space-y-1.5">
          {activeSubtasks.map((st, idx) => renderSubtaskNode(st, idx))}

          {/* Add subtask bar / inline input stays right with active tasks (above Completed toggle!) */}
          {renderAddSubtaskControl()}

          {/* Single-line TickTick-style Hide/Show Completed toggle */}
          {completedSubtasks.length > 0 && (
            <div className="flex flex-col pt-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCompletedCollapsed?.(parentTask.id);
                }}
                style={{ paddingLeft: `${subIndentPx}px` }}
                title={isCompletedHidden ? 'Show completed' : 'Hide completed'}
                className="group/comp w-full flex items-center gap-1.5 py-1.5 pr-3 text-white/30 hover:text-white/60 transition-colors cursor-pointer select-none"
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                    isCompletedHidden ? '' : 'rotate-90'
                  }`}
                  strokeWidth={1.75}
                />
                <span className="text-[11px] font-normal tracking-wide shrink-0">
                  {isCompletedHidden ? 'Completed' : 'Hide completed'}
                </span>
                <span className="text-[11px] font-normal tabular-nums text-white/25 shrink-0">
                  {completedRealCount}
                </span>
                <div className="flex-1 h-[1px] bg-white/15 group-hover/comp:bg-white/25 transition-colors ml-1" />
              </button>
              <div
                className={`accordion-wrapper ${
                  isCompletedHidden ? 'accordion-closed' : 'accordion-open pt-1'
                }`}
              >
                <div className="accordion-inner space-y-1.5">
                  {completedSubtasks.map((st, idx) => renderSubtaskNode(st, firstCompletedIdx + idx))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onSelectTask(null);
        }
      }}
      onContextMenu={(e) => {
        if (suppressNextContextMenuRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      className={`focus-card-area group/panel relative ${
        isCenterMode
          ? `w-full flat-panel flex flex-col overflow-hidden select-none z-10 h-[76vh] min-h-[340px] max-h-[82vh] p-6 sm:p-8 rounded-[44px] transition-[border-color,max-width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isFocusMode ? 'flat-panel-frameless' : ''
            } ${
              !isLeftOpen && !isRightOpen
                ? 'max-w-[880px]'
                : !isLeftOpen || !isRightOpen
                ? 'max-w-[800px]'
                : 'max-w-[740px]'
            }`
          : 'w-full h-[46vh] min-h-[220px] max-h-[48vh] flat-panel rounded-3xl p-4 flex flex-col shrink-0 my-auto overflow-hidden cursor-pointer select-none'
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
      {/* Title Header with Breadcrumbs & Left-Click Rename */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onSelectTask(null);
          }
        }}
        className={`border-b transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 flex items-center justify-center relative ${
          isFocusMode && isCenterMode ? 'border-transparent' : 'border-white/10'
        } ${
          isCenterMode ? 'pb-4 mb-4 min-h-[50px]' : 'pb-2.5 mb-3 min-h-[36px]'
        }`}
      >
        {isRenamingHeader ? (
          <input
            type="text"
            autoFocus
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            value={renameHeaderValue}
            onChange={(e) => setRenameHeaderValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleSaveHeaderRename();
              } else if (e.key === 'Escape') {
                setIsRenamingHeader(false);
              }
            }}
            onBlur={handleSaveHeaderRename}
            onClick={(e) => e.stopPropagation()}
            className={`bg-transparent border-b border-white text-center text-white font-normal focus:outline-none w-full max-w-[420px] mx-auto tracking-tight px-2 ${
              isCenterMode ? 'text-[clamp(24px,2.4vw,36px)]' : 'text-sm'
            }`}
          />
        ) : (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                onSelectTask(null);
              }
            }}
            className="flex items-center justify-center flex-wrap gap-1.5 sm:gap-2 px-2 max-w-full w-full"
          >
            {/* Back button if drilled down */}
            {isDrilledDown && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigateBack();
                }}
                title="Back to parent (Esc)"
                className="p-1 sm:p-1.5 rounded-full hover:bg-white/15 text-white/60 hover:text-white transition shrink-0 mr-1 sm:mr-2"
              >
                <ArrowLeft className={`${isCenterMode ? 'w-5 h-5 sm:w-6 sm:h-6' : 'w-4 h-4'}`} />
              </button>
            )}

            {/* Root list crumb */}
            {isDrilledDown ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigateToCrumb(null);
                }}
                className={`text-white/40 hover:text-white/90 transition-colors cursor-pointer truncate max-w-[140px] sm:max-w-[200px] ${
                  isCenterMode ? 'text-[clamp(20px,2vw,30px)]' : 'text-xs'
                }`}
              >
                {activeListName || 'Tasks'}
              </button>
            ) : (
              <h2
                onClick={(e) => {
                  if (isReadOnlyRootView) return;
                  e.stopPropagation();
                  startRenameHeader();
                }}
                onContextMenu={(e) => {
                  if (isReadOnlyRootView) return;
                  e.preventDefault();
                  e.stopPropagation();
                  startRenameHeader();
                }}
                title={isReadOnlyRootView ? undefined : 'Click or right-click to rename'}
                className={`font-normal text-white tracking-tight break-words whitespace-normal px-2 animate-list-switch transition-colors duration-150 ${
                  isReadOnlyRootView ? 'cursor-default' : 'cursor-pointer hover:text-white/80'
                } ${
                  isCenterMode ? 'text-[clamp(26px,2.6vw,38px)]' : 'text-sm text-white/70'
                }`}
              >
                {activeListName || 'Tasks'}
              </h2>
            )}

            {/* Intermediate crumbs */}
            {isDrilledDown &&
              drillDownTasks.slice(0, -1).map((crumb) => (
                <React.Fragment key={crumb.id}>
                  <span className="text-white/20 select-none">/</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigateToCrumb(crumb.id);
                    }}
                    className={`text-white/40 hover:text-white/90 transition-colors cursor-pointer truncate max-w-[140px] sm:max-w-[200px] ${
                      isCenterMode ? 'text-[clamp(20px,2vw,30px)]' : 'text-xs'
                    }`}
                  >
                    {crumb.title}
                  </button>
                </React.Fragment>
              ))}

            {/* Current drilled task crumb (active level with left-click to rename) */}
            {isDrilledDown && currentDrilledTask && (
              <>
                <span className="text-white/20 select-none">/</span>
                <h2
                  onClick={(e) => {
                    e.stopPropagation();
                    startRenameHeader();
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    startRenameHeader();
                  }}
                  title="Click or right-click to rename"
                  className={`font-normal text-white tracking-tight break-words whitespace-normal px-1 animate-list-switch cursor-pointer transition-colors duration-150 hover:text-white/80 ${
                    isCenterMode ? 'text-[clamp(24px,2.4vw,36px)]' : 'text-sm'
                  }`}
                >
                  {currentDrilledTask.title}
                </h2>
              </>
            )}
          </div>
        )}
      </div>

      {/* Task Stream */}
      <div
        ref={taskStreamRef}
        key={`list-stream-${isDrilledDown ? currentDrilledTask?.id : activeListName}`}
        onScroll={(e) => {
          if (Date.now() < ignoreScrollUntilRef.current) return;
          const top = e.currentTarget.scrollTop;
          userScrolledRef.current = true;
          pendingScrollTopRef.current = top;
          if (scrollSaveTimerRef.current) clearTimeout(scrollSaveTimerRef.current);
          scrollSaveTimerRef.current = setTimeout(() => {
            flushPendingScrollSave();
          }, 140);
        }}
        onMouseDown={handleStreamRightMouseDown}
        onContextMenu={(e) => {
          if (suppressNextContextMenuRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onDragOver={(e) => {
          // Edge auto-scrolling + dropping onto blank area promotes dragged subtask to top level of current view
          if (!draggedTaskIdRef.current) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          const container = taskStreamRef.current;
          if (!container) return;
          const rect = container.getBoundingClientRect();
          const mouseY = e.clientY;
          const edgeThreshold = 65;

          if (mouseY < rect.top + edgeThreshold) {
            const intensity = (rect.top + edgeThreshold - mouseY) / edgeThreshold;
            container.scrollTop -= Math.max(3, Math.round(intensity * 16));
          } else if (mouseY > rect.bottom - edgeThreshold) {
            const intensity = (mouseY - (rect.bottom - edgeThreshold)) / edgeThreshold;
            container.scrollTop += Math.max(3, Math.round(intensity * 16));
          }

          if (e.target === e.currentTarget) {
            const prev = dropTargetRef.current;
            if (!prev || !('scopeEnd' in prev)) {
              const next: DropTargetState = { scopeEnd: true };
              dropTargetRef.current = next;
              setDropTarget(next);
            }
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          commitUniversalDrop();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onSelectTask(null);
          }
        }}
        className="overflow-y-auto space-y-2.5 pr-1 flex-1 min-h-0 animate-list-switch scroll-smooth"
      >
        {(() => {
          const renderPinnedShortcutRow = (entry: PinnedTaskEntry) => {
            const pt = entry.task;
            const hasSubtasks = (pt.subtasks || []).length > 0;
            const isRenamingThisPinned = renamingTaskId === pt.id && renamingInPinned;
            const isCompleting = Boolean(completingTaskIds?.has(pt.id));
            const isUnchecking = Boolean(uncheckingTaskIds?.has(pt.id));
            const isExiting = Boolean(exitingTaskIds?.has(pt.id));
            const visualCompleted = isUnchecking ? false : pt.completed || isCompleting;
            const isExitingDown = isExiting && isCompleting;
            const isExitingUp = isExiting && isUnchecking;

            return (
              <div
                key={`pinned-row-${pt.id}`}
                className={`flex flex-col transition-all duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isExitingDown
                    ? 'opacity-0 translate-y-4 pointer-events-none'
                    : isExitingUp
                    ? 'opacity-0 -translate-y-3 pointer-events-none'
                    : 'opacity-100 translate-y-0'
                }`}
              >
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTask(selectedTaskId === pt.id ? null : pt.id);
                  }}
                  className={`group/pin flex items-start justify-between gap-3.5 ${
                    isCenterMode ? 'py-2.5 sm:py-3 px-5 sm:px-6' : 'py-2 px-3'
                  } rounded-[28px] transition-all duration-200 outline-none cursor-pointer hover:bg-white/[0.03]`}
                >
                  <div className="flex items-start gap-4 sm:gap-5 flex-1 min-w-0">
                    {/* Identical circular checkbox */}
                    <div
                      className={`flex items-center justify-center shrink-0 ${
                        isCenterMode ? 'h-7 sm:h-8 w-7 sm:w-8' : 'h-5 w-5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTaskComplete(pt.id);
                        }}
                        className={`relative ${
                          isCenterMode ? 'w-6 h-6 sm:w-7 sm:h-7' : 'w-4.5 h-4.5'
                        } rounded-full border flex items-center justify-center shrink-0 transition-all duration-[250ms] active:scale-[0.85] ${
                          visualCompleted
                            ? 'bg-white/30 border-transparent text-black/90 hover:bg-white/40'
                            : 'border-white/50 hover:border-white bg-transparent'
                        } ${isUnchecking ? 'animate-uncheck-pop' : ''}`}
                      >
                        {isCompleting && (
                          <span className="pointer-events-none absolute inset-0 rounded-full border border-white/40 animate-check-ring" />
                        )}
                        {visualCompleted ? (
                          <AnimatedCheckIcon
                            className={isCenterMode ? 'w-3.5 h-3.5 sm:w-4 sm:h-4' : 'w-2.5 h-2.5'}
                            animate={isCompleting}
                          />
                        ) : hasSubtasks ? (
                          <span
                            className={`${
                              isCenterMode ? 'w-3 h-3 sm:w-3.5 sm:h-3.5' : 'w-2 h-2'
                            } rounded-full border border-white/35 transition-colors`}
                          />
                        ) : null}
                      </button>
                    </div>

                    {/* Title + optional subtle parent path for nested pinned subtasks */}
                    <div className="flex flex-col flex-1 min-w-0">
                      {isRenamingThisPinned ? (
                        <AutoResizeTextarea
                          id={`rename-task-input-${pt.id}`}
                          autoFocus
                          placeCaretAtEnd
                          spellCheck={false}
                          autoCorrect="off"
                          autoCapitalize="off"
                          value={renameTaskValue}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\r?\n/g, ' ');
                            renameTaskValueRef.current = val;
                            setRenameTaskValue(val);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.stopPropagation();
                              e.preventDefault();
                              if (renameTaskValueRef.current.trim()) {
                                onRenameTask(pt.id, renameTaskValueRef.current.trim());
                              }
                              renamingTaskIdRef.current = null;
                              setRenamingTaskId(null);
                              setRenamingInPinned(false);
                            } else if (e.key === 'Escape') {
                              e.stopPropagation();
                              e.preventDefault();
                              renamingTaskIdRef.current = null;
                              setRenamingTaskId(null);
                              setRenamingInPinned(false);
                            }
                          }}
                          onBlur={() => {
                            if (renameTaskValueRef.current.trim()) {
                              onRenameTask(pt.id, renameTaskValueRef.current.trim());
                            }
                            renamingTaskIdRef.current = null;
                            setRenamingTaskId(null);
                            setRenamingInPinned(false);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className={`bg-transparent border-b border-white text-white font-normal focus:outline-none w-full [word-spacing:0.12em] tracking-[0.018em] ${
                            isCenterMode
                              ? 'text-lg sm:text-xl leading-7 sm:leading-8'
                              : 'text-sm leading-5'
                          }`}
                        />
                      ) : (
                        <span
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            renamingTaskIdRef.current = pt.id;
                            renameTaskValueRef.current = pt.title;
                            setRenamingInPinned(true);
                            setRenamingTaskId(pt.id);
                            setRenameTaskValue(pt.title);
                          }}
                          title="Right-click to rename"
                          className={`${
                            isCenterMode
                              ? 'text-lg sm:text-xl leading-7 sm:leading-8'
                              : 'text-sm leading-5'
                          } font-normal tracking-[0.018em] [word-spacing:0.12em] break-words whitespace-normal transition-all duration-300 ${
                            visualCompleted
                              ? 'line-through text-white/30'
                              : 'text-white/80 group-hover/pin:text-white'
                          }`}
                        >
                          {pt.title}
                          {pt.notes && pt.notes.trim().length > 0 && (
                            <span
                              title="Open note for this task"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTask(pt.id);
                                window.dispatchEvent(new CustomEvent('mintasker:open-notes'));
                              }}
                              className="inline-flex items-center ml-2 text-white/40 hover:text-white transition-colors cursor-pointer align-middle p-0.5 rounded hover:bg-white/10"
                            >
                              <FileText className={`${isCenterMode ? 'w-4 h-4' : 'w-3 h-3'} inline shrink-0`} />
                            </span>
                          )}
                          {pt.attachments && pt.attachments.length > 0 && (
                            <span
                              title={`${pt.attachments.length} attachment${pt.attachments.length > 1 ? 's' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTask(pt.id);
                                window.dispatchEvent(new CustomEvent('mintasker:open-notes'));
                              }}
                              className="inline-flex items-center ml-1.5 text-white/40 hover:text-white transition-colors cursor-pointer align-middle p-0.5 rounded hover:bg-white/10"
                            >
                              <Paperclip className={`${isCenterMode ? 'w-3.5 h-3.5' : 'w-3 h-3'} inline shrink-0`} />
                            </span>
                          )}
                        </span>
                      )}

                      {entry.ancestorTitles.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onLocateTask?.(pt.id);
                          }}
                          title="Go to task location"
                          className="text-left text-[11px] font-normal text-white/30 hover:text-white/65 transition-colors truncate mt-0.5"
                        >
                          {entry.ancestorTitles.join(' / ')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right actions: Hover controls + ALWAYS-VISIBLE arrow button to jump straight to task location */}
                  <div
                    className={`flex items-center justify-end gap-1 shrink-0 ${
                      isCenterMode ? 'h-7 sm:h-8' : 'h-5'
                    }`}
                  >
                    <div className="hidden group-hover/pin:flex items-center gap-1 transition-opacity">
                      {onTogglePinTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePinTask(pt.id);
                          }}
                          title="Unpin task"
                          className="p-1 text-white/80 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                        >
                          <Pin className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} strokeWidth={1.75} fill="currentColor" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDrillDown(pt.id);
                        }}
                        title="Open full view"
                        className="p-1 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                      >
                        <FullViewIcon className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                      </button>
                      {onCopyTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopyTask(pt.id);
                          }}
                          title="Copy task (Ctrl+C)"
                          className="p-1 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                        >
                          <Copy className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                        </button>
                      )}
                      {onMoveTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveTask(pt.id);
                          }}
                          title="Move task to... (Ctrl+M)"
                          className="p-1 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                        >
                          <FolderInput className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTask(pt.id);
                        }}
                        title="Delete task"
                        className="p-1 text-white/40 hover:text-white transition shrink-0"
                      >
                        <Trash2 className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                      </button>
                    </div>

                    {/* Dedicated arrow to jump directly back to this exact task in its list */}
                    {onLocateTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onLocateTask(pt.id);
                        }}
                        title="Go to exact task location"
                        className="p-1 text-white/40 hover:text-white transition-all shrink-0 rounded-full hover:bg-white/10 active:scale-90"
                      >
                        <ArrowUpRight className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          };

          // 1) DEDICATED PINNED VIEW (from Lists sidebar): grouped by source list with full separators & trace-back links
          if (isPinnedView) {
            if (pinnedListGroups.length === 0) {
              return (
                <div className="h-full min-h-[140px] flex items-center justify-center text-white/20 text-[clamp(15px,1.3vw,17px)] font-normal tracking-tight cursor-default">
                  No pinned tasks yet
                </div>
              );
            }

            return (
              <div className="flex flex-col pb-4">
                {pinnedListGroups.map((group, groupIdx) => (
                  <div
                    key={group.listId}
                    className={groupIdx > 0 ? 'border-t border-white/15 pt-4 mt-4' : ''}
                  >
                    {/* Clickable source list header with extending flat line */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectList?.(group.listId);
                      }}
                      title={`Open list "${group.listName}"`}
                      className={`group/pgrp w-full flex items-center gap-2 pb-2 ${
                        isCenterMode ? 'px-5 sm:px-6' : 'px-3'
                      } text-white/50 hover:text-white transition-colors cursor-pointer select-none`}
                    >
                      <span className="text-xs font-medium tracking-wide truncate shrink-0">
                        {group.listName}
                      </span>
                      <span className="text-[11px] font-normal tabular-nums text-white/25 shrink-0">
                        {group.items.length}
                      </span>
                      <ArrowUpRight
                        className="w-3 h-3 text-white/30 group-hover/pgrp:text-white/80 transition-colors shrink-0"
                        strokeWidth={1.75}
                      />
                      <div className="flex-1 h-[1px] bg-white/15 group-hover/pgrp:bg-white/30 transition-colors ml-1" />
                    </button>
                    <div className="space-y-1">
                      {group.items.map((entry) => renderPinnedShortcutRow(entry))}
                    </div>
                  </div>
                ))}
              </div>
            );
          }

          // 2) TOP PINNED SECTION INSIDE A NORMAL LIST OR DRILLED-DOWN TASK
          const pinnedScopeKey = isDrilledDown
            ? `drill:${currentDrilledTask?.id || ''}`
            : `list:${activeListId}`;
          const isTopPinnedHidden = Boolean(collapsedPinnedScopes?.has(pinnedScopeKey));

          const topPinnedSection =
            !isLockedCompletedView && scopedPinnedEntries.length > 0 ? (
              <div className="flex flex-col pb-3 mb-2 border-b border-white/15">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePinnedCollapsed?.(pinnedScopeKey);
                  }}
                  title={isTopPinnedHidden ? 'Show pinned' : 'Collapse pinned'}
                  className={`group/pinhdr w-full flex items-center gap-2 py-1.5 ${
                    isCenterMode ? 'px-5 sm:px-6' : 'px-3'
                  } text-white/40 hover:text-white/75 transition-colors cursor-pointer select-none`}
                >
                  <ChevronRight
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                      isTopPinnedHidden ? '' : 'rotate-90'
                    }`}
                    strokeWidth={1.75}
                  />
                  <Pin className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                  <span className="text-xs font-normal tracking-wide shrink-0">Pinned</span>
                  <span className="text-xs font-normal tabular-nums text-white/25 shrink-0">
                    {scopedPinnedEntries.length}
                  </span>
                  <div className="flex-1 h-[1px] bg-white/15 group-hover/pinhdr:bg-white/30 transition-colors ml-1" />
                </button>
                <div
                  className={`accordion-wrapper ${
                    isTopPinnedHidden ? 'accordion-closed' : 'accordion-open pt-1'
                  }`}
                >
                  <div className="accordion-inner space-y-1">
                    {scopedPinnedEntries.map((entry) => renderPinnedShortcutRow(entry))}
                  </div>
                </div>
              </div>
            ) : null;

          if (tasks.length === 0) {
            return (
              <>
                {topPinnedSection}
                {!isCreatingTask && (
                  <div
                    onClick={() => {
                      if (isReadOnlyRootView) return;
                      setIsCreatingTask(true);
                      newTaskTitleRef.current = '';
                      setNewTaskTitle('');
                      setTimeout(() => {
                        const input = document.getElementById('new-task-inline-input') as HTMLTextAreaElement | null;
                        if (input) input.focus({ preventScroll: true });
                      }, 30);
                    }}
                    className={`h-full min-h-[140px] flex items-center justify-center text-white/20 text-[clamp(15px,1.3vw,17px)] font-normal tracking-tight ${
                      isReadOnlyRootView ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    {isLockedCompletedView
                      ? 'No completed tasks yet'
                      : isDrilledDown
                      ? 'No subtasks in this view'
                      : 'No tasks in this list'}
                  </div>
                )}
              </>
            );
          }

          return (
            <>
              {topPinnedSection}
              {(() => {
          const firstDrilledCompletedIdx = isDrilledDown ? findFirstCompletedIndex(tasks) : -1;
          const activeScopeItems =
            firstDrilledCompletedIdx === -1 ? tasks : tasks.slice(0, firstDrilledCompletedIdx);
          const completedScopeItems =
            firstDrilledCompletedIdx === -1 ? [] : tasks.slice(firstDrilledCompletedIdx);
          const drilledScopeKey = currentDrilledTask?.id || '';
          const isDrilledCompletedHidden = Boolean(
            drilledScopeKey && collapsedCompletedIds?.has(drilledScopeKey)
          );
          const completedScopeRealCount = completedScopeItems.filter((c) => !isDividerTask(c)).length;

          const renderDrilledAddControl = () => (
            <>
              {isDrilledDown && !isCreatingTask && tasks.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsCreatingTask(true);
                    newTaskTitleRef.current = '';
                    setNewTaskTitle('');
                    setTimeout(() => {
                      const input = document.getElementById('new-task-inline-input') as HTMLTextAreaElement | null;
                      if (input) {
                        input.focus({ preventScroll: true });
                        scrollIntoViewIfOffscreen(input);
                      }
                    }, 30);
                  }}
                  aria-label="Add new subtask"
                  title="Add new subtask"
                  className={`group/addsub w-full flex items-center gap-2.5 py-2 ${
                    isCenterMode ? 'px-5 sm:px-6' : 'px-3'
                  } text-white/25 hover:text-white/65 active:scale-[0.99] transition-all cursor-pointer`}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  <div className="flex-1 h-[1px] bg-white/15 group-hover/addsub:bg-white/30 transition-colors" />
                </button>
              )}
              {isDrilledDown && isCreatingTask && (
                <div className="task-item-row flex flex-col py-1 animate-task-in">
                  <div
                    className={`flex items-start justify-between gap-3.5 ${
                      isCenterMode ? 'py-3 sm:py-3.5 px-5 sm:px-6' : 'py-2 px-3'
                    } rounded-[28px] border border-white/25 bg-white/[0.04] transition-all`}
                  >
                    <div className="flex items-start gap-4 sm:gap-5 flex-1 min-w-0">
                      <div
                        className={`flex items-center justify-center shrink-0 ${
                          isCenterMode ? 'h-7 sm:h-8 w-7 sm:w-8' : 'h-5 w-5'
                        }`}
                      >
                        <div
                          className={`${
                            isCenterMode ? 'w-6 h-6 sm:w-7 sm:h-7' : 'w-4.5 h-4.5'
                          } rounded-full border border-white/35`}
                        />
                      </div>
                      <AutoResizeTextarea
                        id="new-task-inline-input"
                        autoFocus
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        placeholder="New subtask..."
                        value={newTaskTitle}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\r?\n/g, ' ');
                          newTaskTitleRef.current = val;
                          setNewTaskTitle(val);
                        }}
                        onPaste={(e) => {
                          const pasted = e.clipboardData?.getData('text/plain') || '';
                          if (pasted && onPasteListText?.(pasted)) {
                            e.preventDefault();
                            newTaskTitleRef.current = '';
                            setNewTaskTitle('');
                            setIsCreatingTask(false);
                          }
                        }}
                        onKeyDown={handleNewTaskKeyDown}
                        onBlur={handleNewTaskBlur}
                        className={`bg-transparent border-none text-white font-normal focus:outline-none w-full [word-spacing:0.18em] tracking-[0.02em] ${
                          isCenterMode
                            ? 'text-lg sm:text-xl leading-7 sm:leading-8'
                            : 'text-sm leading-5'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              )}
            </>
          );

          const renderRootTaskNode = (task: Task, taskIndex: number) => {
            const isDivider = isDividerTask(task);
            const isDraggingTask = draggedTaskId === task.id;
            const isRenamingThisTask = !isDivider && renamingTaskId === task.id && !renamingInPinned;
            const isCompleting = Boolean(completingTaskIds?.has(task.id));
            const isUnchecking = Boolean(uncheckingTaskIds?.has(task.id));
            const isExiting = Boolean(exitingTaskIds?.has(task.id));
            const visualCompleted = isUnchecking ? false : task.completed || isCompleting;
            const isExitingDown = isExiting && isCompleting;
            const isExitingUp = isExiting && isUnchecking;
            const activeDropPlacement =
              dropTarget && 'taskId' in dropTarget && dropTarget.taskId === task.id
                ? dropTarget.placement
                : null;

            if (isDivider) {
              const dividerLabel = getDividerLabel(task);
              const isRenamingDivider = renamingTaskId === task.id;
              return (
                <div
                  key={task.id}
                  className={`task-item-row flex flex-col outline-none relative ${
                    isDraggingTask ? 'opacity-30' : ''
                  }`}
                >
                  {activeDropPlacement === 'before' && (
                    <div className="h-[2px] bg-white/80 rounded-full mx-4 mb-1 pointer-events-none" />
                  )}
                  <div
                    data-slice-id={task.id}
                    data-slice-depth={0}
                    draggable={!isRenamingDivider}
                    onDragStart={(e) => handleUniversalDragStart(e, task.id)}
                    onDragOver={(e) => handleUniversalRowDragOver(e, task.id, true)}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      commitUniversalDrop();
                    }}
                    onDragEnd={(e) => {
                      e.stopPropagation();
                      commitUniversalDrop();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isRenamingDivider) {
                        onSelectTask(selectedTaskId === task.id ? null : task.id);
                      }
                    }}
                    onContextMenu={(e) => {
                      if (suppressNextContextMenuRef.current) {
                        e.preventDefault();
                        return;
                      }
                      e.preventDefault();
                      e.stopPropagation();
                      startRenamingDivider(task);
                    }}
                    title="Right-click to name divider"
                    className={`group/div flex items-end gap-3 ${
                      isCenterMode ? 'py-2.5 px-5 sm:px-6' : 'py-2 px-3'
                    } rounded-2xl cursor-grab active:cursor-grabbing`}
                  >
                    <div className="flex-1 flex flex-col min-w-0">
                      {isRenamingDivider ? (
                        <input
                          id={`rename-divider-input-${task.id}`}
                          type="text"
                          autoFocus
                          spellCheck={false}
                          autoCorrect="off"
                          autoCapitalize="off"
                          value={renameTaskValue}
                          placeholder="Divider name..."
                          onChange={(e) => {
                            renameTaskValueRef.current = e.target.value;
                            setRenameTaskValue(e.target.value);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              e.stopPropagation();
                              handleSaveTaskRename(task.id, true);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              renamingTaskIdRef.current = null;
                              setRenamingTaskId(null);
                            }
                          }}
                          onBlur={() => handleSaveTaskRename(task.id, true)}
                          onClick={(e) => e.stopPropagation()}
                          className="bg-transparent text-left text-[11px] font-normal text-white/60 placeholder-white/25 tracking-wide leading-tight mb-1.5 focus:outline-none w-full max-w-[280px]"
                        />
                      ) : dividerLabel ? (
                        <span className="text-left text-[11px] font-normal text-white/35 group-hover/div:text-white/55 tracking-wide leading-tight mb-1.5 truncate transition-colors">
                          {dividerLabel}
                        </span>
                      ) : null}
                      <div className="w-full h-[1px] bg-white/30 group-hover/div:bg-white/60 transition-colors" />
                    </div>
                    <div className="opacity-0 group-hover/div:opacity-100 flex items-center gap-1 transition-opacity shrink-0 mb-[-6px]">
                      {onMoveTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveTask(task.id);
                          }}
                          title="Move divider to..."
                          className="p-1 text-white/40 hover:text-white transition rounded hover:bg-white/10"
                        >
                          <FolderInput className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                        </button>
                      )}
                      <GripVertical className="w-3.5 h-3.5 text-white/40 cursor-grab shrink-0" />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTask(task.id);
                        }}
                        title="Delete divider"
                        className="p-1 text-white/40 hover:text-white transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {activeDropPlacement === 'after' && (
                    <div className="h-[2px] bg-white/80 rounded-full mx-4 mt-1 pointer-events-none" />
                  )}
                </div>
              );
            }

            return (
              <div
                key={task.id}
                data-flip-id={task.id}
                className={`task-item-row flex flex-col outline-none py-1 relative ${
                  isDraggingTask ? 'opacity-30' : 'animate-task-in'
                }`}
              >
                {activeDropPlacement === 'before' && (
                  <div className="h-[2px] bg-white/80 rounded-full mx-4 mb-1 pointer-events-none" />
                )}

                {/* Main Task Row: Individual drag & drop target + smooth slide-down/up exit wrapper */}
                <div
                  className={`transition-all duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isExitingDown
                      ? 'opacity-0 translate-y-4 pointer-events-none'
                      : isExitingUp
                      ? 'opacity-0 -translate-y-3 pointer-events-none'
                      : 'opacity-100 translate-y-0'
                  }`}
                >
                <div
                  data-origin-task-id={task.id}
                  data-slice-id={task.id}
                  data-slice-depth={0}
                  draggable={!isRenamingThisTask}
                  onDragStart={(e) => handleUniversalDragStart(e, task.id)}
                  onDragOver={(e) => handleUniversalRowDragOver(e, task.id, false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    commitUniversalDrop();
                  }}
                  onDragEnd={(e) => {
                    e.stopPropagation();
                    commitUniversalDrop();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTaskClick(e, task.id);
                  }}
                  onMouseDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      e.stopPropagation();
                      handleMiddleClickTask(task.id);
                    }
                  }}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      e.stopPropagation();
                      handleMiddleClickTask(task.id);
                    }
                  }}
                  tabIndex={0}
                  onKeyDown={(e) => handleKeyDown(e, task.id)}
                  className={`group/main flex items-start justify-between gap-3.5 ${
                    isCenterMode ? 'py-3 sm:py-3.5 px-5 sm:px-6' : 'py-2 px-3'
                  } rounded-[28px] transition-all duration-200 outline-none cursor-grab active:cursor-grabbing ${
                    locatedTaskId === task.id ? 'animate-locate-flash' : ''
                  } ${
                    isDraggingTask
                      ? 'border border-dashed border-white/40'
                      : activeDropPlacement === 'inside'
                      ? 'border border-white/60 bg-white/[0.06]'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-start gap-4 sm:gap-5 flex-1 min-w-0">
                    {/* Circular check box for task */}
                    <div
                      className={`flex items-center justify-center shrink-0 ${
                        isCenterMode ? 'h-7 sm:h-8 w-7 sm:w-8' : 'h-5 w-5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTaskComplete(task.id);
                        }}
                        className={`relative ${
                          isCenterMode ? 'w-6 h-6 sm:w-7 sm:h-7' : 'w-4.5 h-4.5'
                        } rounded-full border flex items-center justify-center shrink-0 transition-all duration-[250ms] active:scale-[0.85] ${
                          visualCompleted
                            ? 'bg-white/30 border-transparent text-black/90 hover:bg-white/40'
                            : 'border-white/50 hover:border-white bg-transparent'
                        } ${isUnchecking ? 'animate-uncheck-pop' : ''}`}
                      >
                        {isCompleting && (
                          <span className="pointer-events-none absolute inset-0 rounded-full border border-white/45 animate-check-ring" />
                        )}
                        {visualCompleted ? (
                          <AnimatedCheckIcon
                            className={isCenterMode ? 'w-4 h-4' : 'w-3 h-3'}
                            animate={isCompleting}
                          />
                        ) : (task.subtasks || []).length > 0 ? (
                          <span
                            className={`${
                              isCenterMode ? 'w-2.5 h-2.5 sm:w-3 sm:h-3' : 'w-2 h-2'
                            } rounded-full border border-white/25 pointer-events-none`}
                          />
                        ) : null}
                      </button>
                    </div>

                    {/* Task title with right-click rename */}
                    {isRenamingThisTask ? (
                      <AutoResizeTextarea
                        id={`rename-task-input-${task.id}`}
                        autoFocus
                        placeCaretAtEnd
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        value={renameTaskValue}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\r?\n/g, ' ');
                          renameTaskValueRef.current = val;
                          setRenameTaskValue(val);
                        }}
                        onKeyDown={(e) => handleRenameTaskKeyDown(e, task, tasks, taskIndex)}
                        onBlur={() => handleSaveTaskRename(task.id)}
                        onClick={(e) => e.stopPropagation()}
                        className={`bg-transparent border-b border-white text-white font-normal focus:outline-none w-full [word-spacing:0.12em] tracking-[0.018em] ${
                          isCenterMode
                            ? 'text-lg sm:text-xl leading-7 sm:leading-8'
                            : 'text-sm leading-5'
                        }`}
                      />
                    ) : (
                      <span
                        onContextMenu={(e) => {
                          if (suppressNextContextMenuRef.current) {
                            e.preventDefault();
                            return;
                          }
                          e.preventDefault();
                          e.stopPropagation();
                          renamingTaskIdRef.current = task.id;
                          renameTaskValueRef.current = task.title;
                          setRenamingInPinned(false);
                          setRenamingTaskId(task.id);
                          setRenameTaskValue(task.title);
                        }}
                        title="Right-click to rename"
                        className={`${
                          isCenterMode
                            ? 'text-lg sm:text-xl leading-7 sm:leading-8'
                            : 'text-sm leading-5'
                        } font-normal tracking-[0.018em] [word-spacing:0.12em] break-words whitespace-normal transition-all duration-300 ${
                          visualCompleted
                            ? 'line-through text-white/30'
                            : 'text-white/75 group-hover/main:text-white'
                        }`}
                      >
                        {task.title}
                        {task.pinned && (
                          <span
                            title="Pinned task"
                            className="inline-flex items-center ml-2 text-white/35 align-middle"
                          >
                            <Pin className={`${isCenterMode ? 'w-3.5 h-3.5' : 'w-3 h-3'} inline shrink-0`} strokeWidth={1.75} />
                          </span>
                        )}
                        {task.notes && task.notes.trim().length > 0 && (
                          <span
                            title="Open note for this task"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTask(task.id);
                              window.dispatchEvent(new CustomEvent('mintasker:open-notes'));
                            }}
                            className="inline-flex items-center ml-2 text-white/40 hover:text-white transition-colors cursor-pointer align-middle p-0.5 rounded hover:bg-white/10"
                          >
                            <FileText className={`${isCenterMode ? 'w-4 h-4' : 'w-3 h-3'} inline shrink-0`} />
                          </span>
                        )}
                        {task.attachments && task.attachments.length > 0 && (
                          <span
                            title={`${task.attachments.length} attachment${task.attachments.length > 1 ? 's' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTask(task.id);
                              window.dispatchEvent(new CustomEvent('mintasker:open-notes'));
                            }}
                            className="inline-flex items-center ml-1.5 text-white/40 hover:text-white transition-colors cursor-pointer align-middle p-0.5 rounded hover:bg-white/10"
                          >
                            <Paperclip className={`${isCenterMode ? 'w-3.5 h-3.5' : 'w-3 h-3'} inline shrink-0`} />
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  {/* Right side: FullView + Copy + Move + Grip + Delete on hover */}
                  <div
                    className={`flex items-center justify-end shrink-0 ${
                      isCenterMode ? 'h-7 sm:h-8 min-w-[36px]' : 'h-5 min-w-[28px]'
                    }`}
                  >
                    {/* Hover state: Pin + FullView + Copy + Move + Grip + Delete */}
                    <div className="hidden group-hover/main:flex items-center gap-1 transition-opacity">
                      {!isLockedCompletedView && onTogglePinTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePinTask(task.id);
                          }}
                          title={task.pinned ? 'Unpin task' : 'Pin task'}
                          className={`p-1 transition shrink-0 rounded hover:bg-white/10 ${
                            task.pinned ? 'text-white' : 'text-white/40 hover:text-white'
                          }`}
                        >
                          <Pin
                            className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`}
                            strokeWidth={1.75}
                            fill={task.pinned ? 'currentColor' : 'none'}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDrillDown(task.id);
                        }}
                        title="Open subtask view"
                        className="p-1 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                      >
                        <FullViewIcon className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                      </button>
                      {onCopyTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopyTask(task.id);
                          }}
                          title="Copy task (Ctrl+C)"
                          className="p-1 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                        >
                          <Copy className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                        </button>
                      )}
                      {onMoveTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveTask(task.id);
                          }}
                          title="Move task to... (Ctrl+M)"
                          className="p-1 text-white/40 hover:text-white transition shrink-0 rounded hover:bg-white/10"
                        >
                          <FolderInput className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                        </button>
                      )}
                      <GripVertical className="w-3.5 h-3.5 text-white/40 cursor-grab transition shrink-0" />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTask(task.id);
                        }}
                        title="Delete task"
                        className="p-1 text-white/40 hover:text-white transition shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Drop indicator directly below main task */}
                {activeDropPlacement === 'after' && (
                  <div className="h-[2px] bg-white/80 rounded-full mx-4 mt-1 pointer-events-none" />
                )}

                {/* Subtask Hierarchy with L-shape tree rendering */}
                {renderSubtasks(task, 1)}
                </div>
              </div>
            );
          };

          return (
            <>
              {activeScopeItems.map((task, idx) => renderRootTaskNode(task, idx))}
              {isDrilledDown && completedScopeItems.length > 0 && renderDrilledAddControl()}
              {isDrilledDown && completedScopeItems.length > 0 && (
                <div className="flex flex-col pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (drilledScopeKey) onToggleCompletedCollapsed?.(drilledScopeKey);
                    }}
                    title={isDrilledCompletedHidden ? 'Show completed' : 'Hide completed'}
                    className={`group/comp w-full flex items-center gap-2 py-2 ${
                      isCenterMode ? 'px-5 sm:px-6' : 'px-3'
                    } text-white/30 hover:text-white/60 transition-colors cursor-pointer select-none`}
                  >
                    <ChevronRight
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                        isDrilledCompletedHidden ? '' : 'rotate-90'
                      }`}
                      strokeWidth={1.75}
                    />
                    <span className="text-xs font-normal tracking-wide shrink-0">
                      {isDrilledCompletedHidden ? 'Completed' : 'Hide completed'}
                    </span>
                    <span className="text-xs font-normal tabular-nums text-white/25 shrink-0">
                      {completedScopeRealCount}
                    </span>
                    <div className="flex-1 h-[1px] bg-white/15 group-hover/comp:bg-white/25 transition-colors ml-1" />
                  </button>
                  <div
                    className={`accordion-wrapper ${
                      isDrilledCompletedHidden ? 'accordion-closed' : 'accordion-open pt-1'
                    }`}
                  >
                    <div className="accordion-inner space-y-2.5">
                      {completedScopeItems.map((task, idx) =>
                        renderRootTaskNode(task, firstDrilledCompletedIdx + idx)
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          );
          })()}
            </>
          );
        })()}

        {/* Drop indicator when promoting a dragged subtask to the end of current level */}
        {dropTarget && 'scopeEnd' in dropTarget && (
          <div className="h-[2px] bg-white/80 rounded-full mx-4 my-1 pointer-events-none" />
        )}

        {/* Subtle Add new subtask button at bottom when viewing a drilled-down task (only when no completed split above) */}
        {isDrilledDown &&
          !isCreatingTask &&
          tasks.length > 0 &&
          findFirstCompletedIndex(tasks) === -1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsCreatingTask(true);
                newTaskTitleRef.current = '';
                setNewTaskTitle('');
                setTimeout(() => {
                  const input = document.getElementById('new-task-inline-input') as HTMLTextAreaElement | null;
                  if (input) {
                    input.focus({ preventScroll: true });
                    scrollIntoViewIfOffscreen(input);
                  }
                }, 30);
              }}
              aria-label="Add new subtask"
              title="Add new subtask"
              className={`group/addsub w-full flex items-center gap-2.5 py-2 ${
                isCenterMode ? 'px-5 sm:px-6' : 'px-3'
              } text-white/25 hover:text-white/65 active:scale-[0.99] transition-all cursor-pointer`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <div className="flex-1 h-[1px] bg-white/15 group-hover/addsub:bg-white/30 transition-colors" />
            </button>
          )}

        {/* Inline new task creation when typing or Ctrl+T (rendered here at bottom unless already placed above drilled-down completed split) */}
        {isCreatingTask && !(isDrilledDown && findFirstCompletedIndex(tasks) !== -1) && (
          <div className="task-item-row flex flex-col py-1 animate-task-in">
            <div
              className={`flex items-start justify-between gap-3.5 ${
                isCenterMode ? 'py-3 sm:py-3.5 px-5 sm:px-6' : 'py-2 px-3'
              } rounded-[28px] border border-white/25 bg-white/[0.04] transition-all`}
            >
              <div className="flex items-start gap-4 sm:gap-5 flex-1 min-w-0">
                <div
                  className={`flex items-center justify-center shrink-0 ${
                    isCenterMode ? 'h-7 sm:h-8 w-7 sm:w-8' : 'h-5 w-5'
                  }`}
                >
                  <div
                    className={`${
                      isCenterMode ? 'w-6 h-6 sm:w-7 sm:h-7' : 'w-4.5 h-4.5'
                    } rounded-full border border-white/35`}
                  />
                </div>
                <AutoResizeTextarea
                  id="new-task-inline-input"
                  autoFocus
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  placeholder="New task..."
                  value={newTaskTitle}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\r?\n/g, ' ');
                    newTaskTitleRef.current = val;
                    setNewTaskTitle(val);
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData?.getData('text/plain') || '';
                    if (pasted && onPasteListText?.(pasted)) {
                      e.preventDefault();
                      newTaskTitleRef.current = '';
                      setNewTaskTitle('');
                      setIsCreatingTask(false);
                    }
                  }}
                  onKeyDown={handleNewTaskKeyDown}
                  onBlur={handleNewTaskBlur}
                  className={`bg-transparent border-none text-white font-normal focus:outline-none w-full [word-spacing:0.18em] tracking-[0.02em] ${
                    isCenterMode
                      ? 'text-lg sm:text-xl leading-7 sm:leading-8'
                      : 'text-sm leading-5'
                  }`}
                />
              </div>
            </div>
          </div>
        )}


      </div>

      {/* Live Right-Click Slice Preview Overlay (shows exact cut stroke + snapped divider gap) */}
      {slicePreview && (
        <div className="fixed inset-0 pointer-events-none z-50">
          {/* Snapped destination divider line preview */}
          <div
            className="fixed h-[1px] bg-white/50"
            style={{
              top: `${slicePreview.snapY}px`,
              left: `${slicePreview.snapLeft}px`,
              width: `${Math.max(120, Math.abs(slicePreview.x2 - slicePreview.x1) + 80)}px`,
            }}
          />
          {/* Crisp active slice stroke following cursor */}
          <div
            className="fixed h-[2px] bg-white rounded-full"
            style={{
              top: `${slicePreview.y}px`,
              left: `${Math.min(slicePreview.x1, slicePreview.x2)}px`,
              width: `${Math.max(24, Math.abs(slicePreview.x2 - slicePreview.x1))}px`,
            }}
          />
        </div>
      )}
    </div>
  );
};
