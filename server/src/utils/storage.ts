import fs from 'fs-extra';
import path from 'path';
import {
  SyncConfig,
  SyncState,
  SyncRecord,
  ConflictFile,
  SyncStats,
  StatsQuery,
  DailyTrendItem,
  ActionDistribution,
  StatusDistribution,
  HourlyHeatmapItem
} from '../types';

const DATA_DIR = path.join(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'sync-config.json');
const STATE_FILE = path.join(DATA_DIR, 'sync-state.json');
const RECORDS_FILE = path.join(DATA_DIR, 'sync-records.json');
const CONFLICTS_FILE = path.join(DATA_DIR, 'conflicts.json');

export async function initStorage(): Promise<void> {
  await fs.ensureDir(DATA_DIR);
  
  if (!await fs.pathExists(CONFIG_FILE)) {
    const defaultConfig: SyncConfig = {
      sourceDir: path.join(process.cwd(), 'sync-source'),
      targetDir: path.join(process.cwd(), 'sync-target'),
      syncInterval: 5000,
      ignoredPatterns: ['node_modules', '.git', '*.tmp', '*.log'],
      autoResolve: false,
      conflictStrategy: 'manual'
    };
    await fs.writeJson(CONFIG_FILE, defaultConfig, { spaces: 2 });
  }

  if (!await fs.pathExists(STATE_FILE)) {
    const defaultState: SyncState = {
      lastSyncTime: 0,
      files: {}
    };
    await fs.writeJson(STATE_FILE, defaultState, { spaces: 2 });
  }

  if (!await fs.pathExists(RECORDS_FILE)) {
    await fs.writeJson(RECORDS_FILE, [], { spaces: 2 });
  }

  if (!await fs.pathExists(CONFLICTS_FILE)) {
    await fs.writeJson(CONFLICTS_FILE, [], { spaces: 2 });
  }

  const config = await getConfig();
  await fs.ensureDir(config.sourceDir);
  await fs.ensureDir(config.targetDir);
}

export async function getConfig(): Promise<SyncConfig> {
  return fs.readJson(CONFIG_FILE);
}

export async function saveConfig(config: SyncConfig): Promise<void> {
  await fs.writeJson(CONFIG_FILE, config, { spaces: 2 });
}

export async function getSyncState(): Promise<SyncState> {
  return fs.readJson(STATE_FILE);
}

export async function saveSyncState(state: SyncState): Promise<void> {
  await fs.writeJson(STATE_FILE, state, { spaces: 2 });
}

export async function getSyncRecords(): Promise<SyncRecord[]> {
  return fs.readJson(RECORDS_FILE);
}

export async function addSyncRecord(record: SyncRecord): Promise<void> {
  const records = await getSyncRecords();
  records.unshift(record);
  const recentRecords = records.slice(0, 100);
  await fs.writeJson(RECORDS_FILE, recentRecords, { spaces: 2 });
}

export async function getConflicts(): Promise<ConflictFile[]> {
  return fs.readJson(CONFLICTS_FILE);
}

export async function saveConflicts(conflicts: ConflictFile[]): Promise<void> {
  await fs.writeJson(CONFLICTS_FILE, conflicts, { spaces: 2 });
}

export async function addConflict(conflict: ConflictFile): Promise<void> {
  const conflicts = await getConflicts();
  const existingIndex = conflicts.findIndex(c => c.filePath === conflict.filePath && !c.resolved);
  if (existingIndex >= 0) {
    conflicts[existingIndex] = conflict;
  } else {
    conflicts.push(conflict);
  }
  await saveConflicts(conflicts);
}

export async function resolveConflict(conflictId: string, resolution: 'source' | 'target' | 'merge', mergedContent?: string): Promise<void> {
  const conflicts = await getConflicts();
  const index = conflicts.findIndex(c => c.id === conflictId);
  if (index >= 0) {
    conflicts[index].resolved = true;
    conflicts[index].resolution = resolution;
    conflicts[index].resolvedAt = Date.now();
    await saveConflicts(conflicts);
  }
}

function getDateKey(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDayLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return days[date.getDay()];
}

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function endOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(23, 59, 59, 999);
  return date.getTime();
}

export async function getSyncStats(query: StatsQuery = {}): Promise<SyncStats> {
  const allRecords = await getSyncRecords();

  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const startDate = query.startDate ?? sevenDaysAgo;
  const endDate = query.endDate ?? now;

  const filteredRecords = allRecords.filter((record) => {
    if (record.timestamp < startDate || record.timestamp > endDate) return false;
    if (query.actions && query.actions.length > 0 && !query.actions.includes(record.action)) return false;
    if (query.statuses && query.statuses.length > 0 && !query.statuses.includes(record.status)) return false;
    return true;
  });

  const dailyMap = new Map<string, { count: number; timestamp: number }>();
  const currentDate = startOfDay(startDate);
  const endDay = startOfDay(endDate);

  for (let d = currentDate; d <= endDay; d += 24 * 60 * 60 * 1000) {
    const key = getDateKey(d);
    dailyMap.set(key, { count: 0, timestamp: d });
  }

  filteredRecords.forEach((record) => {
    const key = getDateKey(record.timestamp);
    const existing = dailyMap.get(key);
    if (existing) {
      existing.count += 1;
    }
  });

  const dailyTrend: DailyTrendItem[] = Array.from(dailyMap.entries())
    .sort((a, b) => a[1].timestamp - b[1].timestamp)
    .map(([date, data]) => ({
      date,
      timestamp: data.timestamp,
      count: data.count
    }));

  const actionDistribution: ActionDistribution = {
    copy: 0,
    delete: 0,
    update: 0,
    conflict: 0
  };

  const statusDistribution: StatusDistribution = {
    success: 0,
    failed: 0,
    pending: 0
  };

  filteredRecords.forEach((record) => {
    if (record.action in actionDistribution) {
      actionDistribution[record.action] += 1;
    }
    if (record.status in statusDistribution) {
      statusDistribution[record.status] += 1;
    }
  });

  const hourlyHeatmap: HourlyHeatmapItem[][] = [];
  const dayOrder = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  for (let d = currentDate; d <= endDay; d += 24 * 60 * 60 * 1000) {
    const dayLabel = getDayLabel(d);
    const dayData: HourlyHeatmapItem[] = [];
    for (let hour = 0; hour < 24; hour++) {
      dayData.push({ day: dayLabel, hour, count: 0 });
    }
    hourlyHeatmap.push(dayData);
  }

  const dayIndexMap = new Map<string, number>();
  hourlyHeatmap.forEach((dayData, idx) => {
    if (dayData.length > 0) {
      dayIndexMap.set(getDateKey(startOfDay(startDate) + idx * 24 * 60 * 60 * 1000), idx);
    }
  });

  filteredRecords.forEach((record) => {
    const dateKey = getDateKey(record.timestamp);
    const dayIdx = dayIndexMap.get(dateKey);
    if (dayIdx !== undefined) {
      const hour = new Date(record.timestamp).getHours();
      if (hourlyHeatmap[dayIdx] && hourlyHeatmap[dayIdx][hour]) {
        hourlyHeatmap[dayIdx][hour].count += 1;
      }
    }
  });

  return {
    totalRecords: filteredRecords.length,
    dailyTrend,
    actionDistribution,
    statusDistribution,
    hourlyHeatmap,
    queryRange: {
      startDate,
      endDate
    }
  };
}
