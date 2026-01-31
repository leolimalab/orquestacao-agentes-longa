import { promises as fs } from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';
import { ValidationResult, SubTask, OrchestratorConfig } from './types';

const execAsync = promisify(exec);

export class TaskValidator {
  private config: OrchestratorConfig;

  constructor(config: OrchestratorConfig) {
    this.config = config;
  }

  async validate(subTask: SubTask, filesCreated: string[]): Promise<ValidationResult> {
    const result: ValidationResult = {
      valid: true,
      errors: [],
      warnings: [],
      filesChecked: []
    };

    // Check if files were created
    if (!filesCreated || filesCreated.length === 0) {
      result.errors.push('No files were created for this task');
      result.valid = false;
      return result;
    }

    // Validate each file
    for (const file of filesCreated) {
      result.filesChecked.push(file);
      
      try {
        const stats = await fs.stat(file);
        
        if (stats.size === 0) {
          result.warnings.push(`File ${file} is empty`);
        }

        // Syntax validation based on file extension
        if (file.endsWith('.ts') || file.endsWith('.js')) {
          const syntaxResult = await this.validateTypeScript(file);
          result.errors.push(...syntaxResult.errors);
          result.warnings.push(...syntaxResult.warnings);
        } else if (file.endsWith('.py')) {
          const syntaxResult = await this.validatePython(file);
          result.errors.push(...syntaxResult.errors);
          result.warnings.push(...syntaxResult.warnings);
        } else if (file.endsWith('.json')) {
          const syntaxResult = await this.validateJson(file);
          result.errors.push(...syntaxResult.errors);
          result.warnings.push(...syntaxResult.warnings);
        }
      } catch (error) {
        result.errors.push(`File ${file} does not exist or cannot be read`);
        result.valid = false;
      }
    }

    // Check for obvious errors in output
    if (subTask.error) {
      result.errors.push(`Task execution error: ${subTask.error}`);
      result.valid = false;
    }

    // Update valid flag based on errors
    if (result.errors.length > 0) {
      result.valid = false;
    }

    return result;
  }

  private async validateTypeScript(filePath: string): Promise<{ errors: string[]; warnings: string[] }> {
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      // Try to compile the TypeScript file without emitting
      await execAsync(`npx tsc --noEmit --skipLibCheck ${filePath}`, {
        timeout: 30000
      });
    } catch (error: any) {
      // tsc returns non-zero exit code if there are errors
      if (error.stdout) {
        const errorLines = error.stdout.split('\n').filter((line: string) => 
          line.includes('error TS')
        );
        
        if (errorLines.length > 0) {
          errors.push(...errorLines.slice(0, 5)); // Limit to first 5 errors
        }
      }
      
      if (error.stderr) {
        warnings.push(`TypeScript validation warning: ${error.stderr}`);
      }
    }

    return { errors, warnings };
  }

  private async validatePython(filePath: string): Promise<{ errors: string[]; warnings: string[] }> {
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      // Try to compile the Python file
      await execAsync(`python3 -m py_compile ${filePath}`, {
        timeout: 30000
      });
    } catch (error: any) {
      if (error.stderr) {
        errors.push(`Python syntax error: ${error.stderr}`);
      } else if (error.stdout) {
        errors.push(`Python validation error: ${error.stdout}`);
      }
    }

    // Optional: Run pylint for additional checks
    try {
      await execAsync(`python3 -m pylint --errors-only ${filePath}`, {
        timeout: 30000
      });
    } catch (error: any) {
      // pylint returns non-zero exit code if there are errors
      if (error.stdout) {
        const pylintErrors = error.stdout.split('\n').filter((line: string) => 
          line.includes(':') && !line.startsWith('***')
        );
        
        if (pylintErrors.length > 0) {
          warnings.push(...pylintErrors.slice(0, 3));
        }
      }
    }

    return { errors, warnings };
  }

  private async validateJson(filePath: string): Promise<{ errors: string[]; warnings: string[] }> {
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      const content = await fs.readFile(filePath, 'utf-8');
      JSON.parse(content);
    } catch (error: any) {
      errors.push(`JSON parse error in ${filePath}: ${error.message}`);
    }

    return { errors, warnings };
  }

  async validateCombinedOutput(outputDir: string): Promise<ValidationResult> {
    const result: ValidationResult = {
      valid: true,
      errors: [],
      warnings: [],
      filesChecked: []
    };

    try {
      const files = await fs.readdir(outputDir);
      
      if (files.length === 0) {
        result.errors.push('No files found in combined output directory');
        result.valid = false;
        return result;
      }

      // Check for entry point files
      const hasEntryPoint = files.some(f => 
        f === 'index.ts' || f === 'index.js' || f === 'main.py' || f === 'app.py'
      );

      if (!hasEntryPoint) {
        result.warnings.push('No clear entry point file found (index.ts, main.py, etc.)');
      }

      // Check for configuration files
      const hasPackageJson = files.includes('package.json');
      const hasRequirements = files.includes('requirements.txt');

      if (!hasPackageJson && !hasRequirements) {
        result.warnings.push('No dependency configuration found (package.json or requirements.txt)');
      }

      result.filesChecked = files.map(f => `${outputDir}/${f}`);

    } catch (error) {
      result.errors.push(`Failed to read output directory: ${error}`);
      result.valid = false;
    }

    return result;
  }

  generateValidationReport(results: Map<string, ValidationResult>): string {
    let report = '# Task Validation Report\n\n';
    
    let totalValid = 0;
    let totalInvalid = 0;

    for (const [taskId, result] of results) {
      report += `## Task: ${taskId}\n`;
      report += `Status: ${result.valid ? '✅ VALID' : '❌ INVALID'}\n\n`;
      
      if (result.filesChecked.length > 0) {
        report += 'Files Checked:\n';
        for (const file of result.filesChecked) {
          report += `- ${file}\n`;
        }
        report += '\n';
      }

      if (result.errors.length > 0) {
        report += 'Errors:\n';
        for (const error of result.errors) {
          report += `- ${error}\n`;
        }
        report += '\n';
      }

      if (result.warnings.length > 0) {
        report += 'Warnings:\n';
        for (const warning of result.warnings) {
          report += `- ${warning}\n`;
        }
        report += '\n';
      }

      if (result.valid) {
        totalValid++;
      } else {
        totalInvalid++;
      }
    }

    report += '---\n';
    report += `Summary: ${totalValid} valid, ${totalInvalid} invalid\n`;

    return report;
  }
}