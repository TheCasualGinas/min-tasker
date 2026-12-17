export interface Task {
  id: string;
  title: string;
  completed: boolean;
  listId: string;
  notes: string;
  subtasks: Task[];
  createdAt: string;
  type?: 'task' | 'divider';
  originListId?: string;
  originListName?: string;
  originPath?: string[];
}

export type SubTask = Task;

export interface TaskList {
  id: string;
  name: string;
  description?: string;
}
