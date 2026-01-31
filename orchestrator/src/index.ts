import { Orchestrator } from './Orchestrator';
import { OrchestratorConfig } from './types';
import { resolve } from 'path';

// Default configuration
const defaultConfig: Partial<OrchestratorConfig> = {
  qwenAppPath: resolve(__dirname, '../../qwen-interaction-app/dist/index.js'),
  lmStudioUrl: 'http://localhost:1234',
  modelName: 'qwen2.5-14b',
  maxRetries: 3,
  timeoutMs: 300000, // 5 minutes
  outputDir: resolve(__dirname, '../output'),
  tasksDir: resolve(__dirname, '../tasks')
};

// Parse command line arguments
function parseArgs(): { task: string; config?: Partial<OrchestratorConfig> } {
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
  const config: Partial<OrchestratorConfig> = {};
  
  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    
    if (arg.startsWith('--qwen-path=')) {
      config.qwenAppPath = arg.split('=')[1];
    } else if (arg.startsWith('--lmstudio-url=')) {
      config.lmStudioUrl = arg.split('=')[1];
    } else if (arg.startsWith('--model=')) {
      config.modelName = arg.split('=')[1];
    } else if (arg.startsWith('--max-retries=')) {
      config.maxRetries = parseInt(arg.split('=')[1], 10);
    } else if (arg.startsWith('--timeout=')) {
      config.timeoutMs = parseInt(arg.split('=')[1], 10);
    } else if (arg.startsWith('--output-dir=')) {
      config.outputDir = arg.split('=')[1];
    } else if (arg.startsWith('--tasks-dir=')) {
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
  const orchestrator = new Orchestrator(finalConfig);
  const success = await orchestrator.run(task);
  
  process.exit(success ? 0 : 1);
}

// Run main
main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});

// Export for programmatic use
export { Orchestrator } from './Orchestrator';
export { TodoList } from './TodoList';
export { TaskAnalyzer } from './TaskAnalyzer';
export { QwenRunner } from './QwenRunner';
export { TaskValidator } from './TaskValidator';
export * from './types';