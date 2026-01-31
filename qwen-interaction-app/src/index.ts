#!/usr/bin/env node

import { Runner } from './core/Runner';
import type { AppConfig } from './types';

// Configuração padrão
const defaultConfig: AppConfig = {
  llm: {
    baseUrl: 'http://localhost:1234',
    model: 'qwen2.5-14b',
    maxTokens: 4096,
    temperature: 0.7,
    timeoutMs: 120000,
    maxRetries: 3,
    retryDelayMs: 1000
  },
  runner: {
    maxSteps: 1000,
    checkpointInterval: 10,
    memorySummaryInterval: 50,
    loopDetectionThreshold: 5
  },
  memory: {
    shortTermCapacity: 20,
    summaryTriggerCount: 50
  },
  checkpoint: {
    enabled: true,
    directory: './checkpoints',
    maxCheckpoints: 10
  },
  logging: {
    level: 'info',
    directory: './logs',
    console: true,
    file: true
  }
};

/**
 * Cria configuração a partir de variáveis de ambiente
 */
function createConfigFromEnv(): Partial<AppConfig> {
  const config: Partial<AppConfig> = {};

  if (process.env.LMSTUDIO_URL) {
    config.llm = { ...defaultConfig.llm, baseUrl: process.env.LMSTUDIO_URL };
  }

  if (process.env.MAX_STEPS) {
    config.runner = { 
      ...defaultConfig.runner, 
      maxSteps: parseInt(process.env.MAX_STEPS, 10) 
    };
  }

  if (process.env.CHECKPOINT_INTERVAL) {
    config.runner = { 
      ...defaultConfig.runner, 
      checkpointInterval: parseInt(process.env.CHECKPOINT_INTERVAL, 10) 
    };
  }

  if (process.env.LOG_LEVEL) {
    config.logging = { 
      ...defaultConfig.logging, 
      level: process.env.LOG_LEVEL as AppConfig['logging']['level']
    };
  }

  return config;
}

/**
 * Merge de configurações
 */
function mergeConfig(base: AppConfig, override: Partial<AppConfig>): AppConfig {
  return {
    llm: { ...base.llm, ...override.llm },
    runner: { ...base.runner, ...override.runner },
    memory: { ...base.memory, ...override.memory },
    checkpoint: { ...base.checkpoint, ...override.checkpoint },
    logging: { ...base.logging, ...override.logging }
  };
}

/**
 * Função principal
 */
async function main() {
  // Parse command line arguments
  const args = process.argv.slice(2);
  
  if (args.length === 0) {
    console.log(`
Usage: qwen-interaction-app <problem> [options]

Arguments:
  problem              The problem to solve (can be a string or file path)

Options:
  --max-steps <n>      Maximum number of iterations (default: 1000)
  --checkpoint <n>     Checkpoint interval (default: 10)
  --temperature <n>    LLM temperature (default: 0.7)
  --log-level <level>  Log level: debug|info|warn|error (default: info)

Environment Variables:
  LMSTUDIO_URL         LMStudio API URL (default: http://localhost:1234)
  MAX_STEPS            Maximum iterations
  CHECKPOINT_INTERVAL  Checkpoint creation interval
  LOG_LEVEL            Logging level

Examples:
  qwen-interaction-app "Write a function to calculate fibonacci numbers"
  qwen-interaction-app ./problem.txt --max-steps 500
  qwen-interaction-app "Create a REST API" --temperature 0.8 --log-level debug
`);
    process.exit(0);
  }

  // Extrai problema e opções
  let problem = args[0];
  const options: { [key: string]: string } = {};

  for (let i = 1; i < args.length; i += 2) {
    const key = args[i]?.replace('--', '');
    const value = args[i + 1];
    if (key && value) {
      options[key] = value;
    }
  }

  // Verifica se o problema é um arquivo
  const fs = await import('fs');
  if (fs.existsSync(problem)) {
    problem = fs.readFileSync(problem, 'utf-8');
  }

  // Cria configuração
  let config = defaultConfig;
  
  // Aplica configurações de ambiente
  config = mergeConfig(config, createConfigFromEnv());

  // Aplica opções de linha de comando
  if (options['max-steps']) {
    config.runner.maxSteps = parseInt(options['max-steps'], 10);
  }
  if (options['checkpoint']) {
    config.runner.checkpointInterval = parseInt(options['checkpoint'], 10);
  }
  if (options['temperature']) {
    config.llm.temperature = parseFloat(options['temperature']);
  }
  if (options['log-level']) {
    config.logging.level = options['log-level'] as AppConfig['logging']['level'];
  }

  // Cria e executa o runner
  const runner = new Runner(config);

  // Handler para interrupção
  process.on('SIGINT', () => {
    console.log('\n\nReceived interrupt signal. Stopping gracefully...');
    runner.stop();
  });

  console.log('========================================');
  console.log('Qwen2.5-14B Interaction App');
  console.log('========================================');
  console.log(`Problem: ${problem.substring(0, 100)}${problem.length > 100 ? '...' : ''}`);
  console.log(`Max Steps: ${config.runner.maxSteps}`);
  console.log(`Checkpoint Interval: ${config.runner.checkpointInterval}`);
  console.log(`LMStudio URL: ${config.llm.baseUrl}`);
  console.log('========================================\n');

  try {
    const result = await runner.run(problem);

    console.log('\n========================================');
    console.log('Execution Complete');
    console.log('========================================');
    console.log(`Success: ${result.success}`);
    console.log(`Stop Reason: ${result.stopReason}`);
    console.log(`Total Steps: ${result.totalSteps}`);
    console.log(`Duration: ${(result.durationMs / 1000).toFixed(2)}s`);
    
    if (result.errors.length > 0) {
      console.log('\nErrors:');
      result.errors.forEach(err => console.log(`  - ${err}`));
    }

    if (result.artifacts.length > 0) {
      console.log('\nArtifacts Created:');
      result.artifacts.forEach(art => console.log(`  - ${art.name} (${art.type})`));
    }

    if (result.checkpointPath) {
      console.log(`\nCheckpoint: ${result.checkpointPath}`);
    }

    if (result.savedFiles && result.savedFiles.length > 0) {
      console.log('\nFiles Saved:');
      result.savedFiles.forEach(file => console.log(`  - ${file}`));
    }

    if (result.finalOutput) {
      console.log('\n--- Final Output ---');
      console.log(result.finalOutput.substring(0, 2000));
      if (result.finalOutput.length > 2000) {
        console.log('... (truncated)');
      }
    }

    console.log('========================================');

    // Sai com código apropriado
    process.exit(result.success ? 0 : 1);
  } catch (error) {
    console.error('\nFatal error:', error);
    process.exit(1);
  }
}

// Executa se for chamado diretamente
if (require.main === module) {
  main().catch(console.error);
}

export { Runner, defaultConfig };
export * from './types';