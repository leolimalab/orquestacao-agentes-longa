import { spawn, exec } from 'child_process';
import { promises as fs } from 'fs';
import { join, resolve } from 'path';
import { QwenRunnerResult, OrchestratorConfig, SubTask } from './types';

export class QwenRunner {
  private config: OrchestratorConfig;

  constructor(config: OrchestratorConfig) {
    this.config = config;
  }

  async run(subTask: SubTask, contextFiles: string[] = []): Promise<QwenRunnerResult> {
    const taskDir = join(this.config.tasksDir, subTask.id);
    await fs.mkdir(taskDir, { recursive: true });

    // Prepare the task prompt
    const taskPrompt = this.buildTaskPrompt(subTask, contextFiles);
    const promptFile = join(taskDir, 'prompt.txt');
    await fs.writeFile(promptFile, taskPrompt, 'utf-8');

    // Run qwen-interaction-app
    return new Promise((resolve, reject) => {
      const args = [
        subTask.description
      ];

      console.log(`[QwenRunner] Executing: ${this.config.qwenAppPath} ${args.join(' ')}`);

      const child = spawn('node', [this.config.qwenAppPath, ...args], {
        cwd: process.cwd(),
        env: { ...process.env, NODE_ENV: 'production' }
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (data) => {
        const chunk = data.toString();
        stdout += chunk;
        console.log(`[QwenRunner] stdout: ${chunk}`);
      });

      child.stderr.on('data', (data) => {
        const chunk = data.toString();
        stderr += chunk;
        console.error(`[QwenRunner] stderr: ${chunk}`);
      });

      child.on('close', async (code) => {
        console.log(`[QwenRunner] Process exited with code ${code}`);
        
        // Discover files created in the task directory
        const filesCreated = await this.discoverFiles(taskDir);
        
        resolve({
          success: code === 0,
          output: stdout,
          error: stderr || undefined,
          filesCreated,
          exitCode: code || 0
        });
      });

      child.on('error', (error) => {
        console.error(`[QwenRunner] Failed to start process:`, error);
        resolve({
          success: false,
          output: stdout,
          error: error.message,
          filesCreated: [],
          exitCode: -1
        });
      });

      // Timeout handling
      setTimeout(() => {
        console.error(`[QwenRunner] Timeout after ${this.config.timeoutMs}ms`);
        child.kill('SIGTERM');
        resolve({
          success: false,
          output: stdout,
          error: `Timeout after ${this.config.timeoutMs}ms`,
          filesCreated: [],
          exitCode: -1
        });
      }, this.config.timeoutMs);
    });
  }

  private buildTaskPrompt(subTask: SubTask, contextFiles: string[]): string {
    let prompt = `${subTask.description}\n\n`;
    
    if (contextFiles.length > 0) {
      prompt += `Context Files:\n`;
      for (const file of contextFiles) {
        prompt += `- ${file}\n`;
      }
      prompt += `\n`;
    }

    prompt += `IMPORTANT INSTRUCTIONS:\n`;
    prompt += `- Write code in Python (default language)\n`;
    prompt += `- Create complete, working, and syntactically correct code\n`;
    prompt += `- Save all output files to the current directory\n`;
    prompt += `- Include proper error handling\n`;
    prompt += `- Add comments explaining the code\n`;
    prompt += `- DO NOT ask for clarification, just implement the solution\n`;
    prompt += `- Start coding immediately, avoid excessive analysis\n`;
    
    return prompt;
  }

  private async discoverFiles(dir: string): Promise<string[]> {
    const files: string[] = [];
    
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        
        if (entry.isDirectory()) {
          const subFiles = await this.discoverFiles(fullPath);
          files.push(...subFiles);
        } else if (entry.isFile() && !entry.name.endsWith('.txt')) {
          files.push(fullPath);
        }
      }
    } catch (error) {
      // Directory might not exist
    }
    
    return files;
  }

  async copyFilesToOutput(files: string[], taskId: string): Promise<string[]> {
    const copiedFiles: string[] = [];
    const taskOutputDir = join(this.config.outputDir, taskId);
    await fs.mkdir(taskOutputDir, { recursive: true });

    for (const file of files) {
      try {
        const fileName = file.split('/').pop() || file;
        const destPath = join(taskOutputDir, fileName);
        await fs.copyFile(file, destPath);
        copiedFiles.push(destPath);
      } catch (error) {
        console.error(`[QwenRunner] Failed to copy file ${file}:`, error);
      }
    }

    return copiedFiles;
  }

  async combineAllOutputs(taskIds: string[]): Promise<string> {
    const combinedDir = join(this.config.outputDir, 'combined');
    await fs.mkdir(combinedDir, { recursive: true });

    const combinedFiles: string[] = [];

    for (const taskId of taskIds) {
      const taskDir = join(this.config.outputDir, taskId);
      
      try {
        const files = await this.discoverFiles(taskDir);
        
        for (const file of files) {
          const fileName = file.split('/').pop() || file;
          const destPath = join(combinedDir, `${taskId}_${fileName}`);
          await fs.copyFile(file, destPath);
          combinedFiles.push(destPath);
        }
      } catch (error) {
        console.error(`[QwenRunner] Failed to combine outputs for ${taskId}:`, error);
      }
    }

    return combinedDir;
  }
}