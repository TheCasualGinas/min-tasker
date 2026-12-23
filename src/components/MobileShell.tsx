import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
import { consumeAndPlayTaskListFlip } from '../utils/flip';
import {
  Trash2,
  FileText,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Search,
  Plus,
  Minus,
  X,
  Maximize2,
  Minimize2,
  ChevronRight,
  CornerDownRight,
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
  Paperclip,
  Pin,
} from 'lucide-react';
import { Attachment, Task, TaskList } from '../types';
import { patchViewState, saveTaskScrollTop } from '../utils/storage';
import { LShapeIcon, FullViewIcon, AnimatedCheckIcon } from './CenterTaskView';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { ObsidianEditor, ObsidianEditorHandle } from './ObsidianEditor';
import { AttachmentSection } from './AttachmentSection';
import {
  flattenTasks,
  isDescendantOrSelf,
  DropPlacement,
  isCompletedList,
  isPinnedList,
  PINNED_LIST_ID,
  PINNED_LIST_NAME,
  isDividerTask,
  getDividerLabel,
  findFirstCompletedIndex,
  ListTaskStats,
  PinnedTaskEntry,
  PinnedListGroup,
} from '../utils/taskTree';

interface MobileShellProps {
  lists: TaskList[];
  allTasks: Task[];
  scopeTasks: Task[];
  activeList: TaskList | null;
  activeListId: string;
  selectedTaskId: string | null;
  selectedTaskForNote: Task | null;
  listStats?: ListTaskStats;
  isTaskExplicitlySelected: boolean;
  drillDownTasks: Task[];
  expandedTaskIds?: Set<string>;
  onExpandedTaskIdsChange?: React.Dispatch<React.SetStateAction<Set<string>>>;
  drawerExpandedIds?: Set<string>;
  onDrawerExpandedIdsChange?: React.Dispatch<React.SetStateAction<Set<string>>>;
  collapsedCompletedIds?: Set<string>;
  onToggleCompletedCollapsed?: (scopeId: string) => void;
  scopedPinnedEntries?: PinnedTaskEntry[];
  pinnedListGroups?: PinnedListGroup[];
  totalPinnedCount?: number;
  collapsedPinnedScopes?: Set<string>;
  onTogglePinnedCollapsed?: (scopeKey: string) => void;
  locatedTaskId?: string | null;
  completingTaskIds?: Set<string>;
  uncheckingTaskIds?: Set<string>;
  exitingTaskIds?: Set<string>;
  initialScrollTop?: number;
  initialNoteSheetMode?: NoteSheetMode;
  initialListsOpen?: boolean;
  initialListsFullscreen?: boolean;
  initialMobileZoom?: number;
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
  onPasteListText?: (rawText: string, parentTaskId?: string | null) => boolean;
  onClearCopiedTask?: () => void;
  onMoveTask?: (taskId: string) => void;
  onTogglePinTask?: (taskId: string) => void;
  onLocateTask?: (taskId: string) => void;
  onUpdateTaskNotes: (notes: string) => void;
  onUpdateListDescription: (listId: string, description: string) => void;
  onAddTaskAttachment?: (taskId: string, attachment: Attachment) => void;
  onDeleteTaskAttachment?: (taskId: string, attachmentId: string) => void;
  onAddListAttachment?: (listId: string, attachment: Attachment) => void;
  onDeleteListAttachment?: (listId: string, attachmentId: string) => void;
  onNotify?: (message: string) => void;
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
  listStats,
  isTaskExplicitlySelected,
  drillDownTasks,
  expandedTaskIds: expandedTaskIdsProp,
  onExpandedTaskIdsChange,
  drawerExpandedIds: drawerExpandedIdsProp,
  onDrawerExpandedIdsChange,
  collapsedCompletedIds,
  onToggleCompletedCollapsed,
  scopedPinnedEntries = [],
  pinnedListGroups = [],
  totalPinnedCount = 0,
  collapsedPinnedScopes,
  onTogglePinnedCollapsed,
  locatedTaskId,
  completingTaskIds,
  uncheckingTaskIds,
  exitingTaskIds,
  initialScrollTop = 0,
  initialNoteSheetMode,
  initialListsOpen,
  initialListsFullscreen,
  initialMobileZoom,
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
  onPasteListText,
  onClearCopiedTask,
  onMoveTask,
  onTogglePinTask,
  onLocateTask,
  onUpdateTaskNotes,
  onUpdateListDescription,
  onAddTaskAttachment,
  onDeleteTaskAttachment,
  onAddListAttachment,
  onDeleteListAttachment,
  onNotify,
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
  const [appVersion, setAppVersion] = useState<string>('1.0.29');

  // Responsive Mobile Zoom (0.75 -> 1.35 via html root font-size so text wraps cleanly without clipping!)
  const clampMobileZoom = (val: number) =>
    Math.round(Math.min(1.35, Math.max(0.75, val)) * 100) / 100;
  const [mobileZoom, setMobileZoom] = useState<number>(() =>
    typeof initialMobileZoom === 'number' && !Number.isNaN(initialMobileZoom)
      ? clampMobileZoom(initialMobileZoom)
      : 1
  );
  const mobileZoomRef = useRef<number>(mobileZoom);
  mobileZoomRef.current = mobileZoom;
  const [zoomToastPercent, setZoomToastPercent] = useState<number | null>(null);
  const zoomToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinchStateRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  const showMobileZoomToast = (z: number) => {
    setZoomToastPercent(Math.round(z * 100));
    if (zoomToastTimerRef.current) clearTimeout(zoomToastTimerRef.current);
    zoomToastTimerRef.current = setTimeout(() => {
      setZoomToastPercent(null);
    }, 900);
  };

  const applyMobileZoom = (nextZoom: number, showToast = true) => {
    const clamped = clampMobileZoom(nextZoom);
    mobileZoomRef.current = clamped;
    setMobileZoom(clamped);
    patchViewState({ mobileZoom: clamped });
    if (showToast) showMobileZoomToast(clamped);
  };

  useEffect(() => {
    const rootPx = Math.round(16 * mobileZoom * 100) / 100;
    document.documentElement.style.fontSize = `${rootPx}px`;
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, [mobileZoom]);

  useEffect(() => {
    return () => {
      if (zoomToastTimerRef.current) clearTimeout(zoomToastTimerRef.current);
    };
  }, []);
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
  const [renamingInPinned, setRenamingInPinned] = useState(false);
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
  const draftInputRef = useRef<HTMLTextAreaElement>(null);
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

  // Direct-DOM GPU compositor refs for 120fps zero-re-render drawer & note sliding!
  const listsOverlayRef = useRef<HTMLDivElement>(null);
  const listsPanelRef = useRef<HTMLElement>(null);
  const noteOverlayRef = useRef<HTMLDivElement>(null);
  const notePanelRef = useRef<HTMLElement>(null);

  const applyListsDom = (openProgress: number, animated: boolean) => {
    const p = Math.max(0, Math.min(1, openProgress));
    const overlay = listsOverlayRef.current;
    const panel = listsPanelRef.current;
    if (overlay) {
      overlay.style.transition = animated ? 'opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      overlay.style.opacity = String(p);
      overlay.style.pointerEvents = p > 0.02 ? 'auto' : 'none';
    }
    if (panel) {
      panel.style.transition = animated ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      panel.style.transform = `translate3d(${-(1 - p) * 100}%, 0, 0)`;
    }
  };

  const applyNoteDom = (openProgress: number, animated: boolean) => {
    const p = Math.max(0, Math.min(1, openProgress));
    const overlay = noteOverlayRef.current;
    const panel = notePanelRef.current;
    if (overlay) {
      overlay.style.transition = animated ? 'opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      overlay.style.opacity = String(p);
      overlay.style.pointerEvents = p > 0.02 ? 'auto' : 'none';
    }
    if (panel) {
      panel.style.transition = animated ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
      panel.style.transform = `translate3d(${(1 - p) * 100}%, 0, 0)`;
    }
  };

  // Sync Lists drawer & Note panel GPU layers when React state toggles (immune to mid-drag re-renders!)
  const listsMountedRef = useRef(false);
  useEffect(() => {
    applyListsDom(isListsOpen ? 1 : 0, listsMountedRef.current);
    listsMountedRef.current = true;
  }, [isListsOpen]);

  const noteMountedRef = useRef(false);
  useEffect(() => {
    applyNoteDom(noteSheetMode !== 'closed' ? 1 : 0, noteMountedRef.current);
    noteMountedRef.current = true;
  }, [noteSheetMode]);

  // Listen to Android App Shortcuts & Home Screen Widget quick actions (add-task / add-note)
  const handleQuickActionRef = useRef<(action: string) => void>(() => {});
  handleQuickActionRef.current = (action: string) => {
    if (action === 'add-task') {
      setIsListsOpen(false);
      setIsListsFullscreen(false);
      setNoteSheetMode('closed');
      setActiveActionTaskId(null);
      if (isCompletedList(activeListId) || isPinnedList(activeListId)) {
        const firstNormal = lists.find((l) => !isCompletedList(l));
        if (firstNormal) onSelectList(firstNormal.id);
      }
      setTimeout(() => {
        const input = draftInputRef.current;
        if (input) {
          input.focus({ preventScroll: true });
        }
      }, 120);
    } else if (action === 'add-note') {
      setIsListsOpen(false);
      setIsListsFullscreen(false);
      setActiveActionTaskId(null);
      onSelectTask(null);
      setNoteSheetMode('half');
      setTimeout(() => {
        noteEditorRef.current?.focusEnd();
      }, 260);
    }
  };

  useEffect(() => {
    let unsubQuick: (() => void) | undefined;
    if (window.electronAPI?.onQuickAction) {
      unsubQuick = window.electronAPI.onQuickAction((action) => {
        handleQuickActionRef.current(action);
      });
    }
    if (window.electronAPI?.consumePendingQuickAction) {
      window.electronAPI.consumePendingQuickAction().then((pending) => {
        if (pending) {
          handleQuickActionRef.current(pending);
        }
      });
    }
    return () => {
      if (unsubQuick) unsubQuick();
    };
  }, []);

  // Keep Android Home Screen Tasks Widget synced with the active list & pending tasks
  useEffect(() => {
    if (!window.electronAPI?.updateWidgetState) return;
    const widgetListName = activeList?.name || 'Min Tasker';
    const rootListTasks = allTasks
      .filter((t) => t.listId === activeListId && !isDividerTask(t) && !t.completed)
      .slice(0, 6)
      .map((t) => t.title);
    window.electronAPI.updateWidgetState(widgetListName, rootListTasks);
  }, [activeList?.name, activeListId, allTasks]);

  // Direct-DOM gesture refs (zero setState during touchmove = 120fps butter-smooth sliding!)
  const swipeStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    startedOnBlank: boolean;
    atTop: boolean;
    mode: null | 'pull' | 'open-lists' | 'open-note' | 'scroll';
    lastProgress: number;
  } | null>(null);

  const drawerSwipeRef = useRef<{
    x: number;
    y: number;
    time: number;
    locked: null | 'h' | 'v';
    lastDx: number;
  } | null>(null);
  const justDraggedListsOverlayRef = useRef(false);

  const notePanelSwipeRef = useRef<{
    x: number;
    y: number;
    time: number;
    locked: null | 'h' | 'v';
    lastDx: number;
  } | null>(null);
  const justDraggedNoteOverlayRef = useRef(false);
  const noteBodyScrollRef = useRef<HTMLDivElement>(null);

  // Multi-tap gesture state (1 tap: rename/expand, 2 quick taps: icon toolbar, 3 quick taps: Divider line!)
  // Right->Left swipe ANYWHERE on screen slides open the Note panel; Left->Right anywhere opens Lists!
  const justSwipedMainRef = useRef(false);
  const tapStateRef = useRef<{
    targetKey: string;
    count: number;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);

  const clearPendingTap = () => {
    if (tapStateRef.current?.timer) {
      clearTimeout(tapStateRef.current.timer);
    }
    tapStateRef.current = null;
  };

  useEffect(() => {
    return () => {
      clearPendingTap();
    };
  }, []);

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
  const isPinnedView = Boolean(isPinnedList(activeListId) && !isDrilledDown);
  const activeListName = isPinnedList(activeListId)
    ? PINNED_LIST_NAME
    : activeList?.name || 'Tasks';
  const isLockedCompletedView = Boolean(isCompletedList(activeListId) && !isDrilledDown);
  const isReadOnlyRootView = isLockedCompletedView || isPinnedView;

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

  // Play smooth FLIP vertical slide whenever tasks/subtasks reorder or archive/restore
  useLayoutEffect(() => {
    consumeAndPlayTaskListFlip(taskStreamRef.current);
  }, [scopeTasks]);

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
      const t1 = setTimeout(scrollOnce, 80);
      const t2 = setTimeout(scrollOnce, 380);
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
    const input = document.getElementById(`mobile-inline-subtask-${parentTaskId}`) as HTMLTextAreaElement | null;
    if (input) {
      input.focus({ preventScroll: true });
      scrollElementIntoView(input);
    }
    setTimeout(() => {
      const el = document.getElementById(`mobile-inline-subtask-${parentTaskId}`) as HTMLTextAreaElement | null;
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
      if (document.querySelector('[data-attachment-lightbox="true"]')) {
        window.dispatchEvent(new CustomEvent('mintasker:close-lightbox'));
        return;
      }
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

      clearPendingTap();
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

    // If a bullet/dash/numbered list landed via an IME that bypassed onPaste, still convert into "Pasted Tasks"
    if (onPasteListText?.(trimmed)) {
      if (inputEl) inputEl.blur();
      return true;
    }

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

    const inputEl = document.getElementById(`mobile-inline-subtask-${parentId}`) as HTMLTextAreaElement | null;
    const rawValue = inputEl ? inputEl.value : inlineSubtaskTextRef.current;
    const trimmed = rawValue.trim();

    inlineSubtaskTextRef.current = '';
    setInlineSubtaskText('');
    if (inputEl) inputEl.value = '';

    if (trimmed) {
      // If a bullet/dash/numbered list landed via IME, convert into "Pasted Tasks" under parentId
      if (onPasteListText?.(trimmed, parentId)) {
        inlineSubtaskParentRef.current = null;
        setInlineSubtaskParentId(null);
        return;
      }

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
          const el = document.getElementById(`mobile-inline-subtask-${parentId}`) as HTMLTextAreaElement | null;
          if (el) {
            el.value = '';
            el.focus({ preventScroll: true });
            scrollElementIntoView(el);
          }
        });
        setTimeout(() => {
          const el = document.getElementById(`mobile-inline-subtask-${parentId}`) as HTMLTextAreaElement | null;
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

  const handleDraftKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' || e.keyCode === 13) {
      e.preventDefault();
      commitDraftIfAny(e.shiftKey, !e.shiftKey);
    } else if (e.key === 'Escape') {
      draftInputRef.current?.blur();
    }
  };

  const closeNoteSheet = () => {
    setNoteSheetMode('closed');
    applyNoteDom(0, true);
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

  // Multi-tap state machine on any task/subtask row:
  // - Single tap: expand/collapse subtasks (no accidental rename!)
  // - Quick double tap: toggle uniform icon action toolbar (includes Rename)!
  // - Quick triple tap: insert Divider line right below (instant 0ms on 3rd tap)!
  const handleTaskRowTap = (task: Task, hasChildren: boolean) => {
    const key = `row:${task.id}`;
    const prev = tapStateRef.current;
    let nextCount = 1;
    if (prev && prev.targetKey === key) {
      if (prev.timer) clearTimeout(prev.timer);
      nextCount = prev.count + 1;
    } else {
      clearPendingTap();
      nextCount = 1;
    }

    if (nextCount >= 3) {
      tapStateRef.current = null;
      setActiveActionTaskId(null);
      if (!isReadOnlyRootView && onInsertDivider) {
        onInsertDivider(task.id, 'after');
        if (navigator.vibrate) {
          try {
            navigator.vibrate(14);
          } catch {}
        }
      }
      return;
    }

    if (nextCount === 2) {
      const timer = setTimeout(() => {
        tapStateRef.current = null;
        setActiveActionTaskId((cur) => (cur === task.id ? null : task.id));
        if (navigator.vibrate) {
          try {
            navigator.vibrate(8);
          } catch {}
        }
      }, 220);
      tapStateRef.current = { targetKey: key, count: 2, timer };
      return;
    }

    const wasActionOpenOnThis = activeActionTaskId === task.id;
    const timer = setTimeout(() => {
      tapStateRef.current = null;
      if (wasActionOpenOnThis) {
        setActiveActionTaskId(null);
        return;
      }
      if (activeActionTaskId) {
        setActiveActionTaskId(null);
      }
      if (hasChildren) {
        toggleExpand(task.id);
      }
    }, 230);
    tapStateRef.current = { targetKey: key, count: 1, timer };
  };

  // Multi-tap state machine on Divider lines:
  // - Single tap: close toolbar if open (no accidental rename)
  // - Quick double tap: toggle divider toolbar (Rename / Move / Delete)
  // - Quick triple tap: insert another divider right below
  const handleDividerRowTap = (divider: Task) => {
    const key = `div:${divider.id}`;
    const prev = tapStateRef.current;
    let nextCount = 1;
    if (prev && prev.targetKey === key) {
      if (prev.timer) clearTimeout(prev.timer);
      nextCount = prev.count + 1;
    } else {
      clearPendingTap();
      nextCount = 1;
    }

    if (nextCount >= 3) {
      tapStateRef.current = null;
      setActiveActionTaskId(null);
      if (!isReadOnlyRootView && onInsertDivider) {
        onInsertDivider(divider.id, 'after');
        if (navigator.vibrate) {
          try {
            navigator.vibrate(14);
          } catch {}
        }
      }
      return;
    }

    if (nextCount === 2) {
      const timer = setTimeout(() => {
        tapStateRef.current = null;
        setActiveActionTaskId((cur) => (cur === divider.id ? null : divider.id));
        if (navigator.vibrate) {
          try {
            navigator.vibrate(8);
          } catch {}
        }
      }, 220);
      tapStateRef.current = { targetKey: key, count: 2, timer };
      return;
    }

    const timer = setTimeout(() => {
      tapStateRef.current = null;
      if (activeActionTaskId) {
        setActiveActionTaskId(null);
      }
    }, 230);
    tapStateRef.current = { targetKey: key, count: 1, timer };
  };

  // Main screen gestures (direct-DOM 120fps GPU tracking + 2-finger pinch-to-zoom):
  // - 2-finger pinch: live responsive rem zoom (75% - 135%, zero hidden/clipped info!)
  // - Left -> Right ANYWHERE (even on task rows!): 120fps live-drag Lists drawer open from left!
  // - Right -> Left ANYWHERE (even on task rows!): 120fps live-drag Note panel open from right!
  // - Pull Down from top: Pull-to-Refresh (reloads Syncthing files & checks updates)
  const getDrawerWidthPx = () => Math.min(330, Math.round((window.innerWidth || 390) * 0.82));
  const getNoteWidthPx = () => Math.min(360, Math.round((window.innerWidth || 390) * 0.86));

  const handleMainTouchStart = (e: React.TouchEvent) => {
    // 2-finger pinch-to-zoom anywhere on mobile
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (dist > 15) {
        pinchStateRef.current = { startDist: dist, startZoom: mobileZoomRef.current };
        swipeStartRef.current = null;
        clearPendingTap();
        applyListsDom(isListsOpen ? 1 : 0, false);
        applyNoteDom(noteSheetMode !== 'closed' ? 1 : 0, false);
        if (!isRefreshingRef.current) setPullDistance(0);
      }
      return;
    }

    if (e.touches.length !== 1 || dragStateRef.current || isListsOpen || noteSheetMode !== 'closed') return;
    const t = e.touches[0];
    const target = e.target as HTMLElement;
    const container = taskStreamRef.current;
    const atTop = !container || container.scrollTop <= 1;
    const startedOnBlank =
      !!target.closest('main') &&
      !target.closest('[data-task-row="true"], button, input, textarea');

    swipeStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      time: Date.now(),
      startedOnBlank,
      atTop,
      mode: null,
      lastProgress: 0,
    };
    pullTriggeredHapticRef.current = false;
  };

  const handleMainTouchMove = (e: React.TouchEvent) => {
    // Active 2-finger pinch zoom
    if (e.touches.length === 2 && pinchStateRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      if (dist > 15) {
        const nextZoom = clampMobileZoom(pinchStateRef.current.startZoom * (dist / pinchStateRef.current.startDist));
        if (Math.abs(nextZoom - mobileZoomRef.current) >= 0.01) {
          mobileZoomRef.current = nextZoom;
          setMobileZoom(nextZoom);
          showMobileZoomToast(nextZoom);
        }
      }
      return;
    }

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

    if (!start.mode && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      if (dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        // Left -> Right ANYWHERE opens Lists drawer!
        start.mode = 'open-lists';
        clearPendingTap();
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        pendingPressRef.current = null;
      } else if (dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        // Right -> Left ANYWHERE opens Note panel!
        start.mode = 'open-note';
        clearPendingTap();
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        pendingPressRef.current = null;
      } else if (start.atTop && scrollTop <= 1 && dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        start.mode = 'pull';
        clearPendingTap();
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
        pendingPressRef.current = null;
      } else {
        start.mode = 'scroll';
      }
    }

    if (start.mode === 'open-lists') {
      const progress = Math.max(0, Math.min(1, dx / getDrawerWidthPx()));
      start.lastProgress = progress;
      applyListsDom(progress, false);
      return;
    }

    if (start.mode === 'open-note') {
      const progress = Math.max(0, Math.min(1, -dx / getNoteWidthPx()));
      start.lastProgress = progress;
      applyNoteDom(progress, false);
      return;
    }

    if (start.mode === 'pull') {
      if (dy > 8 && scrollTop <= 1) {
        const damped = Math.min(82, (dy - 8) * 0.48);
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
    }
  };

  const handleMainTouchEnd = (e: React.TouchEvent) => {
    if (pinchStateRef.current) {
      if (e.touches.length < 2) {
        pinchStateRef.current = null;
        patchViewState({ mobileZoom: mobileZoomRef.current });
      }
      return;
    }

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
    const dt = Math.max(1, Date.now() - start.time);
    const vx = dx / dt;

    if (start.mode === 'open-lists') {
      justSwipedMainRef.current = true;
      setTimeout(() => {
        justSwipedMainRef.current = false;
      }, 220);
      if (start.lastProgress >= 0.2 || vx >= 0.28) {
        commitDraftIfAny(false);
        commitInlineSubtaskIfAny('close');
        applyListsDom(1, true);
        setIsListsOpen(true);
      } else {
        applyListsDom(0, true);
      }
      return;
    }

    if (start.mode === 'open-note') {
      justSwipedMainRef.current = true;
      setTimeout(() => {
        justSwipedMainRef.current = false;
      }, 220);
      if (start.lastProgress >= 0.2 || vx <= -0.28) {
        applyNoteDom(1, true);
        openNoteHalf(null);
      } else {
        applyNoteDom(0, true);
      }
    }
  };

  // Lists Drawer overlay (BOTH inside panel AND dark backdrop outside panel!): 120fps direct-DOM swipe Right -> Left to close!
  const handleDrawerTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1 || dragStateRef.current) return;
    drawerSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: Date.now(), locked: null, lastDx: 0 };
  };

  const handleDrawerTouchMove = (e: React.TouchEvent) => {
    const start = drawerSwipeRef.current;
    if (!start || e.touches.length !== 1 || dragStateRef.current) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (!start.locked && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      start.locked = dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.1 ? 'h' : 'v';
    }
    if (start.locked === 'h') {
      const clampedDx = Math.min(0, dx);
      start.lastDx = clampedDx;
      const width = isListsFullscreen ? (window.innerWidth || 390) : getDrawerWidthPx();
      const progress = Math.max(0, Math.min(1, 1 + clampedDx / Math.max(1, width)));
      applyListsDom(progress, false);
    }
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent) => {
    const start = drawerSwipeRef.current;
    drawerSwipeRef.current = null;
    if (!start || start.locked !== 'h' || e.changedTouches.length !== 1 || dragStateRef.current) {
      return;
    }
    justDraggedListsOverlayRef.current = true;
    setTimeout(() => {
      justDraggedListsOverlayRef.current = false;
    }, 220);

    const dragX = start.lastDx;
    const dt = Math.max(1, Date.now() - start.time);
    const vx = dragX / dt;
    if (dragX < -45 || vx < -0.28) {
      applyListsDom(0, true);
      setIsListsOpen(false);
      setIsListsFullscreen(false);
    } else {
      applyListsDom(1, true);
    }
  };

  // Right-Side Note Panel overlay (BOTH inside panel AND dark backdrop outside panel!): 120fps direct-DOM swipe Left -> Right to close!
  const handleNotePanelTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    notePanelSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, time: Date.now(), locked: null, lastDx: 0 };
  };

  const handleNotePanelTouchMove = (e: React.TouchEvent) => {
    const start = notePanelSwipeRef.current;
    if (!start || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (!start.locked && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      start.locked = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.1 ? 'h' : 'v';
    }
    if (start.locked === 'h') {
      const clampedDx = Math.max(0, dx);
      start.lastDx = clampedDx;
      const width = noteSheetMode === 'full' ? (window.innerWidth || 390) : getNoteWidthPx();
      const progress = Math.max(0, Math.min(1, 1 - clampedDx / Math.max(1, width)));
      applyNoteDom(progress, false);
    }
  };

  const handleNotePanelTouchEnd = (e: React.TouchEvent) => {
    const start = notePanelSwipeRef.current;
    notePanelSwipeRef.current = null;
    if (!start || start.locked !== 'h' || e.changedTouches.length !== 1) return;

    justDraggedNoteOverlayRef.current = true;
    setTimeout(() => {
      justDraggedNoteOverlayRef.current = false;
    }, 220);

    const dragX = start.lastDx;
    const dt = Math.max(1, Date.now() - start.time);
    const vx = dragX / dt;
    if (dragX > 45 || vx > 0.28) {
      closeNoteSheet();
    } else {
      applyNoteDom(1, true);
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
    flushSync(() => {
      setRenamingInPinned(false);
      setRenamingTaskId(targetTask.id);
      setRenameTaskValue(targetTask.title);
      setActiveActionTaskId(null);
    });
    const input = document.getElementById(`mobile-rename-task-${targetTask.id}`) as HTMLTextAreaElement | null;
    if (input) {
      input.focus({ preventScroll: true });
      input.selectionStart = input.selectionEnd = input.value.length;
      scrollElementIntoView(input);
    }
  };

  const handleSaveTaskRename = (taskId: string, allowEmpty = false) => {
    if (renamingTaskIdRef.current !== taskId) return;
    const trimmed = renameTaskValueRef.current.trim();
    if (trimmed || allowEmpty) onRenameTask(taskId, trimmed);
    renamingTaskIdRef.current = null;
    setRenamingTaskId(null);
    setRenamingInPinned(false);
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
      setRenamingInPinned(false);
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
                style={{ paddingLeft: `${Math.min(depth, 5) * 14 + 6}px` }}
                className={`flex items-center justify-between pr-1 rounded-xl transition-colors ${
                  isCurrentlyDrilled
                    ? 'bg-white/[0.08] text-white'
                    : 'text-white/55'
                }`}
              >
                {/* Tap row: expand/collapse nested subtasks (or open leaf task if no subtasks) */}
                <div
                  onClick={() => {
                    if (hasChildren) {
                      toggleDrawerExpand(node.id);
                    } else {
                      onSelectListAndDrillDown(listId, node.id);
                      setIsListsOpen(false);
                      setIsListsFullscreen(false);
                    }
                  }}
                  className="flex items-center gap-1.5 flex-1 min-w-0 py-2.5 pr-2 cursor-pointer active:text-white transition-colors"
                >
                  <LShapeIcon className="w-3 h-3 text-white/30 shrink-0" />
                  {hasChildren ? (
                    <ChevronRight
                      className={`w-3.5 h-3.5 text-white/35 shrink-0 transition-transform duration-200 ${
                        isNodeExpanded ? 'rotate-90 text-white/75' : ''
                      }`}
                    />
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
                  {hasChildren && (
                    <span className="text-[11px] font-sans font-light text-white/30 shrink-0 ml-1">
                      {children.length}
                    </span>
                  )}
                </div>

                {/* Dedicated Go-to-task arrow button */}
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectListAndDrillDown(listId, node.id);
                    setIsListsOpen(false);
                    setIsListsFullscreen(false);
                  }}
                  aria-label={`Open ${node.title}`}
                  className="w-10 h-9 ml-1 rounded-xl flex items-center justify-center text-white/40 active:text-white active:bg-white/10 active:scale-90 transition-all shrink-0"
                >
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </button>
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
    const firstCompletedIdx = findFirstCompletedIndex(subtasks);
    const activeSubtasks = firstCompletedIdx === -1 ? subtasks : subtasks.slice(0, firstCompletedIdx);
    const completedSubtasks = firstCompletedIdx === -1 ? [] : subtasks.slice(firstCompletedIdx);
    const completedRealCount = completedSubtasks.filter((c) => !isDividerTask(c)).length;
    const isCompletedHidden = Boolean(collapsedCompletedIds?.has(parentTask.id));

    const renderAddSubtaskControl = () =>
      hasInlineInput ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            commitInlineSubtaskIfAny('next-sibling');
          }}
          onClick={(e) => e.stopPropagation()}
          className="flex items-start gap-2.5 py-1.5 pr-2 animate-task-in"
          style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 6}px` }}
        >
          <div className="h-6 flex items-center justify-center shrink-0">
            <LShapeIcon className="w-3.5 h-3.5 text-white/45 shrink-0" />
          </div>
          <div className="h-6 flex items-center justify-center shrink-0">
            <div className="w-[18px] h-[18px] rounded-full border-[1.75px] border-white/40 shrink-0" />
          </div>
          <AutoResizeTextarea
            id={`mobile-inline-subtask-${parentTask.id}`}
            enterKeyHint="enter"
            autoFocus
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            value={inlineSubtaskText}
            onChange={(e) => {
              const val = e.target.value;
              // Preserves newlines when Android Gboard clipboard history inserts via IME.commitText!
              if (val.includes('\n')) {
                if (onPasteListText?.(val, parentTask.id)) {
                  inlineSubtaskTextRef.current = '';
                  setInlineSubtaskText('');
                  inlineSubtaskParentRef.current = null;
                  setInlineSubtaskParentId(null);
                  return;
                }
                // Single trailing newline from Android soft Enter key -> commit & advance to next subtask
                if (val.endsWith('\n') && val.indexOf('\n') === val.length - 1) {
                  const clean = val.slice(0, -1);
                  inlineSubtaskTextRef.current = clean;
                  e.target.value = clean;
                  commitInlineSubtaskIfAny('next-sibling');
                  return;
                }
              }
              inlineSubtaskTextRef.current = val;
              setInlineSubtaskText(val);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData?.getData('text/plain') || '';
              if (pasted && onPasteListText?.(pasted, parentTask.id)) {
                e.preventDefault();
                inlineSubtaskTextRef.current = '';
                setInlineSubtaskText('');
                inlineSubtaskParentRef.current = null;
                setInlineSubtaskParentId(null);
              }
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
              }
            }}
            onBlur={() => {
              if (Date.now() < keepSubtaskFocusUntilRef.current) {
                const el = document.getElementById(`mobile-inline-subtask-${parentTask.id}`) as HTMLTextAreaElement | null;
                if (el) {
                  el.focus({ preventScroll: true });
                  scrollElementIntoView(el);
                }
                return;
              }
              commitInlineSubtaskIfAny('close');
            }}
            placeholder="New subtask..."
            className="flex-1 bg-transparent border-b border-white/35 focus:border-white/70 text-white placeholder-white/30 text-[0.9375rem] leading-6 py-0.5 focus:outline-none tracking-[0.018em] [word-spacing:0.12em]"
          />
          <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">
            Add
          </button>
          {inlineSubtaskText.trim().length > 0 && (
            <div className="h-6 flex items-center justify-center shrink-0">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => commitInlineSubtaskIfAny('child')}
                title="Save and add nested subtask"
                className="p-1 text-white/50 active:text-white shrink-0"
              >
                <CornerDownRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </form>
      ) : isExpanded && subtasks.length > 0 ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openInlineSubtaskInput(parentTask.id);
          }}
          style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 6}px` }}
          aria-label="Add new subtask"
          className="w-full flex items-center gap-2.5 py-2 pr-3 text-white/30 active:text-white/75 active:scale-[0.99] transition-all"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <div className="flex-1 h-[1px] bg-white/15" />
        </button>
      ) : null;

    const renderSubtaskNode = (st: Task, subIndex: number) => {
            const isDivider = isDividerTask(st);
            const isRenaming = !isDivider && renamingTaskId === st.id && !renamingInPinned;
            const hasChildren = !isDivider && (st.subtasks || []).length > 0;
            const hasChildInput = !isDivider && inlineSubtaskParentId === st.id;
            const isActionsOpen = activeActionTaskId === st.id;
            const isCompleting = Boolean(completingTaskIds?.has(st.id));
            const isUnchecking = Boolean(uncheckingTaskIds?.has(st.id));
            const isExiting = Boolean(exitingTaskIds?.has(st.id));
            const visualCompleted = isUnchecking ? false : st.completed || isCompleting;
            const isBeingDragged =
              dragState?.kind === 'tree-task' && dragState.taskId === st.id;
            const dropPlacement =
              dragState?.kind === 'tree-task' &&
              dragState.treeDropTarget &&
              'taskId' in dragState.treeDropTarget &&
              dragState.treeDropTarget.taskId === st.id
                ? dragState.treeDropTarget.placement
                : null;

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
                    onClick={(e) => {
                      e.stopPropagation();
                      if (justDraggedRef.current || justSwipedMainRef.current || isRenamingDivider) return;
                      handleDividerRowTap(st);
                    }}
                    style={{
                      paddingLeft: `${Math.min(depth, 4) * 18 + 6}px`,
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
                          className="bg-transparent text-left text-[0.656rem] font-normal text-white/65 placeholder-white/25 tracking-wide leading-tight mb-1 focus:outline-none w-full"
                        />
                      ) : dividerLabel ? (
                        <span className="text-left text-[0.656rem] font-normal text-white/30 tracking-wide leading-tight mb-1 truncate">
                          {dividerLabel}
                        </span>
                      ) : null}
                      <div className="w-full h-[1px] bg-white/25" />
                    </div>
                  </div>
                  {isActionsOpen && !isRenamingDivider && (
                    <div
                      className="flex items-center gap-2.5 py-1.5 pb-2 pr-2 animate-app-in flex-wrap"
                      style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 26}px` }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startRenamingDivider(st);
                        }}
                        aria-label="Name divider"
                        className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <Pencil className="w-[17px] h-[17px]" strokeWidth={1.75} />
                      </button>
                      {onMoveTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveActionTaskId(null);
                            onMoveTask(st.id);
                          }}
                          aria-label="Move divider"
                          className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                        >
                          <FolderInput className="w-[17px] h-[17px]" strokeWidth={1.75} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onDeleteTask(st.id);
                        }}
                        aria-label="Delete divider"
                        className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/60 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <Trash2 className="w-[17px] h-[17px]" strokeWidth={1.75} />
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
                data-flip-id={st.id}
                className={`flex flex-col relative mx-0.5 animate-task-in ${
                  isBeingDragged ? 'opacity-30' : ''
                }`}
              >
                <div
                  className={`flex flex-col transition-all duration-[220ms] ease-out ${
                    isExiting ? 'opacity-0 translate-y-3 pointer-events-none' : 'opacity-100 translate-y-0'
                  }`}
                >
                {dropPlacement === 'before' && (
                  <div
                    className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                    style={{ marginLeft: `${Math.min(depth, 4) * 18 + 6}px`, marginRight: '8px' }}
                  />
                )}
                <div
                  data-origin-task-id={st.id}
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
                  onClick={(e) => {
                    e.stopPropagation();
                    if (justDraggedRef.current || justSwipedMainRef.current || isRenaming) return;
                    handleTaskRowTap(st, hasChildren);
                  }}
                  className={`flex items-start justify-between py-1.5 pr-2 rounded-2xl transition-colors ${
                    locatedTaskId === st.id ? 'animate-locate-flash' : ''
                  } ${
                    dropPlacement === 'inside'
                      ? 'border border-white/60 bg-white/[0.06]'
                      : 'active:bg-white/[0.04]'
                  }`}
                  style={{
                    paddingLeft: `${Math.min(depth, 4) * 18 + 6}px`,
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
                        className={`relative w-5 h-5 rounded-full border-[1.75px] flex items-center justify-center shrink-0 transition-all duration-[250ms] active:scale-90 ${
                          visualCompleted
                            ? 'bg-white/30 border-transparent text-black/90'
                            : 'border-white/50 bg-transparent'
                        } ${isUnchecking ? 'animate-uncheck-pop' : ''}`}
                      >
                        {isCompleting && (
                          <span className="pointer-events-none absolute inset-0 rounded-full border border-white/45 animate-check-ring" />
                        )}
                        {visualCompleted ? (
                          <AnimatedCheckIcon className="w-3 h-3" animate={isCompleting} />
                        ) : hasChildren ? (
                          <span className="w-2 h-2 rounded-full border-[1.25px] border-white/25 pointer-events-none" />
                        ) : null}
                      </button>
                    </div>

                    {isRenaming ? (
                      <AutoResizeTextarea
                        id={`mobile-rename-task-${st.id}`}
                        autoFocus
                        placeCaretAtEnd
                        enterKeyHint="done"
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        value={renameTaskValue}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw.includes('\n')) {
                            const clean = raw.replace(/\r?\n/g, ' ').trim();
                            renameTaskValueRef.current = clean;
                            setRenameTaskValue(clean);
                            handleSaveTaskRename(st.id);
                            return;
                          }
                          renameTaskValueRef.current = raw;
                          setRenameTaskValue(raw);
                        }}
                        onKeyDown={(e) => handleRenameTaskKeyDown(e, st, subtasks, subIndex)}
                        onBlur={() => handleSaveTaskRename(st.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-transparent border-b border-white text-white text-[0.9375rem] leading-6 font-normal [word-spacing:0.12em] tracking-[0.018em] focus:outline-none w-full"
                      />
                    ) : (
                      <span
                        className={`text-[0.9375rem] font-normal break-words whitespace-normal leading-6 [word-spacing:0.12em] tracking-[0.018em] transition-all duration-300 ${
                          visualCompleted ? 'line-through text-white/30' : 'text-white/75'
                        }`}
                      >
                        {st.title}
                        {st.pinned && (
                          <span className="inline-flex items-center ml-1.5 text-white/35 align-middle">
                            <Pin className="w-3 h-3 inline shrink-0" strokeWidth={1.75} />
                          </span>
                        )}
                        {st.notes && st.notes.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              clearPendingTap();
                              openNoteHalf(st.id);
                            }}
                            className="inline-flex items-center ml-1.5 text-white/45 active:text-white align-middle p-0.5"
                          >
                            <FileText className="w-3.5 h-3.5 inline shrink-0" />
                          </button>
                        )}
                        {st.attachments && st.attachments.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              clearPendingTap();
                              openNoteHalf(st.id);
                            }}
                            className="inline-flex items-center ml-1 text-white/45 active:text-white align-middle p-0.5"
                          >
                            <Paperclip className="w-3.5 h-3.5 inline shrink-0" />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                {/* Uniform icon-only action toolbar for subtask (double-tap) */}
                {isActionsOpen && (
                  <div
                    className="flex items-center justify-between gap-1.5 py-2 pb-2.5 pr-2 animate-toolbar-in flex-wrap"
                    style={{ paddingLeft: `${Math.min(depth, 3) * 14 + 20}px` }}
                  >
                    {!isLockedCompletedView && onTogglePinTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onTogglePinTask(st.id);
                        }}
                        aria-label={st.pinned ? 'Unpin' : 'Pin'}
                        className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
                          st.pinned
                            ? 'border-white/60 text-white bg-white/10'
                            : 'border-white/20 text-white/75 active:text-white active:border-white/55 active:bg-white/10'
                        }`}
                      >
                        <Pin
                          className="w-[17px] h-[17px]"
                          strokeWidth={1.75}
                          fill={st.pinned ? 'currentColor' : 'none'}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        openInlineSubtaskInput(st.id);
                      }}
                      aria-label="Add subtask"
                      className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <CornerDownRight className="w-[17px] h-[17px]" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        openNoteHalf(st.id);
                      }}
                      aria-label="Note"
                      className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <FileText className="w-[17px] h-[17px]" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        onDrillDown(st.id);
                      }}
                      aria-label="Open view"
                      className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <FullViewIcon className="w-[17px] h-[17px]" />
                    </button>
                    {onCopyTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onCopyTask(st.id);
                        }}
                        aria-label="Copy"
                        className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <Copy className="w-[17px] h-[17px]" strokeWidth={1.75} />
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
                        aria-label="Move"
                        className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <FolderInput className="w-[17px] h-[17px]" strokeWidth={1.75} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        renamingTaskIdRef.current = st.id;
                        renameTaskValueRef.current = st.title;
                        setRenamingInPinned(false);
                        setRenamingTaskId(st.id);
                        setRenameTaskValue(st.title);
                        setActiveActionTaskId(null);
                      }}
                      aria-label="Rename"
                      className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <Pencil className="w-[17px] h-[17px]" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        onDeleteTask(st.id);
                      }}
                      aria-label="Delete"
                      className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/60 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <Trash2 className="w-[17px] h-[17px]" strokeWidth={1.75} />
                    </button>
                  </div>
                )}

                {dropPlacement === 'after' && (
                  <div
                    className="h-[2px] bg-white/80 rounded-full my-0.5 pointer-events-none"
                    style={{ marginLeft: `${Math.min(depth, 4) * 18 + 6}px`, marginRight: '8px' }}
                  />
                )}

                {(hasChildren || hasChildInput) && renderSubtasks(st, depth + 1)}
                </div>
              </div>
            );
    };

    return (
      <div
        className={`accordion-wrapper ${
          isExpanded ? 'accordion-open pt-1.5 pb-1' : 'accordion-closed'
        }`}
      >
        <div className="accordion-inner space-y-1">
          {activeSubtasks.map((st, idx) => renderSubtaskNode(st, idx))}

          {/* Add subtask bar / inline input right with active tasks (above Completed toggle!) */}
          {renderAddSubtaskControl()}

          {/* Single-line TickTick-style Hide/Show Completed toggle */}
          {completedSubtasks.length > 0 && (
            <div className="flex flex-col pt-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  clearPendingTap();
                  onToggleCompletedCollapsed?.(parentTask.id);
                }}
                style={{ paddingLeft: `${Math.min(depth, 4) * 18 + 6}px` }}
                className="w-full flex items-center gap-1.5 py-2 pr-3 text-white/35 active:text-white/75 transition-colors select-none"
              >
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                    isCompletedHidden ? '' : 'rotate-90'
                  }`}
                  strokeWidth={1.75}
                />
                <span className="text-[0.72rem] font-normal tracking-wide shrink-0">
                  {isCompletedHidden ? 'Completed' : 'Hide completed'}
                </span>
                <span className="text-[0.72rem] font-normal tabular-nums text-white/25 shrink-0">
                  {completedRealCount}
                </span>
                <div className="flex-1 h-[1px] bg-white/15 ml-1" />
              </button>
              <div
                className={`accordion-wrapper ${
                  isCompletedHidden ? 'accordion-closed' : 'accordion-open pt-0.5'
                }`}
              >
                <div className="accordion-inner space-y-1">
                  {completedSubtasks.map((st, idx) =>
                    renderSubtaskNode(st, firstCompletedIdx + idx)
                  )}
                </div>
              </div>
            </div>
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
    : isPinnedView
    ? PINNED_LIST_NAME
    : activeList?.name || '';
  const noteContent = isTaskNoteMode
    ? selectedTaskForNote?.notes || ''
    : activeList?.description || '';
  const noteAttachments = isTaskNoteMode
    ? selectedTaskForNote?.attachments || []
    : activeList?.attachments || [];

  const handleNoteChange = (newText: string) => {
    if (isTaskNoteMode && selectedTaskForNote) {
      onUpdateTaskNotes(newText);
    } else if (activeList) {
      onUpdateListDescription(activeList.id, newText);
    }
  };

  const handleAddNoteAttachment = (attachment: Attachment) => {
    if (isTaskNoteMode && selectedTaskForNote) {
      onAddTaskAttachment?.(selectedTaskForNote.id, attachment);
    } else if (activeList) {
      onAddListAttachment?.(activeList.id, attachment);
    }
  };

  const handleDeleteNoteAttachment = (attachmentId: string) => {
    if (isTaskNoteMode && selectedTaskForNote) {
      onDeleteTaskAttachment?.(selectedTaskForNote.id, attachmentId);
    } else if (activeList) {
      onDeleteListAttachment?.(activeList.id, attachmentId);
    }
  };

  return (
    <div
      onTouchStart={handleMainTouchStart}
      onTouchMove={handleMainTouchMove}
      onTouchEnd={handleMainTouchEnd}
      onTouchCancel={() => {
        swipeStartRef.current = null;
        pinchStateRef.current = null;
        pullTriggeredHapticRef.current = false;
        applyListsDom(isListsOpen ? 1 : 0, true);
        applyNoteDom(noteSheetMode !== 'closed' ? 1 : 0, true);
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
                  if (isReadOnlyRootView) return;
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
          onClick={(e) => {
            if (justDraggedRef.current || justSwipedMainRef.current) return;
            const target = e.target as HTMLElement;
            const clickedOnBlank = !target.closest('[data-task-row="true"], button, input, textarea');
            if (clickedOnBlank && !isReadOnlyRootView && onInsertDivider) {
              const prev = tapStateRef.current;
              let nextCount = 1;
              if (prev && prev.targetKey === 'blank') {
                if (prev.timer) clearTimeout(prev.timer);
                nextCount = prev.count + 1;
              } else {
                clearPendingTap();
                nextCount = 1;
              }
              if (nextCount >= 3) {
                tapStateRef.current = null;
                onInsertDivider(null, 'end');
                if (navigator.vibrate) {
                  try {
                    navigator.vibrate(14);
                  } catch {}
                }
                return;
              }
              const timer = setTimeout(() => {
                tapStateRef.current = null;
              }, 260);
              tapStateRef.current = { targetKey: 'blank', count: nextCount, timer };
            }
            setActiveActionTaskId(null);
            if (selectedTaskId) onSelectTask(null);
          }}
          className="flex-1 overflow-y-auto px-3.5 touch-pan-y"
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
        {(() => {
          const handlePinnedRowTap = (pt: Task) => {
            const actionKey = `pin:${pt.id}`;
            const key = `pintap:${pt.id}`;
            const prev = tapStateRef.current;
            let nextCount = 1;
            if (prev && prev.targetKey === key) {
              if (prev.timer) clearTimeout(prev.timer);
              nextCount = prev.count + 1;
            } else {
              clearPendingTap();
              nextCount = 1;
            }
            if (nextCount >= 2) {
              tapStateRef.current = null;
              setActiveActionTaskId((cur) => (cur === actionKey ? null : actionKey));
              if (navigator.vibrate) {
                try {
                  navigator.vibrate(8);
                } catch {}
              }
              return;
            }
            const wasActionOpenOnThis = activeActionTaskId === actionKey;
            const timer = setTimeout(() => {
              tapStateRef.current = null;
              if (wasActionOpenOnThis) {
                setActiveActionTaskId(null);
                return;
              }
              if (activeActionTaskId) setActiveActionTaskId(null);
              onSelectTask(selectedTaskId === pt.id ? null : pt.id);
            }, 220);
            tapStateRef.current = { targetKey: key, count: 1, timer };
          };

          const renderMobilePinnedRow = (entry: PinnedTaskEntry) => {
            const pt = entry.task;
            const hasSubtasks = (pt.subtasks || []).length > 0;
            const actionKey = `pin:${pt.id}`;
            const isActionsOpen = activeActionTaskId === actionKey;
            const isRenamingThisPinned = renamingTaskId === pt.id && renamingInPinned;
            const isCompleting = Boolean(completingTaskIds?.has(pt.id));
            const isUnchecking = Boolean(uncheckingTaskIds?.has(pt.id));
            const isExiting = Boolean(exitingTaskIds?.has(pt.id));
            const visualCompleted = isUnchecking ? false : pt.completed || isCompleting;
            const isExitingDown = isExiting && isCompleting;
            const isExitingUp = isExiting && isUnchecking;

            return (
              <div
                key={`mobile-pinned-row-${pt.id}`}
                className="flex flex-col relative mx-0.5 animate-task-in"
              >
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
                    data-task-row="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (justDraggedRef.current || justSwipedMainRef.current || isRenamingThisPinned) return;
                      handlePinnedRowTap(pt);
                    }}
                    className="flex items-start justify-between gap-2 py-2.5 pl-2.5 pr-1 rounded-2xl transition-colors active:bg-white/[0.04]"
                  >
                    <div className="flex items-start gap-3.5 flex-1 min-w-0">
                      {/* Circular checkbox */}
                      <div className="h-7 flex items-center justify-center shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleTaskComplete(pt.id);
                          }}
                          className={`relative w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all duration-[250ms] active:scale-90 ${
                            visualCompleted
                              ? 'bg-white/30 border-transparent text-black/90'
                              : 'border-white/55 bg-transparent'
                          } ${isUnchecking ? 'animate-uncheck-pop' : ''}`}
                        >
                          {isCompleting && (
                            <span className="pointer-events-none absolute inset-0 rounded-full border border-white/45 animate-check-ring" />
                          )}
                          {visualCompleted ? (
                            <AnimatedCheckIcon className="w-3.5 h-3.5" animate={isCompleting} />
                          ) : hasSubtasks ? (
                            <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-white/25 pointer-events-none" />
                          ) : null}
                        </button>
                      </div>

                      {/* Title + optional subtle parent path */}
                      <div className="flex flex-col flex-1 min-w-0">
                        {isRenamingThisPinned ? (
                          <AutoResizeTextarea
                            id={`mobile-rename-task-${pt.id}`}
                            autoFocus
                            placeCaretAtEnd
                            enterKeyHint="done"
                            spellCheck={false}
                            autoCorrect="off"
                            autoCapitalize="off"
                            value={renameTaskValue}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw.includes('\n')) {
                                const clean = raw.replace(/\r?\n/g, ' ').trim();
                                renameTaskValueRef.current = clean;
                                setRenameTaskValue(clean);
                                handleSaveTaskRename(pt.id);
                                return;
                              }
                              renameTaskValueRef.current = raw;
                              setRenameTaskValue(raw);
                            }}
                            onKeyDown={(e) => handleRenameTaskKeyDown(e, pt, [], 0)}
                            onBlur={() => handleSaveTaskRename(pt.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-transparent border-b border-white text-white text-[1.0625rem] leading-7 font-normal tracking-[0.018em] [word-spacing:0.12em] focus:outline-none w-full"
                          />
                        ) : (
                          <span
                            className={`text-[1.0625rem] leading-7 font-normal tracking-[0.018em] [word-spacing:0.12em] break-words whitespace-normal transition-all duration-300 ${
                              visualCompleted ? 'line-through text-white/30' : 'text-white/85'
                            }`}
                          >
                            {pt.title}
                            {pt.notes && pt.notes.trim().length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  clearPendingTap();
                                  openNoteHalf(pt.id);
                                }}
                                className="inline-flex items-center ml-2 text-white/45 active:text-white align-middle p-0.5"
                              >
                                <FileText className="w-4 h-4 inline shrink-0" />
                              </button>
                            )}
                            {pt.attachments && pt.attachments.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  clearPendingTap();
                                  openNoteHalf(pt.id);
                                }}
                                className="inline-flex items-center ml-1.5 text-white/45 active:text-white align-middle p-0.5"
                              >
                                <Paperclip className="w-3.5 h-3.5 inline shrink-0" />
                              </button>
                            )}
                          </span>
                        )}

                        {entry.ancestorTitles.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              clearPendingTap();
                              onLocateTask?.(pt.id);
                            }}
                            className="text-left text-[0.72rem] font-normal text-white/35 active:text-white/75 transition-colors truncate mt-0.5"
                          >
                            {entry.ancestorTitles.join(' / ')}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dedicated always-tappable arrow to jump straight back to exact task position */}
                    {onLocateTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearPendingTap();
                          setActiveActionTaskId(null);
                          onLocateTask(pt.id);
                        }}
                        aria-label="Go to task location"
                        className="w-9 h-9 -mt-0.5 rounded-full flex items-center justify-center text-white/45 active:text-white active:bg-white/10 active:scale-90 transition-all shrink-0"
                      >
                        <ArrowUpRight className="w-[18px] h-[18px]" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>

                  {/* Double-tap circular toolbar on Pinned row */}
                  {isActionsOpen && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-2 pb-2.5 animate-toolbar-in flex-wrap">
                      {onTogglePinTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveActionTaskId(null);
                            onTogglePinTask(pt.id);
                          }}
                          aria-label="Unpin"
                          className="w-10 h-10 rounded-full border border-white/60 bg-white/10 flex items-center justify-center text-white active:bg-white/20 transition-colors shrink-0"
                        >
                          <Pin className="w-[18px] h-[18px]" strokeWidth={1.75} fill="currentColor" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          openNoteHalf(pt.id);
                        }}
                        aria-label="Note"
                        className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <FileText className="w-[18px] h-[18px]" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onDrillDown(pt.id);
                        }}
                        aria-label="Open view"
                        className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <FullViewIcon className="w-[18px] h-[18px]" />
                      </button>
                      {onCopyTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveActionTaskId(null);
                            onCopyTask(pt.id);
                          }}
                          aria-label="Copy"
                          className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                        >
                          <Copy className="w-[18px] h-[18px]" strokeWidth={1.75} />
                        </button>
                      )}
                      {onMoveTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveActionTaskId(null);
                            onMoveTask(pt.id);
                          }}
                          aria-label="Move"
                          className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                        >
                          <FolderInput className="w-[18px] h-[18px]" strokeWidth={1.75} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          renamingTaskIdRef.current = pt.id;
                          renameTaskValueRef.current = pt.title;
                          setRenamingInPinned(true);
                          setRenamingTaskId(pt.id);
                          setRenameTaskValue(pt.title);
                          setActiveActionTaskId(null);
                        }}
                        aria-label="Rename"
                        className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <Pencil className="w-[18px] h-[18px]" strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onDeleteTask(pt.id);
                        }}
                        aria-label="Delete"
                        className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/60 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <Trash2 className="w-[18px] h-[18px]" strokeWidth={1.75} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          };

          // 1) DEDICATED PINNED VIEW (opened from Lists drawer): grouped by source list with full separators & jump-back arrows
          if (isPinnedView) {
            if (pinnedListGroups.length === 0) {
              return (
                <div className="min-h-[160px] flex items-center justify-center text-white/20 text-sm font-normal">
                  No pinned tasks yet
                </div>
              );
            }

            return (
              <div className="flex flex-col">
                {pinnedListGroups.map((group, groupIdx) => (
                  <div
                    key={group.listId}
                    className={groupIdx > 0 ? 'border-t border-white/15 pt-4 mt-4' : ''}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        clearPendingTap();
                        onSelectList(group.listId);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 pb-2 text-white/55 active:text-white transition-colors select-none"
                    >
                      <span className="text-xs font-medium tracking-wide truncate shrink-0">
                        {group.listName}
                      </span>
                      <span className="text-[11px] font-normal tabular-nums text-white/30 shrink-0">
                        {group.items.length}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-white/35 shrink-0" strokeWidth={1.75} />
                      <div className="flex-1 h-[1px] bg-white/15 ml-1" />
                    </button>
                    <div className="space-y-1">
                      {group.items.map((entry) => renderMobilePinnedRow(entry))}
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
                    clearPendingTap();
                    onTogglePinnedCollapsed?.(pinnedScopeKey);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-white/45 active:text-white transition-colors select-none"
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
                  <div className="flex-1 h-[1px] bg-white/15 ml-1" />
                </button>
                <div
                  className={`accordion-wrapper ${
                    isTopPinnedHidden ? 'accordion-closed' : 'accordion-open pt-0.5'
                  }`}
                >
                  <div className="accordion-inner space-y-1">
                    {scopedPinnedEntries.map((entry) => renderMobilePinnedRow(entry))}
                  </div>
                </div>
              </div>
            ) : null;

          if (scopeTasks.length === 0) {
            return (
              <>
                {topPinnedSection}
                <div className="min-h-[160px] flex items-center justify-center text-white/20 text-sm font-normal">
                  {isLockedCompletedView
                    ? 'No completed tasks yet'
                    : isDrilledDown
                    ? 'No subtasks yet'
                    : 'No tasks yet'}
                </div>
              </>
            );
          }

          return (
            <>
              {topPinnedSection}
              {(() => {
          const firstDrilledCompletedIdx = isDrilledDown ? findFirstCompletedIndex(scopeTasks) : -1;
          const activeScopeItems =
            firstDrilledCompletedIdx === -1
              ? scopeTasks
              : scopeTasks.slice(0, firstDrilledCompletedIdx);
          const completedScopeItems =
            firstDrilledCompletedIdx === -1
              ? []
              : scopeTasks.slice(firstDrilledCompletedIdx);
          const drilledScopeKey = currentDrilledTask?.id || '';
          const isDrilledCompletedHidden = Boolean(
            drilledScopeKey && collapsedCompletedIds?.has(drilledScopeKey)
          );
          const completedScopeRealCount = completedScopeItems.filter((c) => !isDividerTask(c)).length;

          const renderScopeTaskNode = (task: Task, taskIndex: number) => {
            const isDivider = isDividerTask(task);
            const isRenaming = !isDivider && renamingTaskId === task.id && !renamingInPinned;
            const hasSubtasks = !isDivider && (task.subtasks || []).length > 0;
            const isActionsOpen = activeActionTaskId === task.id;
            const isCompleting = Boolean(completingTaskIds?.has(task.id));
            const isUnchecking = Boolean(uncheckingTaskIds?.has(task.id));
            const isExiting = Boolean(exitingTaskIds?.has(task.id));
            const visualCompleted = isUnchecking ? false : task.completed || isCompleting;
            const isExitingDown = isExiting && isCompleting;
            const isExitingUp = isExiting && isUnchecking;
            const isBeingDragged =
              dragState?.kind === 'tree-task' && dragState.taskId === task.id;
            const dropPlacement =
              dragState?.kind === 'tree-task' &&
              dragState.treeDropTarget &&
              'taskId' in dragState.treeDropTarget &&
              dragState.treeDropTarget.taskId === task.id
                ? dragState.treeDropTarget.placement
                : null;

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
                    onClick={(e) => {
                      e.stopPropagation();
                      if (justDraggedRef.current || justSwipedMainRef.current || isRenamingDivider) return;
                      handleDividerRowTap(task);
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
                        className="bg-transparent text-left text-[0.6875rem] font-normal text-white/65 placeholder-white/25 tracking-wide leading-tight mb-1.5 focus:outline-none w-full"
                      />
                    ) : dividerLabel ? (
                      <span className="text-left text-[0.6875rem] font-normal text-white/35 tracking-wide leading-tight mb-1.5 truncate">
                        {dividerLabel}
                      </span>
                    ) : null}
                    <div className="w-full h-[1px] bg-white/30" />
                  </div>
                  {isActionsOpen && !isRenamingDivider && (
                    <div className="flex items-center gap-2.5 px-3 pb-2.5 animate-app-in flex-wrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startRenamingDivider(task);
                        }}
                        aria-label="Name divider"
                        className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <Pencil className="w-[17px] h-[17px]" strokeWidth={1.75} />
                      </button>
                      {onMoveTask && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveActionTaskId(null);
                            onMoveTask(task.id);
                          }}
                          aria-label="Move divider"
                          className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                        >
                          <FolderInput className="w-[17px] h-[17px]" strokeWidth={1.75} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onDeleteTask(task.id);
                        }}
                        aria-label="Delete divider"
                        className="w-9 h-9 rounded-full border border-white/20 flex items-center justify-center text-white/60 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <Trash2 className="w-[17px] h-[17px]" strokeWidth={1.75} />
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
                data-flip-id={task.id}
                className={`flex flex-col relative mx-0.5 ${
                  isBeingDragged ? 'opacity-30' : 'animate-task-in'
                }`}
              >
                <div
                  className={`transition-all duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isExitingDown
                      ? 'opacity-0 translate-y-4 pointer-events-none'
                      : isExitingUp
                      ? 'opacity-0 -translate-y-3 pointer-events-none'
                      : 'opacity-100 translate-y-0'
                  }`}
                >
                {dropPlacement === 'before' && (
                  <div className="h-[2px] bg-white/80 rounded-full mx-2 my-0.5 pointer-events-none" />
                )}
                <div
                  data-origin-task-id={task.id}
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
                  onClick={(e) => {
                    e.stopPropagation();
                    if (justDraggedRef.current || justSwipedMainRef.current || isRenaming) return;
                    handleTaskRowTap(task, hasSubtasks);
                  }}
                  className={`flex items-start justify-between gap-3 py-2.5 px-2.5 rounded-2xl transition-colors ${
                    locatedTaskId === task.id ? 'animate-locate-flash' : ''
                  } ${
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
                        className={`relative w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all duration-[250ms] active:scale-90 ${
                          visualCompleted
                            ? 'bg-white/30 border-transparent text-black/90'
                            : 'border-white/55 bg-transparent'
                        } ${isUnchecking ? 'animate-uncheck-pop' : ''}`}
                      >
                        {isCompleting && (
                          <span className="pointer-events-none absolute inset-0 rounded-full border border-white/45 animate-check-ring" />
                        )}
                        {visualCompleted ? (
                          <AnimatedCheckIcon className="w-3.5 h-3.5" animate={isCompleting} />
                        ) : hasSubtasks ? (
                          <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-white/25 pointer-events-none" />
                        ) : null}
                      </button>
                    </div>

                    {/* Title / inline rename */}
                    {isRenaming ? (
                      <AutoResizeTextarea
                        id={`mobile-rename-task-${task.id}`}
                        autoFocus
                        placeCaretAtEnd
                        enterKeyHint="done"
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        value={renameTaskValue}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw.includes('\n')) {
                            const clean = raw.replace(/\r?\n/g, ' ').trim();
                            renameTaskValueRef.current = clean;
                            setRenameTaskValue(clean);
                            handleSaveTaskRename(task.id);
                            return;
                          }
                          renameTaskValueRef.current = raw;
                          setRenameTaskValue(raw);
                        }}
                        onKeyDown={(e) => handleRenameTaskKeyDown(e, task, scopeTasks, taskIndex)}
                        onBlur={() => handleSaveTaskRename(task.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="bg-transparent border-b border-white text-white text-[1.0625rem] leading-7 font-normal tracking-[0.018em] [word-spacing:0.12em] focus:outline-none w-full"
                      />
                    ) : (
                      <span
                        className={`text-[1.0625rem] leading-7 font-normal tracking-[0.018em] [word-spacing:0.12em] break-words whitespace-normal transition-all duration-300 ${
                          visualCompleted ? 'line-through text-white/30' : 'text-white/85'
                        }`}
                      >
                        {task.title}
                        {task.pinned && (
                          <span className="inline-flex items-center ml-2 text-white/35 align-middle">
                            <Pin className="w-3.5 h-3.5 inline shrink-0" strokeWidth={1.75} />
                          </span>
                        )}
                        {task.notes && task.notes.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              clearPendingTap();
                              openNoteHalf(task.id);
                            }}
                            className="inline-flex items-center ml-2 text-white/45 active:text-white align-middle p-0.5"
                          >
                            <FileText className="w-4 h-4 inline shrink-0" />
                          </button>
                        )}
                        {task.attachments && task.attachments.length > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              clearPendingTap();
                              openNoteHalf(task.id);
                            }}
                            className="inline-flex items-center ml-1.5 text-white/45 active:text-white align-middle p-0.5"
                          >
                            <Paperclip className="w-3.5 h-3.5 inline shrink-0" />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                </div>

                {/* Uniform icon-only action toolbar for main task (double-tap) */}
                {isActionsOpen && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-2 pb-2.5 animate-toolbar-in flex-wrap">
                    {!isLockedCompletedView && onTogglePinTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onTogglePinTask(task.id);
                        }}
                        aria-label={task.pinned ? 'Unpin' : 'Pin'}
                        className={`w-10 h-10 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
                          task.pinned
                            ? 'border-white/60 text-white bg-white/10'
                            : 'border-white/20 text-white/75 active:text-white active:border-white/55 active:bg-white/10'
                        }`}
                      >
                        <Pin
                          className="w-[18px] h-[18px]"
                          strokeWidth={1.75}
                          fill={task.pinned ? 'currentColor' : 'none'}
                        />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        openInlineSubtaskInput(task.id);
                      }}
                      aria-label="Add subtask"
                      className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <CornerDownRight className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        openNoteHalf(task.id);
                      }}
                      aria-label="Note"
                      className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <FileText className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        onDrillDown(task.id);
                      }}
                      aria-label="Open view"
                      className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <FullViewIcon className="w-[18px] h-[18px]" />
                    </button>
                    {onCopyTask && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveActionTaskId(null);
                          onCopyTask(task.id);
                        }}
                        aria-label="Copy"
                        className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <Copy className="w-[18px] h-[18px]" strokeWidth={1.75} />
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
                        aria-label="Move"
                        className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                      >
                        <FolderInput className="w-[18px] h-[18px]" strokeWidth={1.75} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        renamingTaskIdRef.current = task.id;
                        renameTaskValueRef.current = task.title;
                        setRenamingInPinned(false);
                        setRenamingTaskId(task.id);
                        setRenameTaskValue(task.title);
                        setActiveActionTaskId(null);
                      }}
                      aria-label="Rename"
                      className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/75 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <Pencil className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveActionTaskId(null);
                        onDeleteTask(task.id);
                      }}
                      aria-label="Delete"
                      className="w-10 h-10 rounded-full border border-white/20 flex items-center justify-center text-white/60 active:text-white active:border-white/55 active:bg-white/10 transition-colors shrink-0"
                    >
                      <Trash2 className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    </button>
                  </div>
                )}

                {dropPlacement === 'after' && (
                  <div className="h-[2px] bg-white/80 rounded-full mx-2 my-0.5 pointer-events-none" />
                )}

                {/* Nested subtask hierarchy + inline subtask input */}
                {renderSubtasks(task, 1)}
                </div>
              </div>
            );
          };

          return (
            <>
              {activeScopeItems.map((task, idx) => renderScopeTaskNode(task, idx))}
              {isDrilledDown && completedScopeItems.length > 0 && (
                <div className="flex flex-col pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      clearPendingTap();
                      if (drilledScopeKey) onToggleCompletedCollapsed?.(drilledScopeKey);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-white/35 active:text-white/75 transition-colors select-none"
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
                    <div className="flex-1 h-[1px] bg-white/15 ml-1" />
                  </button>
                  <div
                    className={`accordion-wrapper ${
                      isDrilledCompletedHidden ? 'accordion-closed' : 'accordion-open pt-1'
                    }`}
                  >
                    <div className="accordion-inner space-y-1.5">
                      {completedScopeItems.map((task, idx) =>
                        renderScopeTaskNode(task, firstDrilledCompletedIdx + idx)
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

      {/* Bottom Minimal Auto-Save Task Input Bar (hidden while typing inline subtask or renaming so keyboard doesn't pull it up!) */}
      {(() => {
        const showBottomDraftBar =
          !isReadOnlyRootView &&
          !inlineSubtaskParentId &&
          !renamingTaskId &&
          !isRenamingHeader;
        const hasAnyBottomUi =
          showBottomDraftBar ||
          (hasPendingUpdate && !updateBannerDismissed) ||
          zoomToastPercent !== null ||
          Boolean(actionToast) ||
          Boolean(copiedTask && onPasteTask);
        if (!hasAnyBottomUi) return null;
        return (
      <div className="shrink-0 px-3.5 pt-1 pb-3 bg-black border-t border-white/[0.06] flex flex-col gap-1.5 relative">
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

        {/* Transient Mobile Zoom indicator (2-finger pinch or drawer +/-) */}
        {zoomToastPercent !== null && (
          <div className="pointer-events-none self-center mb-0.5 px-3 py-1 rounded-full bg-black border border-white/25 text-xs text-white/80 tracking-wider animate-app-in">
            {zoomToastPercent}%
          </div>
        )}

        {/* Subtle transient action toast */}
        {actionToast && zoomToastPercent === null && (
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

        {/* Auto-saving bottom input pill (hidden in locked Completed archive root view or while typing an inline subtask/rename) */}
        {showBottomDraftBar && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitDraftIfAny(false, true);
          }}
          className="flex items-end gap-2 px-4 py-2.5 mt-1 rounded-3xl border border-white/[0.13] focus-within:border-white/35 bg-black transition-colors"
        >
          <AutoResizeTextarea
            ref={draftInputRef}
            maxHeightPx={120}
            enterKeyHint="enter"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            value={draftText}
            onChange={(e) => {
              const val = e.target.value;
              // Preserves newlines when Android Gboard clipboard history inserts via IME.commitText!
              if (val.includes('\n')) {
                if (onPasteListText?.(val)) {
                  draftTextRef.current = '';
                  setDraftText('');
                  draftInputRef.current?.blur();
                  return;
                }
                // Single trailing newline from Android soft Enter key -> commit cleanly
                if (val.endsWith('\n') && val.indexOf('\n') === val.length - 1) {
                  const clean = val.slice(0, -1);
                  draftTextRef.current = clean;
                  e.target.value = clean;
                  commitDraftIfAny(false, true);
                  return;
                }
              }
              draftTextRef.current = val;
              setDraftText(val);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData?.getData('text/plain') || '';
              if (pasted && onPasteListText?.(pasted)) {
                e.preventDefault();
                draftTextRef.current = '';
                setDraftText('');
                draftInputRef.current?.blur();
              }
            }}
            onKeyDown={handleDraftKeyDown}
            onBlur={() => {
              if (Date.now() < keepDraftFocusUntilRef.current) {
                draftInputRef.current?.focus({ preventScroll: true });
                return;
              }
              commitDraftIfAny(false, false);
            }}
            placeholder=""
            aria-label={isDrilledDown ? 'Add new subtask' : 'Add new task'}
            className="flex-1 bg-transparent border-none text-white text-[0.9375rem] leading-6 font-normal focus:outline-none tracking-[0.018em] [word-spacing:0.12em] py-0"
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
        );
      })()}

      {/* LEFT SWIPE DRAWER: 120fps GPU direct-DOM sliding — touch/drag works BOTH inside panel AND on backdrop outside! */}
      <div
        ref={listsOverlayRef}
        onTouchStart={handleDrawerTouchStart}
        onTouchMove={handleDrawerTouchMove}
        onTouchEnd={handleDrawerTouchEnd}
        onTouchCancel={() => {
          drawerSwipeRef.current = null;
          applyListsDom(isListsOpen ? 1 : 0, true);
        }}
        className="fixed inset-0 z-40 will-change-[opacity] touch-pan-y opacity-0 pointer-events-none"
      >
        {/* Dimmed backdrop — tap closes, drag slides smoothly! */}
        <div
          onClick={() => {
            if (justDraggedListsOverlayRef.current) return;
            setIsListsOpen(false);
            setIsListsFullscreen(false);
          }}
          className="absolute inset-0 bg-black/70"
        />

        {/* Slide-in Drawer / Fullscreen Lists Panel */}
        <aside
          ref={listsPanelRef}
          className={`absolute top-0 left-0 bottom-0 bg-black flex flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-4 touch-pan-y will-change-transform -translate-x-full ${
            isListsFullscreen
              ? 'w-full max-w-none border-r-0'
              : 'w-[82vw] max-w-[330px] border-r border-white/25'
          }`}
        >
          {/* Drawer Header with Fullscreen Toggle */}
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-white/10 shrink-0">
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

          {/* Scrollable Expandable Lists Tree — Bottom-aligned (mt-auto) for effortless one-handed thumb access! */}
          <div ref={listsScrollRef} className="flex-1 overflow-y-auto px-2 -mx-2 py-2 flex flex-col">
            <div className="mt-auto space-y-1">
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
                {/* Dedicated Pinned tab at top of Lists drawer, separated with a crisp line below */}
                <div className="flex flex-col relative mx-0.5">
                  <div
                    onClick={() => {
                      if (justDraggedRef.current) return;
                      onSelectList(PINNED_LIST_ID);
                      setIsListsOpen(false);
                      setIsListsFullscreen(false);
                    }}
                    className={`flex items-center justify-between pl-2.5 pr-1 py-0.5 rounded-2xl transition-colors cursor-pointer ${
                      isPinnedList(activeListId) && !isDrilledDown
                        ? 'bg-white/[0.07] text-white'
                        : 'text-white/60 active:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0 py-2.5 pr-2">
                      <Pin
                        className={`w-4 h-4 shrink-0 ${
                          isPinnedList(activeListId) && !isDrilledDown ? 'text-white' : 'text-white/45'
                        }`}
                        strokeWidth={1.75}
                      />
                      <span className="text-[0.9375rem] font-normal truncate flex-1">
                        {PINNED_LIST_NAME}
                      </span>
                      {totalPinnedCount > 0 && (
                        <span className="text-[11px] font-sans font-light text-white/30 shrink-0 tabular-nums">
                          {totalPinnedCount}
                        </span>
                      )}
                    </div>
                    <div className="w-10 h-10 ml-1 rounded-xl flex items-center justify-center text-white/45 shrink-0">
                      <ArrowRight className="w-[18px] h-[18px]" strokeWidth={1.75} />
                    </div>
                  </div>
                </div>
                <div className="my-2 border-b border-white/15" />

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
                          className={`flex items-center justify-between pl-2.5 pr-1 py-0.5 rounded-2xl transition-colors ${
                            isActive
                              ? 'bg-white/[0.07] text-white'
                              : 'text-white/60'
                          }`}
                        >
                          {/* Tap list row -> toggle collapse/expand tasks inside list! */}
                          <div
                            onClick={() => {
                              if (justDraggedRef.current || isRenaming || isConfirming) return;
                              if (hasChildItems) {
                                toggleDrawerExpand(list.id);
                              }
                            }}
                            className="flex items-center gap-2 flex-1 min-w-0 py-2.5 pr-2 cursor-pointer active:text-white transition-colors"
                          >
                            {isLocked ? (
                              <CheckCircle2 className="w-4 h-4 text-white/45 shrink-0" strokeWidth={1.75} />
                            ) : hasChildItems ? (
                              <ChevronRight
                                className={`w-4 h-4 text-white/35 shrink-0 transition-transform duration-200 ${
                                  isListExpanded ? 'rotate-90 text-white/80' : ''
                                }`}
                              />
                            ) : (
                              <span className="w-4 shrink-0" />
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
                              <span className="text-[0.9375rem] font-normal truncate flex-1">
                                {list.name}
                              </span>
                            )}

                            {!isRenaming && hasChildItems && (
                              <span className="text-[11px] font-sans font-light text-white/30 shrink-0 tabular-nums">
                                {listRootTasks.length}
                              </span>
                            )}
                          </div>

                          {!isRenaming && (
                            <div className="flex items-center gap-1 shrink-0 ml-1">
                              {isLocked ? null : isConfirming ? (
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
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRenamingListId(list.id);
                                      setRenameListValue(list.name);
                                    }}
                                    className="p-1.5 text-white/25 active:text-white transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  {lists.filter((l) => !isCompletedList(l)).length > 1 && (
                                    <button
                                      type="button"
                                      onPointerDown={(e) => e.stopPropagation()}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmDeleteListId(list.id);
                                        setTimeout(() => setConfirmDeleteListId(null), 3000);
                                      }}
                                      className="p-1.5 text-white/25 active:text-white transition-colors"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}

                              {/* Dedicated Go-to-List arrow button: tapping this opens the list directly! */}
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (justDraggedRef.current || isConfirming) return;
                                  onSelectList(list.id);
                                  setIsListsOpen(false);
                                  setIsListsFullscreen(false);
                                }}
                                aria-label={`Open ${list.name}`}
                                className="w-10 h-10 ml-1 rounded-xl flex items-center justify-center text-white/50 active:text-white active:bg-white/10 active:scale-90 transition-all shrink-0"
                              >
                                <ArrowRight className="w-[18px] h-[18px]" strokeWidth={1.75} />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Expandable nested sub-lists / tasks inside this List */}
                        {hasChildItems && (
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
          </div>

          {/* Search bar positioned in lower thumb zone right above footer */}
          <div className="relative mt-2.5 mb-2 shrink-0">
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

          {/* Drawer Footer: Version/Update + Compact Zoom (- 100% +) + Folder Picker */}
          <div className="pt-2.5 mt-1 border-t border-white/10 flex items-center justify-between gap-2 text-white/35 shrink-0">
            <button
              type="button"
              onClick={handleVersionOrUpdateAction}
              className={`font-sans font-normal text-xs tracking-wide text-left truncate min-w-0 flex-1 transition-colors ${
                hasPendingUpdate ? 'text-white/90 active:text-white' : 'text-white/40 active:text-white'
              }`}
            >
              {versionLabel}
            </button>

            <div className="flex items-center gap-0.5 rounded-full border border-white/15 px-1 py-0.5 shrink-0">
              <button
                type="button"
                onClick={() => applyMobileZoom(mobileZoom - 0.05)}
                aria-label="Zoom out"
                className="p-1 text-white/45 active:text-white transition-colors"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => applyMobileZoom(1)}
                aria-label="Reset zoom"
                className="px-1 text-[0.6875rem] tabular-nums text-white/55 active:text-white transition-colors"
              >
                {Math.round(mobileZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => applyMobileZoom(mobileZoom + 0.05)}
                aria-label="Zoom in"
                className="p-1 text-white/45 active:text-white transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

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

      {/* RIGHT SLIDE-IN NOTE PANEL: 120fps GPU direct-DOM sliding — touch/drag works BOTH inside panel AND on backdrop outside! */}
      <div
        ref={noteOverlayRef}
        onTouchStart={handleNotePanelTouchStart}
        onTouchMove={handleNotePanelTouchMove}
        onTouchEnd={handleNotePanelTouchEnd}
        onTouchCancel={() => {
          notePanelSwipeRef.current = null;
          applyNoteDom(noteSheetMode !== 'closed' ? 1 : 0, true);
        }}
        className="fixed inset-0 z-50 will-change-[opacity] touch-pan-y opacity-0 pointer-events-none"
      >
        <div
          onClick={() => {
            if (justDraggedNoteOverlayRef.current) return;
            closeNoteSheet();
          }}
          className="absolute inset-0 bg-black/65"
        />

        <section
          ref={notePanelRef}
          className={`absolute top-0 right-0 bottom-0 bg-black flex flex-col overflow-hidden pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] touch-pan-y will-change-transform translate-x-full ${
            noteSheetMode === 'full'
              ? 'w-full max-w-none border-l-0'
              : 'w-[86vw] max-w-[360px] border-l border-white/25'
          }`}
        >
          {/* Side Panel Header */}
          <div className="shrink-0 px-4 pb-3 border-b border-white/10">
            <div className="flex items-center justify-between gap-2 min-h-[34px]">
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

              <div className="flex items-center gap-1 shrink-0">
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
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Live Markdown Editor Body — tapping anywhere focuses keyboard; swipe Left->Right closes Note smoothly */}
          <div
            ref={noteBodyScrollRef}
            onClick={(e) => {
              if (!isTaskNoteMode && isPinnedView) return;
              const target = e.target as HTMLElement;
              if (!target.closest('button, textarea, [data-md-line="true"]')) {
                noteEditorRef.current?.focusEnd();
              }
            }}
            className="flex-1 overflow-y-auto flex flex-col px-4 py-4 cursor-text"
          >
            {!isTaskNoteMode && isPinnedView ? (
              <div className="flex flex-col gap-2 select-none">
                <div className="flex items-center gap-2 text-[0.72rem] font-normal text-white/35 tabular-nums tracking-wide">
                  <span>{totalPinnedCount} pinned</span>
                  <span className="text-white/15">·</span>
                  <span>
                    {pinnedListGroups.length} {pinnedListGroups.length === 1 ? 'list' : 'lists'}
                  </span>
                </div>
                <p className="text-xs font-normal text-white/25">
                  Tap a pinned task to view or edit its note.
                </p>
              </div>
            ) : (
              <>
                {/* Subtle dimmed task stats auto-displayed at top of List Note (note tổng) */}
                {!isTaskNoteMode && activeList && listStats && (
                  <div className="shrink-0 flex items-center gap-2 pb-2.5 mb-1 text-[0.72rem] font-normal text-white/30 select-none tabular-nums tracking-wide">
                    <span>{listStats.completed} completed</span>
                    <span className="text-white/15">·</span>
                    <span>{listStats.remaining} remaining</span>
                  </div>
                )}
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
              </>
            )}
          </div>

          {/* Attachments Tray (Links, Images, Audio Recordings) in thumb-friendly bottom zone */}
          {(isTaskNoteMode || activeList) && (
            <div className="shrink-0 px-4 pb-1">
              <AttachmentSection
                attachments={noteAttachments}
                compact={false}
                onAddAttachment={handleAddNoteAttachment}
                onDeleteAttachment={handleDeleteNoteAttachment}
                onNotify={onNotify}
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
