import { BaseSkill } from './BaseSkill';
import type { SkillActionResult } from '../../types/skills';
import { useTasksStore } from '../../state/useTasksStore';
import type { TaskPriority } from '../../types/entities';
import { z } from 'zod';

const TasksParamsSchema = z.object({
  title: z.coerce.string().optional(),
  description: z.coerce.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  dueDate: z.coerce.string().optional(),
  id: z.coerce.string().optional(),
  patch: z.record(z.any()).optional(),
});

export class TasksSkill extends BaseSkill<z.infer<typeof TasksParamsSchema>> {
  id = 'tasks' as const;
  name = 'Tasks';
  description = 'Manage personal tasks with priorities, deadlines, and completion tracking locally on-device.';
  category = 'productivity' as const;
  supportedActions = ['create', 'list', 'complete', 'delete', 'update'];
  requiredPermissions = [];
  securityTier = 2 as const;
  schema = TasksParamsSchema;

  protected async handleAction(action: string, params: z.infer<typeof TasksParamsSchema>): Promise<SkillActionResult> {
    const store = useTasksStore.getState();

    switch (action) {
      case 'create': {
        const title = params.title || 'Untitled Task';
        const priority = (params.priority as TaskPriority) || 'medium';
        const task = store.addTask(title, priority, params.dueDate, params.description);
        return {
          success: true,
          message: `Created task "${task.title}" [Priority: ${priority.toUpperCase()}].`,
          data: task,
        };
      }
      case 'list': {
        const pending = store.getPendingTasks();
        const completed = store.getCompletedTasks();
        return {
          success: true,
          message: `You have ${pending.length} pending task(s) and ${completed.length} completed.`,
          data: { pending, completed, total: store.tasks.length },
        };
      }
      case 'complete': {
        if (!params.id) {
          // If no ID specified, complete the most recent pending task
          const pending = store.getPendingTasks();
          if (pending.length > 0) {
            params.id = pending[0].id;
          } else {
            return { success: false, message: 'No pending tasks to complete.' };
          }
        }
        const done = store.toggleComplete(params.id);
        return {
          success: true,
          message: done ? 'Marked task as completed! 🎉' : 'Reopened task.',
          data: { isCompleted: done },
        };
      }
      case 'delete': {
        if (!params.id) throw new Error('Task ID is required to delete.');
        const ok = store.deleteTask(params.id);
        return {
          success: ok,
          message: ok ? 'Task deleted.' : 'Task not found.',
        };
      }
      case 'update': {
        if (!params.id) throw new Error('Task ID is required to update.');
        const ok = store.updateTask(params.id, params.patch || { title: params.title, priority: params.priority });
        return {
          success: ok,
          message: ok ? 'Task updated.' : 'Task not found.',
        };
      }
      default:
        throw new Error(`Unsupported tasks action: ${action}`);
    }
  }
}
