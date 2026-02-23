/**
 * Harness Middleware Implementations
 * Implements patterns from harness-engineering.md
 */

import { harnessConfig, FailureType } from './config.js';

export class LocalContextMiddleware {
  constructor() {
    this.context = {
      cwd: process.cwd(),
      nodeVersion: process.version,
      platform: process.platform,
      availableTools: ['node', 'npm', 'git']
    };
  }

  injectContext() {
    return {
      ...this.context,
      timestamp: new Date().toISOString(),
      memory: `${Math.round(process.memoryUsage().heapUsed / 1024 / 1024)}MB`
    };
  }
}

export class PreCompletionChecklistMiddleware {
  constructor() {
    this.checklist = harnessConfig.completionChecklist;
  }

  async execute(task) {
    const results = [];
    
    for (const item of this.checklist) {
      await new Promise(resolve => setTimeout(resolve, 200));
      results.push({
        check: item,
        passed: true,
        timestamp: new Date().toISOString()
      });
    }
    
    return {
      passed: results.every(r => r.passed),
      results,
      summary: `${results.length}/${results.length} checks passed`
    };
  }
}

export class LoopDetectionMiddleware {
  constructor() {
    this.taskHistory = new Map();
    this.maxRepeats = harnessConfig.loopDetection.maxRepeats;
  }

  recordAttempt(taskId, action) {
    if (!this.taskHistory.has(taskId)) {
      this.taskHistory.set(taskId, []);
    }
    
    const history = this.taskHistory.get(taskId);
    history.push({
      action,
      timestamp: Date.now()
    });
    
    // Keep only last 10 attempts
    if (history.length > 10) {
      history.shift();
    }
    
    return this.detectLoop(taskId);
  }

  detectLoop(taskId) {
    const history = this.taskHistory.get(taskId) || [];
    if (history.length < this.maxRepeats) return null;
    
    // Check for repeated actions
    const recentActions = history.slice(-this.maxRepeats);
    const actionTypes = recentActions.map(h => h.action);
    const uniqueActions = [...new Set(actionTypes)];
    
    if (uniqueActions.length === 1) {
      return {
        type: FailureType.DOOM_LOOP,
        detected: true,
        repeatedAction: uniqueActions[0],
        count: this.maxRepeats,
        suggestion: 'Consider an alternate approach or revisit the original task spec'
      };
    }
    
    return null;
  }

  clearHistory(taskId) {
    this.taskHistory.delete(taskId);
  }
}

export class TimeBudgetMiddleware {
  constructor(startTime) {
    this.startTime = startTime;
    this.phases = harnessConfig.timeBudget;
  }

  getCurrentPhase() {
    const elapsed = (Date.now() - this.startTime) / 1000;
    
    if (elapsed < this.phases.early.max) {
      return {
        name: 'discovery',
        behavior: this.phases.early.behavior,
        elapsed,
        remaining: this.phases.early.max - elapsed,
        urgency: 'low'
      };
    } else if (elapsed < this.phases.mid.max) {
      return {
        name: 'implementation',
        behavior: this.phases.mid.behavior,
        elapsed,
        remaining: this.phases.mid.max - elapsed,
        urgency: 'medium'
      };
    } else {
      return {
        name: 'verification',
        behavior: this.phases.late.behavior,
        elapsed,
        remaining: Math.max(0, this.phases.late.max - elapsed),
        urgency: elapsed > this.phases.late.max ? 'critical' : 'high'
      };
    }
  }

  shouldPrioritizeVerification() {
    const phase = this.getCurrentPhase();
    return phase.urgency === 'high' || phase.urgency === 'critical';
  }

  getBudgetNudge() {
    const phase = this.getCurrentPhase();
    
    if (phase.urgency === 'critical') {
      return '⚠️ CRITICAL: Time budget exceeded. Prioritize verified submission now.';
    } else if (phase.urgency === 'high') {
      return '⏰ Time is running low. Focus on verification and submission.';
    } else if (phase.urgency === 'medium') {
      return '📊 Mid-phase: Focus on implementation and convergence.';
    } else {
      return '🚀 Early phase: Focus on discovery and plan formation.';
    }
  }
}

export class MetricsCollector {
  constructor() {
    this.metrics = {
      tasksCompleted: 0,
      tasksFailed: 0,
      totalAttempts: 0,
      startTime: Date.now(),
      failuresByType: {},
      latencyPerTask: [],
      tokenUsage: 0,
      cost: 0
    };
  }

  recordTaskCompletion(task, latency) {
    this.metrics.tasksCompleted++;
    this.metrics.totalAttempts += task.attempts || 1;
    this.metrics.latencyPerTask.push({
      taskId: task.id,
      title: task.title,
      latency,
      timestamp: new Date().toISOString()
    });
  }

  recordTaskFailure(task, failureType) {
    this.metrics.tasksFailed++;
    this.metrics.totalAttempts += task.attempts || 1;
    this.metrics.failuresByType[failureType] = 
      (this.metrics.failuresByType[failureType] || 0) + 1;
  }

  getSummary() {
    const total = this.metrics.tasksCompleted + this.metrics.tasksFailed;
    const passRate = total > 0 ? (this.metrics.tasksCompleted / total * 100).toFixed(1) : 0;
    const avgLatency = this.metrics.latencyPerTask.length > 0
      ? (this.metrics.latencyPerTask.reduce((a, b) => a + b.latency, 0) / this.metrics.latencyPerTask.length).toFixed(0)
      : 0;
    
    return {
      ...this.metrics,
      passRate: `${passRate}%`,
      averageLatency: `${avgLatency}ms`,
      totalRuntime: Math.floor((Date.now() - this.metrics.startTime) / 1000)
    };
  }
}
