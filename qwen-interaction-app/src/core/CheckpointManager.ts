import * as fs from 'fs';
import * as path from 'path';
import type { 
  Checkpoint, 
  CheckpointMetadata, 
  AppState, 
  MemoryContext 
} from '../types';

export class CheckpointManager {
  private directory: string;
  private maxCheckpoints: number;
  private metadata: CheckpointMetadata;

  constructor(
    directory: string = './checkpoints',
    maxCheckpoints: number = 10
  ) {
    this.directory = directory;
    this.maxCheckpoints = maxCheckpoints;
    this.metadata = {
      checkpoints: [],
      lastCheckpointStep: 0
    };

    this.ensureDirectoryExists();
    this.loadMetadata();
  }

  /**
   * Garante que o diretório de checkpoints existe
   */
  private ensureDirectoryExists(): void {
    if (!fs.existsSync(this.directory)) {
      fs.mkdirSync(this.directory, { recursive: true });
    }
  }

  /**
   * Carrega metadados dos checkpoints
   */
  private loadMetadata(): void {
    const metadataPath = path.join(this.directory, 'metadata.json');
    
    if (fs.existsSync(metadataPath)) {
      try {
        const data = fs.readFileSync(metadataPath, 'utf-8');
        this.metadata = JSON.parse(data);
      } catch {
        // Se falhar, usa metadados vazios
        this.metadata = { checkpoints: [], lastCheckpointStep: 0 };
      }
    }
  }

  /**
   * Salva metadados dos checkpoints
   */
  private saveMetadata(): void {
    const metadataPath = path.join(this.directory, 'metadata.json');
    fs.writeFileSync(metadataPath, JSON.stringify(this.metadata, null, 2));
  }

  /**
   * Cria um novo checkpoint
   */
  createCheckpoint(
    step: number,
    state: AppState,
    memoryContext: MemoryContext
  ): Checkpoint {
    const checkpointId = this.generateCheckpointId();
    const timestamp = Date.now();

    const checkpoint: Checkpoint = {
      checkpointId,
      step,
      timestamp,
      state: { ...state },
      memoryContext: { ...memoryContext },
      version: '1.0.0'
    };

    const filePath = this.getCheckpointPath(checkpointId);

    // Salva o checkpoint
    fs.writeFileSync(filePath, JSON.stringify(checkpoint, null, 2));

    // Atualiza metadados
    this.metadata.checkpoints.push({
      checkpointId,
      step,
      timestamp,
      filePath
    });

    this.metadata.lastCheckpointStep = step;

    // Mantém apenas os checkpoints mais recentes
    this.cleanupOldCheckpoints();

    // Salva metadados
    this.saveMetadata();

    return checkpoint;
  }

  /**
   * Gera ID único para o checkpoint
   */
  private generateCheckpointId(): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substring(2, 6);
    return `chk-${timestamp}-${random}`;
  }

  /**
   * Retorna o caminho do arquivo de checkpoint
   */
  private getCheckpointPath(checkpointId: string): string {
    return path.join(this.directory, `${checkpointId}.json`);
  }

  /**
   * Remove checkpoints antigos
   */
  private cleanupOldCheckpoints(): void {
    if (this.metadata.checkpoints.length <= this.maxCheckpoints) {
      return;
    }

    // Ordena por timestamp (mais antigos primeiro)
    const sorted = [...this.metadata.checkpoints].sort(
      (a, b) => a.timestamp - b.timestamp
    );

    // Remove os mais antigos
    const toRemove = sorted.slice(0, sorted.length - this.maxCheckpoints);

    for (const info of toRemove) {
      try {
        fs.unlinkSync(info.filePath);
      } catch {
        // Ignora erros ao deletar
      }
    }

    // Atualiza metadados
    this.metadata.checkpoints = sorted.slice(-this.maxCheckpoints);
  }

  /**
   * Carrega um checkpoint pelo ID
   */
  loadCheckpoint(checkpointId: string): Checkpoint | null {
    const filePath = this.getCheckpointPath(checkpointId);

    if (!fs.existsSync(filePath)) {
      return null;
    }

    try {
      const data = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(data) as Checkpoint;
    } catch {
      return null;
    }
  }

  /**
   * Carrega o checkpoint mais recente
   */
  loadLatestCheckpoint(): Checkpoint | null {
    if (this.metadata.checkpoints.length === 0) {
      return null;
    }

    // Ordena por timestamp (mais recentes primeiro)
    const sorted = [...this.metadata.checkpoints].sort(
      (a, b) => b.timestamp - a.timestamp
    );

    return this.loadCheckpoint(sorted[0].checkpointId);
  }

  /**
   * Carrega o checkpoint de um passo específico
   */
  loadCheckpointAtStep(step: number): Checkpoint | null {
    const checkpoint = this.metadata.checkpoints.find(c => c.step === step);
    
    if (!checkpoint) {
      return null;
    }

    return this.loadCheckpoint(checkpoint.checkpointId);
  }

  /**
   * Lista todos os checkpoints disponíveis
   */
  listCheckpoints(): CheckpointMetadata['checkpoints'] {
    return [...this.metadata.checkpoints].sort(
      (a, b) => a.step - b.step
    );
  }

  /**
   * Deleta um checkpoint
   */
  deleteCheckpoint(checkpointId: string): boolean {
    const filePath = this.getCheckpointPath(checkpointId);

    if (!fs.existsSync(filePath)) {
      return false;
    }

    try {
      fs.unlinkSync(filePath);
      
      // Remove dos metadados
      this.metadata.checkpoints = this.metadata.checkpoints.filter(
        c => c.checkpointId !== checkpointId
      );
      
      this.saveMetadata();
      
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Limpa todos os checkpoints
   */
  clearAllCheckpoints(): void {
    for (const info of this.metadata.checkpoints) {
      try {
        fs.unlinkSync(info.filePath);
      } catch {
        // Ignora erros
      }
    }

    this.metadata.checkpoints = [];
    this.metadata.lastCheckpointStep = 0;
    this.saveMetadata();
  }

  /**
   * Retorna o último passo com checkpoint
   */
  getLastCheckpointStep(): number {
    return this.metadata.lastCheckpointStep;
  }

  /**
   * Verifica se existe checkpoint para um passo
   */
  hasCheckpointAtStep(step: number): boolean {
    return this.metadata.checkpoints.some(c => c.step === step);
  }

  /**
   * Retorna o número total de checkpoints
   */
  getCheckpointCount(): number {
    return this.metadata.checkpoints.length;
  }

  /**
   * Retorna estatísticas dos checkpoints
   */
  getStatistics(): {
    totalCheckpoints: number;
    lastCheckpointStep: number;
    oldestCheckpoint: number;
    newestCheckpoint: number;
  } {
    const steps = this.metadata.checkpoints.map(c => c.step);
    
    return {
      totalCheckpoints: this.metadata.checkpoints.length,
      lastCheckpointStep: this.metadata.lastCheckpointStep,
      oldestCheckpoint: steps.length > 0 ? Math.min(...steps) : 0,
      newestCheckpoint: steps.length > 0 ? Math.max(...steps) : 0
    };
  }

  /**
   * Atualiza a configuração
   */
  updateConfig(config: { directory?: string; maxCheckpoints?: number }): void {
    if (config.directory && config.directory !== this.directory) {
      this.directory = config.directory;
      this.ensureDirectoryExists();
    }
    
    if (config.maxCheckpoints !== undefined) {
      this.maxCheckpoints = config.maxCheckpoints;
      this.cleanupOldCheckpoints();
      this.saveMetadata();
    }
  }
}