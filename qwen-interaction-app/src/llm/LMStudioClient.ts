import axios, { AxiosInstance, AxiosError } from 'axios';
import type { 
  LLMConfig, 
  OpenAIRequest, 
  OpenAIResponse, 
  OpenAIMessage,
  LLMError 
} from '../types';

export class LMStudioClient {
  private client: AxiosInstance;
  private config: LLMConfig;

  constructor(config: LLMConfig) {
    this.config = config;
    this.client = axios.create({
      baseURL: config.baseUrl,
      timeout: config.timeoutMs,
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey && { 'Authorization': `Bearer ${config.apiKey}` })
      }
    });
  }

  /**
   * Envia uma requisição para a API do LMStudio com retry e backoff
   */
  async chatCompletion(
    messages: OpenAIMessage[],
    options?: {
      maxTokens?: number;
      temperature?: number;
    }
  ): Promise<OpenAIResponse> {
    const requestBody: OpenAIRequest = {
      model: this.config.model,
      messages,
      max_tokens: options?.maxTokens ?? this.config.maxTokens,
      temperature: options?.temperature ?? this.config.temperature,
      stream: false
    };

    let lastError: Error | null = null;

    for (let attempt = 0; attempt < this.config.maxRetries; attempt++) {
      try {
        const response = await this.client.post<OpenAIResponse>(
          '/v1/chat/completions',
          requestBody
        );

        return response.data;
      } catch (error) {
        lastError = this.handleError(error, attempt);
        
        // Se não for o último retry, espera antes de tentar novamente
        if (attempt < this.config.maxRetries - 1) {
          const delay = this.calculateBackoff(attempt);
          await this.sleep(delay);
        }
      }
    }

    // Se chegou aqui, todos os retries falharam
    throw this.createLLMError(
      `Failed after ${this.config.maxRetries} attempts: ${lastError?.message}`,
      'MAX_RETRIES_EXCEEDED',
      lastError || undefined
    );
  }

  /**
   * Gera uma resposta simples a partir de um prompt
   */
  async generateResponse(
    systemPrompt: string,
    userPrompt: string,
    options?: {
      maxTokens?: number;
      temperature?: number;
    }
  ): Promise<string> {
    const messages: OpenAIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    const response = await this.chatCompletion(messages, options);
    
    if (!response.choices || response.choices.length === 0) {
      throw this.createLLMError(
        'No choices returned from LLM',
        'EMPTY_RESPONSE'
      );
    }

    const content = response.choices[0].message.content;
    
    if (!content || content.trim().length === 0) {
      throw this.createLLMError(
        'Empty content in LLM response',
        'EMPTY_CONTENT'
      );
    }

    return content;
  }

  /**
   * Verifica se o servidor LMStudio está disponível
   */
  async healthCheck(): Promise<boolean> {
    try {
      const response = await this.client.get('/v1/models', {
        timeout: 5000
      });
      return response.status === 200;
    } catch {
      return false;
    }
  }

  /**
   * Lista modelos disponíveis no LMStudio
   */
  async listModels(): Promise<string[]> {
    try {
      const response = await this.client.get('/v1/models');
      
      if (response.data && Array.isArray(response.data.data)) {
        return response.data.data.map((model: { id: string }) => model.id);
      }
      
      return [];
    } catch (error) {
      throw this.handleError(error, 0);
    }
  }

  /**
   * Calcula o delay para backoff exponencial
   */
  private calculateBackoff(attempt: number): number {
    const baseDelay = this.config.retryDelayMs;
    const maxDelay = 30000; // 30 segundos máximo
    const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
    // Adiciona jitter para evitar thundering herd
    return delay + Math.random() * 1000;
  }

  /**
   * Sleep helper
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Trata erros do axios e converte para LLMError
   */
  private handleError(error: unknown, attempt: number): LLMError {
    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError;
      const statusCode = axiosError.response?.status;
      
      let errorCode = 'UNKNOWN_ERROR';
      let message = axiosError.message;

      if (statusCode) {
        switch (statusCode) {
          case 401:
            errorCode = 'AUTHENTICATION_ERROR';
            message = 'Authentication failed. Check your API key.';
            break;
          case 429:
            errorCode = 'RATE_LIMIT_ERROR';
            message = 'Rate limit exceeded. Retrying...';
            break;
          case 500:
          case 502:
          case 503:
          case 504:
            errorCode = 'SERVER_ERROR';
            message = `Server error (${statusCode}). Retrying...`;
            break;
          default:
            errorCode = `HTTP_ERROR_${statusCode}`;
            message = `HTTP error ${statusCode}: ${axiosError.message}`;
        }
      } else if (axiosError.code === 'ECONNREFUSED') {
        errorCode = 'CONNECTION_REFUSED';
        message = 'Could not connect to LMStudio. Is it running?';
      } else if (axiosError.code === 'ETIMEDOUT' || axiosError.code === 'ECONNABORTED') {
        errorCode = 'TIMEOUT_ERROR';
        message = 'Request timed out. The model may be overloaded.';
      }

      return this.createLLMError(
        `[Attempt ${attempt + 1}] ${message}`,
        errorCode,
        axiosError,
        statusCode
      );
    }

    if (error instanceof Error) {
      return this.createLLMError(
        `[Attempt ${attempt + 1}] ${error.message}`,
        'UNKNOWN_ERROR',
        error
      );
    }

    return this.createLLMError(
      `[Attempt ${attempt + 1}] Unknown error occurred`,
      'UNKNOWN_ERROR'
    );
  }

  /**
   * Cria um erro do tipo LLMError
   */
  private createLLMError(
    message: string,
    code: string,
    cause?: Error,
    statusCode?: number
  ): LLMError {
    const error = new Error(message) as LLMError;
    error.name = 'LLMError';
    error.code = code;
    error.cause = cause;
    error.statusCode = statusCode;
    return error;
  }

  /**
   * Retorna a configuração atual
   */
  getConfig(): LLMConfig {
    return { ...this.config };
  }

  /**
   * Atualiza a configuração
   */
  updateConfig(updates: Partial<LLMConfig>): void {
    this.config = { ...this.config, ...updates };
    
    // Atualiza headers se apiKey mudou
    if (updates.apiKey !== undefined) {
      this.client.defaults.headers.common['Authorization'] = 
        updates.apiKey ? `Bearer ${updates.apiKey}` : undefined;
    }
    
    // Atualiza timeout se mudou
    if (updates.timeoutMs !== undefined) {
      this.client.defaults.timeout = updates.timeoutMs;
    }
  }
}