import { Task, TaskList } from '../types';

export const COMPLETED_LIST_ID = 'list-completed';
export const COMPLETED_LIST_NAME = 'Completed';
export const PINNED_LIST_ID = 'list-pinned';
export const PINNED_LIST_NAME = 'Pinned';

export function isCompletedList(listOrId: TaskList | string | null | undefined): boolean {
  if (!listOrId) return false;
  const id = typeof listOrId === 'string' ? listOrId : listOrId.id;
  return id === COMPLETED_LIST_ID;
}

export function isPinnedList(listOrId: TaskList | string | null | undefined): boolean {
  if (!listOrId) return false;
  const id = typeof listOrId === 'string' ? listOrId : listOrId.id;
  return id === PINNED_LIST_ID;
}

export interface PinnedTaskEntry {
  task: Task;
  listId: string;
  listName: string;
  ancestorIds: string[];
  ancestorTitles: string[];
}

export interface PinnedListGroup {
  listId: string;
  listName: string;
  items: PinnedTaskEntry[];
}

/**
 * Recursively collects all pinned non-divider tasks inside `nodes`, tracking relative parent paths.
 */
export function collectPinnedTasksInNodes(
  nodes: Task[],
  listId: string,
  listName: string,
  baseAncestorIds: string[] = [],
  baseAncestorTitles: string[] = []
): PinnedTaskEntry[] {
  const result: PinnedTaskEntry[] = [];
  const walk = (items: Task[], ancIds: string[], ancTitles: string[]) => {
    for (const item of items) {
      if (isDividerTask(item)) continue;
      if (item.pinned) {
        result.push({
          task: item,
          listId,
          listName,
          ancestorIds: ancIds,
          ancestorTitles: ancTitles,
        });
      }
      if (item.subtasks && item.subtasks.length > 0) {
        walk(item.subtasks, [...ancIds, item.id], [...ancTitles, item.title]);
      }
    }
  };
  walk(nodes, baseAncestorIds, baseAncestorTitles);
  return result;
}

/**
 * Collects all pinned non-divider tasks across all active (non-Completed) lists in list order.
 */
export function collectPinnedTasks(allTasks: Task[], lists: TaskList[]): PinnedTaskEntry[] {
  const result: PinnedTaskEntry[] = [];
  const handledListIds = new Set<string>();

  for (const list of lists) {
    if (isCompletedList(list)) continue;
    handledListIds.add(list.id);
    const listRoots = allTasks.filter((t) => t.listId === list.id);
    if (listRoots.length > 0) {
      result.push(...collectPinnedTasksInNodes(listRoots, list.id, list.name));
    }
  }

  // Fallback for any orphaned non-completed root tasks
  for (const root of allTasks) {
    if (isCompletedList(root.listId) || handledListIds.has(root.listId)) continue;
    result.push(...collectPinnedTasksInNodes([root], root.listId, 'List'));
  }

  return result;
}

/**
 * Groups pinned tasks by their source list in the canonical order of `lists`.
 */
export function groupPinnedTasksByList(
  entries: PinnedTaskEntry[],
  lists: TaskList[]
): PinnedListGroup[] {
  const map = new Map<string, PinnedListGroup>();
  for (const entry of entries) {
    let group = map.get(entry.listId);
    if (!group) {
      group = { listId: entry.listId, listName: entry.listName, items: [] };
      map.set(entry.listId, group);
    }
    group.items.push(entry);
  }

  const ordered: PinnedListGroup[] = [];
  const seen = new Set<string>();
  for (const list of lists) {
    const g = map.get(list.id);
    if (g && g.items.length > 0) {
      ordered.push(g);
      seen.add(list.id);
    }
  }
  for (const [id, g] of map.entries()) {
    if (!seen.has(id) && g.items.length > 0) {
      ordered.push(g);
    }
  }
  return ordered;
}

/**
 * Ensures the locked system Completed archive list always exists, keeps its canonical name,
 * and stays pinned at the very bottom of the lists array.
 */
export function ensureCompletedList(lists: TaskList[]): TaskList[] {
  const existing = lists.find((l) => l.id === COMPLETED_LIST_ID);
  const normalLists = lists.filter((l) => l.id !== COMPLETED_LIST_ID);
  const completedList: TaskList = existing
    ? { ...existing, id: COMPLETED_LIST_ID, name: COMPLETED_LIST_NAME }
    : { id: COMPLETED_LIST_ID, name: COMPLETED_LIST_NAME, description: '' };
  return [...normalLists, completedList];
}

export function isDividerTask(task: Task | null | undefined): boolean {
  return Boolean(task && task.type === 'divider');
}

export function getDividerLabel(task: Task | null | undefined): string {
  if (!task || !isDividerTask(task)) return '';
  const trimmed = (task.title || '').trim();
  return trimmed === '---' ? '' : trimmed;
}

export function createDivider(listId: string, label = ''): Task {
  return {
    id: `divider-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: label.trim(),
    completed: false,
    listId,
    notes: '',
    subtasks: [],
    createdAt: new Date().toISOString(),
    type: 'divider',
  };
}

/**
 * Extracts a leading numeric prefix from a task title (e.g. "1. Foo", "2) Bar", "10 - Baz", "1.2 Sub", "3 Task").
 * Returns null if the title does not begin with a standalone number (e.g. "3D modeling", "24h stream").
 */
export function extractLeadingNumber(title: string | null | undefined): number[] | null {
  if (!title) return null;
  const match = title.match(/^\s*(\d+(?:\.\d+)*)(?:\s*[.):\-–—]\s*|\s+|$)/);
  if (!match) return null;
  const parts = match[1].split('.').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return null;
  return parts;
}

function compareNumberParts(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

/**
 * Stable-sorts numbered tasks in natural ascending order (1 -> 2 -> 10, duplicates keep original order)
 * within each section delimited by manual Divider items. Unnumbered tasks keep their exact relative order.
 */
export function sortTasksByLeadingNumber(items: Task[]): Task[] {
  if (items.length <= 1) return items;

  const sortChunk = (chunk: Task[]): Task[] => {
    if (chunk.length <= 1) return chunk;
    const numbered: { task: Task; parts: number[]; idx: number }[] = [];
    const unnumbered: Task[] = [];
    for (let i = 0; i < chunk.length; i++) {
      const task = chunk[i];
      const parts = extractLeadingNumber(task.title);
      if (parts) {
        numbered.push({ task, parts, idx: i });
      } else {
        unnumbered.push(task);
      }
    }
    if (numbered.length === 0) return chunk;
    numbered.sort((a, b) => {
      const diff = compareNumberParts(a.parts, b.parts);
      return diff !== 0 ? diff : a.idx - b.idx;
    });
    return [...numbered.map((n) => n.task), ...unnumbered];
  };

  const result: Task[] = [];
  let currentChunk: Task[] = [];
  for (const item of items) {
    if (isDividerTask(item)) {
      if (currentChunk.length > 0) {
        result.push(...sortChunk(currentChunk));
        currentChunk = [];
      }
      result.push(item);
    } else {
      currentChunk.push(item);
    }
  }
  if (currentChunk.length > 0) {
    result.push(...sortChunk(currentChunk));
  }
  return result;
}

/**
 * Sorts top-level tasks belonging to `listId` by leading number while keeping other lists untouched.
 */
export function sortListTasksByLeadingNumber(allTasks: Task[], listId: string): Task[] {
  const indices: number[] = [];
  const listTasks: Task[] = [];
  for (let i = 0; i < allTasks.length; i++) {
    if (allTasks[i].listId === listId) {
      indices.push(i);
      listTasks.push(allTasks[i]);
    }
  }
  if (listTasks.length <= 1) return allTasks;
  const sorted = sortTasksByLeadingNumber(listTasks);
  const next = [...allTasks];
  for (let i = 0; i < indices.length; i++) {
    next[indices[i]] = sorted[i];
  }
  return next;
}

/**
 * Sorts the immediate sibling scope of `taskId` (either its top-level list or its parent's subtasks).
 */
export function sortSiblingScopeInTree(allTasks: Task[], taskId: string): Task[] {
  const ctx = findSiblingContext(allTasks, taskId);
  if (!ctx) return allTasks;
  if (ctx.parentId === null) {
    return sortListTasksByLeadingNumber(allTasks, ctx.listId);
  }
  return updateTaskInTree(allTasks, ctx.parentId, (parent) => ({
    ...parent,
    subtasks: sortSubtasksByCompletion(parent.subtasks || []),
  }));
}

/**
 * Recursively normalizes numeric ordering across all lists and nested subtasks (respecting dividers and completion split).
 */
export function sortAllTasksByLeadingNumber(allTasks: Task[]): Task[] {
  const sortSubtree = (task: Task): Task => {
    if (isDividerTask(task) || !task.subtasks || task.subtasks.length === 0) return task;
    return {
      ...task,
      subtasks: sortSubtasksByCompletion(task.subtasks.map(sortSubtree)),
    };
  };

  let next = allTasks.map(sortSubtree);
  const seenLists = new Set<string>();
  for (const t of next) {
    if (t.listId && !seenLists.has(t.listId)) {
      seenLists.add(t.listId);
      next = sortListTasksByLeadingNumber(next, t.listId);
    }
  }
  return next;
}

export function formatTimestamp(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

/**
 * Inside a subtask list, keeps incomplete subtasks (and manual dividers) at the top
 * and pushes completed subtasks to the bottom. Numbered tasks sort naturally in BOTH groups
 * (preserving duplicate numbers and manual divider sections).
 */
export function sortSubtasksByCompletion(subtasks: Task[], movedTaskId?: string): Task[] {
  const active: Task[] = [];
  const done: Task[] = [];

  for (const item of subtasks) {
    if (!isDividerTask(item) && item.completed) {
      done.push(item);
    } else {
      active.push(item);
    }
  }

  // If an unnumbered task was just marked completed, place it at the top of the unnumbered completed section
  if (movedTaskId) {
    const doneIdx = done.findIndex((t) => t.id === movedTaskId);
    if (doneIdx > 0 && !extractLeadingNumber(done[doneIdx].title)) {
      const [item] = done.splice(doneIdx, 1);
      done.unshift(item);
    }
  }

  const sortedActive = sortTasksByLeadingNumber(active);
  const sortedDone = sortTasksByLeadingNumber(done);

  return [...sortedActive, ...sortedDone];
}

/**
 * Returns the index of the first completed non-divider task in `items`, or -1 if none exist.
 */
export function findFirstCompletedIndex(items: Task[]): number {
  for (let i = 0; i < items.length; i++) {
    if (!isDividerTask(items[i]) && items[i].completed) {
      return i;
    }
  }
  return -1;
}

export interface ListTaskStats {
  completed: number;
  remaining: number;
  total: number;
}

/**
 * Recursively counts all completed and remaining non-divider tasks & subtasks belonging to `list`.
 * For normal lists, also includes archived tasks in the Completed list whose origin matches `list`.
 */
export function computeListTaskStats(
  allTasks: Task[],
  list: TaskList | null | undefined
): ListTaskStats {
  if (!list) return { completed: 0, remaining: 0, total: 0 };
  let completed = 0;
  let remaining = 0;

  const countTree = (nodes: Task[]) => {
    for (const node of nodes) {
      if (isDividerTask(node)) continue;
      if (node.completed) completed++;
      else remaining++;
      if (node.subtasks && node.subtasks.length > 0) {
        countTree(node.subtasks);
      }
    }
  };

  const targetIsCompletedArchive = isCompletedList(list);
  const normalizedListName = list.name.trim().toLowerCase();

  for (const root of allTasks) {
    if (root.listId === list.id) {
      countTree([root]);
    } else if (!targetIsCompletedArchive && isCompletedList(root.listId)) {
      const matchesId = Boolean(root.originListId && root.originListId === list.id);
      const matchesName =
        !root.originListId &&
        Boolean(root.originListName && root.originListName.trim().toLowerCase() === normalizedListName);
      if (matchesId || matchesName) {
        countTree([root]);
      }
    }
  }

  return { completed, remaining, total: completed + remaining };
}

/**
 * Returns true if an automatic separator divider should be rendered directly before `items[index]`
 * (separating incomplete subtasks above from completed subtasks below, without duplicating a manual divider).
 */
export function shouldRenderAutoCompletedDivider(items: Task[], index: number): boolean {
  if (index <= 0 || index >= items.length) return false;
  const current = items[index];
  if (isDividerTask(current) || !current.completed) return false;

  // Check if any earlier item is already completed (we only draw the divider before the FIRST completed subtask)
  for (let i = 0; i < index; i++) {
    if (!isDividerTask(items[i]) && items[i].completed) return false;
  }

  // Require at least one incomplete non-divider task above
  const hasIncompleteAbove = items.slice(0, index).some((t) => !isDividerTask(t) && !t.completed);
  if (!hasIncompleteAbove) return false;

  // Avoid doubling up if the user already has a manual divider immediately above
  if (isDividerTask(items[index - 1])) return false;

  return true;
}

/**
 * Recursively finds a task by ID at any depth in the tree.
 */
export function findTaskById(tasks: Task[], id: string): Task | null {
  for (const t of tasks) {
    if (t.id === id) return t;
    if (t.subtasks && t.subtasks.length > 0) {
      const found = findTaskById(t.subtasks, id);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Returns the path of tasks from root down to the target task.
 */
export function findTaskPath(tasks: Task[], targetId: string, currentPath: Task[] = []): Task[] | null {
  for (const t of tasks) {
    const nextPath = [...currentPath, t];
    if (t.id === targetId) return nextPath;
    if (t.subtasks && t.subtasks.length > 0) {
      const found = findTaskPath(t.subtasks, targetId, nextPath);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Recursively updates a task by ID.
 */
export function updateTaskInTree(tasks: Task[], id: string, updater: (t: Task) => Task): Task[] {
  return tasks.map((t) => {
    if (t.id === id) {
      return updater(t);
    }
    if (t.subtasks && t.subtasks.length > 0) {
      return {
        ...t,
        subtasks: updateTaskInTree(t.subtasks, id, updater),
      };
    }
    return t;
  });
}

/**
 * Recursively deletes a task by ID anywhere in the tree.
 */
export function deleteTaskInTree(tasks: Task[], id: string): Task[] {
  return tasks
    .filter((t) => t.id !== id)
    .map((t) => ({
      ...t,
      subtasks: t.subtasks && t.subtasks.length > 0 ? deleteTaskInTree(t.subtasks, id) : [],
    }));
}

/**
 * Recursively adds a subtask to a specified parent task ID.
 * New subtask is always appended to the bottom.
 */
export function addSubtaskInTree(tasks: Task[], parentTaskId: string, newSubtask: Task): Task[] {
  return tasks.map((t) => {
    if (t.id === parentTaskId) {
      return {
        ...t,
        subtasks: [...(t.subtasks || []), newSubtask],
      };
    }
    if (t.subtasks && t.subtasks.length > 0) {
      return {
        ...t,
        subtasks: addSubtaskInTree(t.subtasks, parentTaskId, newSubtask),
      };
    }
    return t;
  });
}

/**
 * Reorders tasks inside the tree.
 * If parentId is null, reorders top-level tasks.
 * If parentId is given, reorders the subtasks of that parent.
 */
export function reorderTasksInTree(
  tasks: Task[],
  parentId: string | null,
  fromIndex: number,
  toIndex: number
): Task[] {
  if (parentId === null) {
    if (fromIndex < 0 || fromIndex >= tasks.length || toIndex < 0 || toIndex >= tasks.length) {
      return tasks;
    }
    const next = [...tasks];
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return tasks;
    next.splice(toIndex, 0, moved);
    return next;
  }
  return tasks.map((t) => {
    if (t.id === parentId) {
      const nextSubtasks = [...(t.subtasks || [])];
      if (fromIndex < 0 || fromIndex >= nextSubtasks.length || toIndex < 0 || toIndex >= nextSubtasks.length) {
        return t;
      }
      const [moved] = nextSubtasks.splice(fromIndex, 1);
      if (!moved) return t;
      nextSubtasks.splice(toIndex, 0, moved);
      return { ...t, subtasks: nextSubtasks };
    }
    if (t.subtasks && t.subtasks.length > 0) {
      return {
        ...t,
        subtasks: reorderTasksInTree(t.subtasks, parentId, fromIndex, toIndex),
      };
    }
    return t;
  });
}

/**
 * Flattens all tasks and subtasks into a 1D array (e.g. for searching).
 */
export function flattenTasks(tasks: Task[]): Task[] {
  const result: Task[] = [];
  function recurse(list: Task[]) {
    for (const t of list) {
      result.push(t);
      if (t.subtasks && t.subtasks.length > 0) {
        recurse(t.subtasks);
      }
    }
  }
  recurse(tasks);
  return result;
}

/**
 * Creates a new empty task with default fields.
 */
export function createEmptyTask(title: string, listId: string): Task {
  return {
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    completed: false,
    listId,
    notes: '',
    subtasks: [],
    createdAt: new Date().toISOString(),
  };
}

export interface SiblingContext {
  siblings: Task[];
  index: number;
  parentId: string | null;
  listId: string;
}

/**
 * Finds the sibling array, index, and parentId for a task at any depth.
 * Top-level tasks are scoped to the task's own listId.
 */
export function findSiblingContext(tasks: Task[], taskId: string): SiblingContext | null {
  const topIdx = tasks.findIndex((t) => t.id === taskId);
  if (topIdx !== -1) {
    const target = tasks[topIdx];
    const listSiblings = tasks.filter((t) => t.listId === target.listId);
    const indexInList = listSiblings.findIndex((t) => t.id === taskId);
    return {
      siblings: listSiblings,
      index: indexInList,
      parentId: null,
      listId: target.listId,
    };
  }

  function recurse(nodes: Task[], listId: string): SiblingContext | null {
    for (const node of nodes) {
      const children = node.subtasks || [];
      const idx = children.findIndex((c) => c.id === taskId);
      if (idx !== -1) {
        return {
          siblings: children,
          index: idx,
          parentId: node.id,
          listId: node.listId || listId,
        };
      }
      const found = recurse(children, node.listId || listId);
      if (found) return found;
    }
    return null;
  }

  return recurse(tasks, '');
}

let cloneCounter = 0;

/**
 * Deep-clones a task and all nested subtasks with fresh unique IDs and updated listId.
 */
export function cloneTaskTreeWithNewIds(task: Task, targetListId: string): Task {
  cloneCounter = (cloneCounter + 1) % 100000;
  const now = Date.now();
  const rand = Math.random().toString(36).slice(2, 6);
  const cloned: Task = {
    ...task,
    id: `task-${now}-${cloneCounter}-${rand}`,
    listId: targetListId,
    createdAt: new Date().toISOString(),
    subtasks: (task.subtasks || []).map((st) => cloneTaskTreeWithNewIds(st, targetListId)),
  };
  delete cloned.pinned;
  delete cloned.pinnedAt;
  if (Array.isArray(task.attachments) && task.attachments.length > 0) {
    cloned.attachments = task.attachments.map((att, i) => ({
      ...att,
      id: `att-${now}-${cloneCounter}-${i}-${rand}`,
    }));
  }
  return cloned;
}

/**
 * Recursively updates `listId` on a task and all of its nested subtasks.
 */
export function updateSubtreeListId(task: Task, targetListId: string): Task {
  return {
    ...task,
    listId: targetListId,
    subtasks: (task.subtasks || []).map((st) => updateSubtreeListId(st, targetListId)),
  };
}

/**
 * Returns true if `candidateId` is `ancestorId` itself or a nested descendant of `ancestorId`.
 */
export function isDescendantOrSelf(tasks: Task[], ancestorId: string, candidateId: string): boolean {
  if (ancestorId === candidateId) return true;
  const ancestor = findTaskById(tasks, ancestorId);
  if (!ancestor) return false;
  return findTaskById(ancestor.subtasks || [], candidateId) !== null;
}

/**
 * Inserts `newTask` immediately before `beforeTaskId` at the exact same nesting level.
 */
export function insertTaskBeforeInTree(
  tasks: Task[],
  beforeTaskId: string,
  newTask: Task
): { tasks: Task[]; inserted: boolean } {
  const idx = tasks.findIndex((t) => t.id === beforeTaskId);
  if (idx !== -1) {
    const next = [...tasks];
    next.splice(idx, 0, newTask);
    return { tasks: next, inserted: true };
  }

  let inserted = false;
  const next = tasks.map((t) => {
    if (inserted || !t.subtasks || t.subtasks.length === 0) return t;
    const res = insertTaskBeforeInTree(t.subtasks, beforeTaskId, newTask);
    if (res.inserted) {
      inserted = true;
      return { ...t, subtasks: res.tasks };
    }
    return t;
  });

  return { tasks: next, inserted };
}

/**
 * Inserts `newTask` immediately after `afterTaskId` at the exact same nesting level.
 */
export function insertTaskAfterInTree(
  tasks: Task[],
  afterTaskId: string,
  newTask: Task
): { tasks: Task[]; inserted: boolean } {
  const idx = tasks.findIndex((t) => t.id === afterTaskId);
  if (idx !== -1) {
    const next = [...tasks];
    next.splice(idx + 1, 0, newTask);
    return { tasks: next, inserted: true };
  }

  let inserted = false;
  const next = tasks.map((t) => {
    if (inserted || !t.subtasks || t.subtasks.length === 0) return t;
    const res = insertTaskAfterInTree(t.subtasks, afterTaskId, newTask);
    if (res.inserted) {
      inserted = true;
      return { ...t, subtasks: res.tasks };
    }
    return t;
  });

  return { tasks: next, inserted };
}

/**
 * Recursively sets `completed` on a task and every nested descendant subtask (dividers remain untouched).
 * Marking a task completed automatically clears its `pinned` status.
 */
export function setSubtreeCompleted(task: Task, completed: boolean): Task {
  if (isDividerTask(task)) return task;
  const next: Task = {
    ...task,
    completed,
    subtasks: (task.subtasks || []).map((st) => setSubtreeCompleted(st, completed)),
  };
  if (completed) {
    delete next.pinned;
    delete next.pinnedAt;
  }
  return next;
}

/**
 * Returns true if `subtasks` contains at least one non-divider task and all non-divider tasks are completed.
 */
export function areAllRealSubtasksCompleted(subtasks: Task[] | undefined): boolean {
  if (!subtasks || subtasks.length === 0) return false;
  const real = subtasks.filter((st) => !isDividerTask(st));
  return real.length > 0 && real.every((st) => st.completed);
}

export interface SubtaskToggleResult {
  tasks: Task[];
  rootTask: Task | null;
  rootCompletedChanged: boolean;
}

/**
 * Toggles a subtask (cascading down to its own descendants), sorts completed subtasks below active ones,
 * and syncs ancestor state:
 * - Completing subtasks never auto-completes parent tasks (parent completion stays manual).
 * - Uncompleting a subtask while an ancestor was completed auto-uncompletes that ancestor (recursively up to root).
 */
export function toggleSubtaskAndSyncAncestors(
  tasks: Task[],
  taskId: string,
  nextCompleted: boolean
): SubtaskToggleResult {
  const path = findTaskPath(tasks, taskId);
  if (!path || path.length < 2) {
    return { tasks, rootTask: path ? path[0] : null, rootCompletedChanged: false };
  }

  let nextTasks = updateTaskInTree(tasks, taskId, (t) => setSubtreeCompleted(t, nextCompleted));
  let changedChildId = taskId;
  let rootCompletedChanged = false;

  for (let i = path.length - 2; i >= 0; i--) {
    const ancestorId = path[i].id;
    const ancestor = findTaskById(nextTasks, ancestorId);
    if (!ancestor) break;

    const sortedSubtasks = sortSubtasksByCompletion(ancestor.subtasks || [], changedChildId);
    const nextAncestorCompleted = nextCompleted ? ancestor.completed : false;
    const stateChanged = nextAncestorCompleted !== ancestor.completed;

    nextTasks = updateTaskInTree(nextTasks, ancestorId, (node) => ({
      ...node,
      completed: nextAncestorCompleted,
      subtasks: sortedSubtasks,
    }));

    if (i === 0) {
      rootCompletedChanged = stateChanged;
    }

    if (!stateChanged) {
      break;
    }
    changedChildId = ancestorId;
  }

  return {
    tasks: nextTasks,
    rootTask: findTaskById(nextTasks, path[0].id),
    rootCompletedChanged,
  };
}

/**
 * Appends a new incomplete subtask under `parentTaskId`, keeps incomplete subtasks sorted above completed ones,
 * and uncompletes any completed direct ancestors up to root (preserving completed status of all sibling subtasks!).
 */
export function addSubtaskAndSyncAncestors(
  tasks: Task[],
  parentTaskId: string,
  newSubtask: Task
): Task[] {
  const path = findTaskPath(tasks, parentTaskId);
  let nextTasks = addSubtaskInTree(tasks, parentTaskId, newSubtask);
  if (!path || path.length === 0) return nextTasks;

  let changedChildId = newSubtask.id;

  for (let i = path.length - 1; i >= 0; i--) {
    const ancestorId = path[i].id;
    const ancestor = findTaskById(nextTasks, ancestorId);
    if (!ancestor) break;

    const sortedSubtasks = sortSubtasksByCompletion(ancestor.subtasks || [], changedChildId);
    const shouldUncomplete = !isDividerTask(newSubtask) && !newSubtask.completed && ancestor.completed;
    const nextCompleted = shouldUncomplete ? false : ancestor.completed;

    nextTasks = updateTaskInTree(nextTasks, ancestorId, (node) => ({
      ...node,
      completed: nextCompleted,
      subtasks: sortedSubtasks,
    }));

    if (!shouldUncomplete) {
      break;
    }
    changedChildId = ancestorId;
  }

  return nextTasks;
}

export type DropPlacement = 'before' | 'after' | 'inside';

/**
 * Moves `draggedId` relative to `targetId` anywhere in the tree (supports promoting out of a level,
 * nesting inside another task, moving between different parents, and reordering).
 * Automatically keeps incomplete subtasks above completed subtasks inside any destination parent!
 */
export function moveTaskRelativeInTree(
  tasks: Task[],
  draggedId: string,
  targetId: string,
  placement: DropPlacement
): Task[] {
  if (!draggedId || !targetId || draggedId === targetId) return tasks;
  if (isDescendantOrSelf(tasks, draggedId, targetId)) return tasks;

  const dragged = findTaskById(tasks, draggedId);
  const target = findTaskById(tasks, targetId);
  if (!dragged || !target) return tasks;
  if (placement === 'inside' && isDividerTask(target)) return tasks;

  const stripped = deleteTaskInTree(tasks, draggedId);
  const movedNode = updateSubtreeListId(dragged, target.listId);

  let nextTasks: Task[];
  if (placement === 'inside') {
    nextTasks = addSubtaskInTree(stripped, targetId, movedNode);
  } else if (placement === 'before') {
    const res = insertTaskBeforeInTree(stripped, targetId, movedNode);
    nextTasks = res.inserted ? res.tasks : [...stripped, movedNode];
  } else {
    const res = insertTaskAfterInTree(stripped, targetId, movedNode);
    nextTasks = res.inserted ? res.tasks : [...stripped, movedNode];
  }

  // Ensure destination parent keeps incomplete subtasks cleanly pushed above completed subtasks
  // and uncompletes direct completed ancestors when an incomplete task is moved inside.
  const destCtx = findSiblingContext(nextTasks, movedNode.id);
  if (destCtx && destCtx.parentId !== null) {
    const parentPath = findTaskPath(nextTasks, destCtx.parentId);
    if (parentPath && parentPath.length > 0) {
      let childId = movedNode.id;
      const movedIsIncomplete = !isDividerTask(movedNode) && !movedNode.completed;
      for (let i = parentPath.length - 1; i >= 0; i--) {
        const ancId = parentPath[i].id;
        const anc = findTaskById(nextTasks, ancId);
        if (!anc) break;
        const sortedSubs = sortSubtasksByCompletion(anc.subtasks || [], childId);
        const shouldUncomplete = movedIsIncomplete && anc.completed;
        const nextComp = shouldUncomplete ? false : anc.completed;
        nextTasks = updateTaskInTree(nextTasks, ancId, (node) => ({
          ...node,
          completed: nextComp,
          subtasks: sortedSubs,
        }));
        if (!shouldUncomplete) break;
        childId = ancId;
      }
    }
  }

  return nextTasks;
}

/**
 * Formats a task (with notes and nested subtasks) as clean indented bullet points for external paste.
 */
export function formatTaskAsMarkdown(task: Task, depth = 0): string {
  const indent = '  '.repeat(depth);
  if (isDividerTask(task)) {
    return `${indent}---`;
  }
  const lines: string[] = [`${indent}- ${task.title}`];

  if (task.notes && task.notes.trim().length > 0) {
    const noteLines = task.notes.trim().split('\n');
    for (const line of noteLines) {
      lines.push(`${indent}  ${line}`);
    }
  }

  for (const st of task.subtasks || []) {
    lines.push(formatTaskAsMarkdown(st, depth + 1));
  }

  return lines.join('\n');
}

export interface ParsedPastedListResult {
  parentTask: Task;
  itemCount: number;
  expandIds: string[];
}

/**
 * Parses a pasted plain-text list containing dashes (-, –, —, *, +), unicode bullets (•, ◦, ▪, etc.),
 * markdown checkboxes (- [ ] / - [x]), or numbered items (1., 2), 3 -, (1)) — including nested indentation —
 * into a single "Pasted Tasks" parent task with all parsed subtasks.
 * Returns null if the text is not a recognized multi-item list (at least 2 list items).
 */
export function parsePastedTaskList(
  rawText: string,
  listId: string,
  parentTitle = 'Pasted Tasks'
): ParsedPastedListResult | null {
  if (!rawText || typeof rawText !== 'string') return null;

  const normalizedText = rawText.replace(/\r\n?/g, '\n');
  let lines = normalizedText.split('\n');
  let nonEmptyLines = lines.filter((line) => line.trim().length > 0);

  // Fallback for single-line flattened lists (e.g. when an Android IME converts newlines into spaces):
  // Only triggers when the single line explicitly begins with a bullet/dash marker (e.g. "-A -B -C" or "• A • B")
  // or a sequential numbered list ("1. A 2. B 3. C"), never on normal titles like "Metroidvania - Composer".
  if (nonEmptyLines.length === 1) {
    const single = nonEmptyLines[0].trim();
    const startsWithBullet = /^[-–—*+•◦▪▫‣⁃·●○]\s*[^\s-–—*+•◦▪▫‣⁃·●○]/.test(single);
    if (startsWithBullet) {
      const splitBullet = single
        .replace(/^[-–—*+•◦▪▫‣⁃·●○]\s*/, '')
        .split(/\s+[-–—*+•◦▪▫‣⁃·●○]\s*(?=[^\s-–—*+•◦▪▫‣⁃·●○])/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (splitBullet.length >= 2) {
        lines = splitBullet.map((item) => `- ${item}`);
        nonEmptyLines = lines;
      }
    } else if (/^(?:\(1\)|1[.)])\s*\S/.test(single) && /\s+(?:\(2\)|2[.)])\s*\S/.test(single)) {
      const splitNum = single
        .split(/(?:^|\s+)(?=(?:\(\d+\)|\d+[.)])\s*\S)/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (splitNum.length >= 2) {
        lines = splitNum;
        nonEmptyLines = lines;
      }
    }
  }

  if (nonEmptyLines.length < 2) return null;

  // Space after bullet/dash/number is optional so fast-typed lists like "-Thanh thao tác" or "1.Học EQ" parse cleanly!
  const checkboxPattern = /^(\s*)(?:[-*+•◦▪▫‣⁃·●○–—]\s*)?\[([ xX])\]\s*(.+)$/;
  const bulletPattern = /^(\s*)[-–—*+•◦▪▫‣⁃·●○]\s*([^\s-–—*+•◦▪▫‣⁃·●○].*)$/;
  const numberedPattern = /^(\s*)(?:\(\d+(?:\.\d+)*\)\s*|\d+(?:\.\d+)*[.)]\s*|\d+\s+[-–—]\s+)(.+)$/;

  interface RawParsedItem {
    indent: number;
    title: string;
    completed: boolean;
  }

  const measureIndent = (ws: string): number => {
    let width = 0;
    for (let i = 0; i < ws.length; i++) {
      width += ws[i] === '\t' ? 2 : 1;
    }
    return width;
  };

  const parsed: RawParsedItem[] = [];
  let matchedCount = 0;

  for (const rawLine of nonEmptyLines) {
    // Ignore pure horizontal rule dividers inside pasted lists
    if (/^\s*[-*_—–]{3,}\s*$/.test(rawLine)) continue;

    let match = rawLine.match(checkboxPattern);
    if (match) {
      const title = match[3].trim();
      if (title) {
        matchedCount++;
        parsed.push({
          indent: measureIndent(match[1]),
          title,
          completed: match[2].toLowerCase() === 'x',
        });
      }
      continue;
    }

    match = rawLine.match(bulletPattern);
    if (match) {
      const title = match[2].trim();
      if (title) {
        matchedCount++;
        parsed.push({
          indent: measureIndent(match[1]),
          title,
          completed: false,
        });
      }
      continue;
    }

    match = rawLine.match(numberedPattern);
    if (match) {
      const title = match[2].trim();
      if (title) {
        matchedCount++;
        parsed.push({
          indent: measureIndent(match[1]),
          title,
          completed: false,
        });
      }
      continue;
    }

    // Non-list line: allow occasional plain continuation / unbulleted lines only if overall text is clearly a list
    const plain = rawLine.trim();
    const leadingWs = rawLine.match(/^(\s*)/)?.[1] || '';
    if (plain) {
      parsed.push({
        indent: measureIndent(leadingWs),
        title: plain,
        completed: false,
      });
    }
  }

  // Must have at least 2 genuine bullet/dash/numbered items and at least 60% of lines must be list items
  if (matchedCount < 2 || parsed.length < 2) return null;
  if (matchedCount / parsed.length < 0.6) return null;

  const baseTime = Date.now();
  const batchRand = Math.random().toString(36).slice(2, 6);
  let seq = 0;

  const makeNode = (title: string, completed = false): Task => {
    seq++;
    return {
      id: `task-${baseTime}-${seq}-${batchRand}`,
      title,
      completed,
      listId,
      notes: '',
      subtasks: [],
      createdAt: new Date(baseTime + seq).toISOString(),
    };
  };

  const rootTask = makeNode(parentTitle, false);
  const stack: { indent: number; node: Task }[] = [{ indent: -1, node: rootTask }];

  for (const item of parsed) {
    const node = makeNode(item.title, item.completed);
    while (stack.length > 1 && item.indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    stack[stack.length - 1].node.subtasks.push(node);
    stack.push({ indent: item.indent, node });
  }

  // Normalize completed subtasks neatly to the bottom inside each parent while preserving pasted order
  const normalizeSubtree = (node: Task): Task => {
    if (!node.subtasks || node.subtasks.length === 0) return node;
    const normalizedChildren = node.subtasks.map(normalizeSubtree);
    const hasCompleted = normalizedChildren.some((c) => c.completed);
    return {
      ...node,
      subtasks: hasCompleted ? sortSubtasksByCompletion(normalizedChildren) : normalizedChildren,
    };
  };

  const finalParent = normalizeSubtree(rootTask);

  // Collect IDs of every node that has children so the pasted task opens expanded immediately
  const expandIds: string[] = [];
  const collectExpandable = (node: Task) => {
    if (node.subtasks && node.subtasks.length > 0) {
      expandIds.push(node.id);
      for (const child of node.subtasks) collectExpandable(child);
    }
  };
  collectExpandable(finalParent);

  return {
    parentTask: finalParent,
    itemCount: parsed.length,
    expandIds,
  };
}
