import type { 
  AppState, 
  IterationState, 
  LLMResponse, 
  IterationMetadata 
} from '../types';

export class StateManager {
  private state: AppState;

  constructor(problem: string, maxSteps: number = 1000) {
    this.state = this.createInitialState(problem, maxSteps);
  }

  /**
   * Cria o estado inicial da aplicação
   */
  private createInitialState(problem: string, maxSteps: number): AppState {
    return {
      sessionId: this.generateSessionId(),
      startTime: Date.now(),
      currentStep: 0,
      maxSteps,
      problem,
      iterations: [],
      isRunning: false
    };
  }

  /**
   * Gera um ID único para a sessão
   */
  private generateSessionId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 8);
    return `${timestamp}-${random}`;
  }

  /**
   * Inicia a execução
   */
  start(): void {
    this.state.isRunning = true;
    this.state.startTime = Date.now();
  }

  /**
   * Para a execução
   */
  stop(stopReason: AppState['stopReason'], finalOutput?: string): void {
    this.state.isRunning = false;
    this.state.stopReason = stopReason;
    
    if (finalOutput !== undefined) {
      this.state.finalOutput = finalOutput;
    }
  }

  /**
   * Adiciona uma nova iteração ao estado
   */
  addIteration(response: LLMResponse, metadata: Partial<IterationMetadata> = {}): IterationState {
    this.state.currentStep++;

    const iteration: IterationState = {
      step: this.state.currentStep,
      timestamp: Date.now(),
      response,
      metadata: {
        retryCount: metadata.retryCount ?? 0,
        processingTimeMs: metadata.processingTimeMs ?? 0,
        tokenCount: metadata.tokenCount,
        errors: metadata.errors ?? []
      }
    };

    this.state.iterations.push(iteration);
    return iteration;
  }

  /**
   * Retorna o estado atual
   */
  getState(): AppState {
    return { ...this.state };
  }

  /**
   * Retorna o passo atual
   */
  getCurrentStep(): number {
    return this.state.currentStep;
  }

  /**
   * Verifica se a execução está rodando
   */
  isRunning(): boolean {
    return this.state.isRunning;
  }

  /**
   * Verifica se atingiu o número máximo de passos
   */
  hasReachedMaxSteps(): boolean {
    return this.state.currentStep >= this.state.maxSteps;
  }

  /**
   * Retorna as iterações
   */
  getIterations(): IterationState[] {
    return [...this.state.iterations];
  }

  /**
   * Retorna a última iteração
   */
  getLastIteration(): IterationState | undefined {
    if (this.state.iterations.length === 0) {
      return undefined;
    }
    return this.state.iterations[this.state.iterations.length - 1];
  }

  /**
   * Retorna a última resposta do LLM
   */
  getLastResponse(): LLMResponse | undefined {
    const lastIteration = this.getLastIteration();
    return lastIteration?.response;
  }

  /**
   * Retorna o problema
   */
  getProblem(): string {
    return this.state.problem;
  }

  /**
   * Retorna o ID da sessão
   */
  getSessionId(): string {
    return this.state.sessionId;
  }

  /**
   * Retorna o tempo de execução em ms
   */
  getElapsedTime(): number {
    return Date.now() - this.state.startTime;
  }

  /**
   * Define o output final
   */
  setFinalOutput(output: string): void {
    this.state.finalOutput = output;
  }

  /**
   * Retorna o output final
   */
  getFinalOutput(): string | undefined {
    return this.state.finalOutput;
  }

  /**
   * Retorna o motivo de parada
   */
  getStopReason(): AppState['stopReason'] {
    return this.state.stopReason;
  }

  /**
   * Restaura o estado a partir de um objeto (usado para recovery)
   */
  restoreState(state: AppState): void {
    this.state = { ...state };
  }

  /**
   * Retorna estatísticas da execução
   */
  getStatistics(): {
    totalSteps: number;
    elapsedTimeMs: number;
    averageStepTimeMs: number;
    actionCounts: Record<string, number>;
    errorCount: number;
  } {
    const elapsedTime = this.getElapsedTime();
    const totalSteps = this.state.iterations.length;
    
    // Conta ações
    const actionCounts: Record<string, number> = {};
    let errorCount = 0;

    for (const iteration of this.state.iterations) {
      const action = iteration.response.action;
      actionCounts[action] = (actionCounts[action] || 0) + 1;
      
      if (iteration.metadata.errors && iteration.metadata.errors.length > 0) {
        errorCount++;
      }
    }

    return {
      totalSteps,
      elapsedTimeMs: elapsedTime,
      averageStepTimeMs: totalSteps > 0 ? elapsedTime / totalSteps : 0,
      actionCounts,
      errorCount
    };
  }

  /**
   * Retorna as ações anteriores (para contexto)
   */
  getPreviousActions(limit: number = 10): string[] {
    return this.state.iterations
      .slice(-limit)
      .map(it => `[${it.response.action}] ${it.response.reason.substring(0, 100)}`);
  }

  /**
   * Serializa o estado para JSON
   */
  serialize(): string {
    return JSON.stringify(this.state, null, 2);
  }

  /**
   * Desserializa o estado de JSON
   */
  static deserialize(json: string): StateManager {
    const state = JSON.parse(json) as AppState;
    const manager = new StateManager(state.problem, state.maxSteps);
    manager.restoreState(state);
    return manager;
  }
}