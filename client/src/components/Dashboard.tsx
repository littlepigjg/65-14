import { useState, useEffect, useRef, useCallback } from 'react';
import ReactECharts from 'echarts-for-react';
import { syncApi, recordsApi } from '../api';
import {
  SyncStatus,
  SyncRecord,
  SyncStats,
  StatsQuery,
  DailyTrendItem
} from '../types';

interface DashboardProps {
  status: SyncStatus | null;
}

const REFRESH_INTERVAL = 60000;

function formatTime(timestamp: number): string {
  if (!timestamp) return '从未同步';
  const date = new Date(timestamp);
  return date.toLocaleString('zh-CN');
}

function getActionLabel(action: string): string {
  const map: Record<string, string> = {
    copy: '复制',
    delete: '删除',
    update: '更新',
    conflict: '冲突'
  };
  return map[action] || action;
}

function getStatusBadgeClass(status: string): string {
  const map: Record<string, string> = {
    success: 'badge-success',
    failed: 'badge-danger',
    pending: 'badge-warning'
  };
  return map[status] || 'badge-info';
}

function getStatusBadge(status: string): string {
  const map: Record<string, string> = {
    success: '成功',
    failed: '失败',
    pending: '等待中'
  };
  return map[status] || status;
}

function formatDateInput(timestamp: number): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateInput(value: string): number {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export default function Dashboard({ status }: DashboardProps) {
  const [localStatus, setLocalStatus] = useState<SyncStatus | null>(status);
  const [records, setRecords] = useState<SyncRecord[]>([]);
  const [stats, setStats] = useState<SyncStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<number>(Date.now());
  const [selectedDate, setSelectedDate] = useState<DailyTrendItem | null>(null);
  const [drillDownRecords, setDrillDownRecords] = useState<SyncRecord[]>([]);
  const [showDrillDown, setShowDrillDown] = useState(false);
  const [drillDownLoading, setDrillDownLoading] = useState(false);

  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const [filterStartDate, setFilterStartDate] = useState<string>(formatDateInput(sevenDaysAgo));
  const [filterEndDate, setFilterEndDate] = useState<string>(formatDateInput(now));
  const [filterActions, setFilterActions] = useState<string>('all');
  const [filterStatuses, setFilterStatuses] = useState<string>('all');

  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null);

  const buildQuery = useCallback((): StatsQuery => {
    const query: StatsQuery = {};
    if (filterStartDate) query.startDate = parseDateInput(filterStartDate);
    if (filterEndDate) {
      const end = parseDateInput(filterEndDate);
      query.endDate = end + 24 * 60 * 60 * 1000 - 1;
    }
    if (filterActions !== 'all') {
      query.actions = [filterActions] as StatsQuery['actions'];
    }
    if (filterStatuses !== 'all') {
      query.statuses = [filterStatuses] as StatsQuery['statuses'];
    }
    return query;
  }, [filterStartDate, filterEndDate, filterActions, filterStatuses]);

  const loadStats = useCallback(async () => {
    try {
      setStatsLoading(true);
      const query = buildQuery();
      const statsData = await recordsApi.getStats(query);
      setStats(statsData);
      setLastRefresh(Date.now());
    } finally {
      setStatsLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    if (status) {
      setLocalStatus(status);
    }
  }, [status]);

  useEffect(() => {
    loadData();
    loadStats();
  }, []);

  useEffect(() => {
    loadStats();
  }, [filterStartDate, filterEndDate, filterActions, filterStatuses]);

  useEffect(() => {
    refreshTimerRef.current = setInterval(() => {
      loadStats();
      loadData();
    }, REFRESH_INTERVAL);

    return () => {
      if (refreshTimerRef.current) {
        clearInterval(refreshTimerRef.current);
      }
    };
  }, [loadStats]);

  async function loadData() {
    try {
      const [statusData, recordsData] = await Promise.all([
        syncApi.getStatus(),
        recordsApi.getRecent(20)
      ]);
      setLocalStatus(statusData);
      setRecords(recordsData);
    } finally {
      setLoading(false);
    }
  }

  async function handleStart() {
    const newStatus = await syncApi.start();
    setLocalStatus(newStatus);
  }

  async function handleStop() {
    const newStatus = await syncApi.stop();
    setLocalStatus(newStatus);
  }

  async function handleSyncNow() {
    const newStatus = await syncApi.syncNow();
    setLocalStatus(newStatus);
    loadData();
    loadStats();
  }

  async function handleDrillDown(item: DailyTrendItem) {
    setSelectedDate(item);
    setShowDrillDown(true);
    try {
      setDrillDownLoading(true);
      const data = await recordsApi.getByDate(item.timestamp, 100);
      setDrillDownRecords(data);
    } finally {
      setDrillDownLoading(false);
    }
  }

  function handleApplyFilters() {
    loadStats();
  }

  function handleResetFilters() {
    const n = Date.now();
    const s = n - 7 * 24 * 60 * 60 * 1000;
    setFilterStartDate(formatDateInput(s));
    setFilterEndDate(formatDateInput(n));
    setFilterActions('all');
    setFilterStatuses('all');
  }

  const getLineChartOption = () => {
    if (!stats) return {};
    return {
      tooltip: {
        trigger: 'axis',
        formatter: (params: any) => {
          const p = params[0];
          return `${p.axisValue}<br/>同步次数: ${p.value}`;
        }
      },
      grid: { left: 50, right: 20, top: 30, bottom: 40 },
      xAxis: {
        type: 'category',
        data: stats.dailyTrend.map((d) => d.date.slice(5)),
        axisLabel: { color: '#718096', fontSize: 11 }
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: '#718096', fontSize: 11 },
        splitLine: { lineStyle: { color: '#e2e8f0' } }
      },
      series: [
        {
          name: '同步次数',
          type: 'line',
          smooth: true,
          symbol: 'circle',
          symbolSize: 8,
          data: stats.dailyTrend.map((d) => d.count),
          lineStyle: {
            width: 3,
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 1, y2: 0,
              colorStops: [
                { offset: 0, color: '#667eea' },
                { offset: 1, color: '#764ba2' }
              ]
            }
          },
          itemStyle: { color: '#667eea', borderWidth: 2, borderColor: '#fff' },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: 'rgba(102, 126, 234, 0.3)' },
                { offset: 1, color: 'rgba(102, 126, 234, 0.02)' }
              ]
            }
          }
        }
      ]
    };
  };

  const getPieChartOption = () => {
    if (!stats) return {};
    const { copy, delete: del, update, conflict } = stats.actionDistribution;
    const data = [
      { value: copy, name: '复制', itemStyle: { color: '#4299e1' } },
      { value: del, name: '删除', itemStyle: { color: '#f56565' } },
      { value: update, name: '更新', itemStyle: { color: '#48bb78' } },
      { value: conflict, name: '冲突', itemStyle: { color: '#ed8936' } }
    ].filter((d) => d.value > 0);

    return {
      tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
      legend: {
        orient: 'vertical',
        right: 10,
        top: 'center',
        textStyle: { color: '#4a5568', fontSize: 12 }
      },
      series: [
        {
          name: '操作类型',
          type: 'pie',
          radius: ['45%', '70%'],
          center: ['35%', '50%'],
          avoidLabelOverlap: true,
          itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 },
          label: { show: false },
          emphasis: {
            label: { show: true, fontSize: 14, fontWeight: 'bold' },
            itemStyle: { shadowBlur: 10, shadowOffsetX: 0, shadowColor: 'rgba(0, 0, 0, 0.2)' }
          },
          data
        }
      ]
    };
  };

  const getBarChartOption = () => {
    if (!stats) return {};
    const { success, failed, pending } = stats.statusDistribution;
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 50, right: 20, top: 30, bottom: 40 },
      xAxis: {
        type: 'category',
        data: ['成功', '失败', '等待中'],
        axisLabel: { color: '#718096', fontSize: 12 }
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        axisLabel: { color: '#718096', fontSize: 11 },
        splitLine: { lineStyle: { color: '#e2e8f0' } }
      },
      series: [
        {
          name: '数量',
          type: 'bar',
          barWidth: '40%',
          data: [
            { value: success, itemStyle: { color: '#48bb78', borderRadius: [6, 6, 0, 0] } },
            { value: failed, itemStyle: { color: '#f56565', borderRadius: [6, 6, 0, 0] } },
            { value: pending, itemStyle: { color: '#f6ad55', borderRadius: [6, 6, 0, 0] } }
          ],
          label: {
            show: true,
            position: 'top',
            color: '#4a5568',
            fontSize: 12,
            fontWeight: 'bold'
          }
        }
      ]
    };
  };

  const getHeatmapOption = () => {
    if (!stats) return {};
    const hours = Array.from({ length: 24 }, (_, i) => `${i}:00`);
    const days = stats.hourlyHeatmap.map((day) => (day.length > 0 ? day[0].day : ''));

    const data: number[][] = [];
    let maxCount = 0;
    stats.hourlyHeatmap.forEach((dayData, dayIdx) => {
      dayData.forEach((hourData) => {
        data.push([hourData.hour, dayIdx, hourData.count]);
        if (hourData.count > maxCount) maxCount = hourData.count;
      });
    });

    return {
      tooltip: {
        position: 'top',
        formatter: (params: any) => {
          const [hour, dayIdx, count] = params.value;
          return `${days[dayIdx]} ${hours[hour]}<br/>同步次数: ${count}`;
        }
      },
      grid: { left: 60, right: 30, top: 20, bottom: 50 },
      xAxis: {
        type: 'category',
        data: hours,
        splitArea: { show: true },
        axisLabel: { color: '#718096', fontSize: 10, interval: 1 }
      },
      yAxis: {
        type: 'category',
        data: days,
        splitArea: { show: true },
        axisLabel: { color: '#718096', fontSize: 11 }
      },
      visualMap: {
        min: 0,
        max: Math.max(maxCount, 1),
        calculable: true,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        inRange: {
          color: ['#ebf8ff', '#90cdf4', '#4299e1', '#2b6cb0', '#1a365d']
        },
        textStyle: { color: '#718096', fontSize: 10 }
      },
      series: [
        {
          name: '同步次数',
          type: 'heatmap',
          data,
          label: {
            show: maxCount > 0,
            color: '#1a202c',
            fontSize: 10,
            formatter: (params: any) => (params.value[2] > 0 ? params.value[2] : '')
          },
          emphasis: {
            itemStyle: { shadowBlur: 10, shadowColor: 'rgba(0, 0, 0, 0.3)' }
          }
        }
      ]
    };
  };

  const onLineChartEvents = {
    click: (params: any) => {
      if (stats && params.componentType === 'series') {
        const item = stats.dailyTrend.find(
          (d) => d.date.slice(5) === params.name
        );
        if (item) {
          handleDrillDown(item);
        }
      }
    }
  };

  if (loading || !localStatus) {
    return (
      <div className="loading">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <h2>同步状态</h2>
          <div style={{ display: 'flex', gap: '8px' }}>
            {localStatus.isRunning ? (
              <button className="btn btn-danger" onClick={handleStop}>
                ⏹ 停止同步
              </button>
            ) : (
              <button className="btn btn-success" onClick={handleStart}>
                ▶ 开始同步
              </button>
            )}
            <button className="btn btn-primary" onClick={handleSyncNow}>
              🔄 立即同步
            </button>
          </div>
        </div>

        <div className="status-grid">
          <div className={`status-card ${localStatus.isRunning ? 'success' : ''}`}>
            <div className="label">服务状态</div>
            <div className="value">{localStatus.isRunning ? '运行中' : '已停止'}</div>
            <div className="subtext">
              {localStatus.isRunning ? '● 正在监视文件变化' : '○ 同步服务未运行'}
            </div>
          </div>

          <div className="status-card">
            <div className="label">总文件数</div>
            <div className="value">{localStatus.totalFiles}</div>
            <div className="subtext">已跟踪的文件数量</div>
          </div>

          <div className={`status-card ${localStatus.pendingSyncCount > 0 ? 'warning' : ''}`}>
            <div className="label">待同步</div>
            <div className="value">{localStatus.pendingSyncCount}</div>
            <div className="subtext">等待处理的变更数</div>
          </div>

          <div className={`status-card ${localStatus.conflictCount > 0 ? 'danger' : ''}`}>
            <div className="label">冲突文件</div>
            <div className="value">{localStatus.conflictCount}</div>
            <div className="subtext">需要手动解决的冲突</div>
          </div>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label>源目录</label>
            <input type="text" value={localStatus.sourceDir} readOnly />
          </div>
          <div className="form-group">
            <label>目标目录</label>
            <input type="text" value={localStatus.targetDir} readOnly />
          </div>
        </div>

        <div className="form-group">
          <label>上次同步时间</label>
          <input type="text" value={formatTime(localStatus.lastSyncTime)} readOnly />
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2>同步统计分析</h2>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', color: '#718096', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{
                width: '8px', height: '8px', borderRadius: '50%',
                background: '#68d391', animation: 'pulse 2s ease-in-out infinite'
              }}></span>
              每分钟自动刷新 · {new Date(lastRefresh).toLocaleTimeString('zh-CN')}
            </span>
            <button className="btn btn-secondary" onClick={() => { loadStats(); loadData(); }}>
              🔄 刷新
            </button>
          </div>
        </div>

        <div className="filter-bar">
          <label>时间范围:</label>
          <input
            type="date"
            value={filterStartDate}
            onChange={(e) => setFilterStartDate(e.target.value)}
          />
          <span>至</span>
          <input
            type="date"
            value={filterEndDate}
            onChange={(e) => setFilterEndDate(e.target.value)}
          />
          <label>操作类型:</label>
          <select value={filterActions} onChange={(e) => setFilterActions(e.target.value)}>
            <option value="all">全部</option>
            <option value="copy">复制</option>
            <option value="delete">删除</option>
            <option value="update">更新</option>
            <option value="conflict">冲突</option>
          </select>
          <label>状态:</label>
          <select value={filterStatuses} onChange={(e) => setFilterStatuses(e.target.value)}>
            <option value="all">全部</option>
            <option value="success">成功</option>
            <option value="failed">失败</option>
            <option value="pending">等待中</option>
          </select>
          <button onClick={handleApplyFilters}>应用</button>
          <button className="btn btn-secondary" onClick={handleResetFilters}>重置</button>
        </div>

        {statsLoading && !stats ? (
          <div className="loading">
            <div className="spinner"></div>
          </div>
        ) : stats ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '20px' }}>
              <div style={{ padding: '16px', background: '#f7fafc', borderRadius: '8px' }}>
                <div style={{ fontSize: '12px', color: '#718096', marginBottom: '4px' }}>总记录数</div>
                <div style={{ fontSize: '24px', fontWeight: '700', color: '#2d3748' }}>{stats.totalRecords}</div>
              </div>
              <div style={{ padding: '16px', background: '#f0fff4', borderRadius: '8px' }}>
                <div style={{ fontSize: '12px', color: '#276749', marginBottom: '4px' }}>成功</div>
                <div style={{ fontSize: '24px', fontWeight: '700', color: '#38a169' }}>{stats.statusDistribution.success}</div>
              </div>
              <div style={{ padding: '16px', background: '#fff5f5', borderRadius: '8px' }}>
                <div style={{ fontSize: '12px', color: '#742a2a', marginBottom: '4px' }}>失败</div>
                <div style={{ fontSize: '24px', fontWeight: '700', color: '#e53e3e' }}>{stats.statusDistribution.failed}</div>
              </div>
              <div style={{ padding: '16px', background: '#fffaf0', borderRadius: '8px' }}>
                <div style={{ fontSize: '12px', color: '#744210', marginBottom: '4px' }}>冲突</div>
                <div style={{ fontSize: '24px', fontWeight: '700', color: '#dd6b20' }}>{stats.actionDistribution.conflict}</div>
              </div>
            </div>

            <div className="charts-grid">
              <div className="chart-card">
                <div className="chart-header">
                  <h3>📈 同步趋势（点击可下钻查看明细）</h3>
                </div>
                <div className="chart-container">
                  <ReactECharts
                    option={getLineChartOption()}
                    style={{ height: '100%', width: '100%' }}
                    onEvents={onLineChartEvents}
                    opts={{ renderer: 'canvas' }}
                  />
                </div>
              </div>

              <div className="chart-card">
                <div className="chart-header">
                  <h3>🥧 操作类型分布</h3>
                </div>
                <div className="chart-container">
                  <ReactECharts
                    option={getPieChartOption()}
                    style={{ height: '100%', width: '100%' }}
                    opts={{ renderer: 'canvas' }}
                  />
                </div>
              </div>

              <div className="chart-card">
                <div className="chart-header">
                  <h3>📊 同步状态统计</h3>
                </div>
                <div className="chart-container">
                  <ReactECharts
                    option={getBarChartOption()}
                    style={{ height: '100%', width: '100%' }}
                    opts={{ renderer: 'canvas' }}
                  />
                </div>
              </div>

              <div className="chart-card chart-card-full">
                <div className="chart-header">
                  <h3>🔥 同步时段热力图</h3>
                </div>
                <div className="chart-container chart-container-large">
                  <ReactECharts
                    option={getHeatmapOption()}
                    style={{ height: '100%', width: '100%' }}
                    opts={{ renderer: 'canvas' }}
                  />
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>

      <div className="card">
        <div className="card-header">
          <h2>最近同步记录</h2>
          <button className="btn btn-secondary" onClick={loadData}>
            🔄 刷新
          </button>
        </div>

        {records.length === 0 ? (
          <div className="empty-state">
            <div className="icon">📝</div>
            <h3>暂无同步记录</h3>
            <p>开始同步后，这里会显示同步历史</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>时间</th>
                <th>操作</th>
                <th>文件</th>
                <th>来源</th>
                <th>状态</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.id}>
                  <td style={{ fontSize: '12px', color: '#718096' }}>
                    {formatTime(record.timestamp)}
                  </td>
                  <td>
                    <span className={`badge ${record.action === 'conflict' ? 'badge-danger' : 'badge-info'}`}>
                      {getActionLabel(record.action)}
                    </span>
                  </td>
                  <td style={{ fontFamily: 'Consolas, monospace', fontSize: '12px' }}>
                    {record.filePath}
                  </td>
                  <td>
                    <span className="badge badge-info">
                      {record.source === 'source' ? '源目录' : '目标目录'}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${getStatusBadgeClass(record.status)}`}>
                      {getStatusBadge(record.status)}
                    </span>
                  </td>
                  <td style={{ fontSize: '12px', color: '#718096' }}>
                    {record.message || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showDrillDown && selectedDate && (
        <div className="modal-overlay" onClick={() => setShowDrillDown(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>📋 {selectedDate.date} 同步记录明细</h3>
              <button className="modal-close" onClick={() => setShowDrillDown(false)}>✕</button>
            </div>
            <div className="modal-body">
              {drillDownLoading ? (
                <div className="loading">
                  <div className="spinner"></div>
                </div>
              ) : drillDownRecords.length === 0 ? (
                <div className="empty-state">
                  <div className="icon">📝</div>
                  <h3>该日期暂无同步记录</h3>
                </div>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>操作</th>
                      <th>文件</th>
                      <th>来源</th>
                      <th>状态</th>
                      <th>说明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drillDownRecords.map((record) => (
                      <tr key={record.id}>
                        <td style={{ fontSize: '12px', color: '#718096' }}>
                          {formatTime(record.timestamp)}
                        </td>
                        <td>
                          <span className={`badge ${record.action === 'conflict' ? 'badge-danger' : 'badge-info'}`}>
                            {getActionLabel(record.action)}
                          </span>
                        </td>
                        <td style={{ fontFamily: 'Consolas, monospace', fontSize: '12px' }}>
                          {record.filePath}
                        </td>
                        <td>
                          <span className="badge badge-info">
                            {record.source === 'source' ? '源目录' : '目标目录'}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${getStatusBadgeClass(record.status)}`}>
                            {getStatusBadge(record.status)}
                          </span>
                        </td>
                        <td style={{ fontSize: '12px', color: '#718096' }}>
                          {record.message || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
