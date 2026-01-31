# Plano: Aplicação Qwen2.5-14B com Múltiplas Interações

> **Ambiente**: Linux local com LMStudio, Xeon 2680v4, 16GB RAM, MI50 16GB  
> **Objetivo**: Resolver problemas de lógica / gerar código  
> **Linguagem**: TypeScript/Node.js  
> **Limite**: Até 1000 interações ou condição de parada atingida

---

## 1. Visão Geral da Arquitetura

```mermaid
flowchart TD
    A[Runner/Orchestrator] --> B[State Manager]
    A --> C[Memory Manager]
    A --> D[LLM Client - LMStudio]
    A --> E[Validator]
    A --> F[Checkpoint Manager]
    
    B --> G[Estado da Tarefa]
    C --> H[Memória Curta Prazo]
    C --> I[Resumo Periódico]
    D --> J[Qwen2.5-14B via LMStudio API]
    
    A --> K[Logger]
    K --> L[Arquivos de Log]
    F --> M[Checkpoints JSON]
```

### Componentes Principais

| Componente | Responsabilidade |
|------------|------------------|
| **Runner/Orchestrator** | Controla o loop principal, gerencia fluxo de 1-1000 iterações |
| **State Manager** | Mantém variáveis, progresso, artefatos gerados, contadores |
| **Memory Manager** | Gerencia contexto: últimas N mensagens + resumos periódicos |
| **LLM Client** | Comunicação HTTP com LMStudio, parsing de respostas JSON |
| **Validator** | Validação determinística das saídas do modelo |
| **Checkpoint Manager** | Persiste estado a cada N iterações para recuperação |
| **Logger** | Registra cada iteração (prompt, resposta, tokens, tempo) |

---

## 2. Stack Tecnológica

### Runtime e Linguagem
- **Node.js** 18+ (LTS)
- **TypeScript** 5.x
- **ts-node** para desenvolvimento

### Dependências Principais
```json
{
  "dependencies": {
    "axios": "^1.6.0",
    "zod": "^3.22.0"
  },
  "devDependencies": {
    "@types/node": "^20.0.0",
    "typescript": "^5.3.0",
    "ts-node": "^10.9.0"
  }
}
```

### LMStudio
- Modelo: `qwen2.5-14b` (carregado via interface do LMStudio)
- API: HTTP local (OpenAI-compatible)
- Endpoint padrão: `POST /v1/chat/completions` na porta 1234
- Documentação: API segue especificação OpenAI, facilita integração

---

## 3. Sistema de Orquestração de Agentes

O sistema evoluiu para uma **arquitetura em duas camadas** que permite dividir tarefas complexas em subtarefas simples e executá-las com o Qwen2.5-14B.

### 3.1 Estrutura Completa

```
workspace/
├── qwen-interaction-app/          # Agente executor (loop de interações)
│   ├── src/
│   │   ├── core/
│   │   │   ├── Runner.ts          # Loop principal e orquestração
│   │   │   ├── StateManager.ts    # Gerenciamento de estado
│   │   │   ├── MemoryManager.ts   # Gerenciamento de memória/contexto
│   │   │   └── CheckpointManager.ts # Persistência e recuperação
│   │   ├── llm/
│   │   │   ├── LMStudioClient.ts  # Cliente HTTP para LMStudio
│   │   │   ├── PromptBuilder.ts   # Construtor de prompts
│   │   │   └── ResponseParser.ts  # Parser de respostas JSON
│   │   ├── validation/
│   │   │   └── OutputValidator.ts # Validação de saídas
│   │   ├── types/
│   │   │   └── index.ts           # Interfaces e tipos
│   │   ├── utils/
│   │   │   └── logger.ts          # Utilitário de logging
│   │   └── index.ts               # Entry point
│   ├── checkpoints/               # Checkpoints (gitignored)
│   ├── logs/                      # Logs (gitignored)
│   ├── prompts/                   # Templates de prompts
│   │   ├── system.txt
│   │   └── iteration.txt
│   ├── package.json
│   └── tsconfig.json
│
└── orchestrator/                   # Orquestrador de tarefas
    ├── src/
    │   ├── Orchestrator.ts        # Classe principal de orquestração
    │   ├── TaskAnalyzer.ts        # Análise e divisão de tarefas
    │   ├── TaskValidator.ts       # Validação de resultados
    │   ├── TodoList.ts            # Gerenciamento do to-do list
    │   ├── QwenRunner.ts          # Interface com qwen-interaction-app
    │   ├── types/
    │   │   └── index.ts           # Tipos do orchestrator
    │   └── index.ts               # Entry point
    ├── tasks/                     # Diretório para salvar tarefas
    ├── output/                    # Output final combinado
    └── package.json
```

### 3.2 Componentes do Sistema

#### qwen-interaction-app (Agente Executor)

| Componente | Responsabilidade |
|------------|------------------|
| **Runner** | Loop principal de 1-1000 interações, coordena todos os componentes |
| **StateManager** | Mantém estado da tarefa: variáveis, progresso, artefatos |
| **MemoryManager** | Gerencia contexto com memória curta + resumos periódicos |
| **LMStudioClient** | Cliente HTTP para comunicação com LMStudio (OpenAI-compatible API) |
| **PromptBuilder** | Constrói prompts unindo system + estado + memória |
| **ResponseParser** | Parser de respostas JSON estruturadas |
| **OutputValidator** | Validação determinística das saídas |
| **CheckpointManager** | Persiste estado a cada N iterações |

#### orchestrator (Gerenciador de Tarefas)

| Componente | Responsabilidade |
|------------|------------------|
| **Orchestrator** | Coordena todo o fluxo de execução |
| **TaskAnalyzer** | Analisa tarefas complexas e divide em subtarefas |
| **TodoList** | Gerencia lista de tarefas com dependências |
| **QwenRunner** | Executa qwen-interaction-app via spawn |
| **TaskValidator** | Valida resultados e arquivos gerados |
├── tsconfig.json
└── .gitignore
```

---

## 4. Fluxo do Loop de Interações

```mermaid
sequenceDiagram
    participant R as Runner
    participant S as StateManager
    participant M as MemoryManager
    participant P as PromptBuilder
    participant L as OllamaClient
    participant V as Validator
    participant C as CheckpointManager

    loop 1 to 1000 iterations
        R->>S: getCurrentState()
        R->>M: getContext()
        R->>P: buildPrompt(state, context)
        R->>L: generate(prompt)
        L-->>R: rawResponse
        R->>V: validate(rawResponse)
        alt Válido
            V-->>R: parsedOutput
            R->>S: updateState(parsedOutput)
            R->>M: addToMemory(parsedOutput)
        else Inválido
            R->>M: addErrorToMemory(error)
            R->>R: retry ou skip
        end
        R->>C: saveCheckpoint(step, state)
        R->>R: checkStopCondition()
        alt Stop condition atingida
            R->>R: break loop
        end
        alt step % K == 0
            R->>M: summarizeMemory()
        end
    end
```

### Pseudocódigo do Runner

```typescript
class Runner {
  private maxSteps = 1000;
  private checkpointInterval = 10;
  private summaryInterval = 50;
  
  async run(initialInput: string): Promise<State> {
    const state = this.stateManager.init(initialInput);
    const memory = this.memoryManager.init();
    
    for (let step = 1; step <= this.maxSteps; step++) {
      try {
        // 1. Construir prompt
        const prompt = this.promptBuilder.build(state, memory, step);
        
        // 2. Inferir via LMStudio (OpenAI-compatible API)
        const rawOutput = await this.llmClient.chatCompletion(prompt);
        
        // 3. Parsear e validar
        const parsed = this.parser.parse(rawOutput);
        const validated = this.validator.validate(parsed, state);
        
        // 4. Aplicar efeitos
        this.stateManager.update(state, validated);
        this.memoryManager.add(memory, validated);
        
        // 5. Log e checkpoint
        this.logger.log(step, prompt, rawOutput, state);
        
        if (step % this.checkpointInterval === 0) {
          await this.checkpointManager.save(step, state, memory);
        }
        
        // 6. Verificar stop condition
        if (this.shouldStop(state, validated)) {
          state.terminationReason = 'stop_condition_met';
          break;
        }
        
        // 7. Resumo periódico
        if (step % this.summaryInterval === 0) {
          await this.memoryManager.summarize(memory, state);
        }
        
      } catch (error) {
        this.handleError(step, error, state);
      }
    }
    
    if (!state.terminationReason) {
      state.terminationReason = 'max_steps_reached';
    }
    
    return state;
  }
}
```

---

## 5. Estratégia de Memória

### Memória de Curto Prazo
- Mantém últimas **N=10** interações completas
- Cada interação: `{role: 'user'|'assistant', content: string, timestamp: number}`

### Resumo Periódico
- A cada **K=50** passos, gera resumo via LLM
- Estrutura do resumo:
  ```json
  {
    "summary": "O que foi decidido/feito até agora",
    "pending": "O que ainda precisa ser feito",
    "keyFacts": ["fato importante 1", "fato importante 2"],
    "nextAction": "próxima ação sugerida"
  }
  ```
- Resumos anteriores são mantidos (últimos 3)

### Compressão de Contexto
Quando contexto excede limite de tokens:
1. Remove interações antigas (mantém apenas últimas 3)
2. Mantém apenas últimos 2 resumos
3. Sempre preserva: system prompt + estado atual

---

## 6. Estrutura de Saída do Modelo

O modelo deve retornar JSON estruturado:

```json
{
  "action": "tipo_da_acao",
  "reason": "explicação da decisão",
  "content": "conteúdo gerado",
  "done": false,
  "artifacts": [
    {"type": "code", "name": "arquivo.ts", "content": "..."}
  ],
  "selfCheck": {
    "valid": true,
    "risks": ["possível problema 1"]
  }
}
```

### Campos Obrigatórios
- `action`: tipo da ação (ex: "generate_code", "analyze", "refactor")
- `reason`: justificativa para a ação
- `done`: boolean indicando se a tarefa está completa

### Campos Opcionais
- `content`: texto/código gerado
- `artifacts`: lista de artefatos criados
- `selfCheck`: auto-avaliação da resposta

---

## 7. Condições de Parada

A aplicação para quando **qualquer uma** das condições for atingida:

1. **Limite máximo**: 1000 iterações
2. **Tarefa completa**: `done === true` na resposta do modelo
3. **Solução válida**: validador determina que o resultado atende critérios
4. **Loop detectado**: mesma ação/resposta repetida 5x consecutivas
5. **Erro crítico**: falha persistente após 3 retries

---

## 8. Checkpoint e Recuperação

### Formato do Checkpoint
```json
{
  "timestamp": "2026-01-30T22:00:00Z",
  "step": 150,
  "state": {
    "initialInput": "...",
    "currentOutput": "...",
    "artifacts": [],
    "variables": {}
  },
  "memory": {
    "shortTerm": [],
    "summaries": []
  },
  "stats": {
    "totalTokensIn": 15000,
    "totalTokensOut": 8000,
    "avgLatencyMs": 2500
  }
}
```

### Recuperação
```typescript
async resumeFromCheckpoint(checkpointPath: string): Promise<State> {
  const checkpoint = await this.loadCheckpoint(checkpointPath);
  this.stateManager.restore(checkpoint.state);
  this.memoryManager.restore(checkpoint.memory);
  return this.runFromStep(checkpoint.step + 1);
}
```

---

## 9. Configurações do LMStudio

### Setup Inicial
1. Abrir LMStudio
2. Baixar modelo `qwen2.5-14b` (versão GGUF recomendada: Q4_K_M ou Q5_K_M)
3. Carregar modelo na aba "Chat"
4. Ativar servidor local: Settings → Server → Start Server (porta padrão 1234)

### Parâmetros de Geração (configuráveis via API)
```typescript
const generationConfig = {
  model: 'qwen2.5-14b',           // nome do modelo carregado no LMStudio
  temperature: 0.7,               // balance entre criatividade e consistência
  top_p: 0.9,
  max_tokens: 2048,               // limite por resposta
  frequency_penalty: 0.1,         // evita repetições (OpenAI-compatible)
  presence_penalty: 0.1,
  stop: ['<|endoftext|>']         // tokens de parada
};
```

### Exemplo de Chamada API (OpenAI-compatible)
```typescript
const response = await axios.post('http://localhost:1234/v1/chat/completions', {
  model: 'qwen2.5-14b',
  messages: [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ],
  temperature: 0.7,
  max_tokens: 2048,
  response_format: { type: 'json_object' }  // força saída JSON (se suportado)
});
```

### Considerações de Hardware
- **MI50 16GB**: Excelente para qwen2.5-14b, pode rodar versões Q4_K_M ou Q5_K_M com folga
- **16GB RAM**: Suficiente para contexto moderado + overhead do Node
- **Vantagem MI50**: 16GB VRAM permite contexto maior e/ou modelos maiores no futuro
- **Monitoramento**: Verificar uso de VRAM via interface do LMStudio ou `rocm-smi` (AMD ROCm)

---

## 10. Checklist de Implementação

### Fase 1: Setup
- [ ] Inicializar projeto Node.js com TypeScript
- [ ] Configurar tsconfig.json
- [ ] Instalar dependências (axios, zod, @types/node)
- [ ] Criar estrutura de pastas

### Fase 2: Core
- [ ] Implementar types/interfaces
- [ ] Implementar OllamaClient
- [ ] Implementar StateManager
- [ ] Implementar MemoryManager
- [ ] Implementar CheckpointManager

### Fase 3: Lógica de Negócio
- [ ] Implementar PromptBuilder
- [ ] Implementar ResponseParser
- [ ] Implementar OutputValidator
- [ ] Implementar Runner (loop principal)

### Fase 4: Integração
- [ ] Criar templates de prompts
- [ ] Implementar logger
- [ ] Criar entry point (index.ts)
- [ ] Testar fluxo básico

### Fase 5: Robustez
- [ ] Implementar retry logic
- [ ] Implementar detecção de loop
- [ ] Testar checkpoint/recuperação
- [ ] Adicionar tratamento de erros

---

## 11. Exemplo de Uso

```typescript
import { Runner } from './src/core/Runner';

async function main() {
  const runner = new Runner({
    maxSteps: 1000,
    checkpointInterval: 10,
    baseUrl: 'http://localhost:1234',  // LMStudio server
    model: 'qwen2.5-14b',
    temperature: 0.7
  });
  
  const initialProblem = `
    Crie uma função em TypeScript que implemente 
    o algoritmo de ordenação quicksort com tipagem genérica
  `;
  
  const finalState = await runner.run(initialProblem);
  
  console.log('Resultado:', finalState.currentOutput);
  console.log('Artefatos:', finalState.artifacts);
  console.log('Motivo de término:', finalState.terminationReason);
  console.log('Total de passos:', finalState.stepCount);
}

main().catch(console.error);
```

---

## 12. Métricas e Observabilidade

### Métricas por Iteração
- Latência (tempo de resposta LMStudio)
- Tokens de entrada/saída
- Taxa de erro de parsing
- Taxa de falha de validação

### Métricas Finais
- Total de iterações
- Tempo total de execução
- Tokens totais consumidos
- Motivo de término
- Artefatos gerados

### Logs
Cada iteração gera entrada de log com:
- Timestamp
- Número do passo
- Prompt enviado (truncado se muito grande)
- Resposta bruta
- Resposta parseada
- Estado atual
- Erros (se houver)

---

## Próximos Passos

1. **Revisar** este planejamento
2. **Aprovar** arquitetura e escopo
3. **Implementar** seguindo as fases do checklist
4. **Testar** com casos de uso reais

---

**Nota sobre Hardware**: O planejamento considera as vantagens do MI50 16GB que permite rodar o modelo com maior folga de VRAM, possibilitando contextos maiores e/ou modelos maiores no futuro.
