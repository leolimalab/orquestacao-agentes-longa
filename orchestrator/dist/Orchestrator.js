"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Orchestrator = void 0;
const path_1 = require("path");
const fs_1 = require("fs");
const TodoList_1 = require("./TodoList");
const TaskAnalyzer_1 = require("./TaskAnalyzer");
const QwenRunner_1 = require("./QwenRunner");
const TaskValidator_1 = require("./TaskValidator");
class Orchestrator {
    config;
    todoList;
    taskAnalyzer;
    qwenRunner;
    taskValidator;
    validationResults;
    constructor(config) {
        this.config = {
            qwenAppPath: config?.qwenAppPath || (0, path_1.resolve)(__dirname, '../../qwen-interaction-app/dist/index.js'),
            lmStudioUrl: config?.lmStudioUrl || 'http://localhost:1234',
            modelName: config?.modelName || 'qwen2.5-14b',
            maxRetries: config?.maxRetries || 3,
            timeoutMs: config?.timeoutMs || 300000, // 5 minutes
            outputDir: config?.outputDir || (0, path_1.resolve)(__dirname, '../output'),
            tasksDir: config?.tasksDir || (0, path_1.resolve)(__dirname, '../tasks')
        };
        this.todoList = new TodoList_1.TodoList('', (0, path_1.join)(this.config.outputDir, 'todo-list.json'));
        this.taskAnalyzer = new TaskAnalyzer_1.TaskAnalyzer(this.config);
        this.qwenRunner = new QwenRunner_1.QwenRunner(this.config);
        this.taskValidator = new TaskValidator_1.TaskValidator(this.config);
        this.validationResults = new Map();
    }
    async run(taskDescription) {
        console.log('='.repeat(60));
        console.log('ORCHESTRATOR STARTED');
        console.log('='.repeat(60));
        console.log(`Main Task: ${taskDescription}`);
        console.log('');
        try {
            // Step 1: Initialize
            await this.initialize(taskDescription);
            // Step 2: Analyze and divide task
            await this.analyzeAndDivideTask(taskDescription);
            // Step 3: Execute all subtasks
            await this.executeAllSubTasks();
            // Step 4: Combine outputs
            await this.combineOutputs();
            // Step 5: Final validation
            const finalValid = await this.finalValidation();
            // Step 6: Generate report
            await this.generateReport();
            console.log('='.repeat(60));
            console.log(finalValid ? 'ORCHESTRATOR COMPLETED SUCCESSFULLY' : 'ORCHESTRATOR COMPLETED WITH ERRORS');
            console.log('='.repeat(60));
            return finalValid;
        }
        catch (error) {
            console.error('Orchestrator failed:', error);
            return false;
        }
    }
    async initialize(taskDescription) {
        console.log('[1/6] Initializing...');
        // Create directories
        await fs_1.promises.mkdir(this.config.outputDir, { recursive: true });
        await fs_1.promises.mkdir(this.config.tasksDir, { recursive: true });
        // Initialize todo list
        this.todoList = new TodoList_1.TodoList(taskDescription, (0, path_1.join)(this.config.outputDir, 'todo-list.json'));
        await this.todoList.load();
        console.log('  ✓ Directories created');
        console.log('  ✓ Todo list initialized');
        console.log('');
    }
    async analyzeAndDivideTask(taskDescription) {
        console.log('[2/6] Analyzing and dividing task...');
        // Try LMStudio first, fallback to rule-based
        let analysis;
        try {
            analysis = await this.taskAnalyzer.analyze(taskDescription);
            console.log('  ✓ Used LMStudio for analysis');
        }
        catch (error) {
            console.log('  ⚠ LMStudio unavailable, using rule-based analysis');
            analysis = await this.taskAnalyzer.analyzeRuleBased(taskDescription);
        }
        // Add subtasks to todo list
        const subTasksToAdd = analysis.subTasks.map(st => ({
            description: st.description,
            order: st.order,
            dependencies: st.dependencies.map(depOrder => {
                // Map order numbers to task IDs (will be set after creation)
                const depTask = analysis.subTasks.find(t => t.order === depOrder);
                return depTask ? `task-${depOrder}-temp` : '';
            }).filter(id => id !== '')
        }));
        // Add tasks and update dependencies with real IDs
        const addedTasks = this.todoList.addMultiple(subTasksToAdd);
        // Update dependencies to use real task IDs
        for (let i = 0; i < addedTasks.length; i++) {
            const task = addedTasks[i];
            const originalDeps = analysis.subTasks[i].dependencies;
            // Find the actual task IDs for dependencies
            const realDeps = originalDeps.map(depOrder => {
                const depTask = addedTasks.find(t => t.order === depOrder);
                return depTask ? depTask.id : '';
            }).filter(id => id !== '');
            // Update the task with correct dependencies
            const taskInList = this.todoList.getById(task.id);
            if (taskInList) {
                taskInList.dependencies = realDeps;
            }
        }
        await this.todoList.save();
        console.log(`  ✓ Task divided into ${analysis.subTasks.length} subtasks`);
        for (const st of analysis.subTasks) {
            console.log(`    - ${st.order}. ${st.description}`);
        }
        console.log('');
    }
    async executeAllSubTasks() {
        console.log('[3/6] Executing subtasks...');
        let subTask = this.todoList.getNext();
        let executedCount = 0;
        while (subTask) {
            executedCount++;
            console.log(`\n  [${executedCount}] Executing: ${subTask.description}`);
            // Mark as in progress
            await this.todoList.markInProgress(subTask.id);
            // Get context files from completed dependencies
            const contextFiles = this.getContextFiles(subTask);
            // Execute the subtask
            let retries = 0;
            let success = false;
            let result;
            while (retries < this.config.maxRetries && !success) {
                if (retries > 0) {
                    console.log(`    Retry ${retries}/${this.config.maxRetries}...`);
                }
                result = await this.qwenRunner.run(subTask, contextFiles);
                if (result.success) {
                    success = true;
                }
                else {
                    retries++;
                    console.log(`    ✗ Failed: ${result.error || 'Unknown error'}`);
                }
            }
            if (success && result) {
                // Validate the result
                console.log('    Validating output...');
                const validation = await this.taskValidator.validate(subTask, result.filesCreated);
                this.validationResults.set(subTask.id, validation);
                if (validation.valid) {
                    // Copy files to output
                    const outputFiles = await this.qwenRunner.copyFilesToOutput(result.filesCreated, subTask.id);
                    // Mark as done
                    await this.todoList.markDone(subTask.id, outputFiles);
                    console.log(`    ✓ Completed (${outputFiles.length} files)`);
                }
                else {
                    const errorMsg = validation.errors.join('; ');
                    await this.todoList.markFailed(subTask.id, errorMsg);
                    console.log(`    ✗ Validation failed: ${errorMsg}`);
                }
            }
            else {
                await this.todoList.markFailed(subTask.id, result?.error || 'Max retries exceeded');
                console.log('    ✗ Failed after all retries');
            }
            // Get next subtask
            subTask = this.todoList.getNext();
        }
        const progress = this.todoList.getProgress();
        console.log(`\n  ✓ Executed ${executedCount} subtasks`);
        console.log(`    - Completed: ${progress.completed}`);
        console.log(`    - Failed: ${progress.failed}`);
        console.log('');
    }
    getContextFiles(subTask) {
        const contextFiles = [];
        // Get output files from all completed dependencies
        for (const depId of subTask.dependencies) {
            const depTask = this.todoList.getById(depId);
            if (depTask?.outputFiles) {
                contextFiles.push(...depTask.outputFiles);
            }
        }
        return contextFiles;
    }
    async combineOutputs() {
        console.log('[4/6] Combining outputs...');
        const completedTasks = this.todoList.getByStatus('completed');
        const taskIds = completedTasks.map(t => t.id);
        if (taskIds.length === 0) {
            console.log('  ⚠ No completed tasks to combine');
            return;
        }
        const combinedDir = await this.qwenRunner.combineAllOutputs(taskIds);
        console.log(`  ✓ Combined outputs to: ${combinedDir}`);
        console.log(`  ✓ ${completedTasks.length} tasks combined`);
        console.log('');
    }
    async finalValidation() {
        console.log('[5/6] Final validation...');
        const combinedDir = (0, path_1.join)(this.config.outputDir, 'combined');
        const finalValidation = await this.taskValidator.validateCombinedOutput(combinedDir);
        console.log(`  Status: ${finalValidation.valid ? '✅ VALID' : '⚠️  HAS WARNINGS'}`);
        if (finalValidation.warnings.length > 0) {
            console.log('  Warnings:');
            for (const warning of finalValidation.warnings) {
                console.log(`    - ${warning}`);
            }
        }
        console.log('');
        return !this.todoList.hasFailed();
    }
    async generateReport() {
        console.log('[6/6] Generating report...');
        const progress = this.todoList.getProgress();
        const reportPath = (0, path_1.join)(this.config.outputDir, 'orchestrator-report.md');
        let report = '# Orchestrator Execution Report\n\n';
        report += `## Summary\n\n`;
        report += `- **Main Task**: ${this.todoList.getMainTask()}\n`;
        report += `- **Total Subtasks**: ${progress.total}\n`;
        report += `- **Completed**: ${progress.completed}\n`;
        report += `- **Failed**: ${progress.failed}\n`;
        report += `- **Success Rate**: ${((progress.completed / progress.total) * 100).toFixed(1)}%\n\n`;
        report += `## Subtask Details\n\n`;
        for (const task of this.todoList.getAll()) {
            const status = task.status === 'completed' ? '✅' :
                task.status === 'failed' ? '❌' :
                    task.status === 'in_progress' ? '🔄' : '⏳';
            report += `### ${status} ${task.order}. ${task.description}\n\n`;
            report += `- **ID**: ${task.id}\n`;
            report += `- **Status**: ${task.status}\n`;
            if (task.outputFiles && task.outputFiles.length > 0) {
                report += `- **Output Files**:\n`;
                for (const file of task.outputFiles) {
                    report += `  - \`${file}\`\n`;
                }
            }
            if (task.error) {
                report += `- **Error**: ${task.error}\n`;
            }
            // Add validation results
            const validation = this.validationResults.get(task.id);
            if (validation) {
                report += `- **Validation**: ${validation.valid ? '✅ Valid' : '❌ Invalid'}\n`;
                if (validation.errors.length > 0) {
                    report += `  - Errors: ${validation.errors.join(', ')}\n`;
                }
            }
            report += '\n';
        }
        // Add validation report
        report += this.taskValidator.generateValidationReport(this.validationResults);
        await fs_1.promises.writeFile(reportPath, report, 'utf-8');
        console.log(`  ✓ Report saved to: ${reportPath}`);
        console.log('');
    }
    getTodoList() {
        return this.todoList;
    }
    getValidationResults() {
        return this.validationResults;
    }
}
exports.Orchestrator = Orchestrator;
//# sourceMappingURL=Orchestrator.js.map