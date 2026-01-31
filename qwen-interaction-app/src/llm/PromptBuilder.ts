import * as fs from 'fs';
import * as path from 'path';
import type { PromptContext, BuiltPrompt, LLMResponse } from '../types';

export class PromptBuilder {
  private systemPromptTemplate: string;
  private iterationPromptTemplate: string;

  constructor(
    systemPromptPath: string = './prompts/system.txt',
    iterationPromptPath: string = './prompts/iteration.txt'
  ) {
    this.systemPromptTemplate = this.loadPromptTemplate(systemPromptPath);
    this.iterationPromptTemplate = this.loadPromptTemplate(iterationPromptPath);
  }

  /**
   * Carrega um template de prompt de arquivo
   */
  private loadPromptTemplate(filePath: string): string {
    try {
      const fullPath = path.resolve(filePath);
      if (fs.existsSync(fullPath)) {
        return fs.readFileSync(fullPath, 'utf-8');
      }
    } catch {
      // Arquivo não existe, usa default
    }
    return this.getDefaultTemplate(filePath);
  }

  /**
   * Retorna templates padrão caso os arquivos não existam
   */
  private getDefaultTemplate(filePath: string): string {
    if (filePath.includes('system')) {
      return this.getDefaultSystemPrompt();
    }
    return this.getDefaultIterationPrompt();
  }

  /**
   * Template padrão do system prompt
   */
  private getDefaultSystemPrompt(): string {
    return `You are an AI assistant specialized in problem-solving and code generation.
Your task is to work through problems step by step, thinking carefully before acting.

You must respond in JSON format with the following structure:
{
  "action": "think|code|analyze|validate|refine|complete",
  "reason": "Explanation of why you're taking this action",
  "content": "Your detailed response or code",
  "done": false,
  "artifacts": [
    {
      "type": "code|text|json|markdown",
      "name": "filename.ext",
      "content": "artifact content",
      "language": "typescript" // optional, for code artifacts
    }
  ],
  "selfCheck": {
    "isValid": true,
    "issues": [],
    "confidence": 0.95
  }
}

Actions:
- think: Analyze the problem and plan your approach
- code: Write code to solve the problem
- analyze: Review and analyze existing code or solutions
- validate: Check if the solution is correct
- refine: Improve or fix existing code
- complete: Signal that the task is finished

Guidelines:
1. Always provide clear reasoning for your actions
2. Include code artifacts when writing code
3. Use selfCheck to evaluate your own work
4. Set done=true only when the task is truly complete
5. Be thorough but concise in your responses`;
  }

  /**
   * Template padrão do iteration prompt
   */
  private getDefaultIterationPrompt(): string {
    return `Problem to solve:
{{problem}}

Current step: {{currentStep}} of {{maxSteps}}

Memory context:
{{memoryContext}}

Previous actions:
{{previousActions}}

{{#if lastResponse}}
Your last response:
Action: {{lastAction}}
Content: {{lastContent}}
{{/if}}

What is your next action? Respond with valid JSON.`;
  }

  /**
   * Constrói o prompt completo para uma iteração
   */
  buildPrompt(context: PromptContext): BuiltPrompt {
    const system = this.buildSystemPrompt();
    const user = this.buildIterationPrompt(context);

    return {
      system,
      user,
      full: `${system}\n\n${user}`
    };
  }

  /**
   * Constrói o system prompt
   */
  private buildSystemPrompt(): string {
    return this.systemPromptTemplate;
  }

  /**
   * Constrói o prompt de iteração com contexto
   */
  private buildIterationPrompt(context: PromptContext): string {
    let prompt = this.iterationPromptTemplate;

    // Substituições básicas
    prompt = prompt.replace(/\{\{problem\}\}/g, context.problem);
    prompt = prompt.replace(/\{\{currentStep\}\}/g, context.currentStep.toString());
    prompt = prompt.replace(/\{\{maxSteps\}\}/g, context.maxSteps.toString());
    prompt = prompt.replace(/\{\{memoryContext\}\}/g, context.memoryContext || 'No previous context.');

    // Previous actions
    const previousActionsText = context.previousActions.length > 0
      ? context.previousActions.map((action, idx) => `${idx + 1}. ${action}`).join('\n')
      : 'No previous actions.';
    prompt = prompt.replace(/\{\{previousActions\}\}/g, previousActionsText);

    // Last response (seção condicional simplificada)
    if (context.lastResponse) {
      prompt = prompt.replace(/\{\{lastAction\}\}/g, context.lastResponse.action);
      prompt = prompt.replace(/\{\{lastContent\}\}/g, 
        context.lastResponse.content.substring(0, 500) + 
        (context.lastResponse.content.length > 500 ? '...' : '')
      );
    } else {
      // Remove a seção do último response se não existir
      prompt = prompt.replace(/\{\{#if lastResponse\}\}[\s\S]*?\{\{\/if\}\}/g, '');
    }

    // Limpa placeholders restantes
    prompt = prompt.replace(/\{\{[#/]?\w+\}\}/g, '');

    return prompt;
  }

  /**
   * Constrói prompt para resumo de memória
   */
  buildMemorySummaryPrompt(
    problem: string,
    iterations: Array<{ step: number; action: string; content: string }>
  ): string {
    const iterationsText = iterations
      .map(it => `Step ${it.step} [${it.action}]: ${it.content.substring(0, 300)}`)
      .join('\n\n');

    return `Please summarize the following progress on this problem:

Problem: ${problem}

Progress so far:
${iterationsText}

Provide a concise summary that captures:
1. Key decisions made
2. Current state of the solution
3. What remains to be done
4. Any important insights or findings

Respond in JSON format:
{
  "summary": "Brief overall summary",
  "keyDecisions": ["decision 1", "decision 2"],
  "currentState": "Description of current progress",
  "remainingTasks": ["task 1", "task 2"]
}`;
  }

  /**
   * Constrói prompt para validação de solução
   */
  buildValidationPrompt(problem: string, solution: string): string {
    return `Please validate the following solution to this problem:

Problem:
${problem}

Proposed Solution:
${solution}

Evaluate:
1. Does it solve the problem correctly?
2. Is the code/logic sound?
3. Are there any edge cases not handled?
4. Can it be improved?

Respond in JSON format:
{
  "isValid": true/false,
  "score": 0-100,
  "issues": ["issue 1", "issue 2"],
  "suggestions": ["suggestion 1", "suggestion 2"]
}`;
  }

  /**
   * Atualiza os templates de prompt
   */
  updateTemplates(
    systemPrompt?: string,
    iterationPrompt?: string
  ): void {
    if (systemPrompt !== undefined) {
      this.systemPromptTemplate = systemPrompt;
    }
    if (iterationPrompt !== undefined) {
      this.iterationPromptTemplate = iterationPrompt;
    }
  }

  /**
   * Recarrega templates de arquivos
   */
  reloadTemplates(
    systemPromptPath?: string,
    iterationPromptPath?: string
  ): void {
    if (systemPromptPath) {
      this.systemPromptTemplate = this.loadPromptTemplate(systemPromptPath);
    }
    if (iterationPromptPath) {
      this.iterationPromptTemplate = this.loadPromptTemplate(iterationPromptPath);
    }
  }
}