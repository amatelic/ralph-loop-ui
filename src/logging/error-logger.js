/**
 * Error History Logger
 * Tracks all validation errors across attempts for debugging and pattern analysis
 */

import { writeFile, readFile, mkdir } from 'fs/promises';
import { join } from 'path';
import { existsSync } from 'fs';

export class ErrorHistoryLogger {
  constructor(metricsDir) {
    this.metricsDir = metricsDir;
    this.historyPath = join(metricsDir, 'error-history.json');
    this.errors = [];
    this.sessionStart = new Date().toISOString();
  }

  /**
   * Load existing error history
   */
  async load() {
    try {
      if (existsSync(this.historyPath)) {
        const data = await readFile(this.historyPath, 'utf8');
        const parsed = JSON.parse(data);
        this.errors = parsed.errors || [];
      }
    } catch (error) {
      console.error('[ERROR LOGGER] Failed to load history:', error.message);
      this.errors = [];
    }
  }

  /**
   * Log a validation error
   */
  async logError(error, context = {}) {
    const entry = {
      timestamp: new Date().toISOString(),
      session: this.sessionStart,
      error: {
        file: error.file || 'unknown',
        line: error.line || 0,
        column: error.column || 0,
        message: error.message || 'No message',
        type: error.type || 'unknown',
        stack: error.stack || null
      },
      context: {
        attempt: context.attempt || 0,
        phase: context.phase || 'unknown',
        strategy: context.strategy || null,
        task: context.task || null
      }
    };

    this.errors.push(entry);
    
    // Save immediately for persistence
    await this.save();
    
    return entry;
  }

  /**
   * Log multiple validation errors
   */
  async logErrors(errors, context = {}) {
    for (const error of errors) {
      await this.logError(error, context);
    }
  }

  /**
   * Save error history to disk
   */
  async save() {
    try {
      await mkdir(this.metricsDir, { recursive: true });
      
      const data = {
        metadata: {
          sessionStart: this.sessionStart,
          lastUpdate: new Date().toISOString(),
          totalErrors: this.errors.length
        },
        errors: this.errors,
        patterns: this.analyzePatterns()
      };
      
      await writeFile(this.historyPath, JSON.stringify(data, null, 2), 'utf8');
    } catch (error) {
      console.error('[ERROR LOGGER] Failed to save history:', error.message);
    }
  }

  /**
   * Analyze error patterns
   */
  analyzePatterns() {
    const patterns = {
      byFile: {},
      byType: {},
      byStrategy: {},
      recurringErrors: [],
      topErrors: []
    };

    // Group by file
    for (const entry of this.errors) {
      const { file, type } = entry.error;
      const strategy = entry.context.strategy || 'unknown';
      
      // By file
      if (!patterns.byFile[file]) {
        patterns.byFile[file] = 0;
      }
      patterns.byFile[file]++;
      
      // By type
      if (!patterns.byType[type]) {
        patterns.byType[type] = 0;
      }
      patterns.byType[type]++;
      
      // By strategy
      if (!patterns.byStrategy[strategy]) {
        patterns.byStrategy[strategy] = 0;
      }
      patterns.byStrategy[strategy]++;
    }

    // Find recurring errors (same file + message)
    const errorMap = new Map();
    for (const entry of this.errors) {
      const key = `${entry.error.file}:${entry.error.message}`;
      if (!errorMap.has(key)) {
        errorMap.set(key, { count: 0, error: entry.error });
      }
      errorMap.get(key).count++;
    }

    patterns.recurringErrors = Array.from(errorMap.entries())
      .filter(([_, data]) => data.count > 1)
      .map(([key, data]) => ({
        key,
        count: data.count,
        error: data.error
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Top errors by frequency
    patterns.topErrors = Array.from(errorMap.entries())
      .map(([key, data]) => ({
        key,
        count: data.count,
        error: data.error
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return patterns;
  }

  /**
   * Get errors for a specific file
   */
  getErrorsByFile(file) {
    return this.errors.filter(e => e.error.file === file);
  }

  /**
   * Get errors for a specific attempt
   */
  getErrorsByAttempt(attempt) {
    return this.errors.filter(e => e.context.attempt === attempt);
  }

  /**
   * Get recent errors
   */
  getRecentErrors(count = 10) {
    return this.errors.slice(-count);
  }

  /**
   * Check if an error is recurring
   */
  isRecurringError(error) {
    const key = `${error.file}:${error.message}`;
    return this.errors.some(e => 
      `${e.error.file}:${e.error.message}` === key
    );
  }

  /**
   * Get error statistics
   */
  getStats() {
    return {
      total: this.errors.length,
      byType: this.analyzePatterns().byType,
      byFile: this.analyzePatterns().byFile
    };
  }

  /**
   * Clear history
   */
  async clear() {
    this.errors = [];
    await this.save();
  }
}

export default ErrorHistoryLogger;