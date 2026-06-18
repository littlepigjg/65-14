export interface SyncConfig {
  sourceDir: string;
  targetDir: string;
  syncInterval: number;
  ignoredPatterns: string[];
  autoResolve: boolean;
  conflictStrategy: 'latest' | 'source' | 'target' | 'manual';
}

export interface FileState {
  path: string;
  hash: string;
  size: number;
  mtime: number;
  source: 'source' | 'target';
}

export interface SyncRecord {
  id: string;
  timestamp: number;
  action: 'copy' | 'delete' | 'update' | 'conflict';
  filePath: string;
  source: 'source' | 'target';
  status: 'success' | 'failed' | 'pending';
  message?: string;
}

export interface ConflictFile {
  id: string;
  filePath: string;
  sourceVersion: FileState;
  targetVersion: FileState;
  detectedAt: number;
  resolved: boolean;
  resolution?: 'source' | 'target' | 'merge';
  resolvedAt?: number;
}

export interface DiffLine {
  type: 'added' | 'removed' | 'unchanged';
  content: string;
  lineNumber: number;
}

export interface DiffResult {
  additions: number;
  removals: number;
  lines: DiffLine[];
}

export interface SideBySideLine {
  content: string;
  type: string;
  lineNumber: number;
}

export interface ConflictDiff {
  conflict: ConflictFile;
  sourceContent: string;
  targetContent: string;
  diff: DiffResult;
  sideBySide: {
    left: SideBySideLine[];
    right: SideBySideLine[];
  };
}

export interface SyncStatus {
  isRunning: boolean;
  sourceDir: string;
  targetDir: string;
  lastSyncTime: number;
  pendingSyncCount: number;
  conflictCount: number;
  totalFiles: number;
  recentRecords: SyncRecord[];
}

export interface StatsQuery {
  startDate?: number;
  endDate?: number;
  actions?: Array<'copy' | 'delete' | 'update' | 'conflict'>;
  statuses?: Array<'success' | 'failed' | 'pending'>;
}

export interface DailyTrendItem {
  date: string;
  timestamp: number;
  count: number;
}

export interface ActionDistribution {
  copy: number;
  delete: number;
  update: number;
  conflict: number;
}

export interface StatusDistribution {
  success: number;
  failed: number;
  pending: number;
}

export interface HourlyHeatmapItem {
  day: string;
  hour: number;
  count: number;
}

export interface SyncStats {
  totalRecords: number;
  dailyTrend: DailyTrendItem[];
  actionDistribution: ActionDistribution;
  statusDistribution: StatusDistribution;
  hourlyHeatmap: HourlyHeatmapItem[][];
  queryRange: {
    startDate: number;
    endDate: number;
  };
}
