"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TaskAnalyzer = void 0;
const axios_1 = __importDefault(require("axios"));
class TaskAnalyzer {
    config;
    constructor(config) {
        this.config = config;
    }
    async analyze(taskDescription) {
        const prompt = this.buildAnalysisPrompt(taskDescription);
        try {
            const response = await axios_1.default.post(`${this.config.lmStudioUrl}/v1/chat/completions`, {
                model: this.config.modelName,
                messages: [
                    {
                        role: 'system',
                        content: 'You are a task analysis expert. Your job is to break down complex tasks into simple, sequential subtasks. Always respond with valid JSON only.'
                    },
                    {
                        role: 'user',
                        content: prompt
                    }
                ],
                temperature: 0.3,
                max_tokens: 2000
            }, {
                headers: {
                    'Content-Type': 'application/json'
                },
                timeout: this.config.timeoutMs
            });
            const content = response.data.choices[0]?.message?.content || '';
            return this.parseAnalysis(content, taskDescription);
        }
        catch (error) {
            console.error('Error analyzing task with LMStudio:', error);
            // Fallback: create a simple single-task analysis
            return this.createFallbackAnalysis(taskDescription);
        }
    }
    buildAnalysisPrompt(taskDescription) {
        return `Analyze the following complex task and break it down into simple, sequential subtasks.

Task: "${taskDescription}"

Requirements:
1. Divide the task into 3-10 manageable subtasks
2. Each subtask should be simple enough to be completed independently
3. Specify dependencies (which subtasks must be completed before this one)
4. Order the subtasks logically

Respond ONLY with a JSON object in this exact format:
{
  "subTasks": [
    {
      "order": 1,
      "description": "Detailed description of the subtask",
      "dependencies": []
    },
    {
      "order": 2,
      "description": "Detailed description of the subtask",
      "dependencies": [1]
    }
  ]
}

Note: dependencies should reference the "order" numbers of prerequisite tasks.`;
    }
    parseAnalysis(content, mainTask) {
        try {
            // Try to extract JSON from the response
            const jsonMatch = content.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                throw new Error('No JSON found in response');
            }
            const parsed = JSON.parse(jsonMatch[0]);
            if (!parsed.subTasks || !Array.isArray(parsed.subTasks)) {
                throw new Error('Invalid response format: subTasks array not found');
            }
            // Validate and normalize subtasks
            const subTasks = parsed.subTasks.map((st, index) => ({
                order: st.order || index + 1,
                description: st.description || `Subtask ${index + 1}`,
                dependencies: Array.isArray(st.dependencies) ? st.dependencies : []
            }));
            return {
                mainTask,
                subTasks
            };
        }
        catch (error) {
            console.error('Error parsing analysis:', error);
            return this.createFallbackAnalysis(mainTask);
        }
    }
    createFallbackAnalysis(taskDescription) {
        // Create a simple fallback analysis with the task as a single subtask
        return {
            mainTask: taskDescription,
            subTasks: [
                {
                    order: 1,
                    description: taskDescription,
                    dependencies: []
                }
            ]
        };
    }
    // Alternative: Rule-based analysis without LLM
    async analyzeRuleBased(taskDescription) {
        const lowerTask = taskDescription.toLowerCase();
        const subTasks = [];
        let order = 1;
        // Common patterns for code generation tasks
        if (lowerTask.includes('scraper') || lowerTask.includes('crawler')) {
            subTasks.push({ order: order++, description: 'Analyze the target website structure and identify data fields to extract', dependencies: [] }, { order: order++, description: 'Create the base scraper class with HTTP client configuration', dependencies: [1] }, { order: order++, description: 'Implement data extraction logic for the identified fields', dependencies: [2] }, { order: order++, description: 'Add data storage/export functionality (CSV/JSON)', dependencies: [3] }, { order: order++, description: 'Add error handling and retry mechanisms', dependencies: [2, 3] }, { order: order++, description: 'Create main entry point and configuration', dependencies: [4, 5] });
        }
        else if (lowerTask.includes('api') || lowerTask.includes('server')) {
            subTasks.push({ order: order++, description: 'Design API endpoints and data models', dependencies: [] }, { order: order++, description: 'Set up project structure and dependencies', dependencies: [1] }, { order: order++, description: 'Implement data models and validation', dependencies: [2] }, { order: order++, description: 'Create API route handlers', dependencies: [3] }, { order: order++, description: 'Add authentication/authorization if needed', dependencies: [4] }, { order: order++, description: 'Create main server entry point', dependencies: [4, 5] });
        }
        else if (lowerTask.includes('cli') || lowerTask.includes('command')) {
            subTasks.push({ order: order++, description: 'Design CLI interface and commands', dependencies: [] }, { order: order++, description: 'Set up project structure and argument parsing', dependencies: [1] }, { order: order++, description: 'Implement core functionality modules', dependencies: [2] }, { order: order++, description: 'Create CLI command handlers', dependencies: [3] }, { order: order++, description: 'Add error handling and user feedback', dependencies: [4] }, { order: order++, description: 'Create main entry point', dependencies: [5] });
        }
        else {
            // Generic breakdown
            subTasks.push({ order: order++, description: `Analyze requirements for: ${taskDescription}`, dependencies: [] }, { order: order++, description: 'Design the solution architecture', dependencies: [1] }, { order: order++, description: 'Implement core functionality', dependencies: [2] }, { order: order++, description: 'Add supporting modules and utilities', dependencies: [3] }, { order: order++, description: 'Create main entry point and configuration', dependencies: [4] });
        }
        return {
            mainTask: taskDescription,
            subTasks
        };
    }
}
exports.TaskAnalyzer = TaskAnalyzer;
//# sourceMappingURL=TaskAnalyzer.js.map