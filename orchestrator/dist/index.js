"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TaskValidator = exports.QwenRunner = exports.TaskAnalyzer = exports.TodoList = exports.Orchestrator = void 0;
const Orchestrator_1 = require("./Orchestrator");
const path_1 = require("path");
// Default configuration
const defaultConfig = {
    qwenAppPath: (0, path_1.resolve)(__dirname, '../../qwen-interaction-app/dist/index.js'),
    lmStudioUrl: 'http://localhost:1234',
    modelName: 'qwen2.5-14b',
    maxRetries: 3,
    timeoutMs: 300000, // 5 minutes
    outputDir: (0, path_1.resolve)(__dirname, '../output'),
    tasksDir: (0, path_1.resolve)(__dirname, '../tasks')
};
// Parse command line arguments
function parseArgs() {
    const args = process.argv.slice(2);
    if (args.length === 0) {
        console.log('Usage: npm run dev -- "<task description>"');
        console.log('   or: node dist/index.js "<task description>"');
        console.log('');
        console.log('Example:');
        console.log('  npm run dev -- "Create a web scraper for extracting book information"');
        process.exit(1);
    }
    // First argument is the task description
    const task = args[0];
    // Parse optional config overrides
    const config = {};
    for (let i = 1; i < args.length; i++) {
        const arg = args[i];
        if (arg.startsWith('--qwen-path=')) {
            config.qwenAppPath = arg.split('=')[1];
        }
        else if (arg.startsWith('--lmstudio-url=')) {
            config.lmStudioUrl = arg.split('=')[1];
        }
        else if (arg.startsWith('--model=')) {
            config.modelName = arg.split('=')[1];
        }
        else if (arg.startsWith('--max-retries=')) {
            config.maxRetries = parseInt(arg.split('=')[1], 10);
        }
        else if (arg.startsWith('--timeout=')) {
            config.timeoutMs = parseInt(arg.split('=')[1], 10);
        }
        else if (arg.startsWith('--output-dir=')) {
            config.outputDir = arg.split('=')[1];
        }
        else if (arg.startsWith('--tasks-dir=')) {
            config.tasksDir = arg.split('=')[1];
        }
    }
    return { task, config: Object.keys(config).length > 0 ? config : undefined };
}
// Main execution
async function main() {
    const { task, config } = parseArgs();
    console.log('🚀 Orchestrator Agent System');
    console.log('=============================\n');
    // Merge default config with any overrides
    const finalConfig = { ...defaultConfig, ...config };
    // Create and run orchestrator
    const orchestrator = new Orchestrator_1.Orchestrator(finalConfig);
    const success = await orchestrator.run(task);
    process.exit(success ? 0 : 1);
}
// Run main
main().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
});
// Export for programmatic use
var Orchestrator_2 = require("./Orchestrator");
Object.defineProperty(exports, "Orchestrator", { enumerable: true, get: function () { return Orchestrator_2.Orchestrator; } });
var TodoList_1 = require("./TodoList");
Object.defineProperty(exports, "TodoList", { enumerable: true, get: function () { return TodoList_1.TodoList; } });
var TaskAnalyzer_1 = require("./TaskAnalyzer");
Object.defineProperty(exports, "TaskAnalyzer", { enumerable: true, get: function () { return TaskAnalyzer_1.TaskAnalyzer; } });
var QwenRunner_1 = require("./QwenRunner");
Object.defineProperty(exports, "QwenRunner", { enumerable: true, get: function () { return QwenRunner_1.QwenRunner; } });
var TaskValidator_1 = require("./TaskValidator");
Object.defineProperty(exports, "TaskValidator", { enumerable: true, get: function () { return TaskValidator_1.TaskValidator; } });
__exportStar(require("./types"), exports);
//# sourceMappingURL=index.js.map