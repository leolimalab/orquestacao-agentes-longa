import { promises as fs } from 'fs';
import { join } from 'path';
import { SubTask, TodoListData, TaskStatus } from './types';

export class TodoList {
  private data: TodoListData;
  private filePath: string;

  constructor(mainTask: string, filePath: string = 'todo-list.json') {
    this.filePath = filePath;
    this.data = {
      mainTask,
      subTasks: [],
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }

  async load(): Promise<void> {
    try {
      const content = await fs.readFile(this.filePath, 'utf-8');
      const parsed = JSON.parse(content);
      this.data = {
        ...parsed,
        createdAt: new Date(parsed.createdAt),
        updatedAt: new Date(parsed.updatedAt),
        subTasks: parsed.subTasks.map((st: any) => ({
          ...st,
          startedAt: st.startedAt ? new Date(st.startedAt) : undefined,
          completedAt: st.completedAt ? new Date(st.completedAt) : undefined
        }))
      };
    } catch (error) {
      // File doesn't exist, start fresh
      await this.save();
    }
  }

  async save(): Promise<void> {
    this.data.updatedAt = new Date();
    await fs.writeFile(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
  }

  add(description: string, order: number, dependencies: string[] = []): SubTask {
    const id = `task-${order}-${Date.now()}`;
    const subTask: SubTask = {
      id,
      order,
      description,
      status: 'pending',
      dependencies
    };
    this.data.subTasks.push(subTask);
    this.data.subTasks.sort((a, b) => a.order - b.order);
    return subTask;
  }

  addMultiple(tasks: { description: string; order: number; dependencies: string[] }[]): SubTask[] {
    return tasks.map(t => this.add(t.description, t.order, t.dependencies));
  }

  async markInProgress(id: string): Promise<void> {
    const task = this.data.subTasks.find(t => t.id === id);
    if (task) {
      task.status = 'in_progress';
      task.startedAt = new Date();
      await this.save();
    }
  }

  async markDone(id: string, outputFiles?: string[]): Promise<void> {
    const task = this.data.subTasks.find(t => t.id === id);
    if (task) {
      task.status = 'completed';
      task.completedAt = new Date();
      if (outputFiles) {
        task.outputFiles = outputFiles;
      }
      await this.save();
    }
  }

  async markFailed(id: string, error: string): Promise<void> {
    const task = this.data.subTasks.find(t => t.id === id);
    if (task) {
      task.status = 'failed';
      task.error = error;
      await this.save();
    }
  }

  getNext(): SubTask | null {
    // Find first pending task whose dependencies are all completed
    const pendingTasks = this.data.subTasks.filter(t => t.status === 'pending');
    
    for (const task of pendingTasks) {
      const depsCompleted = task.dependencies.every(depId => {
        const dep = this.data.subTasks.find(t => t.id === depId);
        return dep?.status === 'completed';
      });
      
      if (depsCompleted) {
        return task;
      }
    }
    
    return null;
  }

  getAll(): SubTask[] {
    return [...this.data.subTasks];
  }

  getById(id: string): SubTask | undefined {
    return this.data.subTasks.find(t => t.id === id);
  }

  getByStatus(status: TaskStatus): SubTask[] {
    return this.data.subTasks.filter(t => t.status === status);
  }

  getProgress(): { total: number; pending: number; inProgress: number; completed: number; failed: number } {
    const total = this.data.subTasks.length;
    const pending = this.data.subTasks.filter(t => t.status === 'pending').length;
    const inProgress = this.data.subTasks.filter(t => t.status === 'in_progress').length;
    const completed = this.data.subTasks.filter(t => t.status === 'completed').length;
    const failed = this.data.subTasks.filter(t => t.status === 'failed').length;
    
    return { total, pending, inProgress, completed, failed };
  }

  isComplete(): boolean {
    return this.data.subTasks.every(t => t.status === 'completed' || t.status === 'failed');
  }

  hasFailed(): boolean {
    return this.data.subTasks.some(t => t.status === 'failed');
  }

  getMainTask(): string {
    return this.data.mainTask;
  }

  getAllOutputFiles(): string[] {
    const files: string[] = [];
    for (const task of this.data.subTasks) {
      if (task.outputFiles) {
        files.push(...task.outputFiles);
      }
    }
    return [...new Set(files)]; // Remove duplicates
  }
}