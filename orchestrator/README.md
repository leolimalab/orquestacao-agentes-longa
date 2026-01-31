# Orchestrator - Sistema de Orquestração de Agentes

Sistema de orquestração de agentes que gerencia tarefas complexas dividindo em subtarefas simples e delegando ao qwen-interaction-app.

## Arquitetura

```
orchestrator/
├── src/
│   ├── Orchestrator.ts       # Classe principal de orquestração
│   ├── TaskAnalyzer.ts       # Análise e divisão de tarefas
│   ├── TaskValidator.ts      # Validação de resultados
│   ├── TodoList.ts           # Gerenciamento do to-do list
│   ├── QwenRunner.ts         # Interface com qwen-interaction-app
│   └── index.ts              # Entry point
├── tasks/                    # Diretório para salvar tarefas
├── output/                   # Output final combinado
├── todo-list.json            # To-do list persistente
└── package.json
```

## Componentes

### 1. TaskAnalyzer
- Recebe uma tarefa complexa (string)
- Usa o LMStudio para analisar e dividir em subtarefas
- Possui fallback para análise baseada em regras
- Retorna array de subtarefas com descrição, ordem e dependências

### 2. TodoList
- Gerencia lista de tarefas (pendente, em_progresso, concluída, falhou)
- Persiste em JSON
- Métodos: add(), markInProgress(), markDone(), markFailed(), getNext()
- Suporta dependências entre tarefas

### 3. QwenRunner
- Executa o qwen-interaction-app via spawn
- Passa a subtarefa como argumento
- Captura output e arquivos gerados
- Gerencia timeout e retries
- Copia arquivos para diretório de output

### 4. TaskValidator
- Verifica se arquivos foram criados
- Valida sintaxe do código (Python/TypeScript/JSON)
- Verifica se há erros óbvios
- Gera relatório de validação

### 5. Orchestrator
- Coordena todo o fluxo
- Loop: analisar → dividir → para cada tarefa: delegar → validar → marcar done
- Ao final: combinar todos os arquivos e validar execução
- Gera relatório final

## Instalação

```bash
cd orchestrator
npm install
npm run build
```

## Uso

### Linha de comando:

```bash
# Desenvolvimento
npm run dev -- "Crie um web scraper para extrair dados de livros"

# Produção
npm run build
npm start -- "Crie um web scraper para extrair dados de livros"
```

### Programaticamente:

```typescript
import { Orchestrator } from './Orchestrator';

const orchestrator = new Orchestrator({
  qwenAppPath: './qwen-interaction-app/dist/index.js',
  lmStudioUrl: 'http://localhost:1234',
  modelName: 'qwen2.5-14b',
  maxRetries: 3,
  timeoutMs: 300000,
  outputDir: './output',
  tasksDir: './tasks'
});

const success = await orchestrator.run("Crie um web scraper completo");
```

## Opções de Configuração

| Opção | Descrição | Padrão |
|-------|-----------|--------|
| `--qwen-path` | Caminho para o qwen-interaction-app | `../../qwen-interaction-app/dist/index.js` |
| `--lmstudio-url` | URL do LMStudio | `http://localhost:1234` |
| `--model` | Nome do modelo | `qwen2.5-14b` |
| `--max-retries` | Máximo de tentativas | `3` |
| `--timeout` | Timeout em ms | `300000` |
| `--output-dir` | Diretório de saída | `./output` |
| `--tasks-dir` | Diretório de tarefas | `./tasks` |

## Fluxo de Execução

1. **Inicialização**: Cria diretórios e inicializa todo-list
2. **Análise**: Divide a tarefa em subtarefas usando LMStudio ou regras
3. **Execução**: Para cada subtarefa:
   - Marca como "em progresso"
   - Executa via qwen-interaction-app
   - Valida resultado
   - Marca como concluída ou falhou
4. **Combinação**: Agrupa todos os outputs
5. **Validação Final**: Valida o output combinado
6. **Relatório**: Gera relatório de execução

## Exemplo de Saída

```
============================================================
ORCHESTRATOR STARTED
============================================================
Main Task: Crie um web scraper para extrair dados de livros

[1/6] Initializing...
  ✓ Directories created
  ✓ Todo list initialized

[2/6] Analyzing and dividing task...
  ✓ Task divided into 6 subtasks
    - 1. Analyze the target website structure
    - 2. Create the base scraper class
    - 3. Implement data extraction logic
    - 4. Add data storage functionality
    - 5. Add error handling
    - 6. Create main entry point

[3/6] Executing subtasks...
  [1] Executing: Analyze the target website structure
    ✓ Completed (2 files)
  ...

[4/6] Combining outputs...
  ✓ Combined outputs to: ./output/combined

[5/6] Final validation...
  Status: ✅ VALID

[6/6] Generating report...
  ✓ Report saved to: ./output/orchestrator-report.md

============================================================
ORCHESTRATOR COMPLETED SUCCESSFULLY
============================================================