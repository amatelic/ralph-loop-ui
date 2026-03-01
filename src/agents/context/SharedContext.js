/**
 * Shared Context
 * Central knowledge base shared by all agents
 */

export class SharedContext {
  constructor(options = {}) {
    this.options = options;
    
    // Task Information
    this.task = {
      description: null,
      originalPrompt: null,
      createdAt: new Date().toISOString(),
      status: 'pending' // pending, planning, coding, validating, executing, completed, error
    };

    // Project State
    this.project = {
      type: null, // 'react', 'vue', 'vanilla', etc.
      language: null, // 'typescript', 'javascript'
      framework: null,
      libraries: [],
      files: new Map(), // filepath -> { content, hash, modified }
      deletedFiles: [],
      manifest: null
    };

    // Execution State
    this.execution = {
      currentAttempt: 0,
      currentSubtask: 0,
      currentPhase: 'idle', // idle, planning, coding, validating, executing
      status: 'pending',
      progress: 0,
      errors: [],
      warnings: [],
      logs: []
    };

    // Agent Communications
    this.messages = [];

    // Validation Results
    this.validation = {
      lastResult: null,
      history: [],
      patterns: {}
    };

    // User Preferences
    this.user = {
      autoFix: true,
      maxAttempts: 5,
      maxTokens: 20000,
      verbose: false,
      autonomous: false,
      interactive: true
    };

    // Performance Metrics
    this.metrics = {
      tokenUsage: 0,
      startTime: Date.now(),
      phaseTimings: {},
      agentTimings: {}
    };
  }

  /**
   * Initialize context with task description
   */
  initializeTask(description, options = {}) {
    this.task.description = description;
    this.task.originalPrompt = description;
    this.task.status = 'planning';
    
    // Merge user options
    Object.assign(this.user, options);
    
    this.addLog('system', `Task initialized: ${description.substring(0, 100)}...`, 'info');
  }

  /**
   * Update project type detection
   */
  setProjectType(type) {
    this.project.type = type.framework;
    this.project.language = type.language;
    this.project.framework = type.framework;
    this.project.libraries = type.libraries || [];
    
    this.addLog('system', `Project type detected: ${type.language} + ${type.framework}`, 'info');
  }

  /**
   * Add or update a file
   */
  addFile(filepath, content, metadata = {}) {
    const existing = this.project.files.get(filepath);
    
    this.project.files.set(filepath, {
      content,
      hash: this.hashContent(content),
      modified: new Date().toISOString(),
      created: existing?.created || new Date().toISOString(),
      ...metadata
    });

    this.addLog('system', `File added/updated: ${filepath}`, 'info');
  }

  /**
   * Mark file as deleted
   */
  deleteFile(filepath, reason = '') {
    const file = this.project.files.get(filepath);
    if (file) {
      this.project.deletedFiles.push({
        filepath,
        deletedAt: new Date().toISOString(),
        reason,
        lastContent: file.content
      });
      this.project.files.delete(filepath);
      
      this.addLog('system', `File deleted: ${filepath} (${reason})`, 'info');
    }
  }

  /**
   * Get active files
   */
  getActiveFiles() {
    return Array.from(this.project.files.keys());
  }

  /**
   * Get file content
   */
  getFile(filepath) {
    return this.project.files.get(filepath);
  }

  /**
   * Add a message to the context
   */
  addMessage(message) {
    this.messages.push({
      ...message,
      receivedAt: new Date().toISOString()
    });

    // Keep only last 100 messages to prevent memory issues
    if (this.messages.length > 100) {
      this.messages = this.messages.slice(-100);
    }
  }

  /**
   * Get messages for a specific agent
   */
  getMessagesForAgent(agentName, since = null) {
    let messages = this.messages.filter(m => 
      m.to === agentName || m.to === 'all' || m.from === agentName
    );

    if (since) {
      messages = messages.filter(m => new Date(m.timestamp) > new Date(since));
    }

    return messages;
  }

  /**
   * Add log entry
   */
  addLog(source, message, level = 'info') {
    this.execution.logs.push({
      timestamp: new Date().toISOString(),
      source,
      message,
      level
    });

    // Keep only last 1000 logs
    if (this.execution.logs.length > 1000) {
      this.execution.logs = this.execution.logs.slice(-1000);
    }
  }

  /**
   * Add validation error
   */
  addError(error, context = {}) {
    this.execution.errors.push({
      ...error,
      timestamp: new Date().toISOString(),
      context
    });
  }

  /**
   * Add warning
   */
  addWarning(warning, context = {}) {
    this.execution.warnings.push({
      ...warning,
      timestamp: new Date().toISOString(),
      context
    });
  }

  /**
   * Update execution phase
   */
  setPhase(phase) {
    const oldPhase = this.execution.currentPhase;
    this.execution.currentPhase = phase;
    
    // Track phase timing
    if (oldPhase && this.metrics.phaseTimings[oldPhase]) {
      this.metrics.phaseTimings[oldPhase].end = Date.now();
    }
    
    this.metrics.phaseTimings[phase] = {
      start: Date.now(),
      end: null
    };

    this.addLog('system', `Phase changed: ${oldPhase} -> ${phase}`, 'info');
  }

  /**
   * Update progress
   */
  setProgress(percent, message = '') {
    this.execution.progress = percent;
    if (message) {
      this.addLog('system', `Progress: ${percent}% - ${message}`, 'info');
    }
  }

  /**
   * Track agent timing
   */
  startAgentTimer(agentName) {
    this.metrics.agentTimings[agentName] = {
      start: Date.now(),
      end: null
    };
  }

  endAgentTimer(agentName) {
    if (this.metrics.agentTimings[agentName]) {
      this.metrics.agentTimings[agentName].end = Date.now();
    }
  }

  /**
   * Add token usage
   */
  addTokenUsage(tokens, agentName = 'unknown') {
    this.metrics.tokenUsage += tokens;
    
    if (!this.metrics.agentTimings[agentName]) {
      this.metrics.agentTimings[agentName] = {};
    }
    
    this.metrics.agentTimings[agentName].tokens = 
      (this.metrics.agentTimings[agentName].tokens || 0) + tokens;
  }

  /**
   * Get summary for display
   */
  getSummary() {
    return {
      task: this.task.description?.substring(0, 100),
      phase: this.execution.currentPhase,
      progress: this.execution.progress,
      fileCount: this.project.files.size,
      errorCount: this.execution.errors.length,
      warningCount: this.execution.warnings.length,
      tokenUsage: this.metrics.tokenUsage,
      elapsedTime: Date.now() - this.metrics.startTime
    };
  }

  /**
   * Check if token budget exceeded
   */
  isTokenBudgetExceeded() {
    return this.metrics.tokenUsage > this.user.maxTokens;
  }

  /**
   * Get remaining tokens
   */
  getRemainingTokens() {
    return Math.max(0, this.user.maxTokens - this.metrics.tokenUsage);
  }

  /**
   * Simple hash function for content
   */
  hashContent(content) {
    let hash = 0;
    for (let i = 0; i < content.length; i++) {
      const char = content.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash.toString(16);
  }

  /**
   * Export context for persistence
   */
  export() {
    return {
      task: this.task,
      project: {
        ...this.project,
        files: Array.from(this.project.files.entries())
      },
      execution: this.execution,
      metrics: this.metrics,
      user: this.user
    };
  }

  /**
   * Import context from persisted data
   */
  import(data) {
    if (data.task) this.task = data.task;
    if (data.project) {
      this.project = {
        ...data.project,
        files: new Map(data.project.files || [])
      };
    }
    if (data.execution) this.execution = data.execution;
    if (data.metrics) this.metrics = { ...this.metrics, ...data.metrics };
    if (data.user) this.user = { ...this.user, ...data.user };
  }
}

export default SharedContext;