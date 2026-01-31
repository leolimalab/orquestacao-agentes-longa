import { TaskAnalysis, OrchestratorConfig } from './types';
export declare class TaskAnalyzer {
    private config;
    constructor(config: OrchestratorConfig);
    analyze(taskDescription: string): Promise<TaskAnalysis>;
    private buildAnalysisPrompt;
    private parseAnalysis;
    private createFallbackAnalysis;
    analyzeRuleBased(taskDescription: string): Promise<TaskAnalysis>;
}
//# sourceMappingURL=TaskAnalyzer.d.ts.map