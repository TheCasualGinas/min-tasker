import { Attachment, Task, TaskList } from '../types';

declare global {
  interface Window {
    electronAPI?: {
      platform: string;
      isElectron: boolean;
      isAndroid?: boolean;
      getDataDir: () => Promise<string>;
      getDataDirStatus?: () => Promise<{ configured: boolean; dataDir: string | null }>;
      chooseDataDir: () => Promise<string | null>;
      createDataDir?: (folderName?: string) => Promise<string | null>;
      useInternalStorage?: () => Promise<string | null>;
      openDataDir: () => Promise<boolean>;
      loadLocalData: () => Promise<{ tasks: Task[]; lists: TaskList[] } | null>;
      saveLocalData: (data: { tasks: Task[]; lists: TaskList[] }) => Promise<boolean>;
      onSyncDataUpdated?: (callback: (data: { tasks: Task[]; lists: TaskList[] }) => void) => () => void;
      getAppVersion?: () => Promise<string>;
      checkForUpdates?: () => Promise<{ status: string; version?: string; message?: string }>;
      quitAndInstallUpdate?: () => Promise<boolean>;
      downloadAndInstallUpdate?: () => Promise<{ status: string; version?: string; message?: string }>;
      onUpdateStatus?: (
        callback: (payload: { status: string; version?: string; percent?: number; message?: string }) => void
      ) => () => void;
      onHardwareBack?: (callback: () => void) => () => void;
      onQuickAction?: (callback: (action: string) => void) => () => void;
      consumePendingQuickAction?: () => Promise<string | null>;
      updateWidgetState?: (listName: string, taskTitles: string[]) => Promise<void>;
      copyToClipboard?: (text: string) => Promise<void>;
      minimizeApp?: () => Promise<void>;
      saveAttachment?: (fileName: string, base64: string) => Promise<boolean>;
      readAttachment?: (fileName: string) => Promise<{ base64: string; mimeType: string } | null>;
      deleteAttachment?: (fileName: string) => Promise<boolean>;
      downloadAttachment?: (options: {
        fileName?: string;
        suggestedName: string;
        mimeType?: string;
        dataUrl?: string;
      }) => Promise<{ ok: boolean; savedName?: string }>;
      copyImageAttachment?: (options: { fileName?: string; dataUrl?: string }) => Promise<boolean>;
      openExternalUrl?: (url: string) => Promise<boolean>;
      getZoomFactor?: () => Promise<number>;
      adjustZoom?: (delta: number) => Promise<number>;
      onZoomChanged?: (callback: (factor: number) => void) => () => void;
    };
  }
}

const STORAGE_KEY_TASKS = 'mintasker_tasks_v1';
const STORAGE_KEY_LISTS = 'mintasker_lists_v1';
const STORAGE_KEY_VIEW_STATE = 'mintasker_view_state_v1';

export type PersistedPanelSlot = 'tasks' | 'notes' | 'lists';

export interface PersistedViewState {
  activeListId?: string;
  selectedTaskId?: string | null;
  drillDownPath?: string[];
  expandedTaskIds?: string[];
  drawerExpandedIds?: string[];
  collapsedCompletedIds?: string[];
  collapsedPinnedScopes?: string[];
  centerPanel?: PersistedPanelSlot;
  leftPanel?: PersistedPanelSlot;
  rightPanel?: PersistedPanelSlot;
  isLeftOpen?: boolean;
  isRightOpen?: boolean;
  isFocusMode?: boolean;
  taskScrollTop?: number;
  mobileNoteSheetMode?: 'closed' | 'half' | 'full';
  mobileListsOpen?: boolean;
  mobileListsFullscreen?: boolean;
  mobileZoom?: number;
}

export function loadViewState(): PersistedViewState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_VIEW_STATE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as PersistedViewState;
  } catch {
    return {};
  }
}

export function saveViewState(state: PersistedViewState): void {
  try {
    localStorage.setItem(STORAGE_KEY_VIEW_STATE, JSON.stringify(state));
  } catch {}
}

export function patchViewState(partial: Partial<PersistedViewState>): void {
  try {
    const current = loadViewState();
    localStorage.setItem(STORAGE_KEY_VIEW_STATE, JSON.stringify({ ...current, ...partial }));
  } catch {}
}

export function saveTaskScrollTop(scrollTop: number): void {
  patchViewState({ taskScrollTop: Math.max(0, Math.round(scrollTop)) });
}

export const INITIAL_LISTS: TaskList[] = [
  { id: 'list-work', name: 'Work', description: 'Work Objectives:\n• Launch Min Tasker portable\n• Multi-device sync configuration\n• Daily focus stream' },
  { id: 'list-personal', name: 'Personal', description: 'Personal projects and life tasks.' },
];

export const INITIAL_TASKS: Task[] = [
  {
    id: 't-1',
    title: 'Architecture & Design System',
    completed: false,
    listId: 'list-work',
    notes: 'Design Specs:\n• Clean flat lines\n• Indented nested box\n• Pure black canvas',
    subtasks: [
      { id: 'st-1-1', title: 'Shift + Enter subtask shortcut', completed: false, listId: 'list-work', notes: '', subtasks: [], createdAt: new Date().toISOString() },
      { id: 'st-1-2', title: 'Collapsible side panels', completed: true, listId: 'list-work', notes: '', subtasks: [], createdAt: new Date().toISOString() },
      { id: 'st-1-3', title: 'Indented nested tasks box', completed: false, listId: 'list-work', notes: '', subtasks: [], createdAt: new Date().toISOString() }
    ],
    createdAt: new Date().toISOString()
  },
  {
    id: 't-2',
    title: 'Review user specifications',
    completed: false,
    listId: 'list-work',
    notes: '',
    subtasks: [],
    createdAt: new Date(Date.now() - 3600000).toISOString()
  }
];

export function normalizeAttachments(raw: any): Attachment[] {
  if (!Array.isArray(raw)) return [];
  const out: Attachment[] = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    if (!a || typeof a !== 'object') continue;
    const type = a.type === 'link' || a.type === 'image' || a.type === 'audio' ? a.type : null;
    if (!type) continue;
    const att: Attachment = {
      id: a.id ? String(a.id) : `att-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      name: typeof a.name === 'string' ? a.name : type === 'link' ? String(a.url || 'Link') : 'Attachment',
      createdAt: typeof a.createdAt === 'string' && a.createdAt ? a.createdAt : new Date().toISOString(),
    };
    if (typeof a.url === 'string' && a.url) att.url = a.url;
    if (typeof a.fileName === 'string' && a.fileName) att.fileName = a.fileName;
    if (typeof a.mimeType === 'string' && a.mimeType) att.mimeType = a.mimeType;
    if (typeof a.durationSec === 'number' && Number.isFinite(a.durationSec) && a.durationSec >= 0) {
      att.durationSec = a.durationSec;
    }
    if (typeof a.dataUrl === 'string' && a.dataUrl) att.dataUrl = a.dataUrl;
    out.push(att);
  }
  return out;
}

export function normalizeTask(t: any, defaultListId?: string): Task {
  const id = t?.id ? String(t.id) : `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const validListId = typeof defaultListId === 'string' ? defaultListId : 'list-work';
  const listId = t?.listId ? String(t.listId) : validListId;
  const isDivider = t?.type === 'divider';
  const rawTitle = typeof t?.title === 'string' ? t.title : '';
  const base: Task = {
    id,
    title: isDivider ? (rawTitle.trim() === '---' ? '' : rawTitle) : rawTitle,
    completed: isDivider ? false : Boolean(t?.completed),
    listId,
    notes: isDivider ? '' : typeof t?.notes === 'string' ? t.notes : '',
    subtasks: isDivider
      ? []
      : Array.isArray(t?.subtasks)
      ? t.subtasks.map((st: any) => normalizeTask(st, listId))
      : [],
    createdAt: t?.createdAt || new Date().toISOString(),
  };
  if (isDivider) base.type = 'divider';
  if (!isDivider) {
    if (t?.pinned) {
      base.pinned = true;
      if (typeof t?.pinnedAt === 'string' && t.pinnedAt) base.pinnedAt = t.pinnedAt;
    }
    const attachments = normalizeAttachments(t?.attachments);
    if (attachments.length > 0) base.attachments = attachments;
  }
  if (typeof t?.originListId === 'string' && t.originListId) base.originListId = t.originListId;
  if (typeof t?.originListName === 'string' && t.originListName) base.originListName = t.originListName;
  if (Array.isArray(t?.originPath) && t.originPath.length > 0) {
    base.originPath = t.originPath.map(String);
  }
  return base;
}

export function normalizeList(l: any): TaskList {
  const list: TaskList = {
    id: l?.id ? String(l.id) : `list-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: typeof l?.name === 'string' && l.name.trim() ? l.name : 'List',
    description: typeof l?.description === 'string' ? l.description : '',
  };
  const attachments = normalizeAttachments(l?.attachments);
  if (attachments.length > 0) list.attachments = attachments;
  return list;
}

export function loadTasks(): Task[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TASKS);
    if (!raw) return INITIAL_TASKS.map((t) => normalizeTask(t));
    const parsed = JSON.parse(raw);
    const array = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.tasks) ? parsed.tasks : INITIAL_TASKS);
    return array.filter(Boolean).map((t: any) => normalizeTask(t));
  } catch (err) {
    console.error('Failed to load tasks', err);
    return INITIAL_TASKS.map((t) => normalizeTask(t));
  }
}

export function saveTasks(tasks: Task[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_TASKS, JSON.stringify(tasks));
  } catch (err) {
    console.error('Failed to save tasks', err);
  }
}

export function loadLists(): TaskList[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LISTS);
    if (!raw) return INITIAL_LISTS.map(normalizeList);
    const parsed = JSON.parse(raw);
    const array = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.lists) ? parsed.lists : INITIAL_LISTS);
    const normalized = array.filter(Boolean).map(normalizeList);
    return normalized.length > 0 ? normalized : INITIAL_LISTS.map(normalizeList);
  } catch (err) {
    console.error('Failed to load lists', err);
    return INITIAL_LISTS.map(normalizeList);
  }
}

export function saveLists(lists: TaskList[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_LISTS, JSON.stringify(lists));
  } catch (err) {
    console.error('Failed to save lists', err);
  }
}

// Write tasks directly to the user's specific data folder
export async function persistToDisk(tasks: Task[], lists: TaskList[]) {
  saveTasks(tasks);
  saveLists(lists);
  if (window.electronAPI?.saveLocalData) {
    try {
      await window.electronAPI.saveLocalData({ tasks, lists });
    } catch (err) {
      console.error('Error persisting data to disk folder:', err);
    }
  }
}
