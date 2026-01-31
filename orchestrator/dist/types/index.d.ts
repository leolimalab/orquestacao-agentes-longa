export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'failed';
export interface SubTask {
    id: string;
    order: number;
    description: string;
    status: TaskStatus;
    dependencies: string[];
    outputFiles?: string[];
    error?: string;
    startedAt?: Date;
    completedAt?: Date;
}
export interface TodoListData {
    mainTask: string;
    subTasks: SubTask[];
    createdAt: Date;
    updatedAt: Date;
}
export interface TaskAnalysis {
    mainTask: string;
    subTasks: {
        order: number;
        description: string;
        dependencies: number[];
    }[];
}
export interface QwenRunnerResult {
    success: boolean;
    output: string;
    error?: string;
    filesCreated: string[];
    exitCode: number;
}
export interface ValidationResult {
    valid: boolean;
    errors: string[];
    warnings: string[];
    filesChecked: string[];
}
export interface OrchestratorConfig {
    qwenAppPath: string;
    lmStudioUrl: string;
    modelName: string;
    maxRetries: number;
    timeoutMs: number;
    outputDir: string;
    tasksDir: string;
}
//# sourceMappingURL=index.d.ts.map