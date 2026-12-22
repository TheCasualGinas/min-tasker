import React, { useState, useEffect, useRef } from 'react';
import { Folder, FolderOpen, FolderPlus, ExternalLink, ClipboardPaste, X } from 'lucide-react';
import { TitleBar } from './components/TitleBar';
import { SidebarLists } from './components/SidebarLists';
import { CenterTaskView } from './components/CenterTaskView';
import { QuickAddBar } from './components/QuickAddBar';
import { RightNotesView } from './components/RightNotesView';
import { VaultSetupView } from './components/VaultSetupView';
import { MobileShell } from './components/MobileShell';
import { MoveTaskModal } from './components/MoveTaskModal';
import { Attachment, Task, TaskList, SubTask } from './types';
import {
  loadTasks,
  loadLists,
  saveTasks,
  saveLists,
  persistToDisk,
  normalizeTask,
  normalizeList,
  loadViewState,
  patchViewState,
} from './utils/storage';
import {
  COMPLETED_LIST_ID,
  PINNED_LIST_NAME,
  isCompletedList,
  isPinnedList,
  ensureCompletedList,
  collectPinnedTasks,
  collectPinnedTasksInNodes,
  groupPinnedTasksByList,
  isDividerTask,
  createDivider,
  formatTimestamp,
  findTaskById,
  findTaskPath,
  findSiblingContext,
  flattenTasks,
  updateTaskInTree,
  deleteTaskInTree,
  addSubtaskInTree,
  addSubtaskAndSyncAncestors,
  toggleSubtaskAndSyncAncestors,
  sortListTasksByLeadingNumber,
  sortSiblingScopeInTree,
  sortAllTasksByLeadingNumber,
  reorderTasksInTree,
  createEmptyTask,
  cloneTaskTreeWithNewIds,
  updateSubtreeListId,
  isDescendantOrSelf,
  insertTaskBeforeInTree,
  insertTaskAfterInTree,
  setSubtreeCompleted,
  moveTaskRelativeInTree,
  DropPlacement,
  formatTaskAsMarkdown,
  parsePastedTaskList,
  computeListTaskStats,
} from './utils/taskTree';
import { playCompleteSound, playUncheckSound } from './utils/sound';
import { prepareTaskListFlip, clearPendingTaskListFlip } from './utils/flip';

// Stealth bottom-left controls: Folder switcher icon above Version text (hidden by default, visible on hover)
interface BottomLeftCornerControlsProps {
  currentDataDir: string;
  onOpenExistingFolder: () => Promise<void>;
  onCreateNewFolder: (folderName: string) => Promise<void>;
}

const BottomLeftCornerControls: React.FC<BottomLeftCornerControlsProps> = ({
  currentDataDir,
  onOpenExistingFolder,
  onCreateNewFolder,
}) => {
  const [version, setVersion] = useState<string>('1.0.27');
  const [updateState, setUpdateState] = useState<{
    status: string;
    version?: string;
    percent?: number;
  }>({ status: 'idle' });
  const [isFolderMenuOpen, setIsFolderMenuOpen] = useState(false);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newFolderName, setNewFolderName] = useState('Min-Tasker Data');
  const resetTimerRef = useRef<NodeJS.Timeout | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.electronAPI?.getAppVersion) {
      window.electronAPI.getAppVersion().then((v) => {
        if (v) setVersion(v);
      });
    }

    let unsubscribe: (() => void) | undefined;
    if (window.electronAPI?.onUpdateStatus) {
      unsubscribe = window.electronAPI.onUpdateStatus((payload) => {
        setUpdateState(payload);
        if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        if (payload.status === 'not-available' || payload.status === 'error') {
          resetTimerRef.current = setTimeout(() => {
            setUpdateState({ status: 'idle' });
          }, 3000);
        }
      });
    }

    return () => {
      if (unsubscribe) unsubscribe();
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  // Close folder popover when clicking outside
  useEffect(() => {
    if (!isFolderMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFolderMenuOpen(false);
        setIsCreatingNew(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [isFolderMenuOpen]);

  const handleVersionClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (updateState.status === 'downloaded') {
      window.electronAPI?.quitAndInstallUpdate?.();
      return;
    }
    if (updateState.status === 'checking' || updateState.status === 'downloading') return;
    setUpdateState({ status: 'checking' });

    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => {
      setUpdateState((prev) => (prev.status === 'checking' ? { status: 'idle' } : prev));
    }, 10000);

    window.electronAPI?.checkForUpdates?.().then((res) => {
      if (res && res.status !== 'checking') {
        setUpdateState({ status: res.status === 'dev' ? 'not-available' : res.status });
        if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        resetTimerRef.current = setTimeout(() => {
          setUpdateState({ status: 'idle' });
        }, 3000);
      }
    });
  };

  let label = `v${version}`;
  if (updateState.status === 'checking') {
    label = `v${version} · Checking...`;
  } else if (updateState.status === 'downloading') {
    label = `v${version} · Updating ${updateState.percent ?? 0}%`;
  } else if (updateState.status === 'downloaded') {
    label = `v${version} · Update v${updateState.version || 'ready'}`;
  } else if (updateState.status === 'not-available') {
    label = `v${version} · Up to date`;
  } else if (updateState.status === 'unsupported') {
    label = `v${version} · Use AppImage`;
  } else if (updateState.status === 'unconfigured') {
    label = `v${version} · Local build`;
  } else if (updateState.status === 'error') {
    label = `v${version} · Offline`;
  }

  const isUpdateReady = updateState.status === 'downloaded';
  const folderBaseName = currentDataDir ? currentDataDir.split(/[\\/]/).filter(Boolean).pop() || currentDataDir : 'Data folder';

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className="fixed bottom-1.5 left-2.5 z-40 p-2 select-none group/corner"
    >
      {/* Compact Vault Switcher Popover */}
      {isFolderMenuOpen && window.electronAPI?.isElectron && (
        <div className="absolute bottom-full left-2 mb-1.5 w-[225px] flat-panel rounded-2xl p-2 flex flex-col gap-1 animate-app-in">
          <div
            title={currentDataDir}
            className="px-2.5 py-1.5 border-b border-white/10 text-[11px] font-sans text-white/40 truncate"
          >
            {folderBaseName}
          </div>

          <button
            type="button"
            onClick={async () => {
              setIsFolderMenuOpen(false);
              setIsCreatingNew(false);
              await onOpenExistingFolder();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs text-white/70 hover:text-white hover:bg-white/[0.06] transition-colors text-left"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0 text-white/50" />
            <span>Change data folder...</span>
          </button>

          {!isCreatingNew ? (
            <button
              type="button"
              onClick={() => {
                setNewFolderName('Min-Tasker Data');
                setIsCreatingNew(true);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs text-white/70 hover:text-white hover:bg-white/[0.06] transition-colors text-left"
            >
              <FolderPlus className="w-3.5 h-3.5 shrink-0 text-white/50" />
              <span>Create new folder...</span>
            </button>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const name = newFolderName.trim() || 'Min-Tasker Data';
                setIsFolderMenuOpen(false);
                setIsCreatingNew(false);
                await onCreateNewFolder(name);
              }}
              className="px-2 py-1.5 flex flex-col gap-1.5"
            >
              <input
                type="text"
                autoFocus
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setIsCreatingNew(false);
                  }
                }}
                placeholder="Min-Tasker Data"
                className="w-full bg-black border border-white/25 focus:border-white/60 rounded-lg px-2 py-1 text-xs text-white placeholder-white/25 focus:outline-none"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsCreatingNew(false)}
                  className="px-2 py-0.5 text-[11px] text-white/40 hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-0.5 rounded-md bg-white text-black text-[11px] font-medium hover:bg-white/85 transition-colors"
                >
                  Create
                </button>
              </div>
            </form>
          )}

          <button
            type="button"
            onClick={() => {
              setIsFolderMenuOpen(false);
              window.electronAPI?.openDataDir?.();
            }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs text-white/50 hover:text-white hover:bg-white/[0.06] transition-colors text-left"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0 text-white/40" />
            <span>Open in Explorer</span>
          </button>
        </div>
      )}

      {/* Stacked Folder icon (above) + Version label (below) */}
      <div className="flex flex-col items-start gap-1">
        {window.electronAPI?.isElectron && (
          <button
            type="button"
            onClick={() => {
              setIsFolderMenuOpen((prev) => !prev);
              setIsCreatingNew(false);
            }}
            title={`Data folder: ${currentDataDir || 'Not set'}\nClick to change or create folder`}
            className={`p-0.5 transition-all duration-300 cursor-pointer ${
              isFolderMenuOpen
                ? 'opacity-100 text-white'
                : 'opacity-0 group-hover/corner:opacity-100 text-white/35 hover:text-white/80'
            }`}
          >
            <Folder className="w-3.5 h-3.5" strokeWidth={1.7} />
          </button>
        )}

        <button
          type="button"
          onClick={handleVersionClick}
          title={isUpdateReady ? 'Click to restart and install update' : 'Click to check for updates'}
          className={`font-sans text-[11px] tracking-wider transition-all duration-300 cursor-pointer leading-none ${
            isUpdateReady || isFolderMenuOpen
              ? 'opacity-75 group-hover/corner:opacity-100 text-white/80 hover:text-white'
              : 'opacity-0 group-hover/corner:opacity-100 text-white/35 hover:text-white/75'
          }`}
        >
          {label}
        </button>
      </div>
    </div>
  );
};

type PanelSlot = 'tasks' | 'notes' | 'lists';

interface HistorySnapshot {
  tasks: Task[];
  lists: TaskList[];
  selectedTaskId: string | null;
  activeListId: string;
  drillDownPath?: string[];
}

export const App: React.FC = () => {
  const initialViewRef = useRef(loadViewState());
  const initialView = initialViewRef.current;

  const [tasks, setTasks] = useState<Task[]>(() => sortAllTasksByLeadingNumber(loadTasks()));
  const [lists, setLists] = useState<TaskList[]>(() => ensureCompletedList(loadLists()));
  const [activeListId, setActiveListId] = useState<string>(() => {
    if (typeof initialView.activeListId === 'string' && initialView.activeListId) {
      return initialView.activeListId;
    }
    const loaded = ensureCompletedList(loadLists());
    const firstNormal = loaded.find((l) => !isCompletedList(l));
    return firstNormal ? firstNormal.id : loaded.length > 0 ? loaded[0].id : '';
  });

  // Undo / Redo history stacks
  const [past, setPast] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);

  const tasksRef = useRef<Task[]>(tasks);
  tasksRef.current = tasks;

  const listsRef = useRef<TaskList[]>(lists);
  listsRef.current = lists;

  const activeListIdRef = useRef<string>(activeListId);
  activeListIdRef.current = activeListId;

  // Selected task (null means viewing active list description or drilled task)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(() =>
    typeof initialView.selectedTaskId === 'string' ? initialView.selectedTaskId : null
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Drill-down path (infinite task hierarchy: stack of task IDs)
  const [drillDownPath, setDrillDownPath] = useState<string[]>(() =>
    Array.isArray(initialView.drillDownPath)
      ? initialView.drillDownPath.filter((id): id is string => typeof id === 'string')
      : []
  );
  const drillDownPathRef = useRef<string[]>(drillDownPath);
  drillDownPathRef.current = drillDownPath;

  // Expanded tasks/subtasks state (persisted across restarts on all platforms!)
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(
    () =>
      new Set(
        Array.isArray(initialView.expandedTaskIds)
          ? initialView.expandedTaskIds.filter((id): id is string => typeof id === 'string')
          : []
      )
  );

  // Mobile Lists drawer expanded tree nodes (persisted across restarts)
  const [drawerExpandedIds, setDrawerExpandedIds] = useState<Set<string>>(
    () =>
      new Set(
        Array.isArray(initialView.drawerExpandedIds)
          ? initialView.drawerExpandedIds.filter((id): id is string => typeof id === 'string')
          : []
      )
  );

  // Per-parent "Hide Completed" collapsed section state (TickTick-style single-line toggle, persisted across restarts)
  const [collapsedCompletedIds, setCollapsedCompletedIds] = useState<Set<string>>(
    () =>
      new Set(
        Array.isArray(initialView.collapsedCompletedIds)
          ? initialView.collapsedCompletedIds.filter((id): id is string => typeof id === 'string')
          : []
      )
  );
  const collapsedCompletedIdsRef = useRef<Set<string>>(collapsedCompletedIds);
  useEffect(() => {
    collapsedCompletedIdsRef.current = collapsedCompletedIds;
  }, [collapsedCompletedIds]);

  const handleToggleCompletedCollapsed = (scopeId: string) => {
    setCollapsedCompletedIds((prev) => {
      const next = new Set(prev);
      if (next.has(scopeId)) next.delete(scopeId);
      else next.add(scopeId);
      return next;
    });
  };

  // Per-scope "Pinned" top section collapsed state (default open; persisted across restarts)
  const [collapsedPinnedScopes, setCollapsedPinnedScopes] = useState<Set<string>>(
    () =>
      new Set(
        Array.isArray(initialView.collapsedPinnedScopes)
          ? initialView.collapsedPinnedScopes.filter((id): id is string => typeof id === 'string')
          : []
      )
  );

  const handleTogglePinnedCollapsed = (scopeKey: string) => {
    setCollapsedPinnedScopes((prev) => {
      const next = new Set(prev);
      if (next.has(scopeKey)) next.delete(scopeKey);
      else next.add(scopeKey);
      return next;
    });
  };

  // Momentary highlight when jumping to a pinned task's exact origin position
  const [locatedTaskId, setLocatedTaskId] = useState<string | null>(null);
  const locateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 3-Panel Swapping Carousel (validated permutation restored from saved view)
  const initialPanels = (() => {
    const valid: PanelSlot[] = ['tasks', 'notes', 'lists'];
    const c = initialView.centerPanel;
    const l = initialView.leftPanel;
    const r = initialView.rightPanel;
    if (
      c &&
      l &&
      r &&
      valid.includes(c) &&
      valid.includes(l) &&
      valid.includes(r) &&
      new Set([c, l, r]).size === 3
    ) {
      return { center: c, left: l, right: r };
    }
    return { center: 'tasks' as PanelSlot, left: 'lists' as PanelSlot, right: 'notes' as PanelSlot };
  })();

  const [centerPanel, setCenterPanel] = useState<PanelSlot>(initialPanels.center);
  const [leftPanel, setLeftPanel] = useState<PanelSlot>(initialPanels.left);
  const [rightPanel, setRightPanel] = useState<PanelSlot>(initialPanels.right);

  const swapLeftWithCenter = () => {
    setCenterPanel(leftPanel);
    setLeftPanel(centerPanel);
  };

  const swapRightWithCenter = () => {
    setCenterPanel(rightPanel);
    setRightPanel(centerPanel);
  };

  // Collapsible panels
  const [isLeftOpen, setIsLeftOpen] = useState<boolean>(() =>
    typeof initialView.isLeftOpen === 'boolean' ? initialView.isLeftOpen : true
  );
  const [isRightOpen, setIsRightOpen] = useState<boolean>(() =>
    typeof initialView.isRightOpen === 'boolean' ? initialView.isRightOpen : true
  );

  // Focus Mode
  const [isFocusMode, setIsFocusMode] = useState<boolean>(() =>
    typeof initialView.isFocusMode === 'boolean' ? initialView.isFocusMode : false
  );
  const lastKeyRef = useRef<{ key: string; time: number }>({ key: '', time: 0 });

  // Copy/Paste task clipboard + Move Task To modal + subtle transient toast
  const [copiedTask, setCopiedTask] = useState<Task | null>(null);
  const copiedTaskRef = useRef<Task | null>(copiedTask);
  copiedTaskRef.current = copiedTask;
  const lastCopiedMarkdownRef = useRef<string>('');
  const lastGlobalPasteAtRef = useRef<number>(0);

  const [movingTaskId, setMovingTaskId] = useState<string | null>(null);
  const movingTaskIdRef = useRef<string | null>(movingTaskId);
  movingTaskIdRef.current = movingTaskId;

  const [actionToast, setActionToast] = useState<string | null>(null);
  const actionToastTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Transient animation states for silky 3-phase task complete & uncheck choreography:
  // 1) Draw checkmark + brief pause in place (completingTaskIds / uncheckingTaskIds)
  // 2) Smooth slide-down/up fade exit for archived/restored root tasks (exitingTaskIds)
  // 3) FLIP smooth vertical slide for all reordered/remaining tasks!
  const [completingTaskIds, setCompletingTaskIds] = useState<Set<string>>(new Set());
  const completingTaskIdsRef = useRef(completingTaskIds);
  completingTaskIdsRef.current = completingTaskIds;
  const [uncheckingTaskIds, setUncheckingTaskIds] = useState<Set<string>>(new Set());
  const uncheckingTaskIdsRef = useRef(uncheckingTaskIds);
  uncheckingTaskIdsRef.current = uncheckingTaskIds;
  const [exitingTaskIds, setExitingTaskIds] = useState<Set<string>>(new Set());
  const exitingTaskIdsRef = useRef(exitingTaskIds);
  exitingTaskIdsRef.current = exitingTaskIds;
  const animTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const cancelTaskAnim = (taskId: string) => {
    for (const prefix of ['complete:', 'uncheck:', 'exit:']) {
      const key = `${prefix}${taskId}`;
      const existing = animTimersRef.current.get(key);
      if (existing) {
        clearTimeout(existing);
        animTimersRef.current.delete(key);
      }
    }
    setCompletingTaskIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
    setUncheckingTaskIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
    setExitingTaskIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
  };

  const scheduleAnimTimer = (key: string, delayMs: number, fn: () => void) => {
    const existing = animTimersRef.current.get(key);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      animTimersRef.current.delete(key);
      fn();
    }, delayMs);
    animTimersRef.current.set(key, timer);
  };

  useEffect(() => {
    return () => {
      animTimersRef.current.forEach((t) => clearTimeout(t));
      animTimersRef.current.clear();
    };
  }, []);

  const showActionToast = (message: string) => {
    setActionToast(message);
    if (actionToastTimerRef.current) clearTimeout(actionToastTimerRef.current);
    actionToastTimerRef.current = setTimeout(() => {
      setActionToast(null);
    }, 1800);
  };

  useEffect(() => {
    return () => {
      if (actionToastTimerRef.current) clearTimeout(actionToastTimerRef.current);
    };
  }, []);

  const formatShortTitle = (title: string, maxLen = 28) =>
    title.length > maxLen ? `${title.slice(0, maxLen).trim()}...` : title;

  // Refs to avoid stale closures in global listeners
  const selectedTaskIdRef = useRef<string | null>(selectedTaskId);
  selectedTaskIdRef.current = selectedTaskId;

  // Track the most recently edited main task ("task to") in the current view for Shift+Enter when no task is selected
  const lastEditedRootTaskIdRef = useRef<string | null>(null);

  const getCurrentScopeTasksFromRef = (): Task[] => {
    const curDrill = drillDownPathRef.current;
    if (curDrill.length > 0) {
      const parent = findTaskById(tasksRef.current, curDrill[curDrill.length - 1]);
      return parent ? parent.subtasks || [] : [];
    }
    return tasksRef.current.filter((t) => t.listId === activeListIdRef.current);
  };

  const recordLastEditedTask = (taskId: string | null) => {
    if (!taskId) return;
    const path = findTaskPath(tasksRef.current, taskId);
    const scopeDepth = drillDownPathRef.current.length;
    if (path && path.length > scopeDepth) {
      lastEditedRootTaskIdRef.current = path[scopeDepth].id;
      return;
    }
    lastEditedRootTaskIdRef.current = taskId;
  };

  const resolveLastEditedScopeTaskId = (): string | null => {
    const scope = getCurrentScopeTasksFromRef().filter((t) => !isDividerTask(t));
    if (scope.length === 0) return null;
    const recorded = lastEditedRootTaskIdRef.current;
    if (recorded && scope.some((t) => t.id === recorded)) {
      return recorded;
    }
    return scope[scope.length - 1].id;
  };

  const handleSelectTask = (taskId: string | null) => {
    if (taskId) {
      recordLastEditedTask(taskId);
    }
    setSelectedTaskId(taskId);
  };

  const isFocusModeRef = useRef(isFocusMode);
  isFocusModeRef.current = isFocusMode;

  const takeSnapshot = () => {
    const snap: HistorySnapshot = {
      tasks: JSON.parse(JSON.stringify(tasksRef.current)),
      lists: JSON.parse(JSON.stringify(listsRef.current)),
      selectedTaskId: selectedTaskIdRef.current,
      activeListId: activeListIdRef.current,
      drillDownPath: [...drillDownPathRef.current],
    };
    setPast((prev) => [...prev.slice(-49), snap]);
    setFuture([]);
  };

  const handleUndo = () => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      const newPast = prevPast.slice(0, -1);

      const currentSnap: HistorySnapshot = {
        tasks: JSON.parse(JSON.stringify(tasksRef.current)),
        lists: JSON.parse(JSON.stringify(listsRef.current)),
        selectedTaskId: selectedTaskIdRef.current,
        activeListId: activeListIdRef.current,
        drillDownPath: [...drillDownPathRef.current],
      };

      setFuture((prevFuture) => [currentSnap, ...prevFuture.slice(0, 49)]);

      setTasks(previous.tasks);
      setLists(previous.lists);
      setSelectedTaskId(previous.selectedTaskId);
      if (previous.activeListId) {
        setActiveListId(previous.activeListId);
      }
      if (Array.isArray(previous.drillDownPath)) {
        setDrillDownPath(previous.drillDownPath);
      }
      return newPast;
    });
  };

  const handleRedo = () => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      const newFuture = prevFuture.slice(1);

      const currentSnap: HistorySnapshot = {
        tasks: JSON.parse(JSON.stringify(tasksRef.current)),
        lists: JSON.parse(JSON.stringify(listsRef.current)),
        selectedTaskId: selectedTaskIdRef.current,
        activeListId: activeListIdRef.current,
        drillDownPath: [...drillDownPathRef.current],
      };

      setPast((prevPast) => [...prevPast.slice(-49), currentSnap]);

      setTasks(next.tasks);
      setLists(next.lists);
      setSelectedTaskId(next.selectedTaskId);
      if (next.activeListId) {
        setActiveListId(next.activeListId);
      }
      if (Array.isArray(next.drillDownPath)) {
        setDrillDownPath(next.drillDownPath);
      }
      return newFuture;
    });
  };

  // Vault / Data Folder setup state (Obsidian-style: asks once on first launch, remembers thereafter)
  const [vaultStatus, setVaultStatus] = useState<'checking' | 'needs-setup' | 'ready'>(() =>
    window.electronAPI?.getDataDirStatus ? 'checking' : 'ready'
  );
  const vaultStatusRef = useRef(vaultStatus);
  vaultStatusRef.current = vaultStatus;
  const [currentDataDir, setCurrentDataDir] = useState<string>('');

  const isDiskHydratedRef = useRef<boolean>(!window.electronAPI?.loadLocalData);
  const skipNextDiskWriteRef = useRef<boolean>(false);

  const applyDiskData = (diskData: { tasks: Task[]; lists: TaskList[] }, keepCurrentList = true) => {
    const rawLists = Array.isArray(diskData.lists)
      ? diskData.lists.filter(Boolean).map(normalizeList)
      : [];
    const normalizedLists = ensureCompletedList(rawLists);
    const normalizedTasks = sortAllTasksByLeadingNumber(
      Array.isArray(diskData.tasks)
        ? diskData.tasks.filter(Boolean).map((t) => normalizeTask(t))
        : []
    );

    skipNextDiskWriteRef.current = true;
    saveTasks(normalizedTasks);
    saveLists(normalizedLists);
    setTasks(normalizedTasks);
    if (normalizedLists.length > 0) {
      setLists(normalizedLists);
      const currentActive = activeListIdRef.current;
      if (
        !keepCurrentList ||
        (!isPinnedList(currentActive) && !normalizedLists.some((l) => l.id === currentActive))
      ) {
        const firstNormal = normalizedLists.find((l) => !isCompletedList(l));
        setActiveListId(firstNormal ? firstNormal.id : normalizedLists[0].id);
      }
    }
  };

  const initializeFreshVaultState = () => {
    const starterLists: TaskList[] = ensureCompletedList([
      { id: 'list-general', name: 'general', description: '' },
    ]);
    const starterTasks: Task[] = [];
    skipNextDiskWriteRef.current = true;
    setLists(starterLists);
    setTasks(starterTasks);
    setActiveListId(starterLists[0].id);
    setSelectedTaskId(null);
    setDrillDownPath([]);
    setExpandedTaskIds(new Set());
    setDrawerExpandedIds(new Set());
    patchViewState({
      taskScrollTop: 0,
      mobileNoteSheetMode: 'closed',
      mobileListsOpen: false,
      mobileListsFullscreen: false,
    });
    setPast([]);
    setFuture([]);
    persistToDisk(starterTasks, starterLists);
  };

  const loadSelectedVault = async (selectedDir: string, createFreshIfEmpty: boolean) => {
    setCurrentDataDir(selectedDir);
    setPast([]);
    setFuture([]);
    setSelectedTaskId(null);
    setDrillDownPath([]);
    setExpandedTaskIds(new Set());
    setDrawerExpandedIds(new Set());
    patchViewState({
      taskScrollTop: 0,
      mobileNoteSheetMode: 'closed',
      mobileListsOpen: false,
      mobileListsFullscreen: false,
    });

    if (window.electronAPI?.loadLocalData) {
      const diskData = await window.electronAPI.loadLocalData();
      isDiskHydratedRef.current = true;
      if (diskData && Array.isArray(diskData.lists) && diskData.lists.length > 0) {
        applyDiskData(diskData, false);
      } else if (createFreshIfEmpty) {
        initializeFreshVaultState();
      } else {
        persistToDisk(tasksRef.current, listsRef.current);
      }
    }
    setVaultStatus('ready');
  };

  // On mount: check if a data folder (Vault) is already configured; if so, load it and preserve remembered view!
  useEffect(() => {
    let mounted = true;
    if (window.electronAPI?.getDataDirStatus) {
      window.electronAPI.getDataDirStatus().then(async (status) => {
        if (!mounted) return;
        if (!status?.configured || !status.dataDir) {
          isDiskHydratedRef.current = false;
          setVaultStatus('needs-setup');
          return;
        }
        setCurrentDataDir(status.dataDir);
        const diskData = await window.electronAPI?.loadLocalData?.();
        if (!mounted) return;
        isDiskHydratedRef.current = true;
        if (diskData && Array.isArray(diskData.lists) && diskData.lists.length > 0) {
          applyDiskData(diskData, true);
        } else {
          initializeFreshVaultState();
        }
        setVaultStatus('ready');
      });
    } else if (window.electronAPI?.loadLocalData) {
      window.electronAPI.loadLocalData().then((diskData) => {
        if (!mounted) return;
        isDiskHydratedRef.current = true;
        if (diskData && Array.isArray(diskData.lists) && diskData.lists.length > 0) {
          applyDiskData(diskData, true);
        } else {
          persistToDisk(tasksRef.current, listsRef.current);
        }
      });
    }

    // Live auto-reload when files are dropped into sync folder or synced via Syncthing
    let unsubscribe: (() => void) | undefined;
    if (window.electronAPI?.onSyncDataUpdated) {
      unsubscribe = window.electronAPI.onSyncDataUpdated((diskData) => {
        if (!mounted || !diskData) return;
        applyDiskData(diskData, true);
      });
    }

    return () => {
      mounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  // Ensure activeList always points to a valid list (only after disk vault finishes loading!)
  useEffect(() => {
    if (vaultStatus !== 'ready' || !isDiskHydratedRef.current) return;
    if (lists.length > 0 && !isPinnedList(activeListId) && !lists.some((l) => l.id === activeListId)) {
      const firstNormal = lists.find((l) => !isCompletedList(l));
      setActiveListId(firstNormal ? firstNormal.id : lists[0].id);
    }
  }, [lists, activeListId, vaultStatus]);

  // Persist complete view state (active list, drill-down view, expanded tasks, panels, focus mode) across restarts on all platforms
  useEffect(() => {
    if (vaultStatus !== 'ready' || !isDiskHydratedRef.current) return;
    patchViewState({
      activeListId,
      selectedTaskId,
      drillDownPath,
      expandedTaskIds: Array.from(expandedTaskIds),
      drawerExpandedIds: Array.from(drawerExpandedIds),
      collapsedCompletedIds: Array.from(collapsedCompletedIds),
      collapsedPinnedScopes: Array.from(collapsedPinnedScopes),
      centerPanel,
      leftPanel,
      rightPanel,
      isLeftOpen,
      isRightOpen,
      isFocusMode,
    });
  }, [
    vaultStatus,
    activeListId,
    selectedTaskId,
    drillDownPath,
    expandedTaskIds,
    drawerExpandedIds,
    collapsedCompletedIds,
    collapsedPinnedScopes,
    centerPanel,
    leftPanel,
    rightPanel,
    isLeftOpen,
    isRightOpen,
    isFocusMode,
  ]);

  // Sync to disk folder and localStorage whenever tasks or lists change
  useEffect(() => {
    if (!isDiskHydratedRef.current) return;
    if (skipNextDiskWriteRef.current) {
      skipNextDiskWriteRef.current = false;
      return;
    }
    persistToDisk(tasks, lists);
  }, [tasks, lists]);

  // Open an existing data folder (Vault) via OS picker
  const handleOpenExistingFolder = async () => {
    if (!window.electronAPI?.chooseDataDir) return;
    const selectedDir = await window.electronAPI.chooseDataDir();
    if (selectedDir) {
      await loadSelectedVault(selectedDir, true);
    }
  };

  // Create a brand new data folder (Vault)
  const handleCreateNewFolder = async (folderName: string) => {
    if (!window.electronAPI?.createDataDir) return;
    const createdDir = await window.electronAPI.createDataDir(folderName);
    if (createdDir) {
      await loadSelectedVault(createdDir, true);
    }
  };

  // Android quick-start local app storage (user can link a Syncthing folder anytime later)
  const handleUseInternalStorage = async () => {
    if (!window.electronAPI?.useInternalStorage) return;
    const dir = await window.electronAPI.useInternalStorage();
    if (dir) {
      await loadSelectedVault(dir, true);
    }
  };

  // Handler when TitleBar selects a different sync folder directly
  const handleReloadFromDisk = async (selectedDir?: string) => {
    const dir = selectedDir || (await window.electronAPI?.getDataDir?.()) || '';
    if (dir) {
      await loadSelectedVault(dir, true);
    }
  };

  // Manual pull-to-refresh reload: re-reads current vault folder files cleanly without resetting view
  const handleRefreshData = async () => {
    if (!window.electronAPI?.loadLocalData) return;
    try {
      const diskData = await window.electronAPI.loadLocalData();
      if (diskData && Array.isArray(diskData.lists) && diskData.lists.length > 0) {
        applyDiskData(diskData, true);
      }
    } catch (err) {
      console.error('Manual refresh error:', err);
    }
  };

  // Helper to exit focus mode and always restore both side panels
  const exitFocusMode = () => {
    setIsFocusMode(false);
    setIsLeftOpen(true);
    setIsRightOpen(true);
  };

  // Detect Mobile Viewport (Android APK always mobile, web < 768px, or ?mobile=1; Desktop Electron stays PC layout)
  const checkIsMobile = () => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('mobile') === '1') return true;
    if (window.electronAPI?.isAndroid) return true;
    if (window.electronAPI?.isElectron) return false;
    return window.innerWidth < 768;
  };
  const [isMobile, setIsMobile] = useState<boolean>(checkIsMobile);
  const isMobileRef = useRef<boolean>(isMobile);
  isMobileRef.current = isMobile;

  useEffect(() => {
    const onResize = () => setIsMobile(checkIsMobile());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Global Keyboard Shortcuts (Ctrl+T, Ctrl+L, Ctrl+C/V/D/M, Backspace, Double Arrow Keys, ESC, Direct Typing)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (vaultStatusRef.current !== 'ready' || isMobileRef.current || movingTaskIdRef.current) return;
      const target = e.target as HTMLElement;
      const isInputFocused = ['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable;

      // Ctrl + Z: Undo / Ctrl + Shift + Z or Ctrl + Y: Redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        const isEditingNonEmpty = isInputFocused && ((target as HTMLInputElement | HTMLTextAreaElement).value || '').length > 0;
        if (!isEditingNonEmpty) {
          e.preventDefault();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        const isEditingNonEmpty = isInputFocused && ((target as HTMLInputElement | HTMLTextAreaElement).value || '').length > 0;
        if (!isEditingNonEmpty) {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      // Ctrl + T: Add new task
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        if (isFocusModeRef.current) exitFocusMode();
        setSelectedTaskId(null);
        window.dispatchEvent(new CustomEvent('mintasker:start-add-task'));
        return;
      }

      // Ctrl + L: Add new list
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        if (isFocusModeRef.current) exitFocusMode();
        setIsLeftOpen(true);
        window.dispatchEvent(new CustomEvent('nexus:add-list'));
        return;
      }

      // When not currently typing inside an input/textarea
      if (!isInputFocused) {
        // Ctrl + C: Copy selected task (with nested subtasks & notes) when no text is selected
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !e.shiftKey && !e.altKey) {
          const browserSelection = window.getSelection()?.toString();
          if (!browserSelection && selectedTaskIdRef.current) {
            e.preventDefault();
            handleCopyTask(selectedTaskIdRef.current);
            return;
          }
        }

        // Ctrl + V: Paste either copied Min Tasker task OR an external bullet/dash/numbered list as "Pasted Tasks"
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !e.shiftKey && !e.altKey) {
          if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
            e.preventDefault();
            lastGlobalPasteAtRef.current = Date.now();
            navigator.clipboard
              .readText()
              .then((clipText) => {
                handleExternalOrInternalPaste(clipText || '');
              })
              .catch(() => {
                if (copiedTaskRef.current) {
                  handlePasteTask();
                }
              });
            return;
          }
          if (copiedTaskRef.current) {
            e.preventDefault();
            lastGlobalPasteAtRef.current = Date.now();
            handlePasteTask();
            return;
          }
        }

        // Ctrl + D: Add a Divider (inserts after selected task at same level, or at bottom of current view)
        // Ctrl + Shift + D: Duplicate selected task
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && !e.altKey) {
          e.preventDefault();
          if (e.shiftKey) {
            if (selectedTaskIdRef.current) {
              handleDuplicateTask(selectedTaskIdRef.current);
            }
          } else {
            const selId = selectedTaskIdRef.current;
            handleInsertDivider(selId, selId ? 'after' : 'end');
          }
          return;
        }

        // Ctrl + M: Open "Move task to ->" modal for selected task
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm' && !e.shiftKey && !e.altKey) {
          if (selectedTaskIdRef.current) {
            e.preventDefault();
            setMovingTaskId(selectedTaskIdRef.current);
            return;
          }
        }

        // Backspace / Delete: delete selected task and move selection up to previous same-level sibling
        if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (selectedTaskIdRef.current) {
            e.preventDefault();
            handleDeleteSelectedWithBackspace();
            return;
          }
        }

        // Shift + Enter: If a task is selected, add subtask to it.
        // If no task is selected, automatically add subtask to the most recently edited main task ("task to").
        if (e.shiftKey && e.key === 'Enter') {
          const targetId = selectedTaskIdRef.current || resolveLastEditedScopeTaskId();
          if (targetId) {
            e.preventDefault();
            window.dispatchEvent(
              new CustomEvent('mintasker:add-subtask-to-selected', {
                detail: { taskId: targetId },
              })
            );
            return;
          }
        }

        // Escape: exit focus mode -> deselect task -> navigate back up -> clear copied task
        if (e.key === 'Escape') {
          if (isFocusModeRef.current) {
            e.preventDefault();
            exitFocusMode();
            return;
          }
          if (selectedTaskIdRef.current) {
            e.preventDefault();
            setSelectedTaskId(null);
            return;
          }
          if (drillDownPathRef.current.length > 0) {
            e.preventDefault();
            setDrillDownPath((prev) => prev.slice(0, -1));
            return;
          }
          if (copiedTaskRef.current) {
            e.preventDefault();
            setCopiedTask(null);
            return;
          }
        }

        const now = Date.now();
        const isDoubleTap = lastKeyRef.current.key === e.key && now - lastKeyRef.current.time < 380;

        // Double-tap arrow keys
        if (isDoubleTap) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setIsLeftOpen((prev) => !prev);
            lastKeyRef.current = { key: '', time: 0 };
            return;
          }
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            setIsRightOpen((prev) => !prev);
            lastKeyRef.current = { key: '', time: 0 };
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (isFocusModeRef.current) {
              exitFocusMode();
            } else {
              setIsFocusMode(true);
            }
            lastKeyRef.current = { key: '', time: 0 };
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (isFocusModeRef.current) {
              exitFocusMode();
              lastKeyRef.current = { key: '', time: 0 };
              return;
            }
          }
        }

        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          lastKeyRef.current = { key: e.key, time: now };
          return;
        }

        // Direct typing routing
        const isTypingChar = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
        if (isTypingChar) {
          if (!selectedTaskIdRef.current) {
            if (e.key !== ' ') {
              e.preventDefault();
              window.dispatchEvent(new CustomEvent('mintasker:type-add-task', { detail: { char: e.key } }));
            }
          } else {
            e.preventDefault();
            setIsRightOpen(true);
            window.dispatchEvent(new CustomEvent('mintasker:type-note', { detail: { char: e.key } }));
          }
          return;
        }
      }
    };

    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (Date.now() - lastGlobalPasteAtRef.current < 160) return;
      const activeEl = document.activeElement;
      const isInputFocused =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable);
      if (isInputFocused) return;

      const text = e.clipboardData?.getData('text/plain') || '';
      const handled = handleExternalOrInternalPaste(text);
      if (handled) {
        e.preventDefault();
        lastGlobalPasteAtRef.current = Date.now();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handleGlobalPaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handleGlobalPaste);
    };
  }, []);

  // Subtle transient zoom indicator (e.g. "85%") when using Ctrl +/-/0 or Ctrl + Wheel
  const [zoomToastPercent, setZoomToastPercent] = useState<number | null>(null);
  const zoomToastTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const showZoomToast = (factor: number) => {
      setZoomToastPercent(Math.round(factor * 100));
      if (zoomToastTimerRef.current) clearTimeout(zoomToastTimerRef.current);
      zoomToastTimerRef.current = setTimeout(() => {
        setZoomToastPercent(null);
      }, 1100);
    };

    let unsubscribeZoom: (() => void) | undefined;
    if (window.electronAPI?.onZoomChanged) {
      unsubscribeZoom = window.electronAPI.onZoomChanged((factor) => {
        showZoomToast(factor);
      });
    }

    const handleCtrlWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && window.electronAPI?.adjustZoom) {
        e.preventDefault();
        if (e.deltaY < 0) {
          window.electronAPI.adjustZoom(1);
        } else if (e.deltaY > 0) {
          window.electronAPI.adjustZoom(-1);
        }
      }
    };

    window.addEventListener('wheel', handleCtrlWheel, { passive: false });
    return () => {
      window.removeEventListener('wheel', handleCtrlWheel);
      if (unsubscribeZoom) unsubscribeZoom();
      if (zoomToastTimerRef.current) clearTimeout(zoomToastTimerRef.current);
    };
  }, []);

  // Open notes panel when note icon is clicked on a task
  useEffect(() => {
    const handleOpenNotes = () => {
      setIsRightOpen(true);
    };
    window.addEventListener('mintasker:open-notes', handleOpenNotes);
    return () => window.removeEventListener('mintasker:open-notes', handleOpenNotes);
  }, []);

  // Route Android hardware / swipe-back gesture gracefully
  useEffect(() => {
    if (!window.electronAPI?.onHardwareBack) return;
    return window.electronAPI.onHardwareBack(() => {
      if (movingTaskIdRef.current) {
        setMovingTaskId(null);
        return;
      }
      if (vaultStatusRef.current !== 'ready') {
        window.electronAPI?.minimizeApp?.();
        return;
      }
      window.dispatchEvent(new CustomEvent('mintasker:android-back'));
    });
  }, []);

  // Auto-hide scrollbars: hidden by default, visible only while actively scrolling
  useEffect(() => {
    let scrollTimeout: NodeJS.Timeout | null = null;

    const triggerScrolling = (target: HTMLElement | null) => {
      if (target && target.classList) {
        target.classList.add('is-scrolling');
      }
      document.body.classList.add('is-scrolling');

      if (scrollTimeout) {
        clearTimeout(scrollTimeout);
      }
      scrollTimeout = setTimeout(() => {
        if (target && target.classList) {
          target.classList.remove('is-scrolling');
        }
        document.body.classList.remove('is-scrolling');
        scrollTimeout = null;
      }, 700);
    };

    const handleScroll = (e: Event) => {
      triggerScrolling(e.target as HTMLElement | null);
    };

    const handleWheel = (e: WheelEvent) => {
      triggerScrolling(e.target as HTMLElement | null);
    };

    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    window.addEventListener('wheel', handleWheel, { capture: true, passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('wheel', handleWheel, { capture: true });
      if (scrollTimeout) clearTimeout(scrollTimeout);
    };
  }, []);

  // Clicking on blank space deselects task
  const handleGlobalClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;

    const isInsideTask = !!target.closest('.task-item-row');
    const isInsideNotes = !!target.closest('.notes-panel-area');
    const isInteractive = !!target.closest('button, input, textarea, a, [draggable="true"]');

    if (!isInsideTask && !isInsideNotes && !isInteractive) {
      if (selectedTaskIdRef.current) {
        setSelectedTaskId(null);
      }
    }
  };

  // Double-clicking interactions:
  // - double click blank ở giữa thì vào focus mode
  // - double click ở bên nào thì side panel bên đó đóng và mở lại
  const handleGlobalDoubleClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;

    // Do nothing if double clicking on interactive inputs, textareas, buttons, or task rows
    if (target.closest('input, textarea, button, a, .task-item-row')) {
      return;
    }

    const windowWidth = window.innerWidth;
    const isLeftZone = !!target.closest('.sidebar-lists-area') || e.clientX < windowWidth * 0.28;
    const isRightZone = !!target.closest('.notes-panel-area') || e.clientX > windowWidth * 0.72;

    // Double-click on left side: toggle left panel
    if (isLeftZone) {
      if (isFocusModeRef.current) {
        exitFocusMode();
      }
      setIsLeftOpen((prev) => !prev);
      return;
    }

    // Double-click on right side: toggle right panel
    if (isRightZone) {
      if (isFocusModeRef.current) {
        exitFocusMode();
      }
      setIsRightOpen((prev) => !prev);
      return;
    }

    // Double-click blank in the middle: toggle focus mode!
    if (isFocusModeRef.current) {
      exitFocusMode();
    } else {
      setIsFocusMode(true);
    }
  };

  // Active list name
  const isPinnedView = isPinnedList(activeListId) && drillDownPath.length === 0;
  const activeList = isPinnedList(activeListId) ? undefined : lists.find((l) => l.id === activeListId);
  const activeListName = isPinnedList(activeListId)
    ? PINNED_LIST_NAME
    : activeList
    ? activeList.name
    : 'Tasks';

  // Resolved Task objects for drillDownPath
  const drillDownTasks: Task[] = drillDownPath
    .map((id) => findTaskById(tasks, id))
    .filter((t): t is Task => t !== null);

  const currentParentTask = drillDownTasks.length > 0
    ? drillDownTasks[drillDownTasks.length - 1]
    : null;

  // Cleanup drillDownPath & selectedTaskId if a parent/selected task was deleted (only after disk vault hydrates!)
  useEffect(() => {
    if (vaultStatus !== 'ready' || !isDiskHydratedRef.current) return;
    if (drillDownPath.length > 0) {
      const validIds = drillDownPath.filter((id) => findTaskById(tasks, id) !== null);
      if (validIds.length !== drillDownPath.length) {
        setDrillDownPath(validIds);
      }
    }
    if (selectedTaskId && findTaskById(tasks, selectedTaskId) === null) {
      setSelectedTaskId(null);
    }
  }, [tasks, drillDownPath, selectedTaskId, vaultStatus]);

  // Tasks in current center scope:
  // If drilled down: currentParentTask's subtasks.
  // If at root: tasks of activeListId.
  const currentScopeTasks = currentParentTask
    ? (currentParentTask.subtasks || [])
    : isPinnedList(activeListId)
    ? []
    : tasks.filter((t) => t.listId === activeListId);

  // Aggregated Pinned entries (for Lists sidebar Pinned view + top Pinned section of current list/drilled task)
  const allPinnedEntries = collectPinnedTasks(tasks, lists);
  const pinnedListGroups = groupPinnedTasksByList(allPinnedEntries, lists);
  const currentScopePinnedEntries =
    isPinnedView || isCompletedList(activeListId)
      ? []
      : currentParentTask
      ? collectPinnedTasksInNodes(
          currentParentTask.subtasks || [],
          currentParentTask.listId,
          activeListName
        )
      : collectPinnedTasksInNodes(currentScopeTasks, activeListId, activeListName);

  // Selected task for notes:
  // Dividers cannot hold notes, so selecting a divider falls back cleanly to currentParentTask / activeList.
  const selectedTaskObj = selectedTaskId ? findTaskById(tasks, selectedTaskId) : null;
  const selectedTask =
    selectedTaskObj && !isDividerTask(selectedTaskObj) ? selectedTaskObj : currentParentTask;

  // Handlers with Undo/Redo Snapshots
  const lastNoteSnapshotRef = useRef<number>(0);

  const parseSourceListNameFromNotes = (notes: string): string | null => {
    if (!notes) return null;
    const matches = Array.from(notes.matchAll(/^Source:\s*(.+)$/gm));
    if (matches.length === 0) return null;
    const rawPath = matches[matches.length - 1][1].trim();
    const firstPart = rawPath
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean)[0];
    return firstPart || null;
  };

  const archiveRootTaskToCompleted = (
    baseTasks: Task[],
    rootTask: Task,
    toastMessage = 'Moved to Completed'
  ) => {
    const sourceList = listsRef.current.find((l) => l.id === rootTask.listId);
    const sourceListName = sourceList?.name || 'List';
    const fullPath = [sourceListName, rootTask.title];
    const stamp = formatTimestamp();
    const metaBlock = `Completed: ${stamp}\nSource: ${fullPath.join(' / ')}`;
    const nextNotes =
      rootTask.notes && rootTask.notes.trim().length > 0
        ? `${rootTask.notes.trimEnd()}\n\n${metaBlock}`
        : metaBlock;

    const completedSubtree = setSubtreeCompleted(
      {
        ...rootTask,
        notes: nextNotes,
        originListId: sourceList?.id || rootTask.listId,
        originListName: sourceListName,
        originPath: fullPath,
      },
      true
    );
    const archivedTask = updateSubtreeListId(completedSubtree, COMPLETED_LIST_ID);

    setLists((prev) => ensureCompletedList(prev));
    setTasks(
      sortListTasksByLeadingNumber(
        [archivedTask, ...deleteTaskInTree(baseTasks, rootTask.id)],
        COMPLETED_LIST_ID
      )
    );

    const curSelected = selectedTaskIdRef.current;
    if (curSelected && isDescendantOrSelf(baseTasks, rootTask.id, curSelected)) {
      setSelectedTaskId(null);
    }
    const curDrill = drillDownPathRef.current;
    const badIdx = curDrill.findIndex((id) => isDescendantOrSelf(baseTasks, rootTask.id, id));
    if (badIdx !== -1) {
      setDrillDownPath(curDrill.slice(0, badIdx));
    }

    showActionToast(toastMessage);
  };

  const restoreRootTaskFromCompleted = (
    baseTasks: Task[],
    rootTask: Task,
    options?: { followRestoredTask?: boolean; toastMessage?: string }
  ) => {
    const currentLists = listsRef.current;
    const fallbackName =
      rootTask.originListName ||
      parseSourceListNameFromNotes(rootTask.notes || '') ||
      'Restored';

    let targetList =
      (rootTask.originListId &&
        !isCompletedList(rootTask.originListId) &&
        currentLists.find((l) => l.id === rootTask.originListId)) ||
      currentLists.find(
        (l) => !isCompletedList(l) && l.name.trim().toLowerCase() === fallbackName.trim().toLowerCase()
      ) ||
      null;

    if (!targetList) {
      const createdList: TaskList = {
        id:
          rootTask.originListId && !isCompletedList(rootTask.originListId)
            ? rootTask.originListId
            : `list-${Date.now()}`,
        name: fallbackName,
        description: '',
      };
      targetList = createdList;
      setLists((prev) => ensureCompletedList([...prev, createdList]));
    }

    const restoreLine = `Restored: ${formatTimestamp()}`;
    const nextNotes =
      rootTask.notes && rootTask.notes.trim().length > 0
        ? `${rootTask.notes.trimEnd()}\n${restoreLine}`
        : restoreLine;

    // Preserve completed status of all existing subtasks when restoring (never wipe completed subtasks!)
    const preparedRoot: Task = {
      ...rootTask,
      completed: false,
      notes: nextNotes,
      originListId: targetList.id,
      originListName: targetList.name,
    };
    const restoredTask = updateSubtreeListId(preparedRoot, targetList.id);

    setTasks(
      sortListTasksByLeadingNumber(
        [...deleteTaskInTree(baseTasks, rootTask.id), restoredTask],
        targetList.id
      )
    );

    if (options?.followRestoredTask) {
      setActiveListId(targetList.id);
    } else {
      const curSelected = selectedTaskIdRef.current;
      if (curSelected && isDescendantOrSelf(baseTasks, rootTask.id, curSelected)) {
        setSelectedTaskId(null);
      }
      const curDrill = drillDownPathRef.current;
      const badIdx = curDrill.findIndex((id) => isDescendantOrSelf(baseTasks, rootTask.id, id));
      if (badIdx !== -1) {
        setDrillDownPath(curDrill.slice(0, badIdx));
      }
    }

    showActionToast(options?.toastMessage || `Restored to "${formatShortTitle(targetList.name)}"`);
  };

  const handleToggleTaskComplete = (taskId: string) => {
    // Ignore taps once a root task has entered its final slide-out exit phase
    if (exitingTaskIdsRef.current.has(taskId)) return;

    // Clicking again during the brief draw+pause window cleanly cancels the pending toggle
    if (completingTaskIdsRef.current.has(taskId)) {
      cancelTaskAnim(taskId);
      playUncheckSound();
      return;
    }
    if (uncheckingTaskIdsRef.current.has(taskId)) {
      cancelTaskAnim(taskId);
      playCompleteSound();
      return;
    }

    const currentTasks = tasksRef.current;
    const targetTask = findTaskById(currentTasks, taskId);
    if (!targetTask || isDividerTask(targetTask)) return;

    const ctx = findSiblingContext(currentTasks, taskId);
    const nextCompleted = !targetTask.completed;
    const isSubtask = Boolean(ctx && ctx.parentId !== null);

    if (nextCompleted) {
      playCompleteSound();
    } else {
      playUncheckSound();
    }

    // 1) SUBTASK: Draw checkmark & pause briefly IN PLACE (no jump!), then FLIP-slide smoothly to completed/active section!
    if (isSubtask && ctx && ctx.parentId) {
      if (nextCompleted) {
        setCompletingTaskIds((prev) => new Set(prev).add(taskId));
      } else {
        setUncheckingTaskIds((prev) => new Set(prev).add(taskId));
      }

      const parentScopeId = ctx.parentId;
      const pauseMs = nextCompleted ? 390 : 240;
      const commitSubtaskToggle = () => {
        cancelTaskAnim(taskId);

        const latestTasks = tasksRef.current;
        const latestTarget = findTaskById(latestTasks, taskId);
        if (!latestTarget || isDividerTask(latestTarget) || latestTarget.completed === nextCompleted) {
          return;
        }

        // Snapshot exact DOM positions right BEFORE state reorder so FLIP slides rows smoothly!
        prepareTaskListFlip(taskId);
        recordLastEditedTask(taskId);
        takeSnapshot();
        const result = toggleSubtaskAndSyncAncestors(latestTasks, taskId, nextCompleted);

        if (result.rootCompletedChanged && result.rootTask) {
          if (result.rootTask.completed && !isCompletedList(result.rootTask.listId)) {
            setTasks(result.tasks);
            const rootId = result.rootTask.id;
            setCompletingTaskIds((prev) => new Set(prev).add(rootId));
            // Pause briefly on newly completed parent, then smoothly slide-down & archive
            scheduleAnimTimer(`complete:${rootId}`, 380, () => {
              setExitingTaskIds((prev) => new Set(prev).add(rootId));
              scheduleAnimTimer(`exit:${rootId}`, 260, () => {
                cancelTaskAnim(rootId);
                const latestRoot = findTaskById(tasksRef.current, rootId);
                if (latestRoot && latestRoot.completed && !isCompletedList(latestRoot.listId)) {
                  prepareTaskListFlip();
                  archiveRootTaskToCompleted(
                    tasksRef.current,
                    latestRoot,
                    'All subtasks done · Moved to Completed'
                  );
                }
              });
            });
            return;
          }
          if (!result.rootTask.completed && isCompletedList(result.rootTask.listId)) {
            restoreRootTaskFromCompleted(result.tasks, result.rootTask, {
              followRestoredTask: drillDownPathRef.current.length > 0,
            });
            return;
          }
        }

        setTasks(result.tasks);
      };

      scheduleAnimTimer(`${nextCompleted ? 'complete' : 'uncheck'}:${taskId}`, pauseMs, () => {
        // When the parent's completed section is hidden, softly slide-down & fade out before tucking inside "Completed N"
        if (nextCompleted && collapsedCompletedIdsRef.current.has(parentScopeId)) {
          setExitingTaskIds((prev) => new Set(prev).add(taskId));
          scheduleAnimTimer(`exit:${taskId}`, 220, commitSubtaskToggle);
          return;
        }
        commitSubtaskToggle();
      });
      return;
    }

    // 2) MAIN TASK COMPLETED in normal list: Draw checkmark in place -> pause -> smooth slide down -> archive + FLIP siblings up!
    if (nextCompleted && !isCompletedList(targetTask.listId)) {
      setCompletingTaskIds((prev) => new Set(prev).add(taskId));
      scheduleAnimTimer(`complete:${taskId}`, 380, () => {
        setExitingTaskIds((prev) => new Set(prev).add(taskId));
        scheduleAnimTimer(`exit:${taskId}`, 260, () => {
          cancelTaskAnim(taskId);
          const latest = findTaskById(tasksRef.current, taskId);
          if (!latest || isCompletedList(latest.listId)) return;
          prepareTaskListFlip();
          takeSnapshot();
          archiveRootTaskToCompleted(tasksRef.current, latest, 'Moved to Completed');
        });
      });
      return;
    }

    // 3) MAIN TASK UNTICKED in Completed list: Uncheck spring in place -> smooth slide up -> restore (preserving subtasks) + FLIP siblings up!
    if (!nextCompleted && isCompletedList(targetTask.listId)) {
      setUncheckingTaskIds((prev) => new Set(prev).add(taskId));
      scheduleAnimTimer(`uncheck:${taskId}`, 220, () => {
        setExitingTaskIds((prev) => new Set(prev).add(taskId));
        scheduleAnimTimer(`exit:${taskId}`, 240, () => {
          cancelTaskAnim(taskId);
          const latest = findTaskById(tasksRef.current, taskId);
          if (!latest || !isCompletedList(latest.listId)) return;
          prepareTaskListFlip();
          takeSnapshot();
          restoreRootTaskFromCompleted(tasksRef.current, latest);
        });
      });
      return;
    }

    // Fallback toggle
    recordLastEditedTask(taskId);
    takeSnapshot();
    setTasks((prev) =>
      updateTaskInTree(prev, taskId, (t) => setSubtreeCompleted(t, nextCompleted))
    );
  };

  // Insert a Divider item (same-level or root) via Ctrl+D, Right-Click Slice on PC, or Left->Right Slice on Mobile
  const handleInsertDivider = (
    targetTaskId?: string | null,
    placement: 'before' | 'after' | 'end' = 'after'
  ) => {
    const curListId = activeListIdRef.current;
    if (isCompletedList(curListId) || isPinnedList(curListId)) return;

    takeSnapshot();
    if (targetTaskId && (placement === 'before' || placement === 'after')) {
      const targetObj = findTaskById(tasksRef.current, targetTaskId);
      const divider = createDivider(targetObj?.listId || curListId);
      setTasks((prev) => {
        const res =
          placement === 'before'
            ? insertTaskBeforeInTree(prev, targetTaskId, divider)
            : insertTaskAfterInTree(prev, targetTaskId, divider);
        return res.inserted ? res.tasks : [...prev, divider];
      });
      return;
    }

    const divider = createDivider(curListId);
    const curDrill = drillDownPathRef.current;
    const curParentId = curDrill.length > 0 ? curDrill[curDrill.length - 1] : null;
    if (curParentId) {
      setTasks((prev) => addSubtaskInTree(prev, curParentId, divider));
    } else {
      setTasks((prev) => [...prev, divider]);
    }
  };

  // Requirement: Task mới sẽ luôn ở dưới task cũ (appended to bottom)
  // If adding a new subtask inside a task that is currently in Completed, auto-pull it up to its old list (or recreate that list)!
  const handleAddTask = (title: string, addSubtaskImmediately = false) => {
    if (!currentParentTask && isPinnedList(activeListId)) return;
    takeSnapshot();
    if (currentParentTask) {
      const parentPath = findTaskPath(tasksRef.current, currentParentTask.id);
      const rootBefore = parentPath && parentPath.length > 0 ? parentPath[0] : null;
      const newSubtask = createEmptyTask(title, rootBefore?.listId || activeListId);
      lastEditedRootTaskIdRef.current = newSubtask.id;
      const updated = addSubtaskAndSyncAncestors(tasksRef.current, currentParentTask.id, newSubtask);

      if (rootBefore && isCompletedList(rootBefore.listId)) {
        const updatedRoot = findTaskById(updated, rootBefore.id);
        if (updatedRoot) {
          restoreRootTaskFromCompleted(updated, updatedRoot, { followRestoredTask: true });
        } else {
          setTasks(updated);
        }
      } else {
        setTasks(updated);
      }

      if (addSubtaskImmediately) {
        setSelectedTaskId(newSubtask.id);
        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('mintasker:add-subtask-to-selected', {
              detail: { taskId: newSubtask.id },
            })
          );
        }, 40);
      }
      return;
    }

    let targetListId = activeListId;
    if (!targetListId && lists.length === 0) {
      const defaultList: TaskList = { id: `list-${Date.now()}`, name: 'My List' };
      setLists([defaultList]);
      targetListId = defaultList.id;
      setActiveListId(defaultList.id);
    }

    const newTask = createEmptyTask(title, targetListId);
    lastEditedRootTaskIdRef.current = newTask.id;
    setTasks((prev) => sortListTasksByLeadingNumber([...prev, newTask], targetListId));

    if (addSubtaskImmediately) {
      setSelectedTaskId(newTask.id);
      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('mintasker:add-subtask-to-selected', {
            detail: { taskId: newTask.id },
          })
        );
      }, 40);
    }
  };

  const handleAddSubtask = (
    parentTaskId: string,
    title: string,
    openChildImmediately = false
  ) => {
    recordLastEditedTask(parentTaskId);
    takeSnapshot();
    const parentPath = findTaskPath(tasksRef.current, parentTaskId);
    const rootBefore = parentPath && parentPath.length > 0 ? parentPath[0] : null;
    const newSubtask = createEmptyTask(title, rootBefore?.listId || activeListId);
    const updated = addSubtaskAndSyncAncestors(tasksRef.current, parentTaskId, newSubtask);

    if (rootBefore && isCompletedList(rootBefore.listId)) {
      const updatedRoot = findTaskById(updated, rootBefore.id);
      if (updatedRoot) {
        restoreRootTaskFromCompleted(updated, updatedRoot, {
          followRestoredTask: drillDownPathRef.current.length > 0,
        });
      } else {
        setTasks(updated);
      }
    } else {
      setTasks(updated);
    }

    if (openChildImmediately) {
      setSelectedTaskId(newSubtask.id);
      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('mintasker:add-subtask-to-selected', {
            detail: { taskId: newSubtask.id },
          })
        );
      }, 50);
    }
  };

  const handleRenameTask = (taskId: string, newTitle: string) => {
    const existing = findTaskById(tasksRef.current, taskId);
    if (!existing) return;
    if (!isDividerTask(existing)) {
      recordLastEditedTask(taskId);
    }
    prepareTaskListFlip(taskId);
    takeSnapshot();
    setTasks((prev) => {
      const updated = updateTaskInTree(prev, taskId, (t) => ({ ...t, title: newTitle }));
      return isDividerTask(existing) ? updated : sortSiblingScopeInTree(updated, taskId);
    });
  };

  const isAttachmentFileReferencedElsewhere = (
    fileName: string,
    excludeAttachmentId: string,
    allTasksList: Task[],
    allListsArr: TaskList[]
  ): boolean => {
    for (const t of flattenTasks(allTasksList)) {
      if (t.attachments?.some((a) => a.fileName === fileName && a.id !== excludeAttachmentId)) {
        return true;
      }
    }
    for (const l of allListsArr) {
      if (l.attachments?.some((a) => a.fileName === fileName && a.id !== excludeAttachmentId)) {
        return true;
      }
    }
    return false;
  };

  const handleAddTaskAttachment = (taskId: string, attachment: Attachment) => {
    takeSnapshot();
    recordLastEditedTask(taskId);
    setTasks((prev) =>
      updateTaskInTree(prev, taskId, (t) => ({
        ...t,
        attachments: [...(t.attachments || []), attachment],
      }))
    );
  };

  const handleDeleteTaskAttachment = (taskId: string, attachmentId: string) => {
    const task = findTaskById(tasksRef.current, taskId);
    const targetAtt = task?.attachments?.find((a) => a.id === attachmentId);
    takeSnapshot();
    setTasks((prev) =>
      updateTaskInTree(prev, taskId, (t) => {
        const remaining = (t.attachments || []).filter((a) => a.id !== attachmentId);
        if (remaining.length === 0) {
          const { attachments: _removed, ...rest } = t;
          return rest;
        }
        return { ...t, attachments: remaining };
      })
    );
    if (
      targetAtt?.fileName &&
      !isAttachmentFileReferencedElsewhere(
        targetAtt.fileName,
        attachmentId,
        tasksRef.current,
        listsRef.current
      )
    ) {
      window.electronAPI?.deleteAttachment?.(targetAtt.fileName).catch(() => {});
    }
  };

  const handleAddListAttachment = (listId: string, attachment: Attachment) => {
    takeSnapshot();
    setLists((prev) =>
      prev.map((l) =>
        l.id === listId ? { ...l, attachments: [...(l.attachments || []), attachment] } : l
      )
    );
  };

  const handleDeleteListAttachment = (listId: string, attachmentId: string) => {
    const list = listsRef.current.find((l) => l.id === listId);
    const targetAtt = list?.attachments?.find((a) => a.id === attachmentId);
    takeSnapshot();
    setLists((prev) =>
      prev.map((l) => {
        if (l.id !== listId) return l;
        const remaining = (l.attachments || []).filter((a) => a.id !== attachmentId);
        if (remaining.length === 0) {
          const { attachments: _removed, ...rest } = l;
          return rest;
        }
        return { ...l, attachments: remaining };
      })
    );
    if (
      targetAtt?.fileName &&
      !isAttachmentFileReferencedElsewhere(
        targetAtt.fileName,
        attachmentId,
        tasksRef.current,
        listsRef.current
      )
    ) {
      window.electronAPI?.deleteAttachment?.(targetAtt.fileName).catch(() => {});
    }
  };

  const handleUpdateNotes = (notes: string) => {
    const now = Date.now();
    if (now - lastNoteSnapshotRef.current > 1200) {
      takeSnapshot();
      lastNoteSnapshotRef.current = now;
    }
    if (selectedTaskId) {
      recordLastEditedTask(selectedTaskId);
      setTasks((prev) =>
        updateTaskInTree(prev, selectedTaskId, (t) => ({ ...t, notes }))
      );
    } else if (currentParentTask) {
      setTasks((prev) =>
        updateTaskInTree(prev, currentParentTask.id, (t) => ({ ...t, notes }))
      );
    } else if (activeList) {
      handleUpdateListDescription(activeList.id, notes);
    }
  };

  const handleDeleteTask = (taskId: string, nextSelectedTaskId?: string | null) => {
    prepareTaskListFlip();
    takeSnapshot();
    const curSelected = selectedTaskIdRef.current;
    const curDrill = drillDownPathRef.current;
    const wasSelectedOrDescendant =
      curSelected !== null && isDescendantOrSelf(tasksRef.current, taskId, curSelected);

    setTasks((prev) => deleteTaskInTree(prev, taskId));

    if (wasSelectedOrDescendant) {
      setSelectedTaskId(nextSelectedTaskId !== undefined ? nextSelectedTaskId : null);
    }
    if (curDrill.includes(taskId)) {
      const idx = curDrill.indexOf(taskId);
      setDrillDownPath(curDrill.slice(0, idx));
    }
  };

  // Backspace on a selected task deletes it and pushes selection up to the previous same-level sibling
  const handleDeleteSelectedWithBackspace = () => {
    const currentId = selectedTaskIdRef.current;
    if (!currentId) return;
    const ctx = findSiblingContext(tasksRef.current, currentId);
    let nextSelectedId: string | null = null;
    if (ctx) {
      if (ctx.index > 0) {
        nextSelectedId = ctx.siblings[ctx.index - 1].id;
      } else if (ctx.siblings.length > 1) {
        nextSelectedId = ctx.siblings[1].id;
      }
    }
    handleDeleteTask(currentId, nextSelectedId);
  };

  // Helper to copy plain text to OS clipboard reliably across Electron, Android APK, and browsers
  const writeSystemClipboard = (text: string) => {
    if (window.electronAPI?.copyToClipboard) {
      window.electronAPI.copyToClipboard(text).catch(() => {});
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        fallbackCopyText(text);
      });
    } else {
      fallbackCopyText(text);
    }
  };

  const fallbackCopyText = (text: string) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch {}
  };

  // Copy task (stores deep task tree with all subtasks & notes in app clipboard AND copies indented bullet points to OS clipboard)
  const handleCopyTask = (taskId: string) => {
    const task = findTaskById(tasksRef.current, taskId);
    if (!task) return;
    const snapshot: Task = JSON.parse(JSON.stringify(task));
    const mdText = formatTaskAsMarkdown(snapshot);
    lastCopiedMarkdownRef.current = mdText;
    setCopiedTask(snapshot);
    writeSystemClipboard(mdText);

    const short = formatShortTitle(snapshot.title);
    showActionToast(isMobileRef.current ? `Copied "${short}"` : `Copied "${short}" · Ctrl+V to paste`);
  };

  // Cross-level drag & drop: move any task/subtask before, after, or inside any other task/subtask
  // Automatically keeps incomplete tasks above completed subtasks and pulls from Completed if needed!
  const handleMoveTaskRelative = (
    draggedId: string,
    targetId: string,
    placement: DropPlacement
  ) => {
    if (!draggedId || !targetId || draggedId === targetId) return;
    if (isDescendantOrSelf(tasksRef.current, draggedId, targetId)) return;
    const draggedObj = findTaskById(tasksRef.current, draggedId);
    prepareTaskListFlip(draggedId);
    takeSnapshot();
    const movedTree = moveTaskRelativeInTree(tasksRef.current, draggedId, targetId, placement);
    const destPath = findTaskPath(movedTree, draggedId);
    const destRoot = destPath && destPath.length > 0 ? destPath[0] : null;
    if (
      draggedObj &&
      !isDividerTask(draggedObj) &&
      !draggedObj.completed &&
      destRoot &&
      destRoot.id !== draggedId &&
      isCompletedList(destRoot.listId)
    ) {
      restoreRootTaskFromCompleted(movedTree, destRoot, {
        followRestoredTask: drillDownPathRef.current.length > 0,
      });
    } else {
      setTasks(movedTree);
    }
    recordLastEditedTask(placement === 'inside' ? targetId : draggedId);
  };

  // Dragging a subtask onto blank bottom area promotes it out to the root level of the current view
  const handlePromoteTaskToScopeEnd = (draggedId: string) => {
    const dragged = findTaskById(tasksRef.current, draggedId);
    if (!dragged) return;
    const curDrill = drillDownPathRef.current;
    const targetParentId = curDrill.length > 0 ? curDrill[curDrill.length - 1] : null;
    if (targetParentId && isDescendantOrSelf(tasksRef.current, draggedId, targetParentId)) return;

    takeSnapshot();
    const targetListId = activeListIdRef.current || dragged.listId;
    const movedNode = updateSubtreeListId(dragged, targetListId);
    const stripped = deleteTaskInTree(tasksRef.current, draggedId);
    if (targetParentId) {
      const updated = addSubtaskAndSyncAncestors(stripped, targetParentId, movedNode);
      const destPath = findTaskPath(updated, targetParentId);
      const destRoot = destPath && destPath.length > 0 ? destPath[0] : null;
      if (!isDividerTask(movedNode) && !movedNode.completed && destRoot && isCompletedList(destRoot.listId)) {
        restoreRootTaskFromCompleted(updated, destRoot, { followRestoredTask: true });
      } else {
        setTasks(updated);
      }
    } else {
      setTasks(
        isDividerTask(movedNode)
          ? [...stripped, movedNode]
          : sortListTasksByLeadingNumber([...stripped, movedNode], targetListId)
      );
    }
    lastEditedRootTaskIdRef.current = draggedId;
  };

  const handleShiftEnterFallback = () => {
    const targetId = resolveLastEditedScopeTaskId();
    if (targetId) {
      window.dispatchEvent(
        new CustomEvent('mintasker:add-subtask-to-selected', {
          detail: { taskId: targetId },
        })
      );
    }
  };

  // Paste a multi-item bullet/dash/numbered text list as a single "Pasted Tasks" parent with all parsed subtasks
  const handlePasteListText = (rawText: string, explicitParentTaskId?: string | null): boolean => {
    const curDrill = drillDownPathRef.current;
    const drilledParentId = curDrill.length > 0 ? curDrill[curDrill.length - 1] : null;
    const effectiveParentId = explicitParentTaskId || drilledParentId;

    let targetListId = activeListIdRef.current;
    let rootBefore: Task | null = null;

    if (effectiveParentId) {
      const parentPath = findTaskPath(tasksRef.current, effectiveParentId);
      rootBefore = parentPath && parentPath.length > 0 ? parentPath[0] : null;
      if (rootBefore?.listId) targetListId = rootBefore.listId;
      if (isPinnedList(targetListId)) return false;
    } else {
      if (isCompletedList(targetListId) || isPinnedList(targetListId)) return false;
      if (!targetListId && listsRef.current.length === 0) {
        const defaultList: TaskList = ensureCompletedList([
          { id: `list-${Date.now()}`, name: 'My List' },
        ])[0];
        setLists(ensureCompletedList([defaultList]));
        targetListId = defaultList.id;
        setActiveListId(defaultList.id);
      }
    }

    const parsed = parsePastedTaskList(rawText, targetListId, 'Pasted Tasks');
    if (!parsed) return false;

    takeSnapshot();
    lastEditedRootTaskIdRef.current = parsed.parentTask.id;

    if (effectiveParentId) {
      const updated = addSubtaskAndSyncAncestors(
        tasksRef.current,
        effectiveParentId,
        parsed.parentTask
      );
      if (rootBefore && isCompletedList(rootBefore.listId)) {
        const updatedRoot = findTaskById(updated, rootBefore.id);
        if (updatedRoot) {
          restoreRootTaskFromCompleted(updated, updatedRoot, {
            followRestoredTask: curDrill.length > 0,
          });
        } else {
          setTasks(updated);
        }
      } else {
        setTasks(updated);
      }
    } else {
      setTasks((prev) =>
        sortListTasksByLeadingNumber([...prev, parsed.parentTask], targetListId)
      );
    }

    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (effectiveParentId) next.add(effectiveParentId);
      for (const id of parsed.expandIds) next.add(id);
      return next;
    });
    setSelectedTaskId(parsed.parentTask.id);
    showActionToast(`Pasted ${parsed.itemCount} subtasks`);
    return true;
  };

  // Decide between pasting the internal copied Min Tasker task vs parsing a newly copied external list
  const handleExternalOrInternalPaste = (clipText: string): boolean => {
    const trimmed = (clipText || '').trim();
    const copied = copiedTaskRef.current;
    const copiedMd = lastCopiedMarkdownRef.current.trim();

    // If OS clipboard still matches the task copied inside Min Tasker (or clipboard text is empty), paste that task directly
    if (copied && (!trimmed || (copiedMd && trimmed === copiedMd))) {
      handlePasteTask();
      return true;
    }

    // Otherwise check if the pasted text is a bullet/dash/numbered list -> convert to "Pasted Tasks" with subtasks
    if (trimmed && handlePasteListText(clipText)) {
      if (copied) setCopiedTask(null);
      return true;
    }

    return false;
  };

  // Paste previously copied task into current scope (or immediately below selected task)
  const handlePasteTask = () => {
    const source = copiedTaskRef.current;
    if (!source) return;

    let targetListId = activeListIdRef.current;
    if (!targetListId && listsRef.current.length === 0) {
      const defaultList: TaskList = { id: `list-${Date.now()}`, name: 'My List' };
      setLists([defaultList]);
      targetListId = defaultList.id;
      setActiveListId(defaultList.id);
    }

    const selectedId = selectedTaskIdRef.current;
    const selectedObj = selectedId ? findTaskById(tasksRef.current, selectedId) : null;
    const resolvedListId = selectedObj?.listId || targetListId;
    if (isPinnedList(resolvedListId)) return;
    const cloned = cloneTaskTreeWithNewIds(source, resolvedListId);

    takeSnapshot();

    if (selectedObj) {
      setTasks((prev) => {
        const res = insertTaskAfterInTree(prev, selectedObj.id, cloned);
        return res.inserted ? res.tasks : [...prev, cloned];
      });
      setSelectedTaskId(cloned.id);
    } else {
      const curDrill = drillDownPathRef.current;
      const curParentId = curDrill.length > 0 ? curDrill[curDrill.length - 1] : null;
      if (curParentId) {
        setTasks((prev) => addSubtaskInTree(prev, curParentId, cloned));
      } else {
        setTasks((prev) => [...prev, cloned]);
      }
    }

    showActionToast(`Pasted "${formatShortTitle(cloned.title)}"`);
  };

  // Duplicate a task right below itself (Ctrl+D)
  const handleDuplicateTask = (taskId: string) => {
    const task = findTaskById(tasksRef.current, taskId);
    if (!task) return;
    const cloned = cloneTaskTreeWithNewIds(task, task.listId || activeListIdRef.current);
    takeSnapshot();
    setTasks((prev) => {
      const res = insertTaskAfterInTree(prev, taskId, cloned);
      return res.inserted ? res.tasks : [...prev, cloned];
    });
    setSelectedTaskId(cloned.id);
    showActionToast(`Duplicated "${formatShortTitle(cloned.title)}"`);
  };

  // Move task (with full nested subtasks & notes) to another List or inside another Task
  const handleMoveTask = (
    taskId: string,
    targetListId: string,
    targetParentTaskId: string | null,
    destinationLabel: string
  ) => {
    const task = findTaskById(tasksRef.current, taskId);
    if (!task) return;
    if (targetParentTaskId && isDescendantOrSelf(tasksRef.current, taskId, targetParentTaskId)) {
      return;
    }

    takeSnapshot();
    const movedSubtree = updateSubtreeListId(task, targetListId);
    const stripped = deleteTaskInTree(tasksRef.current, taskId);

    if (targetParentTaskId) {
      const added = addSubtaskAndSyncAncestors(stripped, targetParentTaskId, movedSubtree);
      const destPath = findTaskPath(added, targetParentTaskId);
      const destRoot = destPath && destPath.length > 0 ? destPath[0] : null;
      if (
        !isDividerTask(movedSubtree) &&
        !movedSubtree.completed &&
        destRoot &&
        isCompletedList(destRoot.listId)
      ) {
        restoreRootTaskFromCompleted(added, destRoot, {
          toastMessage: `Moved & restored to "${formatShortTitle(destRoot.originListName || destinationLabel)}"`,
        });
        setMovingTaskId(null);
        return;
      }
      setTasks(added);
    } else {
      const next = [...stripped, movedSubtree];
      setTasks(isDividerTask(movedSubtree) ? next : sortListTasksByLeadingNumber(next, targetListId));
    }

    const curSelected = selectedTaskIdRef.current;
    if (curSelected && isDescendantOrSelf(tasksRef.current, taskId, curSelected)) {
      setSelectedTaskId(null);
    }

    const curDrill = drillDownPathRef.current;
    const badDrillIdx = curDrill.findIndex((id) => isDescendantOrSelf(tasksRef.current, taskId, id));
    if (badDrillIdx !== -1) {
      setDrillDownPath(curDrill.slice(0, badDrillIdx));
    }

    setMovingTaskId(null);
    showActionToast(`Moved to "${formatShortTitle(destinationLabel)}"`);
  };

  const handleSelectList = (listId: string) => {
    clearPendingTaskListFlip();
    setActiveListId(listId);
    setDrillDownPath([]);
    setSelectedTaskId(null);
  };

  const handleAddList = (name: string) => {
    takeSnapshot();
    const newList: TaskList = {
      id: `list-${Date.now()}`,
      name,
    };
    setLists((prev) => ensureCompletedList([...prev, newList]));
    setActiveListId(newList.id);
    setDrillDownPath([]);
    setSelectedTaskId(null);
  };

  // Pin / Unpin any non-divider task or subtask
  const handleTogglePinTask = (taskId: string) => {
    const existing = findTaskById(tasksRef.current, taskId);
    if (!existing || isDividerTask(existing) || isCompletedList(existing.listId)) return;
    const nextPinned = !existing.pinned;
    takeSnapshot();
    setTasks((prev) =>
      updateTaskInTree(prev, taskId, (t) => {
        if (nextPinned) {
          return { ...t, pinned: true, pinnedAt: new Date().toISOString() };
        }
        const { pinned: _p, pinnedAt: _pa, ...rest } = t;
        return rest;
      })
    );
    showActionToast(nextPinned ? 'Pinned' : 'Unpinned');
  };

  // Jump directly back to a pinned task's exact origin location (switches list, expands ancestors, scrolls & flashes)
  const handleLocateTask = (taskId: string) => {
    const fullPath = findTaskPath(tasksRef.current, taskId);
    if (!fullPath || fullPath.length === 0) return;

    const root = fullPath[0];
    const target = fullPath[fullPath.length - 1];
    const ancestorIds = fullPath.slice(0, -1).map((t) => t.id);

    clearPendingTaskListFlip();

    const curListId = activeListIdRef.current;
    const curDrill = drillDownPathRef.current;
    const isAlreadyInAncestorDrill =
      curListId === root.listId &&
      curDrill.length > 0 &&
      curDrill.length <= ancestorIds.length &&
      curDrill.every((id, idx) => ancestorIds[idx] === id);

    if (curListId !== root.listId) {
      setActiveListId(root.listId);
    }
    if (!isAlreadyInAncestorDrill) {
      setDrillDownPath([]);
    }

    if (ancestorIds.length > 0) {
      setExpandedTaskIds((prev) => {
        const next = new Set(prev);
        for (const id of ancestorIds) next.add(id);
        return next;
      });
      if (target.completed) {
        setCollapsedCompletedIds((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const id of ancestorIds) {
            if (next.has(id)) {
              next.delete(id);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    }

    setSelectedTaskId(target.id);

    if (locateTimerRef.current) clearTimeout(locateTimerRef.current);
    setLocatedTaskId(target.id);
    locateTimerRef.current = setTimeout(() => {
      setLocatedTaskId(null);
    }, 1500);

    window.dispatchEvent(new CustomEvent('mintasker:locate-task', { detail: { taskId: target.id } }));
  };

  // Requirement: Khi xoá 1 list, vị trí sẽ tự động nhảy lên list bên trên list bị xoá (Completed list cannot be deleted)
  const handleDeleteList = (listId: string) => {
    if (isCompletedList(listId) || isPinnedList(listId)) return;
    takeSnapshot();
    const deletedIndex = lists.findIndex((l) => l.id === listId);
    const remaining = ensureCompletedList(lists.filter((l) => l.id !== listId));
    setLists(remaining);
    setTasks((prev) => prev.filter((t) => t.listId !== listId));
    setDrillDownPath([]);
    if (activeListId === listId) {
      if (remaining.length > 0) {
        const nextIndex = Math.max(0, Math.min(deletedIndex - 1, remaining.length - 1));
        setActiveListId(remaining[nextIndex].id);
      } else {
        setActiveListId('');
      }
      setSelectedTaskId(null);
    }
  };

  // Rename handlers (Completed & Pinned lists cannot be renamed)
  const handleRenameList = (listId: string, newName: string) => {
    if (isCompletedList(listId) || isPinnedList(listId)) return;
    takeSnapshot();
    setLists((prev) =>
      prev.map((l) => (l.id === listId ? { ...l, name: newName } : l))
    );
  };

  const handleUpdateListDescription = (listId: string, description: string) => {
    const now = Date.now();
    if (now - lastNoteSnapshotRef.current > 1200) {
      takeSnapshot();
      lastNoteSnapshotRef.current = now;
    }
    setLists((prev) =>
      prev.map((l) => (l.id === listId ? { ...l, description } : l))
    );
  };

  // Reorder handlers (Completed list stays locked at bottom)
  const handleReorderLists = (fromIndex: number, toIndex: number) => {
    const current = listsRef.current;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= current.length ||
      toIndex >= current.length
    ) {
      return;
    }
    if (isCompletedList(current[fromIndex]) || isCompletedList(current[toIndex])) {
      return;
    }
    takeSnapshot();
    setLists((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved || isCompletedList(moved)) return prev;
      next.splice(toIndex, 0, moved);
      return ensureCompletedList(next);
    });
  };

  const handleReorderTasks = (fromIndex: number, toIndex: number) => {
    takeSnapshot();
    if (currentParentTask) {
      setTasks((prev) => reorderTasksInTree(prev, currentParentTask.id, fromIndex, toIndex));
    } else {
      setTasks((prev) => {
        const currentListId = activeListIdRef.current || activeListId;
        const listTasks = prev.filter((t) => t.listId === currentListId);
        if (fromIndex < 0 || fromIndex >= listTasks.length || toIndex < 0 || toIndex >= listTasks.length) {
          return prev;
        }
        const reordered = [...listTasks];
        const [moved] = reordered.splice(fromIndex, 1);
        if (!moved) return prev;
        reordered.splice(toIndex, 0, moved);

        let idx = 0;
        return prev.map((t) => {
          if (t.listId === currentListId) {
            const nextItem = reordered[idx++];
            return nextItem || t;
          }
          return t;
        });
      });
    }
  };

  const handleReorderSubtasks = (parentTaskId: string, fromIndex: number, toIndex: number) => {
    takeSnapshot();
    setTasks((prev) => reorderTasksInTree(prev, parentTaskId, fromIndex, toIndex));
  };

  // Drill-down navigation: resolve full ancestor path down to taskId (and sync source list when invoked from Pinned view)
  const handleDrillDown = (taskId: string) => {
    clearPendingTaskListFlip();
    const fullPath = findTaskPath(tasksRef.current, taskId);
    if (fullPath && fullPath.length > 0) {
      const rootListId = fullPath[0].listId;
      if (rootListId && rootListId !== activeListIdRef.current) {
        setActiveListId(rootListId);
      }
      setDrillDownPath(fullPath.map((t) => t.id));
    } else {
      setDrillDownPath((prev) => [...prev, taskId]);
    }
    setSelectedTaskId(null);
  };

  // Switch list and drill directly into a nested task in one step (used by Mobile Lists tree)
  const handleSelectListAndDrillDown = (listId: string, taskId: string) => {
    setActiveListId(listId);
    const fullPath = findTaskPath(tasks, taskId);
    if (fullPath && fullPath.length > 0) {
      setDrillDownPath(fullPath.map((t) => t.id));
    } else {
      setDrillDownPath([taskId]);
    }
    setSelectedTaskId(null);
  };

  const handleNavigateBack = () => {
    setDrillDownPath((prev) => prev.slice(0, -1));
    setSelectedTaskId(null);
  };

  const handleNavigateToCrumb = (taskId: string | null) => {
    if (taskId === null) {
      setDrillDownPath([]);
    } else {
      const idx = drillDownPath.indexOf(taskId);
      if (idx !== -1) {
        setDrillDownPath(drillDownPath.slice(0, idx + 1));
      }
    }
    setSelectedTaskId(null);
  };

  const handleExportData = () => {
    const data = { tasks, lists, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tasks-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportData = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string);
          if (Array.isArray(parsed.tasks)) {
            setTasks(parsed.tasks);
            if (Array.isArray(parsed.lists)) {
              setLists(parsed.lists);
              if (parsed.lists.length > 0) setActiveListId(parsed.lists[0].id);
            }
            setSelectedTaskId(null);
          }
        } catch (err) {
          alert('Invalid backup format');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const activeListStats = computeListTaskStats(tasks, activeList);

  // Render panel based on slot and whether it is in center or side
  const renderPanel = (
    slot: PanelSlot,
    isCenter: boolean,
    onSwap?: () => void,
    sidePosition: 'left' | 'right' | 'center' = 'center'
  ) => {
    if (slot === 'tasks') {
      return (
        <CenterTaskView
          tasks={currentScopeTasks}
          activeListId={activeListId}
          activeListName={activeListName}
          selectedTaskId={selectedTaskId}
          drillDownTasks={drillDownTasks}
          expandedTaskIds={expandedTaskIds}
          onExpandedTaskIdsChange={setExpandedTaskIds}
          collapsedCompletedIds={collapsedCompletedIds}
          onToggleCompletedCollapsed={handleToggleCompletedCollapsed}
          scopedPinnedEntries={currentScopePinnedEntries}
          pinnedListGroups={pinnedListGroups}
          collapsedPinnedScopes={collapsedPinnedScopes}
          onTogglePinnedCollapsed={handleTogglePinnedCollapsed}
          locatedTaskId={locatedTaskId}
          completingTaskIds={completingTaskIds}
          uncheckingTaskIds={uncheckingTaskIds}
          exitingTaskIds={exitingTaskIds}
          initialScrollTop={initialView.taskScrollTop}
          isFocusMode={isFocusMode}
          isCenterMode={isCenter}
          isLeftOpen={isLeftOpen}
          isRightOpen={isRightOpen}
          sidePosition={sidePosition}
          onSwapToCenter={onSwap}
          onSelectTask={handleSelectTask}
          onDrillDown={handleDrillDown}
          onNavigateBack={handleNavigateBack}
          onNavigateToCrumb={handleNavigateToCrumb}
          onToggleTaskComplete={handleToggleTaskComplete}
          onDeleteTask={handleDeleteTask}
          onAddTask={handleAddTask}
          onAddSubtask={handleAddSubtask}
          onRenameTask={handleRenameTask}
          onRenameList={handleRenameList}
          onReorderTasks={handleReorderTasks}
          onReorderSubtasks={handleReorderSubtasks}
          onMoveTaskRelative={handleMoveTaskRelative}
          onPromoteTaskToScopeEnd={handlePromoteTaskToScopeEnd}
          onShiftEnterFallback={handleShiftEnterFallback}
          onInsertDivider={handleInsertDivider}
          onCopyTask={handleCopyTask}
          onMoveTask={(taskId) => setMovingTaskId(taskId)}
          onPasteListText={handlePasteListText}
          onTogglePinTask={handleTogglePinTask}
          onLocateTask={handleLocateTask}
          onSelectList={handleSelectList}
        />
      );
    }
    if (slot === 'notes') {
      return (
        <RightNotesView
          task={selectedTask}
          activeList={activeList || null}
          listStats={activeListStats}
          isPinnedView={isPinnedView}
          pinnedCount={allPinnedEntries.length}
          pinnedListCount={pinnedListGroups.length}
          isTaskSelected={Boolean(selectedTaskId && selectedTask && selectedTask.id === selectedTaskId)}
          isFocusMode={isFocusMode}
          isCenterMode={isCenter}
          isLeftOpen={isLeftOpen}
          isRightOpen={isRightOpen}
          sidePosition={sidePosition}
          onSwapToCenter={onSwap}
          onUpdateTaskNotes={handleUpdateNotes}
          onUpdateListDescription={handleUpdateListDescription}
          onAddTaskAttachment={handleAddTaskAttachment}
          onDeleteTaskAttachment={handleDeleteTaskAttachment}
          onAddListAttachment={handleAddListAttachment}
          onDeleteListAttachment={handleDeleteListAttachment}
          onNotify={showActionToast}
          onClearSelectedTask={() => setSelectedTaskId(null)}
        />
      );
    }
    if (slot === 'lists') {
      return (
        <SidebarLists
          lists={lists}
          tasks={tasks}
          activeListId={activeListId}
          pinnedCount={allPinnedEntries.length}
          selectedTaskId={selectedTaskId}
          searchQuery={searchQuery}
          isFocusMode={isFocusMode}
          isCenterMode={isCenter}
          isLeftOpen={isLeftOpen}
          isRightOpen={isRightOpen}
          sidePosition={sidePosition}
          onSwapToCenter={onSwap}
          onSearchChange={setSearchQuery}
          onSelectList={handleSelectList}
          onSelectTask={setSelectedTaskId}
          onAddList={handleAddList}
          onDeleteList={handleDeleteList}
          onRenameList={handleRenameList}
          onReorderLists={handleReorderLists}
        />
      );
    }
    return null;
  };

  if (vaultStatus === 'checking') {
    return <div className="w-full h-full bg-black" />;
  }

  if (vaultStatus === 'needs-setup') {
    return (
      <VaultSetupView
        onOpenExisting={handleOpenExistingFolder}
        onCreateNew={handleCreateNewFolder}
        onUseLocalStorage={window.electronAPI?.isAndroid ? handleUseInternalStorage : undefined}
      />
    );
  }

  const movingTask = movingTaskId ? findTaskById(tasks, movingTaskId) : null;

  if (isMobile) {
    return (
      <>
        <MobileShell
          lists={lists}
          allTasks={tasks}
          scopeTasks={currentScopeTasks}
          activeList={activeList || null}
          activeListId={activeListId}
          selectedTaskId={selectedTaskId}
          selectedTaskForNote={selectedTask}
          listStats={activeListStats}
          isTaskExplicitlySelected={Boolean(selectedTaskId && selectedTask && selectedTask.id === selectedTaskId)}
          drillDownTasks={drillDownTasks}
          expandedTaskIds={expandedTaskIds}
          onExpandedTaskIdsChange={setExpandedTaskIds}
          drawerExpandedIds={drawerExpandedIds}
          onDrawerExpandedIdsChange={setDrawerExpandedIds}
          collapsedCompletedIds={collapsedCompletedIds}
          onToggleCompletedCollapsed={handleToggleCompletedCollapsed}
          scopedPinnedEntries={currentScopePinnedEntries}
          pinnedListGroups={pinnedListGroups}
          totalPinnedCount={allPinnedEntries.length}
          collapsedPinnedScopes={collapsedPinnedScopes}
          onTogglePinnedCollapsed={handleTogglePinnedCollapsed}
          locatedTaskId={locatedTaskId}
          completingTaskIds={completingTaskIds}
          uncheckingTaskIds={uncheckingTaskIds}
          exitingTaskIds={exitingTaskIds}
          initialScrollTop={initialView.taskScrollTop}
          initialNoteSheetMode={initialView.mobileNoteSheetMode}
          initialListsOpen={initialView.mobileListsOpen}
          initialListsFullscreen={initialView.mobileListsFullscreen}
          initialMobileZoom={initialView.mobileZoom}
          canUndo={past.length > 0}
          copiedTask={copiedTask}
          actionToast={actionToast}
          onUndo={handleUndo}
          onSelectList={handleSelectList}
          onAddList={handleAddList}
          onDeleteList={handleDeleteList}
          onRenameList={handleRenameList}
          onReorderLists={handleReorderLists}
          onSelectListAndDrillDown={handleSelectListAndDrillDown}
          onSelectTask={handleSelectTask}
          onClearSelectedTask={() => setSelectedTaskId(null)}
          onDrillDown={handleDrillDown}
          onNavigateBack={handleNavigateBack}
          onNavigateToCrumb={handleNavigateToCrumb}
          onToggleTaskComplete={handleToggleTaskComplete}
          onDeleteTask={handleDeleteTask}
          onAddTask={handleAddTask}
          onAddSubtask={handleAddSubtask}
          onRenameTask={handleRenameTask}
          onReorderTasks={handleReorderTasks}
          onReorderSubtasks={handleReorderSubtasks}
          onMoveTaskRelative={handleMoveTaskRelative}
          onPromoteTaskToScopeEnd={handlePromoteTaskToScopeEnd}
          onInsertDivider={handleInsertDivider}
          onCopyTask={handleCopyTask}
          onPasteTask={handlePasteTask}
          onPasteListText={handlePasteListText}
          onClearCopiedTask={() => setCopiedTask(null)}
          onMoveTask={(taskId) => setMovingTaskId(taskId)}
          onTogglePinTask={handleTogglePinTask}
          onLocateTask={handleLocateTask}
          onUpdateTaskNotes={handleUpdateNotes}
          onUpdateListDescription={handleUpdateListDescription}
          onAddTaskAttachment={handleAddTaskAttachment}
          onDeleteTaskAttachment={handleDeleteTaskAttachment}
          onAddListAttachment={handleAddListAttachment}
          onDeleteListAttachment={handleDeleteListAttachment}
          onNotify={showActionToast}
          currentDataDir={currentDataDir}
          onChooseDataFolder={handleOpenExistingFolder}
          onRefreshData={handleRefreshData}
        />
        {movingTask && (
          <MoveTaskModal
            movingTask={movingTask}
            lists={lists}
            allTasks={tasks}
            activeListId={activeListId}
            onMove={(targetListId, targetParentTaskId, destinationLabel) =>
              handleMoveTask(movingTask.id, targetListId, targetParentTaskId, destinationLabel)
            }
            onClose={() => setMovingTaskId(null)}
          />
        )}
      </>
    );
  }

  return (
    <div
      onClick={handleGlobalClick}
      onDoubleClick={handleGlobalDoubleClick}
      className="w-full h-full flex flex-col bg-black text-white overflow-hidden font-sans select-none relative animate-app-in"
    >
      {/* Always-mounted draggable TitleBar (never unmounts on Focus Mode toggle -> zero jump & always draggable!) */}
      <TitleBar
        tasks={tasks}
        currentDataDir={currentDataDir}
        isFocusMode={isFocusMode}
        onExport={handleExportData}
        onImport={handleImportData}
        onChooseFolder={handleReloadFromDisk}
      />

      {/* Fluid Responsive 3-Column Layout: real Flexbox columns (impossible to overlap at any zoom/width) + GPU-only Focus Mode fade/slide */}
      <div className="flex-1 w-full h-full flex items-center justify-between px-5 sm:px-7 lg:px-10 pb-6 sm:pb-8 relative overflow-hidden">
        {/* Left Column: keeps stable slot during Focus Mode (GPU transform + opacity only -> zero reflow stutter) */}
        <div
          className={`flex items-center justify-start h-full shrink-0 min-w-0 will-change-[transform,opacity] ${
            isLeftOpen
              ? `w-[clamp(170px,20vw,300px)] mr-5 sm:mr-7 lg:mr-10 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isFocusMode
                    ? 'opacity-0 -translate-x-10 pointer-events-none'
                    : 'opacity-100 translate-x-0 pointer-events-auto'
                }`
              : 'w-0 mr-0 opacity-0 -translate-x-10 pointer-events-none overflow-hidden transition-[width,margin,transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'
          }`}
        >
          {renderPanel(leftPanel, false, swapLeftWithCenter, 'left')}
        </div>

        {/* Center Column: Automatically fits exact space between Left & Right with guaranteed gap at every zoom level */}
        <div className="flex flex-col items-center justify-center h-full flex-1 min-w-0 z-10 relative">
          {renderPanel(centerPanel, true, undefined, 'center')}
        </div>

        {/* Right Column: keeps stable slot during Focus Mode (GPU transform + opacity only -> zero reflow stutter) */}
        <div
          className={`flex items-center justify-end h-full shrink-0 min-w-0 will-change-[transform,opacity] ${
            isRightOpen
              ? `w-[clamp(170px,20vw,300px)] ml-5 sm:ml-7 lg:ml-10 transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isFocusMode
                    ? 'opacity-0 translate-x-10 pointer-events-none'
                    : 'opacity-100 translate-x-0 pointer-events-auto'
                }`
              : 'w-0 ml-0 opacity-0 translate-x-10 pointer-events-none overflow-hidden transition-[width,margin,transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'
          }`}
        >
          {renderPanel(rightPanel, false, swapRightWithCenter, 'right')}
        </div>
      </div>

      {/* Stealth folder switcher + version badge at bottom-left (visible on hover) */}
      <BottomLeftCornerControls
        currentDataDir={currentDataDir}
        onOpenExistingFolder={handleOpenExistingFolder}
        onCreateNewFolder={handleCreateNewFolder}
      />

      {/* Move Task To modal */}
      {movingTask && (
        <MoveTaskModal
          movingTask={movingTask}
          lists={lists}
          allTasks={tasks}
          activeListId={activeListId}
          onMove={(targetListId, targetParentTaskId, destinationLabel) =>
            handleMoveTask(movingTask.id, targetListId, targetParentTaskId, destinationLabel)
          }
          onClose={() => setMovingTaskId(null)}
        />
      )}

      {/* Minimalist floating Paste clipboard pill (appears only when a task is copied) */}
      {copiedTask && !movingTask && (
        <div
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full bg-black border border-white/30 text-xs text-white/75 animate-app-in"
        >
          <button
            type="button"
            onClick={handlePasteTask}
            title="Paste task here (Ctrl+V)"
            className="flex items-center gap-1.5 hover:text-white transition-colors max-w-[240px]"
          >
            <ClipboardPaste className="w-3.5 h-3.5 shrink-0 text-white/60" />
            <span className="truncate">Paste &ldquo;{formatShortTitle(copiedTask.title, 22)}&rdquo;</span>
          </button>
          <button
            type="button"
            onClick={() => setCopiedTask(null)}
            title="Clear clipboard (Esc)"
            className="p-0.5 text-white/35 hover:text-white transition-colors rounded-full"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Minimalist transient action toast (Copy / Paste / Duplicate / Move) */}
      {actionToast && zoomToastPercent === null && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none px-3.5 py-1 rounded-full bg-black border border-white/25 font-sans text-xs text-white/80 tracking-wide animate-app-in ${
            copiedTask && !movingTask ? 'bottom-12' : 'bottom-4'
          }`}
        >
          {actionToast}
        </div>
      )}

      {/* Minimalist transient zoom indicator (Ctrl +/-/0 or Ctrl+Wheel) */}
      {zoomToastPercent !== null && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 pointer-events-none select-none px-3 py-1 rounded-full bg-black border border-white/25 font-sans text-xs text-white/75 tracking-wider animate-app-in">
          {zoomToastPercent}%
        </div>
      )}
    </div>
  );
};
