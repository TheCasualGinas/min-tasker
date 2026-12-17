import React, { useState, useEffect, useRef } from 'react';
import { Check, Trash2, GripVertical, FileText, ArrowLeft, ArrowRight, ListTree, Copy, FolderInput } from 'lucide-react';
import { Task } from '../types';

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
  onCopyTask?: (taskId: string) => void;
  onMoveTask?: (taskId: string) => void;
  onOverflowChange?: (isOverflowing: boolean) => void;
}

export const CenterTaskView: React.FC<CenterTaskViewProps> = ({
  tasks,
  activeListId,
  activeListName,
  selectedTaskId,
  drillDownTasks = [],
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
  onCopyTask,
  onMoveTask,
  onOverflowChange,
}) => {
  const [inlineSubtaskTaskId, setInlineSubtaskTaskId] = useState<string | null>(null);
  const [subtaskText, setSubtaskText] = useState('');
  const subtaskTextRef = useRef(subtaskText);
  subtaskTextRef.current = subtaskText;
  const [draggedTaskIndex, setDraggedTaskIndex] = useState<number | null>(null);
  const [dragOverTaskIndex, setDragOverTaskIndex] = useState<number | null>(null);
  const [draggedSubtask, setDraggedSubtask] = useState<{ parentId: string; index: number } | null>(null);
  const [dragOverSubtask, setDragOverSubtask] = useState<{ parentId: string; index: number } | null>(null);

  const taskStreamRef = useRef<HTMLDivElement>(null);

  // Enable mouse wheel scrolling while dragging a task or subtask
  useEffect(() => {
    const isDragging = draggedTaskIndex !== null || draggedSubtask !== null;
    if (!isDragging) return;

    const handleWheelDuringDrag = (e: WheelEvent) => {
      const container = taskStreamRef.current;
      if (container) {
        container.scrollTop += e.deltaY;
      }
    };

    window.addEventListener('wheel', handleWheelDuringDrag, { passive: true });
    return () => window.removeEventListener('wheel', handleWheelDuringDrag);
  }, [draggedTaskIndex, draggedSubtask]);

  // Finish main task drag safely, whether onDrop or onDragEnd fired
  const finishTaskDrag = (targetIndex?: number) => {
    const from = draggedTaskIndex;
    const to = targetIndex !== undefined ? targetIndex : dragOverTaskIndex;
    if (from !== null && to !== null && from !== to) {
      onReorderTasks(from, to);
    }
    setDraggedTaskIndex(null);
    setDragOverTaskIndex(null);
  };

  // Finish subtask drag safely, whether onDrop or onDragEnd fired
  const finishSubtaskDrag = (targetParentId?: string, targetIndex?: number) => {
    const from = draggedSubtask;
    const toParent = targetParentId !== undefined ? targetParentId : dragOverSubtask?.parentId;
    const toIndex = targetIndex !== undefined ? targetIndex : dragOverSubtask?.index;

    if (
      from &&
      toParent &&
      toIndex !== undefined &&
      from.parentId === toParent &&
      from.index !== toIndex
    ) {
      onReorderSubtasks(from.parentId, from.index, toIndex);
    }
    setDraggedSubtask(null);
    setDragOverSubtask(null);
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

  // Set of task IDs whose subtasks are currently expanded in-place
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());

  // Header Rename state (for either list or current drilled task)
  const [isRenamingHeader, setIsRenamingHeader] = useState(false);
  const [renameHeaderValue, setRenameHeaderValue] = useState('');

  // Task inline rename state
  const [renamingTaskId, setRenamingTaskId] = useState<string | null>(null);
  const renamingTaskIdRef = useRef<string | null>(renamingTaskId);
  renamingTaskIdRef.current = renamingTaskId;
  const [renameTaskValue, setRenameTaskValue] = useState('');
  const renameTaskValueRef = useRef<string>(renameTaskValue);
  renameTaskValueRef.current = renameTaskValue;

  // Focus a task in inline-rename mode with cursor at the end (used when Backspace pushes up)
  const startRenamingTaskAtEnd = (targetTask: Task) => {
    renamingTaskIdRef.current = targetTask.id;
    renameTaskValueRef.current = targetTask.title;
    setRenamingTaskId(targetTask.id);
    setRenameTaskValue(targetTask.title);
    onSelectTask(targetTask.id);
    setTimeout(() => {
      const input = document.getElementById(`rename-task-input-${targetTask.id}`) as HTMLInputElement | null;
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

  // Auto-scroll when new task is added
  const prevTasksCountRef = useRef(tasks.length);
  useEffect(() => {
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
  }, [tasks.length]);

  // Listen for direct typing from anywhere to jump into creating a task
  useEffect(() => {
    const handleTypeAddTask = (e: CustomEvent<{ char: string }>) => {
      const ch = e.detail?.char || '';
      setIsCreatingTask(true);
      newTaskTitleRef.current = newTaskTitleRef.current + ch;
      setNewTaskTitle((prev) => prev + ch);
      setTimeout(() => {
        const input = document.getElementById('new-task-inline-input') as HTMLInputElement | null;
        if (input) {
          input.focus({ preventScroll: true });
          input.selectionStart = input.selectionEnd = input.value.length;
          scrollIntoViewIfOffscreen(input);
        }
      }, 30);
    };

    const handleStartAddTask = () => {
      setIsCreatingTask(true);
      newTaskTitleRef.current = '';
      setNewTaskTitle('');
      setTimeout(() => {
        const input = document.getElementById('new-task-inline-input') as HTMLInputElement | null;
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
  }, []);

  const handleNewTaskKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.stopPropagation();
      e.preventDefault();
      const trimmed = newTaskTitleRef.current.trim();
      newTaskTitleRef.current = '';
      setNewTaskTitle('');
      if (e.shiftKey) {
        // Shift + Enter: creates task and immediately opens child subtask input under it!
        if (trimmed) {
          setIsCreatingTask(false);
          onAddTask(trimmed, true);
        }
      } else {
        // Enter: creates task, and keeps input open right below for next task!
        if (trimmed) {
          onAddTask(trimmed, false);
          setTimeout(() => {
            const input = document.getElementById('new-task-inline-input') as HTMLInputElement | null;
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
    } else if (e.key === 'Backspace' && newTaskTitleRef.current === '' && !e.repeat) {
      e.stopPropagation();
      e.preventDefault();
      setIsCreatingTask(false);
      if (tasks.length > 0) {
        startRenamingTaskAtEnd(tasks[tasks.length - 1]);
      }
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
        const input = document.getElementById(`inline-subtask-input-${targetId}`) as HTMLInputElement | null;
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
  const handleSubtaskKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, parentTask: Task) => {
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
            const input = document.getElementById(`inline-subtask-input-${parentTaskId}`) as HTMLInputElement | null;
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
    } else if (e.key === 'Backspace' && subtaskTextRef.current === '' && !e.repeat) {
      e.stopPropagation();
      e.preventDefault();
      subtaskTextRef.current = '';
      setSubtaskText('');
      setInlineSubtaskTaskId(null);
      const siblings = parentTask.subtasks || [];
      if (siblings.length > 0) {
        startRenamingTaskAtEnd(siblings[siblings.length - 1]);
      }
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

  const handleSaveTaskRename = (taskId: string) => {
    // Guard against stale blur firing after Backspace already shifted rename focus to previous sibling
    if (renamingTaskIdRef.current !== taskId) return;
    const trimmed = renameTaskValueRef.current.trim();
    if (trimmed) {
      onRenameTask(taskId, trimmed);
    }
    renamingTaskIdRef.current = null;
    setRenamingTaskId(null);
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
      const nextSibling = index === 0 && siblings.length > 1 ? siblings[1] : null;

      if (prevSibling) {
        renamingTaskIdRef.current = prevSibling.id;
        onDeleteTask(task.id);
        startRenamingTaskAtEnd(prevSibling);
      } else {
        renamingTaskIdRef.current = null;
        setRenamingTaskId(null);
        onDeleteTask(task.id);
        onSelectTask(nextSibling ? nextSibling.id : null);
      }
    }
  };

  const startRenameHeader = () => {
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

    return (
      <div
        className={`accordion-wrapper ${
          isExpanded || hasInlineInput ? 'accordion-open pt-2 pb-1' : 'accordion-closed'
        }`}
      >
        <div className="accordion-inner space-y-1.5">
        {subtasks.map((st, subIndex) => {
          const isSelected = selectedTaskId === st.id;
          const isDragging = draggedSubtask?.parentId === parentTask.id && draggedSubtask?.index === subIndex;
          const isRenaming = renamingTaskId === st.id;
          const hasChildren = (st.subtasks || []).length > 0;

          // Push animation: calculate vertical displacement when dragging sibling subtask
          let subTranslateY = 0;
          if (
            draggedSubtask &&
            dragOverSubtask &&
            draggedSubtask.parentId === parentTask.id &&
            dragOverSubtask.parentId === parentTask.id &&
            draggedSubtask.index !== subIndex
          ) {
            if (draggedSubtask.index < dragOverSubtask.index) {
              if (subIndex > draggedSubtask.index && subIndex <= dragOverSubtask.index) {
                subTranslateY = -34;
              }
            } else if (draggedSubtask.index > dragOverSubtask.index) {
              if (subIndex >= dragOverSubtask.index && subIndex < draggedSubtask.index) {
                subTranslateY = 34;
              }
            }
          }

          return (
            <div key={st.id} className="flex flex-col">
              <div
                draggable={!isRenaming}
                onDragStart={(e) => {
                  e.stopPropagation();
                  setDraggedSubtask({ parentId: parentTask.id, index: subIndex });
                  e.dataTransfer.effectAllowed = 'move';
                  try {
                    e.dataTransfer.setData('text/plain', `subtask-${parentTask.id}-${subIndex}`);
                  } catch {}
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverSubtask?.parentId !== parentTask.id || dragOverSubtask?.index !== subIndex) {
                    setDragOverSubtask({ parentId: parentTask.id, index: subIndex });
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  finishSubtaskDrag(parentTask.id, subIndex);
                }}
                onDragEnd={(e) => {
                  e.stopPropagation();
                  finishSubtaskDrag();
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
                className={`group/st flex items-center justify-between py-1 px-2.5 rounded-full cursor-pointer outline-none hover:bg-white/[0.03] ${
                  isDragging ? 'opacity-30 border border-dashed border-white/30' : ''
                }`}
                style={{
                  paddingLeft: `${depth * 20 + 8}px`,
                  transform: subTranslateY !== 0 ? `translateY(${subTranslateY}px)` : undefined,
                  transition: isDragging ? 'none' : 'transform 240ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease, background-color 150ms ease',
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
                      className={`w-5 h-5 rounded-full border border-white/45 flex items-center justify-center shrink-0 transition-transform active:scale-80 ${
                        st.completed ? 'bg-white border-white text-black' : 'hover:border-white bg-transparent'
                      }`}
                    >
                      {st.completed && <Check className="w-3 h-3 stroke-[3] animate-check-pop" />}
                    </button>
                  </div>

                  {/* Title / Inline Rename */}
                  {isRenaming ? (
                    <input
                      id={`rename-task-input-${st.id}`}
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
                      className="bg-transparent border-b border-white text-white text-[15px] leading-6 font-normal focus:outline-none w-full [word-spacing:0.12em] tracking-[0.018em]"
                    />
                  ) : (
                    <span
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        renamingTaskIdRef.current = st.id;
                        renameTaskValueRef.current = st.title;
                        setRenamingTaskId(st.id);
                        setRenameTaskValue(st.title);
                      }}
                      title="Right-click to rename"
                      className={`text-[15px] font-normal break-words whitespace-normal leading-6 transition-colors duration-150 [word-spacing:0.12em] tracking-[0.018em] ${
                        st.completed
                          ? 'line-through text-white/30'
                          : 'text-white/70 group-hover/st:text-white'
                      }`}
                    >
                      {st.title}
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
                    </span>
                  )}
                </div>

                {/* Right actions: ListTree indicator on normal, FullView + Grip + Delete on hover */}
                <div className="flex items-center justify-end shrink-0 ml-2 min-w-[28px]">
                  {hasChildren && (
                    <div
                      title={`${(st.subtasks || []).length} subtasks`}
                      className="flex items-center justify-center text-white/35 group-hover/st:hidden transition-opacity"
                    >
                      <ListTree className="w-3.5 h-3.5" />
                    </div>
                  )}

                  <div className="hidden group-hover/st:flex items-center gap-1 transition-opacity">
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

              {/* Recursive child subtasks if any */}
              {(hasChildren || inlineSubtaskTaskId === st.id) && renderSubtasks(st, depth + 1)}
            </div>
          );
        })}

        {/* Inline subtask input for this parent */}
        {hasInlineInput && (
          <div
            className="pt-2 flex items-center gap-2.5"
            style={{ paddingLeft: `${depth * 20 + 8}px` }}
          >
            <LShapeIcon className="w-3.5 h-3.5 text-white/40 shrink-0" />
            <input
              id={`inline-subtask-input-${parentTask.id}`}
              type="text"
              autoFocus
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              placeholder="New subtask..."
              value={subtaskText}
              onChange={(e) => {
                subtaskTextRef.current = e.target.value;
                setSubtaskText(e.target.value);
              }}
              onKeyDown={(e) => handleSubtaskKeyDown(e, parentTask)}
              onBlur={() => handleSubtaskBlur(parentTask.id)}
              className="flex-1 text-sm bg-transparent border-b border-white/35 text-white placeholder-white/30 focus:outline-none pb-0.5"
            />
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
      className={`focus-card-area group/panel relative ${
        isCenterMode
          ? `w-full flat-panel flex flex-col overflow-hidden select-none z-10 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              isFocusMode
                ? 'max-w-[920px] max-h-[85vh] p-8 sm:p-10 rounded-[48px]'
                : !isLeftOpen && !isRightOpen
                ? 'max-w-[880px] max-h-[82vh] p-7 sm:p-9 rounded-[46px]'
                : !isLeftOpen || !isRightOpen
                ? 'max-w-[800px] max-h-[80vh] p-6 sm:p-8 rounded-[44px]'
                : 'max-w-[720px] max-h-[80vh] p-6 sm:p-8 rounded-[44px]'
            }`
          : 'w-[clamp(240px,22vw,320px)] max-h-[66vh] h-auto flat-panel rounded-3xl p-5 flex flex-col shrink-0 my-auto overflow-hidden transition-all duration-500 cursor-pointer select-none'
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
        className={`border-b border-white/10 shrink-0 flex items-center justify-center relative ${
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
              isCenterMode
                ? isFocusMode
                  ? 'text-[clamp(30px,3vw,44px)]'
                  : 'text-[clamp(24px,2.4vw,36px)]'
                : 'text-sm'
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
                  isCenterMode
                    ? isFocusMode
                      ? 'text-[clamp(24px,2.4vw,36px)]'
                      : 'text-[clamp(20px,2vw,30px)]'
                    : 'text-xs'
                }`}
              >
                {activeListName || 'Tasks'}
              </button>
            ) : (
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
                className={`font-normal text-white tracking-tight break-words whitespace-normal px-2 animate-list-switch cursor-pointer transition-colors duration-150 hover:text-white/80 ${
                  isCenterMode
                    ? isFocusMode
                      ? 'text-[clamp(32px,3.2vw,46px)]'
                      : 'text-[clamp(26px,2.6vw,38px)]'
                    : 'text-sm text-white/70'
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
                      isCenterMode
                        ? isFocusMode
                          ? 'text-[clamp(24px,2.4vw,36px)]'
                          : 'text-[clamp(20px,2vw,30px)]'
                        : 'text-xs'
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
                    isCenterMode
                      ? isFocusMode
                        ? 'text-[clamp(30px,3vw,44px)]'
                        : 'text-[clamp(24px,2.4vw,36px)]'
                      : 'text-sm'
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
        onDragOver={(e) => {
          // Edge auto-scrolling when dragging near top or bottom edges
          if (draggedTaskIndex === null && draggedSubtask === null) return;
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
        }}
        onDrop={(e) => {
          e.preventDefault();
          finishTaskDrag();
          finishSubtaskDrag();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onSelectTask(null);
          }
        }}
        className="overflow-y-auto space-y-2.5 pr-1 flex-1 min-h-[160px] animate-list-switch scroll-smooth"
      >
        {tasks.length === 0 ? (
          !isCreatingTask && (
            <div
              onClick={() => {
                setIsCreatingTask(true);
                setNewTaskTitle('');
                setTimeout(() => {
                  const input = document.getElementById('new-task-inline-input') as HTMLInputElement | null;
                  if (input) input.focus({ preventScroll: true });
                }, 30);
              }}
              className="h-full min-h-[140px] flex items-center justify-center text-white/20 text-[clamp(15px,1.3vw,17px)] font-normal tracking-tight cursor-pointer"
            >
              {isDrilledDown ? 'No subtasks in this view' : 'No tasks in this list'}
            </div>
          )
        ) : (
          tasks.map((task, taskIndex) => {
            const isSelected = selectedTaskId === task.id;
            const isDraggingTask = draggedTaskIndex === taskIndex;
            const isRenamingThisTask = renamingTaskId === task.id;

            // Push animation: calculate vertical displacement when dragging main tasks
            let taskTranslateY = 0;
            if (draggedTaskIndex !== null && dragOverTaskIndex !== null && draggedTaskIndex !== taskIndex) {
              if (draggedTaskIndex < dragOverTaskIndex) {
                if (taskIndex > draggedTaskIndex && taskIndex <= dragOverTaskIndex) {
                  taskTranslateY = -52;
                }
              } else if (draggedTaskIndex > dragOverTaskIndex) {
                if (taskIndex >= dragOverTaskIndex && taskIndex < draggedTaskIndex) {
                  taskTranslateY = 52;
                }
              }
            }

            return (
              <div
                key={task.id}
                draggable={!isRenamingThisTask}
                onDragStart={(e) => {
                  setDraggedTaskIndex(taskIndex);
                  e.dataTransfer.effectAllowed = 'move';
                  try {
                    e.dataTransfer.setData('text/plain', `task-${taskIndex}`);
                  } catch {}
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverTaskIndex !== taskIndex) {
                    setDragOverTaskIndex(taskIndex);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  finishTaskDrag(taskIndex);
                }}
                onDragEnd={() => {
                  finishTaskDrag();
                }}
                className={`task-item-row flex flex-col cursor-grab active:cursor-grabbing outline-none py-1 ${
                  isDraggingTask ? 'opacity-30 border-dashed border-white/40' : ''
                }`}
                style={{
                  transform: taskTranslateY !== 0 ? `translateY(${taskTranslateY}px)` : undefined,
                  transition: isDraggingTask ? 'none' : 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
                }}
              >
                {/* Main Task Row: Scoped with group/main so subtasks never highlight parent */}
                <div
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
                  } rounded-[28px] transition-all duration-200 outline-none cursor-pointer hover:bg-white/[0.03]`}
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
                        className={`${
                          isCenterMode ? 'w-6 h-6 sm:w-7 sm:h-7' : 'w-4.5 h-4.5'
                        } rounded-full border border-white/50 flex items-center justify-center shrink-0 transition-transform active:scale-80 ${
                          task.completed
                            ? 'bg-white border-white text-black'
                            : 'hover:border-white bg-transparent'
                        }`}
                      >
                        {task.completed && (
                          <Check
                            className={`${
                              isCenterMode ? 'w-4 h-4 stroke-[3]' : 'w-3 h-3 stroke-[2.5]'
                            } animate-check-pop`}
                          />
                        )}
                      </button>
                    </div>

                    {/* Task title with right-click rename */}
                    {isRenamingThisTask ? (
                      <input
                        id={`rename-task-input-${task.id}`}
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
                          e.preventDefault();
                          e.stopPropagation();
                          renamingTaskIdRef.current = task.id;
                          renameTaskValueRef.current = task.title;
                          setRenamingTaskId(task.id);
                          setRenameTaskValue(task.title);
                        }}
                        title="Right-click to rename"
                        className={`${
                          isCenterMode
                            ? 'text-lg sm:text-xl leading-7 sm:leading-8'
                            : 'text-sm leading-5'
                        } font-normal tracking-[0.018em] [word-spacing:0.12em] break-words whitespace-normal transition-colors duration-200 ${
                          task.completed
                            ? 'line-through text-white/30'
                            : 'text-white/75 group-hover/main:text-white'
                        }`}
                      >
                        {task.title}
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
                      </span>
                    )}
                  </div>

                  {/* Right side: ListTree indicator on normal / FullView + Grip + Delete on hover */}
                  <div
                    className={`flex items-center justify-end shrink-0 ${
                      isCenterMode ? 'h-7 sm:h-8 min-w-[36px]' : 'h-5 min-w-[28px]'
                    }`}
                  >
                    {/* Normal state: show ListTree icon if task has subtasks */}
                    {(task.subtasks || []).length > 0 && (
                      <div
                        title={`${task.subtasks.length} subtasks`}
                        className="flex items-center justify-center text-white/35 group-hover/main:hidden transition-opacity"
                      >
                        <ListTree className={`${isCenterMode ? 'w-4 h-4' : 'w-3.5 h-3.5'}`} />
                      </div>
                    )}

                    {/* Hover state: FullView + Copy + Move + Grip + Delete */}
                    <div className="hidden group-hover/main:flex items-center gap-1 transition-opacity">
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

                {/* Subtask Hierarchy with L-shape tree rendering */}
                {renderSubtasks(task, 1)}
              </div>
            );
          })
        )}

        {/* Inline new task creation when typing or Ctrl+T */}
        {isCreatingTask && (
          <div className="task-item-row flex flex-col py-1 animate-app-in">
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
                <input
                  id="new-task-inline-input"
                  type="text"
                  autoFocus
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  placeholder="New task..."
                  value={newTaskTitle}
                  onChange={(e) => {
                    newTaskTitleRef.current = e.target.value;
                    setNewTaskTitle(e.target.value);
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
    </div>
  );
};
