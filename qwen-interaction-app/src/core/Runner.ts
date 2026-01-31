import type {
  AppConfig,
  RunResult,
  StopReason,
  LLMResponse,
  IterationMetadata,
  PromptContext,
  Artifact
} from '../types';
import { StateManager } from './StateManager';
import { MemoryManager } from './MemoryManager';
import { CheckpointManager } from './CheckpointManager';
import { LMStudioClient } from '../llm/LMStudioClient';
import { PromptBuilder } from '../llm/PromptBuilder';
import { ResponseParser } from '../llm/ResponseParser';
import { OutputValidator } from '../validation/OutputValidator';
import { Logger } from '../utils/logger';
import * as fs from 'fs/promises';
import * as path from 'path';

export class Runner {
  private config: AppConfig;
  private stateManager: StateManager;
  private memoryManager: MemoryManager;
  private checkpointManager: CheckpointManager;
  private llmClient: LMStudioClient;
  private promptBuilder: PromptBuilder;
  private responseParser: ResponseParser;
  private outputValidator: OutputValidator;
  private logger: Logger;

  private isRunning: boolean = false;
  private errors: string[] = [];

  constructor(config: AppConfig) {
    this.config = config;
    
    // Inicializa componentes
    this.stateManager = new StateManager(
      'Initial problem',
      config.runner.maxSteps
    );
    
    this.memoryManager = new MemoryManager(
      config.memory.shortTermCapacity,
      config.runner.memorySummaryInterval
    );
    
    this.checkpointManager = new CheckpointManager(
      config.checkpoint.directory,
      config.checkpoint.maxCheckpoints
    );
    
    this.llmClient = new LMStudioClient(config.llm);
    this.promptBuilder = new PromptBuilder();
    this.responseParser = new ResponseParser(config.llm.maxRetries);
    this.outputValidator = new OutputValidator(config.runner.loopDetectionThreshold);
    this.logger = new Logger(config.logging);
  }

  /**
   * Define o problema a ser resolvido
   */
  setProblem(problem: string): void {
    this.stateManager = new StateManager(problem, this.config.runner.maxSteps);
    this.logger.info(`Problem set: ${problem.substring(0, 100)}...`);
  }

  /**
   * Executa o loop principal
   */
  async run(problem?: string): Promise<RunResult> {
    if (problem) {
      this.setProblem(problem);
    }

    const startTime = Date.now();
    this.isRunning = true;
    this.errors = [];

    try {
      // Verifica conexão com LMStudio
      const isHealthy = await this.llmClient.healthCheck();
      if (!isHealthy) {
        throw new Error('LMStudio is not available. Is it running on port 1234?');
      }

      this.stateManager.start();
      this.logger.info('Starting run', { maxSteps: this.config.runner.maxSteps });

      // Loop principal
      while (this.shouldContinue()) {
        await this.executeIteration();
      }

    } catch (error) {
      this.handleCriticalError(error);
    } finally {
      this.isRunning = false;
    }

    // Prepara resultado final
    return await this.prepareResult(startTime);
  }

  /**
   * Verifica se deve continuar executando
   */
  private shouldContinue(): boolean {
    if (!this.isRunning) return false;
    if (this.stateManager.hasReachedMaxSteps()) return false;

    const lastResponse = this.stateManager.getLastResponse();
    if (lastResponse?.done) return false;

    // Verifica se tem solução válida com código gerado (auto-finalização)
    if (this.hasValidSolutionWithCode()) {
      this.logger.info('Auto-completing: valid code solution detected');
      this.stateManager.setFinalOutput(this.extractFinalOutputFromState());
      // Salva os artefatos de código em arquivos
      this.saveCodeArtifacts().catch(err => {
        this.logger.warn(`Failed to save code artifacts: ${err}`);
      });
      return false;
    }

    // Verifica loop
    const iterations = this.stateManager.getIterations();
    const loopResult = this.outputValidator.detectLoop(iterations);
    if (loopResult.isLoop) {
      this.logger.logLoopDetection(loopResult.repeatedAction, loopResult.repetitionCount);
      return false;
    }

    return true;
  }

  /**
   * Verifica se existe uma solução válida com código gerado
   * Critérios: pelo menos 3 iterações, existe artefato de código, última ação foi code/validate/complete
   */
  private hasValidSolutionWithCode(): boolean {
    const iterations = this.stateManager.getIterations();
    
    // Precisa de pelo menos 3 iterações para considerar uma solução
    if (iterations.length < 3) return false;

    // Verifica se existe algum artefato de código nas iterações
    const hasCodeArtifact = iterations.some(iter => 
      iter.response.artifacts?.some(art => art.type === 'code' && art.content.length > 50)
    );
    if (!hasCodeArtifact) return false;

    // Verifica se a última ação indica finalização ou validação
    const lastIteration = iterations[iterations.length - 1];
    const lastAction = lastIteration.response.action;
    const completionActions = ['complete', 'validate', 'code', 'refine'];
    
    // Se a última ação é de finalização e tem código, considera completo
    if (completionActions.includes(lastAction)) {
      // Verifica se houve progresso nas últimas iterações (não está vazio)
      const recentIterations = iterations.slice(-3);
      const hasContent = recentIterations.some(iter => 
        iter.response.content.length > 20 || 
        (iter.response.artifacts && iter.response.artifacts.length > 0)
      );
      
      if (hasContent) {
        this.logger.info(`Auto-completion triggered: action=${lastAction}, hasCode=${hasCodeArtifact}`);
        return true;
      }
    }

    return false;
  }

  /**
   * Extrai output final do estado atual (todas as iterações)
   */
  private extractFinalOutputFromState(): string {
    const iterations = this.stateManager.getIterations();
    const parts: string[] = [];
    
    // Coleta todos os artefatos de código
    const codeArtifacts: string[] = [];
    for (const iter of iterations) {
      if (iter.response.artifacts) {
        for (const art of iter.response.artifacts) {
          if (art.type === 'code') {
            codeArtifacts.push(`// ${art.name}\n${art.content}`);
          }
        }
      }
    }
    
    if (codeArtifacts.length > 0) {
      parts.push('## Generated Code:\n\n```\n' + codeArtifacts.join('\n\n') + '\n```');
    }
    
    // Adiciona conteúdo das iterações relevantes
    const relevantContent = iterations
      .filter(iter => iter.response.content.length > 10)
      .map(iter => iter.response.content)
      .join('\n\n');
    
    if (relevantContent) {
      parts.push('## Analysis:\n\n' + relevantContent);
    }
    
    return parts.join('\n\n');
  }

  /**
   * Salva os artefatos de código em arquivos no diretório output
   */
  private async saveCodeArtifacts(): Promise<string[]> {
    const iterations = this.stateManager.getIterations();
    const savedFiles: string[] = [];
    const outputDir = path.join(process.cwd(), 'output');
    
    // Cria diretório output se não existir
    try {
      await fs.mkdir(outputDir, { recursive: true });
    } catch (error) {
      this.logger.warn(`Failed to create output directory: ${error}`);
      return savedFiles;
    }
    
    // Coleta e salva artefatos de código
    for (const iter of iterations) {
      if (iter.response.artifacts) {
        for (const art of iter.response.artifacts) {
          if (art.type === 'code' && art.content && art.content.length > 0) {
            const filePath = path.join(outputDir, art.name);
            try {
              await fs.writeFile(filePath, art.content, 'utf-8');
              savedFiles.push(filePath);
              this.logger.info(`Saved code artifact: ${art.name}`);
            } catch (error) {
              this.logger.warn(`Failed to save artifact ${art.name}: ${error}`);
            }
          }
        }
      }
    }
    
    return savedFiles;
  }

  /**
   * Executa uma iteração do loop
   */
  private async executeIteration(): Promise<void> {
    const step = this.stateManager.getCurrentStep() + 1;
    const iterationStartTime = Date.now();
    
    this.logger.info(`Starting iteration ${step}`);

    try {
      // Cria checkpoint se necessário
      if (step > 1 && step % this.config.runner.checkpointInterval === 0) {
        this.createCheckpoint();
      }

      // Cria resumo de memória se necessário
      if (this.memoryManager.shouldCreateSummary(step)) {
        await this.createMemorySummary();
      }

      // Constrói prompt
      const prompt = this.buildPrompt();

      // Chama LLM
      const rawResponse = await this.llmClient.generateResponse(
        prompt.system,
        prompt.user,
        {
          maxTokens: this.config.llm.maxTokens,
          temperature: this.config.llm.temperature
        }
      );

      // Parseia resposta
      const { response, validation: parseValidation } = this.responseParser.parse(rawResponse);

      if (!parseValidation.isValid) {
        this.errors.push(`Parse error at step ${step}: ${parseValidation.errors[0]?.message}`);
      }

      // Valida resposta
      const validation = this.outputValidator.validateResponse(response);
      
      for (const warning of validation.warnings) {
        this.logger.warn(`Validation warning at step ${step}: ${warning.message}`);
      }

      // Registra iteração
      const metadata: IterationMetadata = {
        retryCount: 0,
        processingTimeMs: Date.now() - iterationStartTime
      };

      this.stateManager.addIteration(response, metadata);
      this.memoryManager.addEntry(step, response);

      // Log
      this.logger.logIteration(step, response.action, response.content);

      // Verifica se é solução válida
      if (this.outputValidator.validateSolution(response)) {
        this.logger.info(`Valid solution found at step ${step}`);
        this.stateManager.setFinalOutput(this.extractFinalOutput(response));
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.errors.push(`Error at step ${step}: ${errorMessage}`);
      this.logger.error(`Iteration ${step} failed`, error instanceof Error ? error : undefined);

      // Se for erro crítico, para
      if (error instanceof Error && this.outputValidator.isCriticalError(error)) {
        throw error;
      }
    }
  }

  /**
   * Constrói o prompt para a iteração atual
   */
  private buildPrompt(): { system: string; user: string } {
    const context: PromptContext = {
      problem: this.stateManager.getProblem(),
      currentStep: this.stateManager.getCurrentStep() + 1,
      maxSteps: this.config.runner.maxSteps,
      memoryContext: this.memoryManager.getContext().currentContext,
      previousActions: this.stateManager.getPreviousActions(10),
      lastResponse: this.stateManager.getLastResponse()
    };

    return this.promptBuilder.buildPrompt(context);
  }

  /**
   * Cria um checkpoint
   */
  private createCheckpoint(): void {
    const step = this.stateManager.getCurrentStep();
    const checkpoint = this.checkpointManager.createCheckpoint(
      step,
      this.stateManager.getState(),
      this.memoryManager.getContext()
    );
    
    this.logger.logCheckpoint(step, checkpoint.checkpointId);
  }

  /**
   * Cria resumo de memória
   */
  private async createMemorySummary(): Promise<void> {
    const iterations = this.stateManager.getIterations();
    const recentIterations = iterations.slice(-this.config.runner.memorySummaryInterval);

    const summary = this.memoryManager.createSummary(recentIterations);
    this.logger.logMemorySummary(summary.endStep, summary.summaryId);
  }

  /**
   * Extrai output final da resposta
   */
  private extractFinalOutput(response: LLMResponse): string {
    const parts: string[] = [];

    // Adiciona conteúdo principal
    parts.push(response.content);

    // Adiciona artifacts
    if (response.artifacts && response.artifacts.length > 0) {
      parts.push('\n\n=== Artifacts ===');
      for (const artifact of response.artifacts) {
        parts.push(`\n--- ${artifact.name} (${artifact.type}) ---`);
        parts.push(artifact.content);
      }
    }

    return parts.join('\n');
  }

  /**
   * Trata erro crítico
   */
  private handleCriticalError(error: unknown): void {
    const errorMessage = error instanceof Error ? error.message : String(error);
    this.errors.push(`Critical error: ${errorMessage}`);
    this.logger.error('Critical error occurred', error instanceof Error ? error : undefined);
  }

  /**
   * Prepara o resultado da execução
   */
  private async prepareResult(startTime: number): Promise<RunResult> {
    const duration = Date.now() - startTime;
    const iterations = this.stateManager.getIterations();
    const lastResponse = this.stateManager.getLastResponse();

    // Determina o motivo da parada
    let stopReason: StopReason = 'max_steps_reached';

    if (lastResponse?.done) {
      stopReason = 'done_flag';
    } else if (lastResponse && this.outputValidator.validateSolution(lastResponse)) {
      stopReason = 'valid_solution';
    } else if (this.outputValidator.detectLoop(iterations).isLoop) {
      stopReason = 'loop_detected';
    } else if (this.errors.some(e => e.includes('Critical'))) {
      stopReason = 'critical_error';
    }

    // Coleta todos os artifacts
    const allArtifacts: Artifact[] = [];
    for (const iteration of iterations) {
      if (iteration.response.artifacts) {
        allArtifacts.push(...iteration.response.artifacts);
      }
    }

    // Salva os artefatos de código em arquivos
    let savedFiles: string[] = [];
    try {
      savedFiles = await this.saveCodeArtifacts();
    } catch (error) {
      this.logger.warn(`Failed to save code artifacts: ${error}`);
    }

    // Para a execução
    this.stateManager.stop(stopReason, this.stateManager.getFinalOutput());

    // Cria checkpoint final
    const finalCheckpoint = this.checkpointManager.createCheckpoint(
      this.stateManager.getCurrentStep(),
      this.stateManager.getState(),
      this.memoryManager.getContext()
    );

    this.logger.logStopReason(stopReason, this.stateManager.getCurrentStep());

    return {
      success: stopReason === 'done_flag' || stopReason === 'valid_solution',
      stopReason,
      totalSteps: this.stateManager.getCurrentStep(),
      durationMs: duration,
      finalOutput: this.stateManager.getFinalOutput() || lastResponse?.content,
      artifacts: allArtifacts,
      errors: this.errors,
      checkpointPath: finalCheckpoint.checkpointId,
      savedFiles
    };
  }

  /**
   * Para a execução manualmente
   */
  stop(): void {
    this.isRunning = false;
    this.logger.info('Run stopped by user');
  }

  /**
   * Retorna o estado atual
   */
  getState() {
    return {
      isRunning: this.isRunning,
      currentStep: this.stateManager.getCurrentStep(),
      totalIterations: this.stateManager.getIterations().length,
      errors: [...this.errors]
    };
  }

  /**
   * Recupera de um checkpoint
   */
  async restoreFromCheckpoint(checkpointId?: string): Promise<boolean> {
    const checkpoint = checkpointId 
      ? this.checkpointManager.loadCheckpoint(checkpointId)
      : this.checkpointManager.loadLatestCheckpoint();

    if (!checkpoint) {
      this.logger.warn('No checkpoint found to restore');
      return false;
    }

    this.stateManager.restoreState(checkpoint.state);
    this.memoryManager.restore(checkpoint.memoryContext);
    
    this.logger.info(`Restored from checkpoint ${checkpoint.checkpointId} at step ${checkpoint.step}`);
    
    return true;
  }

  /**
   * Retorna estatísticas da execução
   */
  getStatistics() {
    return {
      ...this.stateManager.getStatistics(),
      memoryStats: this.memoryManager.getStatistics(),
      checkpointStats: this.checkpointManager.getStatistics()
    };
  }
}