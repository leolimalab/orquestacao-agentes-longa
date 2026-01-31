import type { 
  LLMResponse, 
  ValidationResult, 
  LoopDetectionResult,
  IterationState 
} from '../types';

export class OutputValidator {
  private loopThreshold: number;
  private recentActions: string[] = [];

  constructor(loopThreshold: number = 15) {
    this.loopThreshold = loopThreshold;
  }

  /**
   * Valida uma resposta completa do LLM
   */
  validateResponse(response: LLMResponse): ValidationResult {
    const errors: ValidationResult['errors'] = [];
    const warnings: ValidationResult['warnings'] = [];

    // Valida campos obrigatórios
    if (!response.action) {
      errors.push({
        field: 'action',
        message: 'Action is required',
        code: 'MISSING_ACTION'
      });
    }

    if (!response.reason || response.reason.trim().length === 0) {
      errors.push({
        field: 'reason',
        message: 'Reason is required',
        code: 'MISSING_REASON'
      });
    }

    if (!response.content || response.content.trim().length === 0) {
      errors.push({
        field: 'content',
        message: 'Content is required',
        code: 'MISSING_CONTENT'
      });
    }

    if (typeof response.done !== 'boolean') {
      errors.push({
        field: 'done',
        message: 'Done flag must be a boolean',
        code: 'INVALID_DONE_TYPE'
      });
    }

    // Validações específicas por ação
    if (response.action === 'complete' && !response.done) {
      warnings.push({
        field: 'action',
        message: 'Action is "complete" but done flag is false',
        suggestion: 'Set done=true when using complete action'
      });
    }

    // Valida artifacts
    if (response.artifacts) {
      this.validateArtifacts(response.artifacts, errors, warnings);
    }

    // Valida selfCheck
    if (response.selfCheck) {
      this.validateSelfCheck(response.selfCheck, errors, warnings);
    } else {
      warnings.push({
        field: 'selfCheck',
        message: 'Self-check is missing',
        suggestion: 'Include self-check to improve reliability'
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Valida artifacts
   */
  private validateArtifacts(
    artifacts: LLMResponse['artifacts'],
    errors: ValidationResult['errors'],
    warnings: ValidationResult['warnings']
  ): void {
    if (!Array.isArray(artifacts)) {
      errors.push({
        field: 'artifacts',
        message: 'Artifacts must be an array',
        code: 'INVALID_ARTIFACTS_TYPE'
      });
      return;
    }

    artifacts.forEach((artifact, index) => {
      if (!artifact.type) {
        errors.push({
          field: `artifacts[${index}].type`,
          message: 'Artifact type is required',
          code: 'MISSING_ARTIFACT_TYPE'
        });
      }

      if (!artifact.name) {
        errors.push({
          field: `artifacts[${index}].name`,
          message: 'Artifact name is required',
          code: 'MISSING_ARTIFACT_NAME'
        });
      }

      if (!artifact.content && artifact.content !== '') {
        errors.push({
          field: `artifacts[${index}].content`,
          message: 'Artifact content is required',
          code: 'MISSING_ARTIFACT_CONTENT'
        });
      }
    });
  }

  /**
   * Valida selfCheck
   */
  private validateSelfCheck(
    selfCheck: LLMResponse['selfCheck'],
    errors: ValidationResult['errors'],
    warnings: ValidationResult['warnings']
  ): void {
    if (!selfCheck) return;

    if (typeof selfCheck.isValid !== 'boolean') {
      errors.push({
        field: 'selfCheck.isValid',
        message: 'selfCheck.isValid must be a boolean',
        code: 'INVALID_SELFCHECK_VALID_TYPE'
      });
    }

    if (typeof selfCheck.confidence !== 'number') {
      errors.push({
        field: 'selfCheck.confidence',
        message: 'selfCheck.confidence must be a number',
        code: 'INVALID_SELFCHECK_CONFIDENCE_TYPE'
      });
    } else if (selfCheck.confidence < 0 || selfCheck.confidence > 1) {
      warnings.push({
        field: 'selfCheck.confidence',
        message: 'Confidence should be between 0 and 1',
        suggestion: 'Normalize confidence to 0-1 range'
      });
    }

    if (selfCheck.issues && !Array.isArray(selfCheck.issues)) {
      errors.push({
        field: 'selfCheck.issues',
        message: 'selfCheck.issues must be an array',
        code: 'INVALID_SELFCHECK_ISSUES_TYPE'
      });
    }
  }

  /**
   * Verifica se a solução é válida (para condição de parada)
   */
  validateSolution(response: LLMResponse): boolean {
    // Deve estar marcado como done
    if (!response.done) {
      return false;
    }

    // Deve ter passado no self-check
    if (response.selfCheck && !response.selfCheck.isValid) {
      return false;
    }

    // Deve ter confiança razoável
    if (response.selfCheck && response.selfCheck.confidence < 0.7) {
      return false;
    }

    // Se a ação é complete, considera válido
    if (response.action === 'complete') {
      return true;
    }

    return false;
  }

  /**
   * Detecta loops baseado em ações repetidas
   */
  detectLoop(iterations: IterationState[]): LoopDetectionResult {
    if (iterations.length < this.loopThreshold) {
      return {
        isLoop: false,
        repeatedAction: '',
        repetitionCount: 0
      };
    }

    // Pega as últimas N ações
    const recentIterations = iterations.slice(-this.loopThreshold);
    const actions = recentIterations.map(it => it.response.action);

    // Verifica se todas são iguais
    const firstAction = actions[0];
    const allSame = actions.every(action => action === firstAction);

    if (allSame) {
      return {
        isLoop: true,
        repeatedAction: firstAction,
        repetitionCount: this.loopThreshold
      };
    }

    // Verifica padrões de repetição mais complexos
    const lastContent = recentIterations.map(it => 
      it.response.content.substring(0, 100)
    );
    
    // Se o conteúdo também é muito similar, pode ser um loop
    const uniqueContents = new Set(lastContent);
    if (uniqueContents.size <= 2) {
      return {
        isLoop: true,
        repeatedAction: `${firstAction} (similar content)`,
        repetitionCount: this.loopThreshold
      };
    }

    return {
      isLoop: false,
      repeatedAction: '',
      repetitionCount: 0
    };
  }

  /**
   * Verifica se há erro crítico que deve parar a execução
   */
  isCriticalError(error: Error): boolean {
    const criticalErrors = [
      'CONNECTION_REFUSED',
      'AUTHENTICATION_ERROR',
      'MAX_RETRIES_EXCEEDED'
    ];

    // Verifica se o erro tem código
    const errorWithCode = error as Error & { code?: string };
    if (errorWithCode.code && criticalErrors.includes(errorWithCode.code)) {
      return true;
    }

    // Verifica mensagens de erro críticas
    const criticalMessages = [
      'ECONNREFUSED',
      'ENOTFOUND',
      'EACCES',
      'EPERM'
    ];

    return criticalMessages.some(msg => error.message.includes(msg));
  }

  /**
   * Valida o resultado final completo
   */
  validateFinalResult(
    iterations: IterationState[],
    finalOutput?: string
  ): ValidationResult {
    const errors: ValidationResult['errors'] = [];
    const warnings: ValidationResult['warnings'] = [];

    if (iterations.length === 0) {
      errors.push({
        field: 'iterations',
        message: 'No iterations were executed',
        code: 'NO_ITERATIONS'
      });
    }

    if (!finalOutput || finalOutput.trim().length === 0) {
      warnings.push({
        field: 'finalOutput',
        message: 'Final output is empty',
        suggestion: 'Review why no output was generated'
      });
    }

    // Verifica se houve muitos erros consecutivos
    const recentErrors = iterations
      .slice(-5)
      .filter(it => it.metadata.errors && it.metadata.errors.length > 0);
    
    if (recentErrors.length >= 3) {
      warnings.push({
        field: 'iterations',
        message: `Multiple recent errors (${recentErrors.length} in last 5 iterations)`,
        suggestion: 'Review error pattern and consider adjusting prompts'
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Atualiza o threshold de detecção de loop
   */
  setLoopThreshold(threshold: number): void {
    this.loopThreshold = threshold;
  }

  /**
   * Retorna o threshold atual
   */
  getLoopThreshold(): number {
    return this.loopThreshold;
  }
}