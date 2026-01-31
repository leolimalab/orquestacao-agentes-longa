import type { 
  MemoryEntry, 
  MemorySummary, 
  MemoryContext, 
  IterationState,
  LLMResponse 
} from '../types';

export class MemoryManager {
  private shortTerm: MemoryEntry[] = [];
  private summaries: MemorySummary[] = [];
  private shortTermCapacity: number;
  private summaryInterval: number;

  constructor(
    shortTermCapacity: number = 20,
    summaryInterval: number = 50
  ) {
    this.shortTermCapacity = shortTermCapacity;
    this.summaryInterval = summaryInterval;
  }

  /**
   * Adiciona uma entrada à memória de curto prazo
   */
  addEntry(step: number, response: LLMResponse): MemoryEntry {
    const entry: MemoryEntry = {
      step,
      timestamp: Date.now(),
      summary: this.createEntrySummary(response),
      keyPoints: this.extractKeyPoints(response),
      importance: this.calculateImportance(response)
    };

    this.shortTerm.push(entry);

    // Mantém apenas as entradas mais recentes
    if (this.shortTerm.length > this.shortTermCapacity) {
      this.shortTerm.shift();
    }

    return entry;
  }

  /**
   * Cria um resumo da resposta
   */
  private createEntrySummary(response: LLMResponse): string {
    const actionLabels: Record<string, string> = {
      think: 'Analyzed',
      code: 'Implemented',
      analyze: 'Reviewed',
      validate: 'Validated',
      refine: 'Refined',
      complete: 'Completed'
    };

    const actionLabel = actionLabels[response.action] || response.action;
    const contentPreview = response.content.substring(0, 150).replace(/\n/g, ' ');
    
    return `${actionLabel}: ${contentPreview}${response.content.length > 150 ? '...' : ''}`;
  }

  /**
   * Extrai pontos chave da resposta
   */
  private extractKeyPoints(response: LLMResponse): string[] {
    const points: string[] = [];

    // Adiciona ação e razão
    points.push(`Action: ${response.action}`);
    points.push(`Reason: ${response.reason.substring(0, 100)}`);

    // Adiciona info sobre artifacts
    if (response.artifacts && response.artifacts.length > 0) {
      const artifactNames = response.artifacts.map(a => a.name).join(', ');
      points.push(`Created: ${artifactNames}`);
    }

    // Adiciona info sobre selfCheck
    if (response.selfCheck) {
      points.push(`Confidence: ${(response.selfCheck.confidence * 100).toFixed(0)}%`);
      if (response.selfCheck.isValid) {
        points.push('Status: Valid');
      } else {
        points.push('Status: Has issues');
      }
    }

    return points;
  }

  /**
   * Calcula a importância da entrada
   */
  private calculateImportance(response: LLMResponse): MemoryEntry['importance'] {
    // Ações de completude são sempre importantes
    if (response.action === 'complete') {
      return 'high';
    }

    // Ações com baixa confiança são importantes
    if (response.selfCheck && response.selfCheck.confidence < 0.5) {
      return 'high';
    }

    // Código é importante
    if (response.action === 'code' && response.artifacts && response.artifacts.length > 0) {
      return 'high';
    }

    // Validação é média-alta
    if (response.action === 'validate') {
      return 'medium';
    }

    // Pensamento é baixo-médio
    return 'low';
  }

  /**
   * Verifica se é hora de criar um resumo
   */
  shouldCreateSummary(currentStep: number): boolean {
    return currentStep > 0 && currentStep % this.summaryInterval === 0;
  }

  /**
   * Cria um resumo de memória
   */
  createSummary(iterations: IterationState[]): MemorySummary {
    const startStep = iterations[0]?.step || 1;
    const endStep = iterations[iterations.length - 1]?.step || startStep;

    // Agrupa por ação
    const actionGroups: Record<string, number> = {};
    const keyDecisions: string[] = [];

    for (const iteration of iterations) {
      const action = iteration.response.action;
      actionGroups[action] = (actionGroups[action] || 0) + 1;

      // Extrai decisões importantes
      if (iteration.response.reason.length > 20) {
        keyDecisions.push(`Step ${iteration.step}: ${iteration.response.reason.substring(0, 100)}`);
      }

      // Adiciona artifacts criados
      if (iteration.response.artifacts) {
        for (const artifact of iteration.response.artifacts) {
          keyDecisions.push(`Created ${artifact.type}: ${artifact.name}`);
        }
      }
    }

    // Cria o conteúdo do resumo
    const actionSummary = Object.entries(actionGroups)
      .map(([action, count]) => `${action}: ${count}`)
      .join(', ');

    const summary: MemorySummary = {
      summaryId: this.generateSummaryId(),
      startStep,
      endStep,
      timestamp: Date.now(),
      content: `Steps ${startStep}-${endStep}: ${actionSummary}. Processed ${iterations.length} iterations.`,
      keyDecisions: keyDecisions.slice(0, 10) // Limita a 10 decisões
    };

    this.summaries.push(summary);

    // Limpa a memória de curto prazo após criar resumo
    this.shortTerm = [];

    return summary;
  }

  /**
   * Gera ID único para o resumo
   */
  private generateSummaryId(): string {
    return `summary-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
  }

  /**
   * Retorna o contexto de memória atual
   */
  getContext(): MemoryContext {
    return {
      shortTerm: [...this.shortTerm],
      summaries: [...this.summaries],
      currentContext: this.buildContextString()
    };
  }

  /**
   * Constrói a string de contexto para o prompt
   */
  private buildContextString(): string {
    const parts: string[] = [];

    // Adiciona resumos anteriores
    if (this.summaries.length > 0) {
      parts.push('=== Previous Progress ===');
      for (const summary of this.summaries.slice(-3)) {
        parts.push(`[Steps ${summary.startStep}-${summary.endStep}] ${summary.content}`);
        if (summary.keyDecisions.length > 0) {
          parts.push('Key decisions:');
          for (const decision of summary.keyDecisions.slice(0, 5)) {
            parts.push(`  - ${decision}`);
          }
        }
      }
    }

    // Adiciona memória de curto prazo
    if (this.shortTerm.length > 0) {
      parts.push('\n=== Recent Activity ===');
      for (const entry of this.shortTerm.slice(-10)) {
        const importanceMarker = entry.importance === 'high' ? '(!)' : 
                                  entry.importance === 'medium' ? '(~)' : '';
        parts.push(`[Step ${entry.step}]${importanceMarker} ${entry.summary}`);
      }
    }

    return parts.join('\n') || 'No previous context.';
  }

  /**
   * Retorna as entradas de curto prazo
   */
  getShortTermMemory(): MemoryEntry[] {
    return [...this.shortTerm];
  }

  /**
   * Retorna os resumos
   */
  getSummaries(): MemorySummary[] {
    return [...this.summaries];
  }

  /**
   * Limpa toda a memória
   */
  clear(): void {
    this.shortTerm = [];
    this.summaries = [];
  }

  /**
   * Restaura o estado da memória
   */
  restore(context: MemoryContext): void {
    this.shortTerm = [...context.shortTerm];
    this.summaries = [...context.summaries];
  }

  /**
   * Serializa o estado da memória
   */
  serialize(): string {
    return JSON.stringify({
      shortTerm: this.shortTerm,
      summaries: this.summaries
    }, null, 2);
  }

  /**
   * Desserializa o estado da memória
   */
  static deserialize(json: string): { shortTerm: MemoryEntry[]; summaries: MemorySummary[] } {
    return JSON.parse(json);
  }

  /**
   * Retorna estatísticas da memória
   */
  getStatistics(): {
    shortTermCount: number;
    summariesCount: number;
    totalEntries: number;
  } {
    return {
      shortTermCount: this.shortTerm.length,
      summariesCount: this.summaries.length,
      totalEntries: this.shortTerm.length + this.summaries.reduce((sum, s) => sum + (s.endStep - s.startStep + 1), 0)
    };
  }
}