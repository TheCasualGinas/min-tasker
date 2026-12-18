import React, { useState, useRef, useEffect } from 'react';
import { flushSync } from 'react-dom';
import {
  Check,
  Trash2,
  FileText,
  ArrowLeft,
  ListTree,
  Search,
  Plus,
  X,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  MoreHorizontal,
  Pencil,
  Undo2,
  PanelLeft,
  Folder,
  Copy,
  FolderInput,
  ClipboardPaste,
  Download,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';
import { Task, TaskList } from '../types';
import { patchViewState, saveTaskScrollTop } from '../utils/storage';
import { LShapeIcon, FullViewIcon } from './CenterTaskView';
import { ObsidianEditor, ObsidianEditorHandle } from './ObsidianEditor';
import {
  flattenTasks,
  isDescendantOrSelf,
  DropPlacement,
  isCompletedList,
  isDividerTask,
  getDividerLabel,
  shouldRenderAutoCompletedDivider,
} from '../utils/taskTree';

interface MobileShellProps {
  lists: TaskList[];
  allTasks: Task[];
  scopeTasks: Task[];
  activeList: TaskList | null;
  activeListId: string;
  selectedTaskId: string | null;
  selectedTaskForNote: Task | null;
  isTaskExplicitlySelected: boolean;
  drillDownTasks: Task[];
  expandedTaskIds?: Set<string>;
  onExpandedTaskIdsChange?: React.Dispatch<React.SetStateAction<Set<string>>>;
  drawerExpandedIds?: Set<string>;
  onDrawerExpandedIdsChange?: React.Dispatch<React.SetStateAction<Set<string>>>;
  initialScrollTop?: number;
  initialNoteSheetMode?: NoteSheetMode;
  initialListsOpen?: boolean;
  initialListsFullscreen?: boolean;
  canUndo: boolean;
  copiedTask?: Task | null;
  actionToast?: string | null;
  onUndo: () => void;
  onSelectList: (listId: string) => void;
  onSelectListAndDrillDown: (listId: string, taskId: string) => void;
  onAddList: (name: string) => void;
  onDeleteList: (listId: string) => void;
  onRenameList: (listId: string, newName: string) => void;
  onReorderLists: (fromIndex: number, toIndex: number) => void;
  onSelectTask: (taskId: string | null) => void;
  onClearSelectedTask: () => void;
  onDrillDown: (taskId: string) => void;
  onNavigateBack: () => void;
  onNavigateToCrumb: (taskId: string | null) => void;
  onToggleTaskComplete: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onAddTask: (title: string, addSubtaskImmediately?: boolean) => void;
  onAddSubtask: (parentTaskId: string, title: string, openChildImmediately?: boolean) => void;
  onRenameTask: (taskId: string, newTitle: string) => void;
  onReorderTasks: (fromIndex: number, toIndex: number) => void;
  onReorderSubtasks: (parentTaskId: string, fromIndex: number, toIndex: number) => void;
  onMoveTaskRelative?: (draggedId: string, targetId: string, placement: DropPlacement) => void;
  onPromoteTaskToScopeEnd?: (draggedId: string) => void;
  onInsertDivider?: (targetTaskId?: string | null, placement?: 'before' | 'after' | 'end') => void;
  onCopyTask?: (taskId: string) => void;
  onPasteTask?: () => void;
  onClearCopiedTask?: () => void;
  onMoveTask?: (taskId: string) => void;
  onUpdateTaskNotes: (notes: string) => void;
  onUpdateListDescription: (listId: string, description: string) => void;
  currentDataDir?: string;
  onChooseDataFolder: () => Promise<void> | void;
  onRefreshData?: () => Promise<void> | void;
}

type NoteSheetMode = 'closed' | 'half' | 'full';

type TreeDropTarget = { taskId: string; placement: DropPlacement } | { scopeEnd: true } | null;

interface TouchDragState {
  kind: 'list' | 'tree-task';
  groupKey: string;
  parentId?: string;
  taskId?: string;
  taskTitle?: string;
  fromIndex: number;
  overIndex: number;
  startY: number;
  currentY: number;
  itemHeight: number;
  siblingMidpoints: number[];
  treeDropTarget?: TreeDropTarget;
}

export const MobileShell: React.FC<MobileShellProps> = ({
  lists,
  allTasks,
  scopeTasks,
  activeList,
  activeListId,
  selectedTaskId,
  selectedTaskForNote,
  isTaskExplicitlySelected,
  drillDownTasks,
  expandedTaskIds: expandedTaskIdsProp,
  onExpandedTaskIdsChange,
  drawerExpandedIds: drawerExpandedIdsProp,
  onDrawerExpandedIdsChange,
  initialScrollTop = 0,
  initialNoteSheetMode,
  initialListsOpen,
  initialListsFullscreen,
  canUndo,
  copiedTask = null,
  actionToast = null,
  onUndo,
  onSelectList,
  onSelectListAndDrillDown,
  onAddList,
  onDeleteList,
  onRenameList,
  onReorderLists,
  onSelectTask,
  onClearSelectedTask,
  onDrillDown,
  onNavigateBack,
  onNavigateToCrumb,
  onToggleTaskComplete,
  onDeleteTask,
  onAddTask,
  onAddSubtask,
  onRenameTask,
  onReorderTasks,
  onReorderSubtasks,
  onMoveTaskRelative,
  onPromoteTaskToScopeEnd,
  onInsertDivider,
  onCopyTask,
  onPasteTask,
  onClearCopiedTask,
  onMoveTask,
  onUpdateTaskNotes,
  onUpdateListDescription,
  currentDataDir,
  onChooseDataFolder,
  onRefreshData,
}) => {
  // Drawers & Sheets (restored from last view state across restarts)
  const [isListsOpen, setIsListsOpen] = useState<boolean>(() => Boolean(initialListsOpen));
  const [isListsFullscreen, setIsListsFullscreen] = useState<boolean>(() => Boolean(initialListsFullscreen));
  const [noteSheetMode, setNoteSheetMode] = useState<NoteSheetMode>(() =>
    initialNoteSheetMode === 'half' || initialNoteSheetMode === 'full' ? initialNoteSheetMode : 'closed'
  );
  const [appVersion, setAppVersion] = useState<string>('1.0.14');
  const [updateState, setUpdateState] = useState<{
    status: string;
    version?: string;
    percent?: number;
    message?: string;
  }>({ status: 'idle' });
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const updateResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silentCheckRef = useRef(false);
  const noteEditorRef = useRef<ObsidianEditorHandle>(null);

  useEffect(() => {
    if (window.electronAPI?.getAppVersion) {
      window.electronAPI.getAppVersion().then((v) => {
        if (v) setAppVersion(v);
      });
    }

    let unsubscribeUpdate: (() => void) | undefined;
    if (window.electronAPI?.onUpdateStatus) {
      unsubscribeUpdate = window.electronAPI.onUpdateStatus((payload) => {
        // Keep silent background startup check invisible unless an update is actually available
        if (silentCheckRef.current && (payload.status === 'checking' || payload.status === 'not-available' || payload.status === 'error')) {
          if (payload.status !== 'checking') silentCheckRef.current = false;
          return;
        }
        if (payload.status === 'available') {
          silentCheckRef.current = false;
          setUpdateBannerDismissed(false);
        }
        setUpdateState(payload);
        if (updateResetTimerRef.current) clearTimeout(updateResetTimerRef.current);
        if (payload.status === 'not-available' || payload.status === 'error') {
          updateResetTimerRef.current = setTimeout(() => {
            setUpdateState({ status: 'idle' });
          }, 3000);
        }
      });
    }

    // Silent background auto-update check on Android APK startup
    let startupTimer: ReturnType<typeof setTimeout> | null = null;
    if (window.electronAPI?.isAndroid && window.electronAPI?.checkForUpdates) {
      startupTimer = setTimeout(() => {
        silentCheckRef.current = true;
        window.electronAPI?.checkForUpdates?.().catch(() => {
          silentCheckRef.current = false;
        });
      }, 3500);
    }

    return () => {
      if (unsubscribeUpdate) unsubscribeUpdate();
      if (startupTimer) clearTimeout(startupTimer);
      if (updateResetTimerRef.current) clearTimeout(updateResetTimerRef.current);
    };
  }, []);

  const handleVersionOrUpdateAction = () => {
    if (updateState.status === 'checking' || updateState.status === 'downloading') return;
    if (
      updateState.status === 'available' ||
      updateState.status === 'downloaded' ||
      updateState.status === 'permission-required'
    ) {
      window.electronAPI?.downloadAndInstallUpdate?.();
      return;
    }
    silentCheckRef.current = false;
    setUpdateState({ status: 'checking' });
    if (updateResetTimerRef.current) clearTimeout(updateResetTimerRef.current);
    updateResetTimerRef.current = setTimeout(() => {
      setUpdateState((prev) => (prev.status === 'checking' ? { status: 'idle' } : prev));
    }, 12000);
    window.electronAPI?.checkForUpdates?.();
  };

  let versionLabel = `v${appVersion}`;
  if (updateState.status === 'checking') {
    versionLabel = `v${appVersion} · Checking...`;
  } else if (updateState.status === 'available') {
    versionLabel = `v${appVersion} · Update v${updateState.version || 'ready'}`;
  } else if (updateState.status === 'downloading') {
    versionLabel = `v${appVersion} · Downloading ${updateState.percent ?? 0}%`;
  } else if (updateState.status === 'downloaded') {
    versionLabel = `v${appVersion} · Install v${updateState.version || 'ready'}`;
  } else if (updateState.status === 'permission-required') {
    versionLabel = `v${appVersion} · Allow & tap to install`;
  } else if (updateState.status === 'not-available') {
    versionLabel = `v${appVersion} · Up to date`;
  } else if (updateState.status === 'error') {
    versionLabel = `v${appVersion} · Offline`;
  }

  const hasPendingUpdate =
    updateState.status === 'available' ||
    updateState.status === 'downloading' ||
    updateState.status === 'downloaded' ||
    updateState.status === 'permission-required';

  // Expanded trees: main task view + Lists drawer nested tree (controlled by App for persistence across restarts)
  const [localExpandedTaskIds, setLocalExpandedTaskIds] = useState<Set<string>>(new Set());
  const expandedTaskIds = expandedTaskIdsProp ?? localExpandedTaskIds;
  const setExpandedTaskIds = onExpandedTaskIdsChange ?? setLocalExpandedTaskIds;

  const [localDrawerExpandedIds, setLocalDrawerExpandedIds] = useState<Set<string>>(new Set());
  const drawerExpandedIds = drawerExpandedIdsProp ?? localDrawerExpandedIds;
  const setDrawerExpandedIds = onDrawerExpandedIdsChange ?? setLocalDrawerExpandedIds;

  // Persist Mobile Note sheet & Lists drawer open/fullscreen state across restarts
  useEffect(() => {
    patchViewState({
      mobileNoteSheetMode: noteSheetMode,
      mobileListsOpen: isListsOpen,
      mobileListsFullscreen: isListsFullscreen,
    });
  }, [noteSheetMode, isListsOpen, isListsFullscreen]);

  // Task action & rename states
  const [activeActionTaskId, setActiveActionTaskId] = useState<string | null>(null);
  const [renamingTaskId, setRenamingTaskId] = useState<string | null>(null);
  const renamingTaskIdRef = useRef<string | null>(renamingTaskId);
  renamingTaskIdRef.current = renamingTaskId;
  const [renameTaskValue, setRenameTaskValue] = useState('');
  const renameTaskValueRef = useRef<string>(renameTaskValue);
  renameTaskValueRef.current = renameTaskValue;

  // Inline subtask creation directly under target parent task
  const [inlineSubtaskParentId, setInlineSubtaskParentId] = useState<string | null>(null);
  const [inlineSubtaskText, setInlineSubtaskText] = useState('');
  const inlineSubtaskTextRef = useRef(inlineSubtaskText);
  inlineSubtaskTextRef.current = inlineSubtaskText;
  const inlineSubtaskParentRef = useRef(inlineSubtaskParentId);
  inlineSubtaskParentRef.current = inlineSubtaskParentId;
  const keepSubtaskFocusUntilRef = useRef<number>(0);
  const keepDraftFocusUntilRef = useRef<number>(0);

  // Header rename state
  const [isRenamingHeader, setIsRenamingHeader] = useState(false);
  const [renameHeaderValue, setRenameHeaderValue] = useState('');

  // Lists drawer state
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddingList, setIsAddingList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [renamingListId, setRenamingListId] = useState<string | null>(null);
  const [renameListValue, setRenameListValue] = useState('');
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);

  // Bottom auto-save task bar state (dedicated to current level tasks)
  const [draftText, setDraftText] = useState('');
  const draftInputRef = useRef<HTMLInputElement>(null);
  const draftTextRef = useRef(draftText);
  draftTextRef.current = draftText;

  // Scroll containers
  const taskStreamRef = useRef<HTMLDivElement>(null);
  const listsScrollRef = useRef<HTMLDivElement>(null);

  // Long-press drag & drop state
  const [dragState, setDragState] = useState<TouchDragState | null>(null);
  const dragStateRef = useRef<TouchDragState | null>(null);
  dragStateRef.current = dragState;
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPressRef = useRef<{ startX: number; startY: number } | null>(null);
  const justDraggedRef = useRef(false);

  // Latest reorder/move callbacks & scopeTasks in refs for global pointer listeners
  const reorderCallbacksRef = useRef({
    onReorderLists,
    onReorderTasks,
    onReorderSubtasks,
    onMoveTaskRelative,
    onPromoteTaskToScopeEnd,
    scopeTasks,
  });
  reorderCallbacksRef.current = {
    onReorderLists,
    onReorderTasks,
    onReorderSubtasks,
    onMoveTaskRelative,
    onPromoteTaskToScopeEnd,
    scopeTasks,
  };

  // Touch gesture refs for Left->Right swipe (Lists drawer), Up on blank (List Note), Pull-to-refresh, Row swipe & Note sheet drag
  const swipeStartRef = useRef<{ x: number; y: number; time: number; startedOnBlank: boolean; atTop: boolean; atBottom: boolean } | null>(null);
  const drawerSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const sheetDragStartRef = useRef<{ y: number } | null>(null);
  const [sheetDragOffset, setSheetDragOffset] = useState(0);
  const sheetDragOffsetRef = useRef(0);
  sheetDragOffsetRef.current = sheetDragOffset;
  const noteBodyScrollRef = useRef<HTMLDivElement>(null);
  const noteBodySwipeRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  // Task/subtask swipe gestures:
  // - Right -> Left opens action toolbar
  // - Left -> Right (away from left edge > 56px) slices a Divider right below that task/subtask!
  const rowSwipeRef = useRef<{ taskId: string; x: number; y: number; locked: 'h' | 'slice' | 'v' | null; sliceHaptic?: boolean } | null>(null);
  const [swipingRow, setSwipingRow] = useState<{ taskId: string; offsetX: number } | null>(null);
  const [slicingRow, setSlicingRow] = useState<{ taskId: string; progress: number } | null>(null);
  const justSwipedRowRef = useRef(false);

  // Pull-to-refresh state
  const [pullDistance, setPullDistance] = useState(0);
  const pullDistanceRef = useRef(0);
  pullDistanceRef.current = pullDistance;
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isRefreshingRef = useRef(false);
  isRefreshingRef.current = isRefreshing;
  const pullTriggeredHapticRef = useRef(false);

  const isDrilledDown = drillDownTasks.length > 0;
  const currentDrilledTask = isDrilledDown ? drillDownTasks[drillDownTasks.length - 1] : null;
  const activeListName = activeList?.name || 'Tasks';
  const isLockedCompletedView = Boolean(isCompletedList(activeListId) && !isDrilledDown);

  const scrollElementIntoView = (el: HTMLElement | null) => {
    if (!el || !taskStreamRef.current) return;
    const container = taskStreamRef.current;
    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    if (eRect.bottom > cRect.bottom - 16) {
      container.scrollTo({
        top: container.scrollTop + (eRect.bottom - cRect.bottom) + 48,
        behavior: 'smooth',
      });
    } else if (eRect.top < cRect.top + 16) {
      container.scrollTo({
        top: Math.max(0, container.scrollTop - (cRect.top - eRect.top) - 24),
        behavior: 'smooth',
      });
    }
  };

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
    const settleTimer = setTimeout(applyInstantScroll, 100);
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

  // Auto-scroll task list down when new tasks are added (skip when switching lists or drilling in/out)
  const prevScopeCountRef = useRef(scopeTasks.length);
  useEffect(() => {
    if (prevStreamScopeKeyRef.current !== streamScopeKey) {
      prevStreamScopeKeyRef.current = streamScopeKey;
      prevScopeCountRef.current = scopeTasks.length;
      userScrolledRef.current = true;
      pendingScrollTopRef.current = null;
      if (scrollSaveTimerRef.current) {
        clearTimeout(scrollSaveTimerRef.current);
        scrollSaveTimerRef.current = null;
      }
      if (taskStreamRef.current) {
        taskStreamRef.current.scrollTop = 0;
      }
      saveTaskScrollTop(0);
      return;
    }
    if (scopeTasks.length > prevScopeCountRef.current && taskStreamRef.current) {
      const container = taskStreamRef.current;
      setTimeout(() => {
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      }, 60);
    }
    prevScopeCountRef.current = scopeTasks.length;
  }, [scopeTasks.length, streamScopeKey]);

  // Open inline subtask input directly under target task (triggered by ↳ / Shift+Enter)
  const openInlineSubtaskInput = (parentTaskId: string) => {
    inlineSubtaskParentRef.current = parentTaskId;
    inlineSubtaskTextRef.current = '';
    flushSync(() => {
      setExpandedTaskIds((prev) => new Set(prev).add(parentTaskId));
      setInlineSubtaskParentId(parentTaskId);
      setInlineSubtaskText('');
    });
    const input = document.getElementById(`mobile-inline-subtask-${parentTaskId}`) as HTMLInputElement | null;
    if (input) {
      input.focus({ preventScroll: true });
      scrollElementIntoView(input);
    }
    setTimeout(() => {
      const el = document.getElementById(`mobile-inline-subtask-${parentTaskId}`) as HTMLInputElement | null;
      if (el) {
        if (document.activeElement !== el) el.focus({ preventScroll: true });
        scrollElementIntoView(el);
      }
    }, 80);
  };

  // Listen for `mintasker:add-subtask-to-selected` when chaining subtask creation
  useEffect(() => {
    const handleChainSubtask = (e: CustomEvent<{ taskId: string }>) => {
      const targetId = e.detail?.taskId;
      if (!targetId) return;
      openInlineSubtaskInput(targetId);
    };
    window.addEventListener('mintasker:add-subtask-to-selected' as any, handleChainSubtask);
    return () => window.removeEventListener('mintasker:add-subtask-to-selected' as any, handleChainSubtask);
  }, []);

  // Handle Android hardware / swipe-back gesture cleanly
  const backStateRef = useRef({
    noteSheetMode,
    isListsOpen,
    isDrilledDown,
    activeActionTaskId,
    onNavigateBack,
  });
  backStateRef.current = {
    noteSheetMode,
    isListsOpen,
    isDrilledDown,
    activeActionTaskId,
    onNavigateBack,
  };

  useEffect(() => {
    const handleAndroidBack = () => {
      const st = backStateRef.current;
      if (st.noteSheetMode !== 'closed') {
        setNoteSheetMode('closed');
        return;
      }
      if (st.isListsOpen) {
        setIsListsOpen(false);
        setIsListsFullscreen(false);
        return;
      }
      if (st.activeActionTaskId) {
        setActiveActionTaskId(null);
        return;
      }
      if (st.isDrilledDown) {
        st.onNavigateBack();
        return;
      }
      window.electronAPI?.minimizeApp?.();
    };
    window.addEventListener('mintasker:android-back', handleAndroidBack);
    return () => window.removeEventListener('mintasker:android-back', handleAndroidBack);
  }, []);

  // Global press-and-hold drag & drop listeners (touch + pointer)
  useEffect(() => {
    const cancelLongPress = () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      pendingPressRef.current = null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const activeDrag = dragStateRef.current;
      if (!activeDrag) {
        // Cancel pending long press if finger/cursor moves > 8px (allow normal scroll/swipe)
        if (pendingPressRef.current) {
          const dx = Math.abs(e.clientX - pendingPressRef.current.startX);
          const dy = Math.abs(e.clientY - pendingPressRef.current.startY);
          if (dx > 8 || dy > 8) {
            cancelLongPress();
          }
        }
        return;
      }

      const currentY = e.clientY;

      // Auto-scroll active container near top/bottom edges
      const scrollContainer =
        activeDrag.kind === 'list' ? listsScrollRef.current : taskStreamRef.current;
      if (scrollContainer) {
        const rect = scrollContainer.getBoundingClientRect();
        const edge = 60;
        if (currentY < rect.top + edge) {
          scrollContainer.scrollTop -= 8;
        } else if (currentY > rect.bottom - edge) {
          scrollContainer.scrollTop += 8;
        }
      }

      if (activeDrag.kind === 'tree-task' && activeDrag.taskId) {
        const draggedId = activeDrag.taskId;
        const currentScope = reorderCallbacksRef.current.scopeTasks;
        const rowEls = Array.from(
          document.querySelectorAll('[data-task-drop-id]')
        ) as HTMLElement[];

        let nextTarget: TreeDropTarget = null;
        let firstValidId: string | null = null;
        let firstValidTop = Infinity;
        let lastValidBottom = -Infinity;

        for (const el of rowEls) {
          if (el.closest('.accordion-closed')) continue;
          const targetId = el.getAttribute('data-task-drop-id');
          if (!targetId || targetId === draggedId) continue;
          if (isDescendantOrSelf(currentScope, draggedId, targetId)) continue;
          const r = el.getBoundingClientRect();
          if (r.height <= 2) continue;

          if (r.top < firstValidTop) {
            firstValidTop = r.top;
            firstValidId = targetId;
          }
          if (r.bottom > lastValidBottom) {
            lastValidBottom = r.bottom;
          }

          if (currentY >= r.top - 6 && currentY <= r.bottom + 6) {
            const targetIsDivider = el.getAttribute('data-task-drop-divider') === 'true';
            const ratio = Math.max(0, Math.min(1, (currentY - r.top) / r.height));
            let placement: DropPlacement;
            if (targetIsDivider) {
              placement = ratio < 0.5 ? 'before' : 'after';
            } else if (ratio < 0.28) {
              placement = 'before';
            } else if (ratio > 0.72) {
              placement = 'after';
            } else {
              placement = 'inside';
            }
            nextTarget = { taskId: targetId, placement };
            break;
          }
        }

        if (!nextTarget && firstValidId) {
          if (currentY < firstValidTop) {
            nextTarget = { taskId: firstValidId, placement: 'before' };
          } else if (currentY > lastValidBottom) {
            nextTarget = { scopeEnd: true };
          }
        }

        setDragState((prev) =>
          prev ? { ...prev, currentY, treeDropTarget: nextTarget } : null
        );
        return;
      }

      // Compute overIndex by comparing pointer Y against live sibling midpoints (for Lists drawer)
      let nextOver = activeDrag.fromIndex;
      const mids = activeDrag.siblingMidpoints;
      if (mids.length > 0) {
        let closestIdx = 0;
        let closestDist = Infinity;
        for (let i = 0; i < mids.length; i++) {
          const dist = Math.abs(currentY - mids[i]);
          if (dist < closestDist) {
            closestDist = dist;
            closestIdx = i;
          }
        }
        nextOver = closestIdx;
      }

      setDragState((prev) =>
        prev ? { ...prev, currentY, overIndex: nextOver } : null
      );
    };

    const finishDrag = () => {
      cancelLongPress();
      const activeDrag = dragStateRef.current;
      if (!activeDrag) return;

      const { kind, fromIndex, overIndex, taskId, treeDropTarget } = activeDrag;
      setDragState(null);
      dragStateRef.current = null;

      if (kind === 'list') {
        if (fromIndex !== overIndex) {
          reorderCallbacksRef.current.onReorderLists(fromIndex, overIndex);
        }
      } else if (kind === 'tree-task' && taskId && treeDropTarget) {
        if ('scopeEnd' in treeDropTarget) {
          reorderCallbacksRef.current.onPromoteTaskToScopeEnd?.(taskId);
        } else {
          if (treeDropTarget.placement === 'inside') {
            setExpandedTaskIds((prev) => new Set(prev).add(treeDropTarget.taskId));
          }
          reorderCallbacksRef.current.onMoveTaskRelative?.(
            taskId,
            treeDropTarget.taskId,
            treeDropTarget.placement
          );
        }
      }

      justDraggedRef.current = true;
      setTimeout(() => {
        justDraggedRef.current = false;
      }, 260);
    };

    const handleTouchMoveLock = (e: TouchEvent) => {
      if (dragStateRef.current) {
        e.preventDefault();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    window.addEventListener('touchmove', handleTouchMoveLock, { passive: false });

    return () => {
      cancelLongPress();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('touchmove', handleTouchMoveLock);
    };
  }, []);

  const startLongPress = (
    e: React.PointerEvent,
    kind: 'list' | 'tree-task',
    groupKey: string,
    fromIndex: number,
    meta?: { parentId?: string; taskId?: string; taskTitle?: string }
  ) => {
    // Ignore buttons/inputs inside the row so clicking checkboxes or actions works instantly
    const target = e.target as HTMLElement;
    if (target.closest('button, input, textarea')) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);

    const startX = e.clientX;
    const startY = e.clientY;
    const rowEl = e.currentTarget as HTMLElement;
    pendingPressRef.current = { startX, startY };

    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      pendingPressRef.current = null;

      const siblingEls =
        kind === 'list'
          ? (Array.from(document.querySelectorAll(`[data-drag-group="${groupKey}"]`)) as HTMLElement[])
          : [];

      const siblingMidpoints = siblingEls.map((el) => {
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2;
      });

      const rect = rowEl.getBoundingClientRect();
      const itemHeight = Math.max(40, Math.round(rect.height + 6));

      if (navigator.vibrate) {
        try {
          navigator.vibrate(18);
        } catch {}
      }

      setActiveActionTaskId(null);
      setDragState({
        kind,
        groupKey,
        parentId: meta?.parentId,
        taskId: meta?.taskId,
        taskTitle: meta?.taskTitle,
        fromIndex,
        overIndex: fromIndex,
        startY,
        currentY: startY,
        itemHeight,
        siblingMidpoints,
        treeDropTarget: null,
      });
    }, 300);
  };

  // Compute push offset for non-dragged siblings
  const getDragShiftY = (groupKey: string, index: number): number => {
    if (!dragState || dragState.groupKey !== groupKey || dragState.fromIndex === index) {
      return 0;
    }
    const { fromIndex, overIndex, itemHeight } = dragState;
    if (fromIndex < overIndex) {
      if (index > fromIndex && index <= overIndex) return -itemHeight;
    } else if (fromIndex > overIndex) {
      if (index >= overIndex && index < fromIndex) return itemHeight;
    }
    return 0;
  };

  // Auto-save bottom bar draft (main tasks / drilled subtasks)
  const commitDraftIfAny = (openChildSubtask = false, keepFocus = false) => {
    const inputEl = draftInputRef.current;
    const rawValue = inputEl ? inputEl.value : draftTextRef.current;
    const trimmed = rawValue.trim();
    if (!trimmed) return false;

    draftTextRef.current = '';
    setDraftText('');
    if (inputEl) inputEl.value = '';

    if (keepFocus && !openChildSubtask) {
      keepDraftFocusUntilRef.current = Date.now() + 350;
    }

    onAddTask(trimmed, openChildSubtask);

    if (keepFocus && !openChildSubtask) {
      requestAnimationFrame(() => {
        const el = draftInputRef.current;
        if (el) {
          el.value = '';
          el.focus({ preventScroll: true });
        }
      });
    }
    return true;
  };

  // Auto-save inline subtask directly at target position
  const commitInlineSubtaskIfAny = (mode: 'close' | 'next-sibling' | 'child') => {
    const parentId = inlineSubtaskParentRef.current;
    if (!parentId) return;

    const inputEl = document.getElementById(`mobile-inline-subtask-${parentId}`) as HTMLInputElement | null;
    const rawValue = inputEl ? inputEl.value : inlineSubtaskTextRef.current;
    const trimmed = rawValue.trim();

    inlineSubtaskTextRef.current = '';
    setInlineSubtaskText('');
    if (inputEl) inputEl.value = '';

    if (trimmed) {
      if (mode === 'next-sibling') {
        // Protect against Android IME firing a transient blur right after Enter
        keepSubtaskFocusUntilRef.current = Date.now() + 350;
      }

      setExpandedTaskIds((prev) => new Set(prev).add(parentId));
      onAddSubtask(parentId, trimmed, mode === 'child');

      if (mode === 'next-sibling') {
        // Keep focus synchronously on the same input (which now sits right below the new subtask, ready for subtask 2)
        if (inputEl) {
          inputEl.focus({ preventScroll: true });
        }
        requestAnimationFrame(() => {
          const el = document.getElementById(`mobile-inline-subtask-${parentId}`) as HTMLInputElement | null;
          if (el) {
            el.value = '';
            el.focus({ preventScroll: true });
            scrollElementIntoView(el);
          }
        });
        setTimeout(() => {
          const el = document.getElementById(`mobile-inline-subtask-${parentId}`) as HTMLInputElement | null;
          if (el) {
            if (document.activeElement !== el) el.focus({ preventScroll: true });
            scrollElementIntoView(el);
          }
        }, 60);
        return;
      }
    }

    if (mode !== 'child' || !trimmed) {
      inlineSubtaskParentRef.current = null;
      setInlineSubtaskParentId(null);
    }
  };

  const handleDraftKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.keyCode === 13) {
      e.preventDefault();
      commitDraftIfAny(e.shiftKey, !e.shiftKey);
    } else if (e.key === 'Escape') {
      draftInputRef.current?.blur();
    } else if (e.key === 'Backspace' && draftTextRef.current === '' && !e.repeat) {
      if (scopeTasks.length > 0) {
        e.preventDefault();
        startRenamingTaskAtEnd(scopeTasks[scopeTasks.length - 1]);
      }
    }
  };

  const closeNoteSheet = () => {
    setNoteSheetMode('closed');
    setSheetDragOffset(0);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  // Pull-to-refresh: reload Syncthing folder files + check for app updates
  const runPullToRefresh = async () => {
    if (isRefreshingRef.current) return;
    setIsRefreshing(true);
    setPullDistance(52);
    silentCheckRef.current = true;

    const minDelay = new Promise<void>((res) => setTimeout(res, 600));
    const reloadPromise = Promise.resolve(onRefreshData?.()).catch(() => {});
    const updatePromise = window.electronAPI?.checkForUpdates
      ? Promise.race([
          window.electronAPI.checkForUpdates().catch(() => null),
          new Promise<null>((res) => setTimeout(() => res(null), 4500)),
        ])
      : Promise.resolve(null);

    try {
      await Promise.all([minDelay, reloadPromise, updatePromise]);
    } finally {
      setIsRefreshing(false);
      setPullDistance(0);
    }
  };

  // Row swipe:
  // - Right -> Left opens task/subtask action toolbar
  // - Left -> Right (if toolbar open) closes toolbar
  // - Left -> Right (starting away from left edge > 56px, when toolbar closed) slices a Divider right below that task/subtask!
  const handleRowTouchStart = (e: React.TouchEvent, taskId: string) => {
    if (e.touches.length !== 1 || dragStateRef.current) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea')) return;
    const t = e.touches[0];
    rowSwipeRef.current = { taskId, x: t.clientX, y: t.clientY, locked: null, sliceHaptic: false };
  };

  const handleRowTouchMove = (e: React.TouchEvent, taskId: string) => {
    const start = rowSwipeRef.current;
    if (!start || start.taskId !== taskId || e.touches.length !== 1) return;
    if (dragStateRef.current) {
      rowSwipeRef.current = null;
      setSwipingRow(null);
      setSlicingRow(null);
      return;
    }
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
      if (dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        start.locked = 'h';
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        pendingPressRef.current = null;
      } else if (
        dx > 0 &&
        Math.abs(dx) > Math.abs(dy) * 1.3 &&
        start.x > 56 &&
        activeActionTaskId !== taskId &&
        !isLockedCompletedView &&
        Boolean(onInsertDivider)
      ) {
        start.locked = 'slice';
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        pendingPressRef.current = null;
      } else {
        start.locked = 'v';
      }
    }

    if (start.locked === 'h') {
      const offsetX = Math.max(-44, Math.min(0, dx * 0.55));
      setSwipingRow({ taskId, offsetX });
    } else if (start.locked === 'slice') {
      const progress = Math.max(0, Math.min(1, (dx - 12) / 56));
      setSlicingRow({ taskId, progress });
      if (dx >= 54 && !start.sliceHaptic) {
        start.sliceHaptic = true;
        if (navigator.vibrate) {
          try {
            navigator.vibrate(12);
          } catch {}
        }
      }
    }
  };

  const handleRowTouchEnd = (e: React.TouchEvent, taskId: string) => {
    const start = rowSwipeRef.current;
    if (!start || start.taskId !== taskId || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const wasSlice = start.locked === 'slice';
    rowSwipeRef.current = null;
    setSwipingRow(null);
    setSlicingRow(null);

    if (dragStateRef.current) return;

    if (wasSlice && dx >= 54 && Math.abs(dx) > Math.abs(dy) * 1.25 && !isLockedCompletedView) {
      e.stopPropagation();
      swipeStartRef.current = null;
      onInsertDivider?.(taskId, 'after');
      justSwipedRowRef.current = true;
      setTimeout(() => {
        justSwipedRowRef.current = false;
      }, 260);
      return;
    }

    if (dx < -34 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      e.stopPropagation();
      setActiveActionTaskId(taskId);
      if (navigator.vibrate) {
        try {
          navigator.vibrate(10);
        } catch {}
      }
      justSwipedRowRef.current = true;
      setTimeout(() => {
        justSwipedRowRef.current = false;
      }, 260);
    } else if (dx > 34 && Math.abs(dx) > Math.abs(dy) * 1.2 && activeActionTaskId === taskId) {
      e.stopPropagation();
      swipeStartRef.current = null;
      setActiveActionTaskId(null);
      justSwipedRowRef.current = true;
      setTimeout(() => {
        justSwipedRowRef.current = false;
      }, 260);
    }
  };

  // Main screen gestures:
  // - Left -> Right opens Lists drawer
  // - Swipe Up on blank area (or bottom) opens List's Note sheet
  // - Pull Down from top triggers Pull-to-Refresh (reloads files & checks for updates)
  const handleMainTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || dragStateRef.current || isListsOpen || noteSheetMode !== 'closed') return;
    const t = e.touches[0];
    const target = e.target as HTMLElement;
    const container = taskStreamRef.current;
    const atTop = !container || container.scrollTop <= 1;
    const atBottom =
      !container || container.scrollTop + container.clientHeight >= container.scrollHeight - 4;
    const startedOnBlank =
      !!target.closest('main') &&
      !target.closest('[data-task-row="true"], button, input, textarea');

    swipeStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      time: Date.now(),
      startedOnBlank,
      atTop,
      atBottom,
    };
    pullTriggeredHapticRef.current = false;
  };

  const handleMainTouchMove = (e: React.TouchEvent) => {
    const start = swipeStartRef.current;
    if (!start || e.touches.length !== 1 || dragStateRef.current || isListsOpen || noteSheetMode !== 'closed') {
      if (pullDistanceRef.current > 0 && !isRefreshingRef.current) setPullDistance(0);
      return;
    }
    if (isRefreshingRef.current) return;

    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const scrollTop = taskStreamRef.current?.scrollTop ?? 0;

    if (start.atTop && scrollTop <= 1 && dy > 10 && Math.abs(dy) > Math.abs(dx) * 1.25) {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      pendingPressRef.current = null;

      const damped = Math.min(82, (dy - 10) * 0.48);
      setPullDistance(damped);
      if (damped >= 50 && !pullTriggeredHapticRef.current) {
        pullTriggeredHapticRef.current = true;
        if (navigator.vibrate) {
          try {
            navigator.vibrate(12);
          } catch {}
        }
      }
    } else if (pullDistanceRef.current > 0) {
      setPullDistance(0);
    }
  };

  const handleMainTouchEnd = (e: React.TouchEvent) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    pullTriggeredHapticRef.current = false;

    if (pullDistanceRef.current > 0) {
      const releasedPull = pullDistanceRef.current;
      if (releasedPull >= 50 && !isRefreshingRef.current) {
        runPullToRefresh();
      } else if (!isRefreshingRef.current) {
        setPullDistance(0);
      }
      return;
    }

    if (!start || e.changedTouches.length !== 1 || dragStateRef.current || isListsOpen || noteSheetMode !== 'closed') {
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;

    // Left -> Right from left edge (<= 56px) or blank space opens Lists drawer
    if (
      dx > 55 &&
      Math.abs(dx) > Math.abs(dy) * 1.4 &&
      dt < 650 &&
      (start.startedOnBlank || start.x <= 56)
    ) {
      commitDraftIfAny(false);
      commitInlineSubtaskIfAny('close');
      setIsListsOpen(true);
      return;
    }

    // Swipe Up anywhere on blank area (or at bottom of list) opens the List's Note
    if (dy < -45 && Math.abs(dy) > Math.abs(dx) * 1.25 && dt < 750 && (start.startedOnBlank || start.atBottom)) {
      openNoteHalf(null);
    }
  };

  // Drawer swipe Right -> Left closes Lists drawer (when not dragging or fullscreen)
  const handleDrawerTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || dragStateRef.current) return;
    drawerSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent) => {
    if (!drawerSwipeRef.current || e.changedTouches.length !== 1 || dragStateRef.current) {
      drawerSwipeRef.current = null;
      return;
    }
    const dx = e.changedTouches[0].clientX - drawerSwipeRef.current.x;
    const dy = e.changedTouches[0].clientY - drawerSwipeRef.current.y;
    drawerSwipeRef.current = null;

    if (!isListsFullscreen && dx < -45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      setIsListsOpen(false);
    }
  };

  // Note sheet drag handle: drag up -> full, drag down -> ALWAYS close (even from fullscreen!)
  const handleSheetDragStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    sheetDragStartRef.current = { y: e.touches[0].clientY };
    setSheetDragOffset(0);
  };

  const handleSheetDragMove = (e: React.TouchEvent) => {
    if (!sheetDragStartRef.current || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - sheetDragStartRef.current.y;
    setSheetDragOffset(dy);
  };

  const handleSheetDragEnd = () => {
    if (!sheetDragStartRef.current) return;
    const dy = sheetDragOffsetRef.current;
    sheetDragStartRef.current = null;
    setSheetDragOffset(0);

    if (dy < -55) {
      setNoteSheetMode('full');
    } else if (dy > 50) {
      closeNoteSheet();
    }
  };

  // Note sheet body pull-down (when scrolled to top) also closes Note sheet smoothly, including in fullscreen
  const handleNoteBodyTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const scrollTop = noteBodyScrollRef.current?.scrollTop ?? 0;
    if (scrollTop <= 1) {
      noteBodySwipeRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        active: false,
      };
    } else {
      noteBodySwipeRef.current = null;
    }
  };

  const handleNoteBodyTouchMove = (e: React.TouchEvent) => {
    const start = noteBodySwipeRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const scrollTop = noteBodyScrollRef.current?.scrollTop ?? 0;

    if (!start.active) {
      if (scrollTop <= 1 && dy > 12 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        start.active = true;
      } else if (Math.abs(dy) > 12 || Math.abs(dx) > 12) {
        noteBodySwipeRef.current = null;
        return;
      }
    }

    if (start.active) {
      setSheetDragOffset(Math.max(0, dy));
    }
  };

  const handleNoteBodyTouchEnd = () => {
    const start = noteBodySwipeRef.current;
    noteBodySwipeRef.current = null;
    if (!start || !start.active) return;

    const dy = sheetDragOffsetRef.current;
    setSheetDragOffset(0);
    if (dy > 55) {
      closeNoteSheet();
    }
  };

  const openNoteHalf = (taskId?: string | null) => {
    commitDraftIfAny(false);
    commitInlineSubtaskIfAny('close');
    if (taskId !== undefined) {
      onSelectTask(taskId);
    }
    setNoteSheetMode('half');
  };

  const startRenamingTaskAtEnd = (targetTask: Task) => {
    if (isDividerTask(targetTask)) {
      onDeleteTask(targetTask.id);
      return;
    }
    renamingTaskIdRef.current = targetTask.id;
    renameTaskValueRef.current = targetTask.title;
    setRenamingTaskId(targetTask.id);
    setRenameTaskValue(targetTask.title);
    setActiveActionTaskId(null);
    setTimeout(() => {
      const input = document.getElementById(`mobile-rename-task-${targetTask.id}`) as HTMLInputElement | null;
      if (input) {
        input.focus({ preventScroll: true });
        input.selectionStart = input.selectionEnd = input.value.length;
        scrollElementIntoView(input);
      }
    }, 30);
  };

  const handleSaveTaskRename = (taskId: string, allowEmpty = false) => {
    if (renamingTaskIdRef.current !== taskId) return;
    const trimmed = renameTaskValueRef.current.trim();
    if (trimmed || allowEmpty) onRenameTask(taskId, trimmed);
    renamingTaskIdRef.current = null;
    setRenamingTaskId(null);
  };

  const startRenamingDivider = (divider: Task) => {
    const label = getDividerLabel(divider);
    renamingTaskIdRef.current = divider.id;
    renameTaskValueRef.current = label;
    setRenamingTaskId(divider.id);
    setRenameTaskValue(label);
    setActiveActionTaskId(null);
    setTimeout(() => {
      const input = document.getElementById(`mobile-rename-divider-${divider.id}`) as HTMLInputElement | null;
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
        scrollElementIntoView(input);
      }
    }, 30);
  };

  const handleRenameTaskKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    task: Task,
    siblings: Task[],
    index: number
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
    } else if (e.key === 'Backspace' && renameTaskValueRef.current === '' && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      const prevSibling = index > 0 ? siblings[index - 1] : null;
      if (prevSibling) {
        renamingTaskIdRef.current = prevSibling.id;
        onDeleteTask(task.id);
        startRenamingTaskAtEnd(prevSibling);
      } else {
        renamingTaskIdRef.current = null;
        setRenamingTaskId(null);
        onDeleteTask(task.id);
      }
    }
  };

  const handleSaveHeaderRename = () => {
    const trimmed = renameHeaderValue.trim();
    if (trimmed) {
      if (isDrilledDown && currentDrilledTask) {
        onRenameTask(currentDrilledTask.id, trimmed);
      } else if (activeListId) {
        onRenameList(activeListId, trimmed);
      }
    }
    setIsRenamingHeader(false);
  };

  const handleCommitNewList = () => {
    const trimmed = newListName.trim();
    if (trimmed) {
      onAddList(trimmed);
      if (!isListsFullscreen) setIsListsOpen(false);
    }
    setNewListName('');
    setIsAddingList(false);
  };

  const toggleExpand = (taskId: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const toggleDrawerExpand = (nodeId: string) => {
    setDrawerExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  // Recursive nested task/subtask tree inside the Lists drawer
  const renderDrawerTaskNodes = (listId: string, nodes: Task[], depth: number): React.ReactNode => {
    const visibleNodes = nodes.filter((n) => !isDividerTask(n));
    if (visibleNodes.length === 0) return null;

    return (
      <div className="space-y-0.5 mt-0.5">
        {visibleNodes.map((node) => {
          const children = (node.subtasks || []).filter((c) => !isDividerTask(c));
          const hasChildren = children.length > 0;
          const isNodeExpanded = drawerExpandedIds.has(node.id);
          const isCurrentlyDrilled = currentDrilledTask?.id === node.id;

          return (
            <div key={node.id} className="flex flex-col">
              <div
                onClick={() => {
                  onSelectListAndDrillDown(listId, node.id);
                  setIsListsOpen(false);
                  setIsListsFullscreen(false);
                }}
                style={{ paddingLeft: `${Math.min(depth, 5) * 16 + 10}px` }}
                className={`flex items-center justify-between pr-2 py-1.5 rounded-xl transition-colors cursor-pointer ${
                  isCurrentlyDrilled
                    ? 'bg-white/[0.08] text-white'
                    : 'text-white/55 active:text-white active:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <LShapeIcon className="w-3 h-3 text-white/30 shrink-0" />
                  {hasChildren ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleDrawerExpand(node.id);
                      }}
                      className="p-0.5 text-white/40 active:text-white shrink-0"
                    >
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          isNodeExpanded ? 'rotate-90 text-white/75' : ''
                        }`}
                      />
                    </button>
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-white/25 shrink-0 ml-1 mr-0.5" />
                  )}
                  <span
                    className={`text-sm font-normal truncate ${
                      node.completed ? 'line-through opacity-40' : ''
                    }`}
                  >
                    {node.title}
                  </span>
                </div>
                {hasChildren && (
                  <span className="text-[11px] font-sans font-light text-white/30 shrink-0 ml-2">
                    {children.length}
                  </span>
                )}
              </div>

              {hasChildren && (
                <div
                  className={`accordion-wrapper ${
                    isNodeExpanded ? 'accordion-open' : 'accordion-closed'
                  }`}
                >
                  <div className="accordion-inner">
                    {renderDrawerTaskNodes(listId, children, depth + 1)}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // Recursive subtask tree inside Main Task View (with inline subtask input & long-press drag!)
  const renderSubtasks = (parentTask: Task, depth = 1): React.ReactNode => {
    const subtasks = parentTask.subtasks || [];
    const hasInlineInput = inlineSubtaskParentId === parentTask.id;
    const isExpanded = expandedTaskIds.has(parentTask.id) || hasInlineInput;

    if (subtasks.length === 0 && !hasInlineInput) return null;

    const subGroupKey = `subtasks-${parentTask.id}`;

    return (
      <div
        className={`accordion-wrapper ${
          isExpanded ? 'accordion-open pt-1.5 pb-1' : 'accordion-closed'
        }`}
      >
        <div className="accordion-inner space-y-1">
          {subtasks.map((st, subIndex) => {
            const isDivider = isDividerTask(st);
            const isRenaming = !isDivider && renamingTaskId === st.id;
            const hasChildren = !isDivider && (st.subtasks || []).length > 0;
            const hasChildInput = !isDivider && inlineSubtaskParentId === st.id;
            const isActionsOpen = activeActionTaskId === st.id;
            const isBeingDragged =
              dragState?.kind === 'tree-task' && dragState.taskId === st.id;
            const dropPlacement =
              dragState?.kind === 'tree-task' &&
              dragState.treeDropTarget &&
              'taskId' in dragState.treeDropTarget &&
              dragState.treeDropTarget.taskId === st.id
                ? dragState.treeDropTarget.placement
                : null;
            const showAutoCompletedDivider = shouldRenderAutoCompletedDivider(subtasks, subIndex);

            if (isDivider) {
              const dividerLabel = getDividerLabel(st);
              const isRenamingDivider = renamingTaskId === st.id;
              return (
                <div
                  key={st.id}
                  className={`flex flex-col relative mx-0.5 ${isBeingDragged ? 'opacity-30' : ''}`}
                >
                  {dropPlacement === 'before' && (
                    <div
                      className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                      style={{ marginLeft: `${Math.min(depth, 4) * 18 + 6}px`, marginRight: '8px' }}
                    />
                  )}
                  <div
                    data-task-row="true"
                    data-task-drop-id={st.id}
                    data-task-drop-divider="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (!isRenamingDivider) {
                        startLongPress(e, 'tree-task', subGroupKey, subIndex, {
                          parentId: parentTask.id,
                          taskId: st.id,
                          taskTitle: dividerLabel || 'Divider',
                        });
                      }
                    }}
                    onTouchStart={(e) => handleRowTouchStart(e, st.id)}
                    onTouchMove={(e) => handleRowTouchMove(e, st.id)}
                    onTouchEnd={(e) => handleRowTouchEnd(e, st.id)}
                    onTouchCancel={() => {
                      rowSwipeRef.current = null;
                      setSwipingRow(null);
                      setSlicingRow(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (justDraggedRef.current || justSwipedRowRef.current || isRenamingDivider) return;
                      setActiveActionTaskId((prev) => (prev === st.id ? null : st.id));
                    }}
                    style={{
                      paddingLeft: `${Math.min(depth, 4) * 18 + 6}px`,
                      transform:
                        swipingRow?.taskId === st.id
                          ? `translateX(${swipingRow.offsetX}px)`
                          : undefined,
                      transition:
                        swipingRow?.taskId === st.id
                          ? 'none'
                          : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                    className="flex items-end gap-2.5 py-2.5 pr-3 rounded-2xl"
                  >
                    <LShapeIcon className="w-3.5 h-3.5 text-white/25 shrink-0 mb-[-3px]" />
                    <div className="flex-1 flex flex-col min-w-0">
                      {isRenamingDivider ? (
                        <input
                          id={`mobile-rename-divider-${st.id}`}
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
                            if (e.key === 'Enter' || e.keyCode === 13) {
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
                          className="bg-transparent text-left text-[10.5px] font-normal text-white/65 placeholder-white/25 tracking-wide leading-tight mb-1 focus:outline-none w-full"
                        />
                      ) : dividerLabel ? (
                        <span className="text-left text-[10.5px] font-normal text-white/30 tracking-wide leading-tight mb-1 truncate">
                          {dividerLabel}
                        </span>
                      ) : null}
                      <div className="w-full h-[1px] bg-white/25" />
                    </div>
                  </div>
                  {isActionsOpen && !isRenamingDivider && (
                    <div
                      className="flex items-center gap-1.5 pb-1.5 animate-app-in"
                      style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 34}px` }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startRenamingDivider(st);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-[11px] text-white/70 active:text-white"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Name</span>
                      </button>
                      {onMoveTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveActionTaskId(null);
                            onMoveTask(st.id);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-[11px] text-white/70 active:text-white"
                        >
                          <FolderInput className="w-3 h-3" />
                          <span>Move</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onDeleteTask(st.id);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-[11px] text-white/60 active:text-white"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                  {dropPlacement === 'after' && (
                    <div
                      className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                      style={{ marginLeft: `${Math.min(depth, 4) * 18 + 6}px`, marginRight: '8px' }}
                    />
                  )}
                </div>
              );
            }

            return (
              <div
                key={st.id}
                className={`flex flex-col relative mx-0.5 ${
                  isBeingDragged ? 'opacity-30' : ''
                }`}
              >
                {/* Auto separator divider between incomplete subtasks above and completed subtasks below */}
                {showAutoCompletedDivider && (
                  <div
                    className="flex items-center py-1.5 pr-3 pointer-events-none select-none"
                    style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 6}px` }}
                  >
                    <div className="flex-1 h-[1px] bg-white/20" />
                  </div>
                )}
                {dropPlacement === 'before' && (
                  <div
                    className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                    style={{ marginLeft: `${Math.min(depth, 4) * 18 + 6}px`, marginRight: '8px' }}
                  />
                )}
                <div
                  data-task-row="true"
                  data-task-drop-id={st.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!isRenaming) {
                      startLongPress(e, 'tree-task', subGroupKey, subIndex, {
                        parentId: parentTask.id,
                        taskId: st.id,
                        taskTitle: st.title,
                      });
                    }
                  }}
                  onTouchStart={(e) => handleRowTouchStart(e, st.id)}
                  onTouchMove={(e) => handleRowTouchMove(e, st.id)}
                  onTouchEnd={(e) => handleRowTouchEnd(e, st.id)}
                  onTouchCancel={() => {
                    rowSwipeRef.current = null;
                    setSwipingRow(null);
                    setSlicingRow(null);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (justDraggedRef.current || justSwipedRowRef.current || isRenaming) return;
                    if (hasChildren) {
                      toggleExpand(st.id);
                    }
                    if (activeActionTaskId) {
                      setActiveActionTaskId(null);
                    }
                  }}
                  className={`flex items-start justify-between py-1.5 pr-2 rounded-2xl transition-colors ${
                    dropPlacement === 'inside'
                      ? 'border border-white/60 bg-white/[0.06]'
                      : 'active:bg-white/[0.04]'
                  }`}
                  style={{
                    paddingLeft: `${Math.min(depth, 4) * 18 + 6}px`,
                    transform:
                      swipingRow?.taskId === st.id
                        ? `translateX(${swipingRow.offsetX}px)`
                        : undefined,
                    transition:
                      swipingRow?.taskId === st.id
                        ? 'none'
                        : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  <div className="flex items-start gap-2.5 flex-1 min-w-0 pr-2">
                    <div className="h-6 flex items-center justify-center shrink-0">
                      <LShapeIcon className="w-3.5 h-3.5 text-white/35" />
                    </div>

                    <div className="h-6 flex items-center justify-center shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTaskComplete(st.id);
                        }}
                        className={`w-5 h-5 rounded-full border-[1.75px] border-white/50 flex items-center justify-center shrink-0 transition-transform active:scale-90 ${
                          st.completed ? 'bg-white border-white text-black' : 'bg-transparent'
                        }`}
                      >
                        {st.completed && <Check className="w-3 h-3 stroke-[3] animate-check-pop" />}
                      </button>
                    </div>

                    {isRenaming ? (
                      <input
                        id={`mobile-rename-task-${st.id}`}
                        type="text"
                        autoFocus
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        value={renameTaskValue}
                        onChange={(e) => {
                          renameTaskValueRef.current = e.target.value;
                          setRenameTaskValue(e.target.value);
                        }}
                        onKeyDown={(e) => handleRenameTaskKeyDown(e, st, subtasks, subIndex)}
                        onBlur={() => handleSaveTaskRename(st.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-transparent border-b border-white text-white text-[15px] leading-6 font-normal focus:outline-none w-full"
                      />
                    ) : (
                      <span
                        className={`text-[15px] font-normal break-words whitespace-normal leading-6 [word-spacing:0.12em] tracking-[0.018em] ${
                          st.completed ? 'line-through text-white/30' : 'text-white/75'
                        }`}
                      >
                        {st.title}
                        {st.notes && st.notes.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openNoteHalf(st.id);
                            }}
                            className="inline-flex items-center ml-1.5 text-white/45 active:text-white align-middle p-0.5"
                          >
                            <FileText className="w-3.5 h-3.5 inline shrink-0" />
                          </button>
                        )}
                      </span>
                    )}
                  </div>

                  {/* Right indicators & action trigger */}
                  <div className="flex items-center gap-1 shrink-0 h-6">
                    {hasChildren && <ListTree className="w-3.5 h-3.5 text-white/35 mr-0.5" />}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId((prev) => (prev === st.id ? null : st.id));
                      }}
                      className={`p-1 rounded-lg transition-colors ${
                        isActionsOpen ? 'text-white bg-white/10' : 'text-white/25 active:text-white'
                      }`}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Minimal inline action bar for subtask */}
                {isActionsOpen && (
                  <div
                    className="flex items-center gap-1 py-1.5 pb-2 animate-app-in flex-wrap"
                    style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 34}px` }}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        openInlineSubtaskInput(st.id);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-[11px] text-white/70 active:text-white active:border-white/40"
                    >
                      <CornerDownRight className="w-3 h-3" />
                      <span>Subtask</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        openNoteHalf(st.id);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-[11px] text-white/70 active:text-white active:border-white/40"
                    >
                      <FileText className="w-3 h-3" />
                      <span>Note</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        onDrillDown(st.id);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-[11px] text-white/70 active:text-white active:border-white/40"
                    >
                      <FullViewIcon className="w-3 h-3" />
                      <span>View</span>
                    </button>
                    {onCopyTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onCopyTask(st.id);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-[11px] text-white/70 active:text-white active:border-white/40"
                        title="Copy"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </button>
                    )}
                    {onMoveTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onMoveTask(st.id);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-[11px] text-white/70 active:text-white active:border-white/40"
                        title="Move to..."
                      >
                        <FolderInput className="w-3 h-3" />
                        <span>Move</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        renamingTaskIdRef.current = st.id;
                        renameTaskValueRef.current = st.title;
                        setRenamingTaskId(st.id);
                        setRenameTaskValue(st.title);
                        setActiveActionTaskId(null);
                      }}
                      className="p-1.5 rounded-full border border-white/15 text-white/60 active:text-white"
                      title="Rename"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        onDeleteTask(st.id);
                      }}
                      className="p-1.5 rounded-full border border-white/15 text-white/50 active:text-white"
                      title="Delete"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Live left-to-right slice divider preview below subtask */}
                {slicingRow?.taskId === st.id && (
                  <div
                    className="h-[1.5px] bg-white/85 rounded-full my-1 pointer-events-none origin-left"
                    style={{
                      marginLeft: `${Math.min(depth, 4) * 18 + 6}px`,
                      marginRight: '8px',
                      transform: `scaleX(${Math.max(0.12, slicingRow.progress)})`,
                    }}
                  />
                )}

                {dropPlacement === 'after' && (
                  <div
                    className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                    style={{ marginLeft: `${Math.min(depth, 4) * 18 + 6}px`, marginRight: '8px' }}
                  />
                )}

                {(hasChildren || hasChildInput) && renderSubtasks(st, depth + 1)}
              </div>
            );
          })}

          {/* INLINE SUBTASK INPUT RIGHT AT TARGET POSITION (Enter -> next sibling subtask, blur -> auto-save!) */}
          {hasInlineInput ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                commitInlineSubtaskIfAny('next-sibling');
              }}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-2.5 py-1.5 pr-2 animate-app-in"
              style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 6}px` }}
            >
              <LShapeIcon className="w-3.5 h-3.5 text-white/45 shrink-0" />
              <div className="w-[18px] h-[18px] rounded-full border-[1.75px] border-white/40 shrink-0" />
              <input
                id={`mobile-inline-subtask-${parentTask.id}`}
                type="text"
                enterKeyHint="enter"
                autoFocus
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                value={inlineSubtaskText}
                onChange={(e) => {
                  inlineSubtaskTextRef.current = e.target.value;
                  setInlineSubtaskText(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.keyCode === 13) {
                    e.preventDefault();
                    e.stopPropagation();
                    commitInlineSubtaskIfAny(e.shiftKey ? 'child' : 'next-sibling');
                  } else if (e.key === 'Escape') {
                    e.stopPropagation();
                    setInlineSubtaskText('');
                    inlineSubtaskTextRef.current = '';
                    inlineSubtaskParentRef.current = null;
                    setInlineSubtaskParentId(null);
                  } else if (e.key === 'Backspace' && inlineSubtaskTextRef.current === '' && !e.repeat) {
                    e.preventDefault();
                    e.stopPropagation();
                    inlineSubtaskTextRef.current = '';
                    setInlineSubtaskText('');
                    inlineSubtaskParentRef.current = null;
                    setInlineSubtaskParentId(null);
                    if (subtasks.length > 0) {
                      startRenamingTaskAtEnd(subtasks[subtasks.length - 1]);
                    }
                  }
                }}
                onBlur={() => {
                  if (Date.now() < keepSubtaskFocusUntilRef.current) {
                    const el = document.getElementById(`mobile-inline-subtask-${parentTask.id}`) as HTMLInputElement | null;
                    if (el) {
                      el.focus({ preventScroll: true });
                      scrollElementIntoView(el);
                    }
                    return;
                  }
                  commitInlineSubtaskIfAny('close');
                }}
                placeholder="New subtask..."
                className="flex-1 bg-transparent border-b border-white/35 focus:border-white/70 text-white placeholder-white/30 text-[15px] leading-6 py-0.5 focus:outline-none tracking-[0.018em]"
              />
              <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">
                Add
              </button>
              {inlineSubtaskText.trim().length > 0 && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => commitInlineSubtaskIfAny('child')}
                  title="Save and add nested subtask"
                  className="p-1 text-white/50 active:text-white shrink-0"
                >
                  <CornerDownRight className="w-4 h-4" />
                </button>
              )}
            </form>
          ) : (
            isExpanded &&
            subtasks.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openInlineSubtaskInput(parentTask.id);
                }}
                style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 6}px` }}
                className="w-full flex items-center gap-2 py-1.5 pr-2 text-left text-[13px] text-white/30 active:text-white/75 transition-colors"
              >
                <LShapeIcon className="w-3.5 h-3.5 text-white/25 shrink-0" />
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Add new subtask</span>
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  // Search results inside Lists drawer
  const isSearching = searchQuery.trim().length > 0;
  const searchResults = isSearching
    ? flattenTasks(allTasks).filter(
        (t) => !isDividerTask(t) && t.title.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : [];

  // Note sheet context
  const isTaskNoteMode = !!selectedTaskForNote;
  const noteTargetName = isTaskNoteMode
    ? selectedTaskForNote?.title || ''
    : activeList?.name || '';
  const noteContent = isTaskNoteMode
    ? selectedTaskForNote?.notes || ''
    : activeList?.description || '';

  const handleNoteChange = (newText: string) => {
    if (isTaskNoteMode && selectedTaskForNote) {
      onUpdateTaskNotes(newText);
    } else if (activeList) {
      onUpdateListDescription(activeList.id, newText);
    }
  };

  return (
    <div
      onTouchStart={handleMainTouchStart}
      onTouchMove={handleMainTouchMove}
      onTouchEnd={handleMainTouchEnd}
      onTouchCancel={() => {
        swipeStartRef.current = null;
        pullTriggeredHapticRef.current = false;
        if (!isRefreshingRef.current) setPullDistance(0);
      }}
      className="w-full h-[100dvh] bg-black text-[#D4D4D4] flex flex-col overflow-hidden relative font-sans select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      {/* Top Minimal Header */}
      <header className="shrink-0 px-4 pt-3 pb-3 border-b border-white/10 flex flex-col">
        {/* Top Row: Nav Left + Slideable Breadcrumb Path (or Root Title) + Actions Right */}
        <div className="flex items-center justify-between gap-2 min-h-[34px]">
          <div className="flex items-center shrink-0">
            {isDrilledDown ? (
              <button
                type="button"
                onClick={() => {
                  commitDraftIfAny(false);
                  commitInlineSubtaskIfAny('close');
                  onNavigateBack();
                }}
                className="p-1.5 -ml-1.5 text-white/60 active:text-white transition-colors"
                aria-label="Back"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  commitDraftIfAny(false);
                  commitInlineSubtaskIfAny('close');
                  setIsListsOpen(true);
                }}
                className="p-1.5 -ml-1.5 text-white/30 active:text-white transition-colors"
                aria-label="Open lists"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Center: Slideable parent/child path strip when drilled down, or root List title */}
          <div className="flex-1 min-w-0 flex items-center justify-center">
            {isDrilledDown ? (
              <div
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full px-1 py-0.5"
              >
                {/* Root List (parent) */}
                <button
                  type="button"
                  onClick={() => onNavigateToCrumb(null)}
                  className="text-xs text-white/45 active:text-white whitespace-nowrap shrink-0 px-1 py-0.5 rounded-lg active:bg-white/10 transition-colors"
                >
                  {activeListName}
                </button>

                {/* Ancestor crumbs (tệp mẹ) */}
                {drillDownTasks.slice(0, -1).map((crumb) => (
                  <React.Fragment key={crumb.id}>
                    <span className="text-white/25 text-xs shrink-0">/</span>
                    <button
                      type="button"
                      onClick={() => onNavigateToCrumb(crumb.id)}
                      className="text-xs text-white/45 active:text-white whitespace-nowrap shrink-0 max-w-[130px] truncate px-1 py-0.5 rounded-lg active:bg-white/10 transition-colors"
                    >
                      {crumb.title}
                    </button>
                  </React.Fragment>
                ))}

                {/* Current task position in path (end of trail) */}
                {currentDrilledTask && (
                  <>
                    <span className="text-white/25 text-xs shrink-0">/</span>
                    <span className="text-xs text-white/80 font-medium whitespace-nowrap shrink-0 px-1 py-0.5">
                      {currentDrilledTask.title}
                    </span>
                  </>
                )}
              </div>
            ) : isRenamingHeader ? (
              <input
                type="text"
                autoFocus
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                value={renameHeaderValue}
                onChange={(e) => setRenameHeaderValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveHeaderRename();
                  else if (e.key === 'Escape') setIsRenamingHeader(false);
                }}
                onBlur={handleSaveHeaderRename}
                className="bg-transparent border-b border-white text-center text-white text-xl font-normal focus:outline-none w-full max-w-[240px]"
              />
            ) : (
              <h1
                onClick={() => {
                  if (isLockedCompletedView) return;
                  setRenameHeaderValue(activeListName);
                  setIsRenamingHeader(true);
                }}
                className="text-xl font-normal text-white tracking-normal truncate max-w-[230px]"
              >
                {activeListName}
              </h1>
            )}
          </div>

          {/* Right: Undo (only when available) + Note half-sheet trigger */}
          <div className="flex items-center gap-1 shrink-0">
            {canUndo && (
              <button
                type="button"
                onClick={onUndo}
                className="p-1.5 text-white/35 active:text-white transition-colors"
                aria-label="Undo"
              >
                <Undo2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => openNoteHalf()}
              className="p-1.5 -mr-1 text-white/45 active:text-white transition-colors"
              aria-label="Open note"
            >
              <FileText className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Second Row (when viewing a specific task): Task Name moved below path & centered as Title */}
        {isDrilledDown && currentDrilledTask && (
          <div className="pt-2 pb-0.5 flex items-center justify-center px-4">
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
                  if (e.key === 'Enter') handleSaveHeaderRename();
                  else if (e.key === 'Escape') setIsRenamingHeader(false);
                }}
                onBlur={handleSaveHeaderRename}
                className="bg-transparent border-b border-white text-center text-white text-xl font-normal focus:outline-none w-full max-w-[280px]"
              />
            ) : (
              <h1
                onClick={() => {
                  setRenameHeaderValue(currentDrilledTask.title);
                  setIsRenamingHeader(true);
                }}
                className="text-xl font-normal text-white text-center leading-snug break-words max-w-full animate-list-switch"
              >
                {currentDrilledTask.title}
              </h1>
            )}
          </div>
        )}
      </header>

      {/* Main Task Tree Area + Pull-to-Refresh Indicator */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Pull-to-Refresh drop-down icon (reloads Syncthing files & checks for updates) */}
        <div
          className="pointer-events-none absolute top-0 left-0 right-0 flex justify-center z-20"
          style={{
            transform: `translateY(${
              isRefreshing
                ? 14
                : pullDistance > 0
                ? Math.min(26, pullDistance * 0.5 - 16)
                : -44
            }px)`,
            opacity: isRefreshing ? 1 : pullDistance > 4 ? Math.min(1, pullDistance / 40) : 0,
            transition:
              pullDistance > 0 && !isRefreshing
                ? 'none'
                : 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1), opacity 220ms ease',
          }}
        >
          <div
            className={`w-8 h-8 rounded-full bg-black border flex items-center justify-center transition-colors ${
              isRefreshing || pullDistance >= 50
                ? 'border-white/55 text-white'
                : 'border-white/25 text-white/50'
            }`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              strokeWidth={2}
              style={
                !isRefreshing
                  ? { transform: `rotate(${Math.round(pullDistance * 3.6)}deg)` }
                  : undefined
              }
            />
          </div>
        </div>

        <main
          ref={taskStreamRef}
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
          onClick={() => {
            setActiveActionTaskId(null);
            if (selectedTaskId) onSelectTask(null);
          }}
          className="flex-1 overflow-y-auto px-3.5"
          style={{
            transform:
              isRefreshing
                ? 'translateY(42px)'
                : pullDistance > 0
                ? `translateY(${Math.min(48, pullDistance * 0.58)}px)`
                : undefined,
            transition:
              pullDistance > 0 && !isRefreshing
                ? 'none'
                : 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
        <div className="min-h-full flex flex-col">
        <div className="my-auto py-6 space-y-1.5">
        {scopeTasks.length === 0 ? (
          <div className="min-h-[160px] flex items-center justify-center text-white/20 text-sm font-normal">
            {isLockedCompletedView
              ? 'No completed tasks yet'
              : isDrilledDown
              ? 'No subtasks yet'
              : 'No tasks yet'}
          </div>
        ) : (
          scopeTasks.map((task, taskIndex) => {
            const isDivider = isDividerTask(task);
            const isRenaming = !isDivider && renamingTaskId === task.id;
            const hasSubtasks = !isDivider && (task.subtasks || []).length > 0;
            const isActionsOpen = activeActionTaskId === task.id;
            const isBeingDragged =
              dragState?.kind === 'tree-task' && dragState.taskId === task.id;
            const dropPlacement =
              dragState?.kind === 'tree-task' &&
              dragState.treeDropTarget &&
              'taskId' in dragState.treeDropTarget &&
              dragState.treeDropTarget.taskId === task.id
                ? dragState.treeDropTarget.placement
                : null;
            const showAutoCompletedDivider =
              isDrilledDown && shouldRenderAutoCompletedDivider(scopeTasks, taskIndex);

            if (isDivider) {
              const dividerLabel = getDividerLabel(task);
              const isRenamingDivider = renamingTaskId === task.id;
              return (
                <div
                  key={task.id}
                  className={`flex flex-col relative mx-0.5 ${isBeingDragged ? 'opacity-30' : ''}`}
                >
                  {dropPlacement === 'before' && (
                    <div className="h-[2px] bg-white/80 rounded-full mx-2 my-0.5 pointer-events-none" />
                  )}
                  <div
                    data-task-row="true"
                    data-task-drop-id={task.id}
                    data-task-drop-divider="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (!isRenamingDivider) {
                        startLongPress(e, 'tree-task', 'tasks', taskIndex, {
                          taskId: task.id,
                          taskTitle: dividerLabel || 'Divider',
                        });
                      }
                    }}
                    onTouchStart={(e) => handleRowTouchStart(e, task.id)}
                    onTouchMove={(e) => handleRowTouchMove(e, task.id)}
                    onTouchEnd={(e) => handleRowTouchEnd(e, task.id)}
                    onTouchCancel={() => {
                      rowSwipeRef.current = null;
                      setSwipingRow(null);
                      setSlicingRow(null);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (justDraggedRef.current || justSwipedRowRef.current || isRenamingDivider) return;
                      setActiveActionTaskId((prev) => (prev === task.id ? null : task.id));
                    }}
                    style={{
                      transform:
                        swipingRow?.taskId === task.id
                          ? `translateX(${swipingRow.offsetX}px)`
                          : undefined,
                      transition:
                        swipingRow?.taskId === task.id
                          ? 'none'
                          : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                    className="flex flex-col px-3 py-3 rounded-2xl"
                  >
                    {isRenamingDivider ? (
                      <input
                        id={`mobile-rename-divider-${task.id}`}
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
                          if (e.key === 'Enter' || e.keyCode === 13) {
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
                        className="bg-transparent text-left text-[11px] font-normal text-white/65 placeholder-white/25 tracking-wide leading-tight mb-1.5 focus:outline-none w-full"
                      />
                    ) : dividerLabel ? (
                      <span className="text-left text-[11px] font-normal text-white/35 tracking-wide leading-tight mb-1.5 truncate">
                        {dividerLabel}
                      </span>
                    ) : null}
                    <div className="w-full h-[1px] bg-white/30" />
                  </div>
                  {isActionsOpen && !isRenamingDivider && (
                    <div className="flex items-center gap-1.5 px-3 pb-2 animate-app-in">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startRenamingDivider(task);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/20 text-xs text-white/75 active:text-white"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Name</span>
                      </button>
                      {onMoveTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveActionTaskId(null);
                            onMoveTask(task.id);
                          }}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/20 text-xs text-white/75 active:text-white"
                        >
                          <FolderInput className="w-3.5 h-3.5" />
                          <span>Move</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onDeleteTask(task.id);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/20 text-xs text-white/60 active:text-white"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                  {dropPlacement === 'after' && (
                    <div className="h-[2px] bg-white/80 rounded-full mx-2 my-0.5 pointer-events-none" />
                  )}
                </div>
              );
            }

            return (
              <div
                key={task.id}
                className={`flex flex-col relative mx-0.5 ${
                  isBeingDragged ? 'opacity-30' : ''
                }`}
              >
                {/* Auto separator divider between incomplete subtasks above and completed subtasks below */}
                {showAutoCompletedDivider && (
                  <div className="flex items-center px-3 py-2 pointer-events-none select-none">
                    <div className="flex-1 h-[1px] bg-white/25" />
                  </div>
                )}
                {dropPlacement === 'before' && (
                  <div className="h-[2px] bg-white/80 rounded-full mx-2 my-0.5 pointer-events-none" />
                )}
                <div
                  data-task-row="true"
                  data-task-drop-id={task.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!isRenaming) {
                      startLongPress(e, 'tree-task', 'tasks', taskIndex, {
                        taskId: task.id,
                        taskTitle: task.title,
                      });
                    }
                  }}
                  onTouchStart={(e) => handleRowTouchStart(e, task.id)}
                  onTouchMove={(e) => handleRowTouchMove(e, task.id)}
                  onTouchEnd={(e) => handleRowTouchEnd(e, task.id)}
                  onTouchCancel={() => {
                    rowSwipeRef.current = null;
                    setSwipingRow(null);
                    setSlicingRow(null);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (justDraggedRef.current || justSwipedRowRef.current || isRenaming) return;
                    if (hasSubtasks) {
                      toggleExpand(task.id);
                    }
                    if (activeActionTaskId) {
                      setActiveActionTaskId(null);
                    }
                  }}
                  style={{
                    transform:
                      swipingRow?.taskId === task.id
                        ? `translateX(${swipingRow.offsetX}px)`
                        : undefined,
                    transition:
                      swipingRow?.taskId === task.id
                        ? 'none'
                        : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                  className={`flex items-start justify-between gap-3 py-2.5 px-2.5 rounded-2xl transition-colors ${
                    dropPlacement === 'inside'
                      ? 'border border-white/60 bg-white/[0.06]'
                      : 'active:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-start gap-3.5 flex-1 min-w-0">
                    {/* Circular checkbox */}
                    <div className="h-7 flex items-center justify-center shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTaskComplete(task.id);
                        }}
                        className={`w-6 h-6 rounded-full border-2 border-white/55 flex items-center justify-center shrink-0 transition-transform active:scale-90 ${
                          task.completed ? 'bg-white border-white text-black' : 'bg-transparent'
                        }`}
                      >
                        {task.completed && <Check className="w-3.5 h-3.5 stroke-[3] animate-check-pop" />}
                      </button>
                    </div>

                    {/* Title / inline rename */}
                    {isRenaming ? (
                      <input
                        id={`mobile-rename-task-${task.id}`}
                        type="text"
                        autoFocus
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        value={renameTaskValue}
                        onChange={(e) => {
                          renameTaskValueRef.current = e.target.value;
                          setRenameTaskValue(e.target.value);
                        }}
                        onKeyDown={(e) => handleRenameTaskKeyDown(e, task, scopeTasks, taskIndex)}
                        onBlur={() => handleSaveTaskRename(task.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-transparent border-b border-white text-white text-[17px] leading-7 font-normal focus:outline-none w-full"
                      />
                    ) : (
                      <span
                        className={`text-[17px] leading-7 font-normal tracking-[0.018em] [word-spacing:0.12em] break-words whitespace-normal ${
                          task.completed ? 'line-through text-white/30' : 'text-white/85'
                        }`}
                      >
                        {task.title}
                        {task.notes && task.notes.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openNoteHalf(task.id);
                            }}
                            className="inline-flex items-center ml-2 text-white/45 active:text-white align-middle p-0.5"
                          >
                            <FileText className="w-4 h-4 inline shrink-0" />
                          </button>
                        )}
                      </span>
                    )}
                  </div>

                  {/* Right indicators & action trigger */}
                  <div className="flex items-center gap-1 shrink-0 h-7">
                    {hasSubtasks && <ListTree className="w-4 h-4 text-white/35 mr-0.5" />}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId((prev) => (prev === task.id ? null : task.id));
                      }}
                      className={`p-1 rounded-lg transition-colors ${
                        isActionsOpen ? 'text-white bg-white/10' : 'text-white/25 active:text-white'
                      }`}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Inline minimal action strip for main task */}
                {isActionsOpen && (
                  <div className="flex items-center gap-1.5 pl-12 pr-2 pb-2 animate-app-in flex-wrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        openInlineSubtaskInput(task.id);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/20 text-xs text-white/75 active:text-white active:border-white/50"
                    >
                      <CornerDownRight className="w-3.5 h-3.5" />
                      <span>Subtask</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        openNoteHalf(task.id);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/20 text-xs text-white/75 active:text-white active:border-white/50"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Note</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        onDrillDown(task.id);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/20 text-xs text-white/75 active:text-white active:border-white/50"
                    >
                      <FullViewIcon className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>
                    {onCopyTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onCopyTask(task.id);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/20 text-xs text-white/75 active:text-white active:border-white/50"
                        title="Copy"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </button>
                    )}
                    {onMoveTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onMoveTask(task.id);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/20 text-xs text-white/75 active:text-white active:border-white/50"
                        title="Move to..."
                      >
                        <FolderInput className="w-3.5 h-3.5" />
                        <span>Move</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        renamingTaskIdRef.current = task.id;
                        renameTaskValueRef.current = task.title;
                        setRenamingTaskId(task.id);
                        setRenameTaskValue(task.title);
                        setActiveActionTaskId(null);
                      }}
                      className="p-1.5 rounded-full border border-white/20 text-white/60 active:text-white"
                      title="Rename"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        onDeleteTask(task.id);
                      }}
                      className="p-1.5 rounded-full border border-white/20 text-white/50 active:text-white"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Live left-to-right slice divider preview below task */}
                {slicingRow?.taskId === task.id && (
                  <div
                    className="h-[1.5px] bg-white/85 rounded-full mx-3 my-1 pointer-events-none origin-left"
                    style={{ transform: `scaleX(${Math.max(0.12, slicingRow.progress)})` }}
                  />
                )}

                {dropPlacement === 'after' && (
                  <div className="h-[2px] bg-white/80 rounded-full mx-2 my-0.5 pointer-events-none" />
                )}

                {/* Nested subtask hierarchy + inline subtask input */}
                {renderSubtasks(task, 1)}
              </div>
            );
          })
        )}
        {dragState?.kind === 'tree-task' &&
          dragState.treeDropTarget &&
          'scopeEnd' in dragState.treeDropTarget && (
            <div className="h-[2px] bg-white/80 rounded-full mx-2 my-1 pointer-events-none" />
          )}
        </div>
        </div>
        </main>

        {/* Floating drag ghost pill while long-press moving a task/subtask across levels */}
        {dragState?.kind === 'tree-task' && dragState.taskTitle && (
          <div
            className="fixed left-5 right-5 z-50 pointer-events-none px-4 py-2.5 rounded-2xl bg-black border border-white/60 text-sm text-white truncate"
            style={{ top: `${Math.max(48, dragState.currentY - 24)}px` }}
          >
            {dragState.taskTitle}
          </div>
        )}
      </div>

      {/* Bottom Auto-Save Task Input Bar + Subtle Note Peek Handle */}
      <div className="shrink-0 px-3.5 pt-1 pb-3 bg-black border-t border-white/10 flex flex-col gap-1.5 relative">
        {/* In-App APK Auto-Update Banner (appears only when an update is available/downloading) */}
        {hasPendingUpdate && !updateBannerDismissed && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-full bg-black border border-white/35 text-xs text-white/90 animate-app-in">
            <button
              type="button"
              onClick={handleVersionOrUpdateAction}
              className="flex items-center gap-1.5 min-w-0 flex-1 active:text-white text-left"
            >
              <Download className="w-3.5 h-3.5 shrink-0 text-white/75" />
              <span className="truncate">
                {updateState.status === 'downloading'
                  ? `Downloading v${updateState.version || ''} · ${updateState.percent ?? 0}%`
                  : updateState.status === 'downloaded'
                  ? `Install update v${updateState.version || ''}`
                  : updateState.status === 'permission-required'
                  ? `Allow installs, then tap to install v${updateState.version || ''}`
                  : `Update v${updateState.version || ''} · Tap to install`}
              </span>
            </button>
            {updateState.status !== 'downloading' && (
              <button
                type="button"
                onClick={() => setUpdateBannerDismissed(true)}
                className="p-0.5 text-white/40 active:text-white shrink-0"
                aria-label="Dismiss update banner"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Subtle transient action toast */}
        {actionToast && (
          <div className="pointer-events-none self-center mb-0.5 px-3 py-1 rounded-full bg-black border border-white/25 text-xs text-white/80 animate-app-in">
            {actionToast}
          </div>
        )}

        {/* Paste copied task pill (when a task is in clipboard) */}
        {copiedTask && onPasteTask && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-full bg-black border border-white/25 text-xs text-white/80 animate-app-in">
            <button
              type="button"
              onClick={onPasteTask}
              className="flex items-center gap-1.5 min-w-0 flex-1 active:text-white text-left"
            >
              <ClipboardPaste className="w-3.5 h-3.5 shrink-0 text-white/60" />
              <span className="truncate">Paste &ldquo;{copiedTask.title}&rdquo;</span>
            </button>
            {onClearCopiedTask && (
              <button
                type="button"
                onClick={onClearCopiedTask}
                className="p-0.5 text-white/40 active:text-white shrink-0"
                aria-label="Clear clipboard"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Subtle drag/tap peek handle to slide up Note sheet */}
        <button
          type="button"
          onClick={() => openNoteHalf(null)}
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              sheetDragStartRef.current = { y: e.touches[0].clientY };
            }
          }}
          onTouchEnd={(e) => {
            if (sheetDragStartRef.current && e.changedTouches.length === 1) {
              const dy = e.changedTouches[0].clientY - sheetDragStartRef.current.y;
              sheetDragStartRef.current = null;
              if (dy < -25) {
                openNoteHalf(null);
              }
            }
          }}
          className="w-full flex flex-col items-center justify-center py-1 group"
          aria-label="Open Note"
        >
          <div className="w-9 h-1 rounded-full bg-white/20 group-active:bg-white/50 transition-colors" />
        </button>

        {/* Auto-saving bottom input pill (hidden in locked Completed archive root view) */}
        {!isLockedCompletedView && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitDraftIfAny(false, true);
          }}
          className="flex items-center gap-2 px-4 py-2.5 rounded-full border border-white/25 focus-within:border-white/55 bg-black transition-colors"
        >
          <input
            ref={draftInputRef}
            type="text"
            enterKeyHint="enter"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            value={draftText}
            onChange={(e) => {
              draftTextRef.current = e.target.value;
              setDraftText(e.target.value);
            }}
            onKeyDown={handleDraftKeyDown}
            onBlur={() => {
              if (Date.now() < keepDraftFocusUntilRef.current) {
                draftInputRef.current?.focus({ preventScroll: true });
                return;
              }
              commitDraftIfAny(false, false);
            }}
            placeholder={isDrilledDown ? 'Add new subtask' : 'Add new task'}
            className="flex-1 bg-transparent border-none text-white placeholder-white/35 text-[15px] font-normal focus:outline-none tracking-[0.018em] [word-spacing:0.12em]"
          />
          <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">
            Add
          </button>
          {draftText.trim().length > 0 && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commitDraftIfAny(true, false)}
              title="Save and add subtask inline below"
              className="p-1 rounded-full text-white/50 active:text-white transition-colors shrink-0"
            >
              <CornerDownRight className="w-4 h-4" />
            </button>
          )}
        </form>
        )}
      </div>

      {/* LEFT SWIPE DRAWER: Expandable Tree Lists + Fullscreen Toggle + Long-Press Reorder */}
      <div
        className={`fixed inset-0 z-40 transition-opacity duration-300 ${
          isListsOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Dimmed backdrop */}
        <div
          onClick={() => {
            setIsListsOpen(false);
            setIsListsFullscreen(false);
          }}
          className="absolute inset-0 bg-black/70"
        />

        {/* Slide-in Drawer / Fullscreen Lists Panel */}
        <aside
          onTouchStart={handleDrawerTouchStart}
          onTouchEnd={handleDrawerTouchEnd}
          className={`absolute top-0 left-0 bottom-0 bg-black flex flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-4 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isListsFullscreen
              ? 'w-full max-w-none border-r-0'
              : 'w-[82vw] max-w-[330px] border-r border-white/25'
          } ${isListsOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          {/* Drawer Header with Fullscreen Toggle */}
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10">
            <span className="text-lg font-normal text-white tracking-tight">Lists</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsListsFullscreen((prev) => !prev)}
                aria-label={isListsFullscreen ? 'Exit fullscreen lists' : 'Fullscreen lists'}
                className="p-1.5 text-white/40 active:text-white transition-colors"
              >
                {isListsFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsListsOpen(false);
                  setIsListsFullscreen(false);
                }}
                className="p-1.5 text-white/40 active:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Search box */}
          <div className="relative mb-3 shrink-0">
            <Search className="w-3.5 h-3.5 text-white/35 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="w-full bg-black border border-white/20 focus:border-white/50 rounded-full pl-9 pr-7 py-1.5 text-sm text-white placeholder-white/30 focus:outline-none"
            />
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 active:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Scrollable Expandable Lists Tree (Long-press any List to reorder!) */}
          <div ref={listsScrollRef} className="flex-1 overflow-y-auto px-2 -mx-2 py-1.5 space-y-1">
            {isSearching ? (
              searchResults.length === 0 ? (
                <div className="text-white/25 text-xs text-center py-6">No matches</div>
              ) : (
                searchResults.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      onSelectListAndDrillDown(t.listId, t.id);
                      setIsListsOpen(false);
                      setIsListsFullscreen(false);
                      setSearchQuery('');
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-sm text-white/75 active:bg-white/[0.06] flex items-center gap-2"
                  >
                    <div
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        t.completed ? 'bg-white/30' : 'bg-white'
                      }`}
                    />
                    <span className={`truncate ${t.completed ? 'line-through opacity-40' : ''}`}>
                      {t.title}
                    </span>
                  </button>
                ))
              )
            ) : (
              <>
                {lists.map((list, listIndex) => {
                  const isLocked = isCompletedList(list);
                  const isActive = list.id === activeListId && !isDrilledDown;
                  const isRenaming = !isLocked && renamingListId === list.id;
                  const isConfirming = !isLocked && confirmDeleteListId === list.id;
                  const listRootTasks = allTasks.filter((t) => t.listId === list.id && !isDividerTask(t));
                  const hasChildItems = listRootTasks.length > 0;
                  const isListExpanded = drawerExpandedIds.has(list.id);

                  const isBeingDragged =
                    !isLocked && dragState?.groupKey === 'lists' && dragState.fromIndex === listIndex;
                  const shiftY = isLocked ? 0 : getDragShiftY('lists', listIndex);

                  return (
                    <React.Fragment key={list.id}>
                      {isLocked && <div className="my-2 border-t border-white/10" />}
                      <div
                        data-drag-group={isLocked ? undefined : 'lists'}
                        onPointerDown={(e) => {
                          if (!isLocked && !isRenaming && !isConfirming) {
                            startLongPress(e, 'list', 'lists', listIndex);
                          }
                        }}
                        style={{
                          transform: isBeingDragged
                            ? `translateY(${dragState.currentY - dragState.startY}px)`
                            : shiftY !== 0
                            ? `translateY(${shiftY}px)`
                            : undefined,
                          transition: isBeingDragged
                            ? 'none'
                            : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
                        }}
                        className={`flex flex-col relative mx-0.5 ${
                          isBeingDragged ? 'z-30 rounded-2xl border border-white/50 bg-black' : ''
                        }`}
                      >
                        <div
                          onClick={() => {
                            if (justDraggedRef.current || isRenaming || isConfirming) return;
                            onSelectList(list.id);
                            setIsListsOpen(false);
                            setIsListsFullscreen(false);
                          }}
                          className={`flex items-center justify-between px-2.5 py-2.5 rounded-2xl transition-colors ${
                            isActive
                              ? 'bg-white/[0.07] text-white'
                              : 'text-white/60 active:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 flex-1 min-w-0">
                            {isLocked ? (
                              <CheckCircle2 className="w-4 h-4 text-white/45 shrink-0 mr-0.5" strokeWidth={1.75} />
                            ) : hasChildItems ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleDrawerExpand(list.id);
                                }}
                                className="p-0.5 text-white/35 active:text-white shrink-0"
                                aria-label="Expand list"
                              >
                                <ChevronRight
                                  className={`w-4 h-4 transition-transform duration-200 ${
                                    isListExpanded ? 'rotate-90 text-white/80' : ''
                                  }`}
                                />
                              </button>
                            ) : (
                              <span className="w-5 shrink-0" />
                            )}

                            {isRenaming ? (
                              <input
                                type="text"
                                autoFocus
                                spellCheck={false}
                                autoCorrect="off"
                                autoCapitalize="off"
                                value={renameListValue}
                                onChange={(e) => setRenameListValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    if (renameListValue.trim()) {
                                      onRenameList(list.id, renameListValue.trim());
                                    }
                                    setRenamingListId(null);
                                  } else if (e.key === 'Escape') {
                                    setRenamingListId(null);
                                  }
                                }}
                                onBlur={() => {
                                  if (renameListValue.trim()) {
                                    onRenameList(list.id, renameListValue.trim());
                                  }
                                  setRenamingListId(null);
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="bg-transparent border-b border-white text-white text-sm focus:outline-none flex-1 mr-2"
                              />
                            ) : (
                              <span className="text-[15px] font-normal truncate flex-1">
                                {list.name}
                              </span>
                            )}
                          </div>

                          {!isRenaming && (
                            <div className="flex items-center gap-1 shrink-0 ml-2">
                              {isLocked ? (
                                listRootTasks.length > 0 && (
                                  <span className="text-xs text-white/35 px-1">
                                    {listRootTasks.length}
                                  </span>
                                )
                              ) : isConfirming ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteList(list.id);
                                    setConfirmDeleteListId(null);
                                  }}
                                  className="px-2 py-0.5 rounded-full border border-white/40 text-[11px] text-white"
                                >
                                  Delete?
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRenamingListId(list.id);
                                      setRenameListValue(list.name);
                                    }}
                                    className="p-1 text-white/25 active:text-white"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  {lists.filter((l) => !isCompletedList(l)).length > 1 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmDeleteListId(list.id);
                                        setTimeout(() => setConfirmDeleteListId(null), 3000);
                                      }}
                                      className="p-1 text-white/25 active:text-white"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Expandable nested sub-lists / tasks inside this List */}
                        {!isLocked && hasChildItems && (
                          <div
                            className={`accordion-wrapper ${
                              isListExpanded ? 'accordion-open pb-1' : 'accordion-closed'
                            }`}
                          >
                            <div className="accordion-inner">
                              {renderDrawerTaskNodes(list.id, listRootTasks, 1)}
                            </div>
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}

                {/* Add new list inline */}
                {isAddingList ? (
                  <div className="px-3 py-2">
                    <input
                      type="text"
                      autoFocus
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="off"
                      value={newListName}
                      onChange={(e) => setNewListName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCommitNewList();
                        else if (e.key === 'Escape') {
                          setIsAddingList(false);
                          setNewListName('');
                        }
                      }}
                      onBlur={handleCommitNewList}
                      placeholder="New list..."
                      className="w-full bg-transparent border-b border-white/45 text-white text-sm py-1 placeholder-white/30 focus:outline-none"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAddingList(true)}
                    className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-white/35 active:text-white transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add List</span>
                  </button>
                )}
              </>
            )}
          </div>

          {/* Drawer Footer: Version / Auto-Update (bottom-left) + Single Data Folder Picker icon (bottom-right) */}
          <div className="pt-3 mt-3 border-t border-white/10 flex items-center justify-between gap-2 text-white/35">
            <button
              type="button"
              onClick={handleVersionOrUpdateAction}
              className={`font-sans font-normal text-xs tracking-wide text-left truncate transition-colors ${
                hasPendingUpdate ? 'text-white/90 active:text-white' : 'text-white/40 active:text-white'
              }`}
            >
              {versionLabel}
            </button>
            <button
              type="button"
              onClick={async () => {
                await onChooseDataFolder();
              }}
              title={currentDataDir ? `Data folder: ${currentDataDir}` : 'Choose data folder'}
              aria-label="Choose data folder"
              className="p-1.5 text-white/45 active:text-white transition-colors shrink-0"
            >
              <Folder className="w-4 h-4" strokeWidth={1.7} />
            </button>
          </div>
        </aside>
      </div>

      {/* BOTTOM SLIDE-UP NOTE SHEET (Half-Open Peek ~62% -> Expandable to Fullscreen) */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-300 ${
          noteSheetMode !== 'closed' ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          onClick={closeNoteSheet}
          className="absolute inset-0 bg-black/55"
        />

        <section
          className={`absolute left-0 right-0 bottom-0 bg-black flex flex-col overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            noteSheetMode === 'full'
              ? 'h-[100dvh] rounded-none border-t border-transparent pt-[env(safe-area-inset-top)]'
              : 'h-[62dvh] rounded-t-[32px] border-t border-white/35'
          } ${noteSheetMode === 'closed' ? 'translate-y-full' : 'translate-y-0'}`}
          style={{
            transform:
              noteSheetMode !== 'closed' && sheetDragOffset !== 0
                ? `translateY(${Math.max(-60, sheetDragOffset)}px)`
                : undefined,
            transition: sheetDragOffset !== 0 ? 'none' : undefined,
          }}
        >
          {/* Draggable Sheet Top Handle & Header */}
          <div
            onTouchStart={handleSheetDragStart}
            onTouchMove={handleSheetDragMove}
            onTouchEnd={handleSheetDragEnd}
            className="shrink-0 px-5 pt-2.5 pb-3 border-b border-white/10 touch-none"
          >
            <div className="flex justify-center pb-2.5">
              <div className="w-10 h-1 rounded-full bg-white/25" />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    if (isTaskExplicitlySelected) onClearSelectedTask();
                  }}
                  className="text-white font-medium shrink-0"
                >
                  Note
                </button>
                {noteTargetName && (
                  <>
                    <span className="text-white/30 shrink-0">/</span>
                    <span className="text-white/70 font-normal truncate">{noteTargetName}</span>
                  </>
                )}
                {isTaskExplicitlySelected && (
                  <button
                    type="button"
                    onClick={onClearSelectedTask}
                    title="Back to list note"
                    className="p-0.5 text-white/35 active:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setNoteSheetMode((prev) => (prev === 'full' ? 'half' : 'full'))
                  }
                  aria-label={noteSheetMode === 'full' ? 'Exit fullscreen' : 'Fullscreen'}
                  className="p-1.5 text-white/45 active:text-white transition-colors"
                >
                  {noteSheetMode === 'full' ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={closeNoteSheet}
                  aria-label="Close note"
                  className="p-1.5 text-white/45 active:text-white transition-colors"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Live Markdown Editor Body — tapping anywhere focuses keyboard; pulling down from top closes Note (even in fullscreen) */}
          <div
            ref={noteBodyScrollRef}
            onTouchStart={handleNoteBodyTouchStart}
            onTouchMove={handleNoteBodyTouchMove}
            onTouchEnd={handleNoteBodyTouchEnd}
            onTouchCancel={() => {
              noteBodySwipeRef.current = null;
              setSheetDragOffset(0);
            }}
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (!target.closest('button, textarea, [data-md-line="true"]')) {
                noteEditorRef.current?.focusEnd();
              }
            }}
            className="flex-1 overflow-y-auto flex flex-col px-5 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] cursor-text"
          >
            <ObsidianEditor
              ref={noteEditorRef}
              content={noteContent}
              isCenterMode={noteSheetMode === 'full'}
              placeholder={
                noteTargetName
                  ? `Type note for "${noteTargetName}"...`
                  : 'Write markdown note...'
              }
              onChange={handleNoteChange}
            />
          </div>
        </section>
      </div>
    </div>
  );
};
