import { Task, TaskList } from '../types';

export const COMPLETED_LIST_ID = 'list-completed';
export const COMPLETED_LIST_NAME = 'Completed';

export function isCompletedList(listOrId: TaskList | string | null | undefined): boolean {
  if (!listOrId) return false;
  const id = typeof listOrId === 'string' ? listOrId : listOrId.id;
  return id === COMPLETED_LIST_ID;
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

export function createDivider(listId: string): Task {
  return {
    id: `divider-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: '---',
    completed: false,
    listId,
    notes: '',
    subtasks: [],
    createdAt: new Date().toISOString(),
    type: 'divider',
  };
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
 * and pushes completed subtasks to the bottom.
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

  // If a task was just marked completed, place it right at the top of the completed section
  if (movedTaskId) {
    const doneIdx = done.findIndex((t) => t.id === movedTaskId);
    if (doneIdx > 0) {
      const [item] = done.splice(doneIdx, 1);
      done.unshift(item);
    }
  }

  return [...active, ...done];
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
  return {
    ...task,
    id: `task-${now}-${cloneCounter}-${rand}`,
    listId: targetListId,
    createdAt: new Date().toISOString(),
    subtasks: (task.subtasks || []).map((st) => cloneTaskTreeWithNewIds(st, targetListId)),
  };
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
 */
export function setSubtreeCompleted(task: Task, completed: boolean): Task {
  if (isDividerTask(task)) return task;
  return {
    ...task,
    completed,
    subtasks: (task.subtasks || []).map((st) => setSubtreeCompleted(st, completed)),
  };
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
 * and bubbles completion status up through every ancestor:
 * - If all real (non-divider) subtasks of an ancestor are completed -> ancestor auto-completes (recursively up to root).
 * - If a subtask is uncompleted while an ancestor was completed -> ancestor auto-uncompletes (recursively up to root).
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
    const nextAncestorCompleted = nextCompleted
      ? areAllRealSubtasksCompleted(sortedSubtasks)
        ? true
        : ancestor.completed
      : false;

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
 * and uncompletes any completed ancestors (for normal lists) so a parent with a fresh incomplete subtask stays active.
 */
export function addSubtaskAndSyncAncestors(
  tasks: Task[],
  parentTaskId: string,
  newSubtask: Task
): Task[] {
  const path = findTaskPath(tasks, parentTaskId);
  let nextTasks = addSubtaskInTree(tasks, parentTaskId, newSubtask);
  if (!path || path.length === 0) return nextTasks;

  const isRootInCompleted = isCompletedList(path[0].listId);
  let changedChildId = newSubtask.id;

  for (let i = path.length - 1; i >= 0; i--) {
    const ancestorId = path[i].id;
    const ancestor = findTaskById(nextTasks, ancestorId);
    if (!ancestor) break;

    const sortedSubtasks = sortSubtasksByCompletion(ancestor.subtasks || [], changedChildId);
    const shouldUncomplete = !isRootInCompleted && ancestor.completed;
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

  if (placement === 'inside') {
    return addSubtaskInTree(stripped, targetId, movedNode);
  }
  if (placement === 'before') {
    const res = insertTaskBeforeInTree(stripped, targetId, movedNode);
    return res.inserted ? res.tasks : [...stripped, movedNode];
  }
  const res = insertTaskAfterInTree(stripped, targetId, movedNode);
  return res.inserted ? res.tasks : [...stripped, movedNode];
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
