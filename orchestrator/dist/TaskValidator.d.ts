import { ValidationResult, SubTask, OrchestratorConfig } from './types';
export declare class TaskValidator {
    private config;
    constructor(config: OrchestratorConfig);
    validate(subTask: SubTask, filesCreated: string[]): Promise<ValidationResult>;
    private validateTypeScript;
    private validatePython;
    private validateJson;
    validateCombinedOutput(outputDir: string): Promise<ValidationResult>;
    generateValidationReport(results: Map<string, ValidationResult>): string;
}
//# sourceMappingURL=TaskValidator.d.ts.map