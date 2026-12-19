export interface Attachment {
  id: string;
  type: 'link' | 'image' | 'audio';
  name: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  durationSec?: number;
  dataUrl?: string;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  completed: boolean;
  listId: string;
  notes: string;
  attachments?: Attachment[];
  subtasks: Task[];
  createdAt: string;
  type?: 'task' | 'divider';
  pinned?: boolean;
  pinnedAt?: string;
  originListId?: string;
  originListName?: string;
  originPath?: string[];
}

export type SubTask = Task;

export interface TaskList {
  id: string;
  name: string;
  description?: string;
  attachments?: Attachment[];
}
