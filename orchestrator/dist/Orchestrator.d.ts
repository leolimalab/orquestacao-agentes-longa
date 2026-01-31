import { TodoList } from './TodoList';
import { OrchestratorConfig, ValidationResult } from './types';
export declare class Orchestrator {
    private config;
    private todoList;
    private taskAnalyzer;
    private qwenRunner;
    private taskValidator;
    private validationResults;
    constructor(config?: Partial<OrchestratorConfig>);
    run(taskDescription: string): Promise<boolean>;
    private initialize;
    private analyzeAndDivideTask;
    private executeAllSubTasks;
    private getContextFiles;
    private combineOutputs;
    private finalValidation;
    private generateReport;
    getTodoList(): TodoList;
    getValidationResults(): Map<string, ValidationResult>;
}
//# sourceMappingURL=Orchestrator.d.ts.map