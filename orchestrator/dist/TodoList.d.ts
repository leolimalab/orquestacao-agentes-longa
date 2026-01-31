import { SubTask, TaskStatus } from './types';
export declare class TodoList {
    private data;
    private filePath;
    constructor(mainTask: string, filePath?: string);
    load(): Promise<void>;
    save(): Promise<void>;
    add(description: string, order: number, dependencies?: string[]): SubTask;
    addMultiple(tasks: {
        description: string;
        order: number;
        dependencies: string[];
    }[]): SubTask[];
    markInProgress(id: string): Promise<void>;
    markDone(id: string, outputFiles?: string[]): Promise<void>;
    markFailed(id: string, error: string): Promise<void>;
    getNext(): SubTask | null;
    getAll(): SubTask[];
    getById(id: string): SubTask | undefined;
    getByStatus(status: TaskStatus): SubTask[];
    getProgress(): {
        total: number;
        pending: number;
        inProgress: number;
        completed: number;
        failed: number;
    };
    isComplete(): boolean;
    hasFailed(): boolean;
    getMainTask(): string;
    getAllOutputFiles(): string[];
}
//# sourceMappingURL=TodoList.d.ts.map