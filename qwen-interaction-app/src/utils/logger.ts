import * as fs from 'fs';
import * as path from 'path';
import type { LoggingConfig } from '../types';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  metadata?: Record<string, unknown>;
}

export class Logger {
  private config: LoggingConfig;
  private logFilePath: string;
  private logStream: fs.WriteStream | null = null;
  private logLevelPriority: Record<LogLevel, number> = {
    debug: 0,
    info: 1,
    warn: 2,
    error: 3
  };

  constructor(config: LoggingConfig) {
    this.config = config;
    this.logFilePath = path.join(config.directory, `app-${this.getTimestamp()}.log`);
    
    if (config.file) {
      this.ensureDirectoryExists();
      this.initializeLogStream();
    }
  }

  private getTimestamp(): string {
    const now = new Date();
    return now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  }

  private getCurrentTimestamp(): string {
    return new Date().toISOString();
  }

  private ensureDirectoryExists(): void {
    if (!fs.existsSync(this.config.directory)) {
      fs.mkdirSync(this.config.directory, { recursive: true });
    }
  }

  private initializeLogStream(): void {
    this.logStream = fs.createWriteStream(this.logFilePath, { flags: 'a' });
    
    this.logStream.on('error', (err) => {
      console.error('Logger stream error:', err);
    });
  }

  private shouldLog(level: LogLevel): boolean {
    return this.logLevelPriority[level] >= this.logLevelPriority[this.config.level];
  }

  private formatLogEntry(entry: LogEntry): string {
    let logLine = `[${entry.timestamp}] [${entry.level.toUpperCase()}] ${entry.message}`;
    
    if (entry.metadata && Object.keys(entry.metadata).length > 0) {
      logLine += ` | ${JSON.stringify(entry.metadata)}`;
    }
    
    return logLine;
  }

  private writeLog(entry: LogEntry): void {
    const formattedLog = this.formatLogEntry(entry);

    // Console output
    if (this.config.console) {
      const consoleMethod = this.getConsoleMethod(entry.level);
      consoleMethod(formattedLog);
    }

    // File output
    if (this.config.file && this.logStream) {
      this.logStream.write(formattedLog + '\n');
    }
  }

  private getConsoleMethod(level: LogLevel): (message: string) => void {
    switch (level) {
      case 'debug':
        return console.debug;
      case 'info':
        return console.info;
      case 'warn':
        return console.warn;
      case 'error':
        return console.error;
      default:
        return console.log;
    }
  }

  private createLogEntry(level: LogLevel, message: string, metadata?: Record<string, unknown>): LogEntry {
    return {
      timestamp: this.getCurrentTimestamp(),
      level,
      message,
      metadata
    };
  }

  debug(message: string, metadata?: Record<string, unknown>): void {
    if (this.shouldLog('debug')) {
      this.writeLog(this.createLogEntry('debug', message, metadata));
    }
  }

  info(message: string, metadata?: Record<string, unknown>): void {
    if (this.shouldLog('info')) {
      this.writeLog(this.createLogEntry('info', message, metadata));
    }
  }

  warn(message: string, metadata?: Record<string, unknown>): void {
    if (this.shouldLog('warn')) {
      this.writeLog(this.createLogEntry('warn', message, metadata));
    }
  }

  error(message: string, error?: Error, metadata?: Record<string, unknown>): void {
    if (this.shouldLog('error')) {
      const errorMetadata: Record<string, unknown> = {
        ...metadata
      };

      if (error) {
        errorMetadata.errorName = error.name;
        errorMetadata.errorMessage = error.message;
        errorMetadata.stack = error.stack;
      }

      this.writeLog(this.createLogEntry('error', message, errorMetadata));
    }
  }

  logIteration(step: number, action: string, content: string): void {
    this.info(`Iteration ${step}: ${action}`, {
      step,
      action,
      contentPreview: content.substring(0, 200)
    });
  }

  logCheckpoint(step: number, checkpointId: string): void {
    this.info(`Checkpoint created at step ${step}`, {
      step,
      checkpointId
    });
  }

  logMemorySummary(step: number, summaryId: string): void {
    this.info(`Memory summary created at step ${step}`, {
      step,
      summaryId
    });
  }

  logLoopDetection(action: string, count: number): void {
    this.warn(`Loop detected: action "${action}" repeated ${count} times`, {
      action,
      repetitionCount: count
    });
  }

  logStopReason(reason: string, step: number): void {
    this.info(`Run stopped: ${reason}`, {
      stopReason: reason,
      step
    });
  }

  close(): void {
    if (this.logStream) {
      this.logStream.end();
    }
  }
}

// Factory function para criar logger com configuração padrão
export function createDefaultLogger(directory: string = './logs'): Logger {
  return new Logger({
    level: 'info',
    directory,
    console: true,
    file: true
  });
}