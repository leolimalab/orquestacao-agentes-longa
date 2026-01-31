/**
 * Tipos e interfaces para a aplicação de interação com Qwen2.5-14B
 */

// ============================================
// Tipos básicos
// ============================================

export type ActionType = 
  | 'think'
  | 'code'
  | 'analyze'
  | 'validate'
  | 'refine'
  | 'complete';

export type StopReason =
  | 'max_steps_reached'
  | 'done_flag'
  | 'valid_solution'
  | 'loop_detected'
  | 'critical_error'
  | 'user_interrupt';

// ============================================
// Interfaces de resposta do LLM
// ============================================

export interface LLMResponse {
  action: ActionType;
  reason: string;
  content: string;
  done: boolean;
  artifacts?: Artifact[];
  selfCheck?: SelfCheck;
}

export interface Artifact {
  type: 'code' | 'text' | 'json' | 'markdown';
  name: string;
  content: string;
  language?: string;
}

export interface SelfCheck {
  isValid: boolean;
  issues?: string[];
  confidence: number; // 0-1
}

// ============================================
// Interfaces de estado
// ============================================

export interface IterationState {
  step: number;
  timestamp: number;
  response: LLMResponse;
  metadata: IterationMetadata;
}

export interface IterationMetadata {
  retryCount: number;
  processingTimeMs: number;
  tokenCount?: number;
  errors?: string[];
}

export interface AppState {
  sessionId: string;
  startTime: number;
  currentStep: number;
  maxSteps: number;
  problem: string;
  iterations: IterationState[];
  isRunning: boolean;
  stopReason?: StopReason;
  finalOutput?: string;
}

// ============================================
// Interfaces de memória
// ============================================

export interface MemoryEntry {
  step: number;
  timestamp: number;
  summary: string;
  keyPoints: string[];
  importance: 'low' | 'medium' | 'high';
}

export interface MemorySummary {
  summaryId: string;
  startStep: number;
  endStep: number;
  timestamp: number;
  content: string;
  keyDecisions: string[];
}

export interface MemoryContext {
  shortTerm: MemoryEntry[];
  summaries: MemorySummary[];
  currentContext: string;
}

// ============================================
// Interfaces de checkpoint
// ============================================

export interface Checkpoint {
  checkpointId: string;
  step: number;
  timestamp: number;
  state: AppState;
  memoryContext: MemoryContext;
  version: string;
}

export interface CheckpointMetadata {
  checkpoints: CheckpointInfo[];
  lastCheckpointStep: number;
}

export interface CheckpointInfo {
  checkpointId: string;
  step: number;
  timestamp: number;
  filePath: string;
}

// ============================================
// Interfaces de configuração
// ============================================

export interface AppConfig {
  llm: LLMConfig;
  runner: RunnerConfig;
  memory: MemoryConfig;
  checkpoint: CheckpointConfig;
  logging: LoggingConfig;
}

export interface LLMConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  maxRetries: number;
  retryDelayMs: number;
}

export interface RunnerConfig {
  maxSteps: number;
  checkpointInterval: number;
  memorySummaryInterval: number;
  loopDetectionThreshold: number;
}

export interface MemoryConfig {
  shortTermCapacity: number;
  summaryTriggerCount: number;
}

export interface CheckpointConfig {
  enabled: boolean;
  directory: string;
  maxCheckpoints: number;
}

export interface LoggingConfig {
  level: 'debug' | 'info' | 'warn' | 'error';
  directory: string;
  console: boolean;
  file: boolean;
}

// ============================================
// Interfaces de validação
// ============================================

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
}

export interface ValidationWarning {
  field: string;
  message: string;
  suggestion?: string;
}

// ============================================
// Interfaces de prompt
// ============================================

export interface PromptContext {
  problem: string;
  currentStep: number;
  maxSteps: number;
  memoryContext: string;
  previousActions: string[];
  lastResponse?: LLMResponse;
}

export interface BuiltPrompt {
  system: string;
  user: string;
  full: string;
}

// ============================================
// Interfaces de API OpenAI/LMStudio
// ============================================

export interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface OpenAIRequest {
  model: string;
  messages: OpenAIMessage[];
  max_tokens?: number;
  temperature?: number;
  stream?: boolean;
}

export interface OpenAIChoice {
  index: number;
  message: OpenAIMessage;
  finish_reason: string;
}

export interface OpenAIResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: OpenAIChoice[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

// ============================================
// Interfaces de erro
// ============================================

export class AppError extends Error {
  constructor(
    message: string,
    public code: string,
    public cause?: Error
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class LLMError extends AppError {
  constructor(
    message: string,
    code: string,
    public statusCode?: number,
    cause?: Error
  ) {
    super(message, code, cause);
    this.name = 'LLMError';
  }
}

export class ValidationErrorException extends AppError {
  constructor(
    message: string,
    public validationResult: ValidationResult
  ) {
    super(message, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
  }
}

// ============================================
// Interfaces de resultado
// ============================================

export interface RunResult {
  success: boolean;
  stopReason: StopReason;
  totalSteps: number;
  durationMs: number;
  finalOutput?: string;
  artifacts: Artifact[];
  errors: string[];
  checkpointPath?: string;
  savedFiles?: string[]; // Caminhos dos arquivos salvos
}

export interface LoopDetectionResult {
  isLoop: boolean;
  repeatedAction: string;
  repetitionCount: number;
}