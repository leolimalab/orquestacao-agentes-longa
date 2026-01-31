import { QwenRunnerResult, OrchestratorConfig, SubTask } from './types';
export declare class QwenRunner {
    private config;
    constructor(config: OrchestratorConfig);
    run(subTask: SubTask, contextFiles?: string[]): Promise<QwenRunnerResult>;
    private buildTaskPrompt;
    private discoverFiles;
    copyFilesToOutput(files: string[], taskId: string): Promise<string[]>;
    combineAllOutputs(taskIds: string[]): Promise<string>;
}
//# sourceMappingURL=QwenRunner.d.ts.map