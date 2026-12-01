import { Task } from '../types';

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
