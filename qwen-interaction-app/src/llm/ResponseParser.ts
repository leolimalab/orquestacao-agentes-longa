import { z } from 'zod';
import type { LLMResponse, Artifact, SelfCheck, ValidationResult } from '../types';

// Schema Zod para validação da resposta
const ArtifactSchema = z.object({
  type: z.enum(['code', 'text', 'json', 'markdown']),
  name: z.string().min(1),
  content: z.string(),
  language: z.string().optional()
});

const SelfCheckSchema = z.object({
  isValid: z.boolean(),
  issues: z.array(z.string()).optional(),
  confidence: z.number().min(0).max(1)
});

const LLMResponseSchema = z.object({
  action: z.enum(['think', 'code', 'analyze', 'validate', 'refine', 'complete']),
  reason: z.string().min(1),
  content: z.string().min(1),
  done: z.boolean(),
  artifacts: z.array(ArtifactSchema).optional(),
  selfCheck: SelfCheckSchema.optional()
});

export class ResponseParser {
  private maxRetries: number;

  constructor(maxRetries: number = 3) {
    this.maxRetries = maxRetries;
  }

  /**
   * Parseia a resposta do LLM, tentando extrair JSON válido
   */
  parse(rawResponse: string): { response: LLMResponse; validation: ValidationResult } {
    let lastError: string | null = null;

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const jsonString = this.extractJson(rawResponse, attempt);
        const parsed = JSON.parse(jsonString);
        const validated = this.validate(parsed);
        
        return {
          response: validated,
          validation: {
            isValid: true,
            errors: [],
            warnings: []
          }
        };
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        
        // Tenta limpar a resposta para o próximo attempt
        if (attempt === 0) {
          rawResponse = this.cleanResponse(rawResponse);
        } else if (attempt === 1) {
          rawResponse = this.extractJsonWithRegex(rawResponse);
        }
      }
    }

    // Todos os attempts falharam
    return {
      response: this.createFallbackResponse(rawResponse, lastError),
      validation: {
        isValid: false,
        errors: [{
          field: 'parse',
          message: `Failed to parse response after ${this.maxRetries} attempts: ${lastError}`,
          code: 'PARSE_ERROR'
        }],
        warnings: []
      }
    };
  }

  /**
   * Extrai JSON da resposta
   */
  private extractJson(rawResponse: string, attempt: number): string {
    let cleaned = rawResponse.trim();

    // Remove markdown code blocks
    if (cleaned.startsWith('```')) {
      const lines = cleaned.split('\n');
      // Remove primeira linha (```json ou ```)
      if (lines[0].startsWith('```')) {
        lines.shift();
      }
      // Remove última linha se for ```
      if (lines[lines.length - 1].trim() === '```') {
        lines.pop();
      }
      cleaned = lines.join('\n').trim();
    }

    // Se ainda não parece JSON, tenta extrair com regex
    if (!cleaned.startsWith('{')) {
      cleaned = this.extractJsonWithRegex(cleaned);
    }

    return cleaned;
  }

  /**
   * Limpa a resposta removendo texto antes/depois do JSON
   */
  private cleanResponse(rawResponse: string): string {
    let cleaned = rawResponse.trim();

    // Remove explicações antes do JSON
    const jsonStartIndex = cleaned.indexOf('{');
    if (jsonStartIndex > 0) {
      cleaned = cleaned.substring(jsonStartIndex);
    }

    // Remove texto após o JSON
    let braceCount = 0;
    let jsonEndIndex = -1;
    
    for (let i = 0; i < cleaned.length; i++) {
      if (cleaned[i] === '{') braceCount++;
      else if (cleaned[i] === '}') {
        braceCount--;
        if (braceCount === 0) {
          jsonEndIndex = i + 1;
          break;
        }
      }
    }

    if (jsonEndIndex > 0) {
      cleaned = cleaned.substring(0, jsonEndIndex);
    }

    return cleaned;
  }

  /**
   * Extrai JSON usando regex
   */
  private extractJsonWithRegex(rawResponse: string): string {
    // Procura por objeto JSON
    const jsonRegex = /\{[\s\S]*?\}/;
    const match = rawResponse.match(jsonRegex);
    
    if (match) {
      return match[0];
    }

    return rawResponse;
  }

  /**
   * Valida o objeto parseado contra o schema
   */
  private validate(parsed: unknown): LLMResponse {
    const result = LLMResponseSchema.safeParse(parsed);

    if (!result.success) {
      // Tenta criar uma resposta válida a partir do que foi parseado
      return this.createPartialResponse(parsed, result.error);
    }

    return result.data;
  }

  /**
   * Cria uma resposta parcial a partir de dados incompletos
   */
  private createPartialResponse(parsed: unknown, error: z.ZodError): LLMResponse {
    const partial = parsed as Record<string, unknown>;

    return {
      action: this.safeGetString(partial.action, 'think') as LLMResponse['action'],
      reason: this.safeGetString(partial.reason, 'No reason provided'),
      content: this.safeGetString(partial.content, 'No content provided'),
      done: this.safeGetBoolean(partial.done, false),
      artifacts: Array.isArray(partial.artifacts) ? partial.artifacts as Artifact[] : undefined,
      selfCheck: this.safeGetSelfCheck(partial.selfCheck)
    };
  }

  /**
   * Cria uma resposta de fallback quando o parsing falha completamente
   */
  private createFallbackResponse(rawResponse: string, error: string | null): LLMResponse {
    return {
      action: 'think',
      reason: 'Failed to parse structured response',
      content: `Raw response: ${rawResponse.substring(0, 1000)}\n\nParse error: ${error || 'Unknown error'}`,
      done: false,
      selfCheck: {
        isValid: false,
        issues: ['Response parsing failed', error || 'Unknown error'],
        confidence: 0
      }
    };
  }

  /**
   * Helpers para safe get
   */
  private safeGetString(value: unknown, defaultValue: string): string {
    if (typeof value === 'string') return value;
    return defaultValue;
  }

  private safeGetBoolean(value: unknown, defaultValue: boolean): boolean {
    if (typeof value === 'boolean') return value;
    return defaultValue;
  }

  private safeGetSelfCheck(value: unknown): SelfCheck | undefined {
    if (!value || typeof value !== 'object') return undefined;
    
    const check = value as Record<string, unknown>;
    return {
      isValid: this.safeGetBoolean(check.isValid, false),
      issues: Array.isArray(check.issues) ? check.issues as string[] : undefined,
      confidence: typeof check.confidence === 'number' ? check.confidence : 0.5
    };
  }

  /**
   * Valida se a resposta contém código quando a ação é 'code'
   */
  validateCodeResponse(response: LLMResponse): ValidationResult {
    const errors: ValidationResult['errors'] = [];
    const warnings: ValidationResult['warnings'] = [];

    if (response.action === 'code') {
      const hasCodeArtifact = response.artifacts?.some(
        a => a.type === 'code' && a.content.length > 0
      );

      if (!hasCodeArtifact) {
        warnings.push({
          field: 'artifacts',
          message: 'Action is "code" but no code artifact found',
          suggestion: 'Include a code artifact when using the code action'
        });
      }
    }

    if (response.done && !response.selfCheck?.isValid) {
      warnings.push({
        field: 'done',
        message: 'Response marked as done but selfCheck indicates issues',
        suggestion: 'Review selfCheck issues before marking as done'
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Extrai artefatos de código da resposta
   */
  extractCodeArtifacts(response: LLMResponse): Array<{ language: string; content: string; name: string }> {
    if (!response.artifacts) return [];

    return response.artifacts
      .filter(a => a.type === 'code')
      .map(a => ({
        language: a.language || 'text',
        content: a.content,
        name: a.name
      }));
  }

  /**
   * Extrai artefatos de texto da resposta
   */
  extractTextArtifacts(response: LLMResponse): Array<{ content: string; name: string }> {
    if (!response.artifacts) return [];

    return response.artifacts
      .filter(a => a.type === 'text' || a.type === 'markdown')
      .map(a => ({
        content: a.content,
        name: a.name
      }));
  }
}