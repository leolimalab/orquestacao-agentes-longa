"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TaskValidator = void 0;
const fs_1 = require("fs");
const child_process_1 = require("child_process");
const util_1 = require("util");
const execAsync = (0, util_1.promisify)(child_process_1.exec);
class TaskValidator {
    config;
    constructor(config) {
        this.config = config;
    }
    async validate(subTask, filesCreated) {
        const result = {
            valid: true,
            errors: [],
            warnings: [],
            filesChecked: []
        };
        // Check if files were created
        if (!filesCreated || filesCreated.length === 0) {
            result.errors.push('No files were created for this task');
            result.valid = false;
            return result;
        }
        // Validate each file
        for (const file of filesCreated) {
            result.filesChecked.push(file);
            try {
                const stats = await fs_1.promises.stat(file);
                if (stats.size === 0) {
                    result.warnings.push(`File ${file} is empty`);
                }
                // Syntax validation based on file extension
                if (file.endsWith('.ts') || file.endsWith('.js')) {
                    const syntaxResult = await this.validateTypeScript(file);
                    result.errors.push(...syntaxResult.errors);
                    result.warnings.push(...syntaxResult.warnings);
                }
                else if (file.endsWith('.py')) {
                    const syntaxResult = await this.validatePython(file);
                    result.errors.push(...syntaxResult.errors);
                    result.warnings.push(...syntaxResult.warnings);
                }
                else if (file.endsWith('.json')) {
                    const syntaxResult = await this.validateJson(file);
                    result.errors.push(...syntaxResult.errors);
                    result.warnings.push(...syntaxResult.warnings);
                }
            }
            catch (error) {
                result.errors.push(`File ${file} does not exist or cannot be read`);
                result.valid = false;
            }
        }
        // Check for obvious errors in output
        if (subTask.error) {
            result.errors.push(`Task execution error: ${subTask.error}`);
            result.valid = false;
        }
        // Update valid flag based on errors
        if (result.errors.length > 0) {
            result.valid = false;
        }
        return result;
    }
    async validateTypeScript(filePath) {
        const errors = [];
        const warnings = [];
        try {
            // Try to compile the TypeScript file without emitting
            await execAsync(`npx tsc --noEmit --skipLibCheck ${filePath}`, {
                timeout: 30000
            });
        }
        catch (error) {
            // tsc returns non-zero exit code if there are errors
            if (error.stdout) {
                const errorLines = error.stdout.split('\n').filter((line) => line.includes('error TS'));
                if (errorLines.length > 0) {
                    errors.push(...errorLines.slice(0, 5)); // Limit to first 5 errors
                }
            }
            if (error.stderr) {
                warnings.push(`TypeScript validation warning: ${error.stderr}`);
            }
        }
        return { errors, warnings };
    }
    async validatePython(filePath) {
        const errors = [];
        const warnings = [];
        try {
            // Try to compile the Python file
            await execAsync(`python3 -m py_compile ${filePath}`, {
                timeout: 30000
            });
        }
        catch (error) {
            if (error.stderr) {
                errors.push(`Python syntax error: ${error.stderr}`);
            }
            else if (error.stdout) {
                errors.push(`Python validation error: ${error.stdout}`);
            }
        }
        // Optional: Run pylint for additional checks
        try {
            await execAsync(`python3 -m pylint --errors-only ${filePath}`, {
                timeout: 30000
            });
        }
        catch (error) {
            // pylint returns non-zero exit code if there are errors
            if (error.stdout) {
                const pylintErrors = error.stdout.split('\n').filter((line) => line.includes(':') && !line.startsWith('***'));
                if (pylintErrors.length > 0) {
                    warnings.push(...pylintErrors.slice(0, 3));
                }
            }
        }
        return { errors, warnings };
    }
    async validateJson(filePath) {
        const errors = [];
        const warnings = [];
        try {
            const content = await fs_1.promises.readFile(filePath, 'utf-8');
            JSON.parse(content);
        }
        catch (error) {
            errors.push(`JSON parse error in ${filePath}: ${error.message}`);
        }
        return { errors, warnings };
    }
    async validateCombinedOutput(outputDir) {
        const result = {
            valid: true,
            errors: [],
            warnings: [],
            filesChecked: []
        };
        try {
            const files = await fs_1.promises.readdir(outputDir);
            if (files.length === 0) {
                result.errors.push('No files found in combined output directory');
                result.valid = false;
                return result;
            }
            // Check for entry point files
            const hasEntryPoint = files.some(f => f === 'index.ts' || f === 'index.js' || f === 'main.py' || f === 'app.py');
            if (!hasEntryPoint) {
                result.warnings.push('No clear entry point file found (index.ts, main.py, etc.)');
            }
            // Check for configuration files
            const hasPackageJson = files.includes('package.json');
            const hasRequirements = files.includes('requirements.txt');
            if (!hasPackageJson && !hasRequirements) {
                result.warnings.push('No dependency configuration found (package.json or requirements.txt)');
            }
            result.filesChecked = files.map(f => `${outputDir}/${f}`);
        }
        catch (error) {
            result.errors.push(`Failed to read output directory: ${error}`);
            result.valid = false;
        }
        return result;
    }
    generateValidationReport(results) {
        let report = '# Task Validation Report\n\n';
        let totalValid = 0;
        let totalInvalid = 0;
        for (const [taskId, result] of results) {
            report += `## Task: ${taskId}\n`;
            report += `Status: ${result.valid ? '✅ VALID' : '❌ INVALID'}\n\n`;
            if (result.filesChecked.length > 0) {
                report += 'Files Checked:\n';
                for (const file of result.filesChecked) {
                    report += `- ${file}\n`;
                }
                report += '\n';
            }
            if (result.errors.length > 0) {
                report += 'Errors:\n';
                for (const error of result.errors) {
                    report += `- ${error}\n`;
                }
                report += '\n';
            }
            if (result.warnings.length > 0) {
                report += 'Warnings:\n';
                for (const warning of result.warnings) {
                    report += `- ${warning}\n`;
                }
                report += '\n';
            }
            if (result.valid) {
                totalValid++;
            }
            else {
                totalInvalid++;
            }
        }
        report += '---\n';
        report += `Summary: ${totalValid} valid, ${totalInvalid} invalid\n`;
        return report;
    }
}
exports.TaskValidator = TaskValidator;
//# sourceMappingURL=TaskValidator.js.map