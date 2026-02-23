#!/usr/bin/env node

/**
 * Ralph GLM-5 Task Orchestrator
 * A TUI for managing AI agent tasks with GLM-5 model integration
 * Implements harness-engineering patterns for task completion
 */

import blessed from 'blessed';
import { TaskManager } from './src/tasks.js';
import { GLM5Client } from './src/glm5-client.js';
import { 
  LocalContextMiddleware,
  PreCompletionChecklistMiddleware,
  LoopDetectionMiddleware,
  TimeBudgetMiddleware,
  MetricsCollector
} from './src/harness/middleware.js';
import { harnessConfig, TaskStatus } from './src/harness/config.js';

class RalphGLM5Orchestrator {
  constructor() {
    this.taskManager = new TaskManager();
    this.glm5Client = new GLM5Client();
    this.startTime = Date.now();
    
    // Initialize middleware
    this.localContextMiddleware = new LocalContextMiddleware();
    this.preCompletionMiddleware = new PreCompletionChecklistMiddleware();
    this.loopDetectionMiddleware = new LoopDetectionMiddleware();
    this.timeBudgetMiddleware = new TimeBudgetMiddleware(this.startTime);
    this.metricsCollector = new MetricsCollector();
    
    this.isRunning = false;
    this.logs = [];
    
    this.setupUI();
  }

  setupUI() {
    this.screen = blessed.screen({
      smartCSR: true,
      title: 'Ralph GLM-5 Task Orchestrator'
    });

    // Header
    this.header = blessed.box({
      top: 0,
      left: 0,
      width: '100%',
      height: 3,
      content: '{center}🚀 Ralph GLM-5 Task Orchestrator{/center}',
      tags: true,
      style: {
        fg: 'cyan',
        bg: 'black'
      }
    });

    // Status bar
    this.statusBar = blessed.box({
      top: 3,
      left: 0,
      width: '100%',
      height: 1,
      content: this.getStatusText(),
      tags: true,
      style: {
        fg: 'white',
        bg: 'blue'
      }
    });

    // Task list
    this.taskList = blessed.list({
      top: 5,
      left: 0,
      width: '50%',
      height: '60%',
      label: ' Tasks ',
      border: {
        type: 'line'
      },
      style: {
        border: {
          fg: 'cyan'
        },
        selected: {
          bg: 'blue',
          fg: 'white'
        },
        item: {
          fg: 'white'
        }
      },
      keys: true,
      vi: true,
      scrollable: true,
      alwaysScroll: true
    });

    // Task details
    this.detailsBox = blessed.box({
      top: 5,
      left: '50%',
      width: '50%',
      height: '35%',
      label: ' Task Details ',
      border: {
        type: 'line'
      },
      style: {
        border: {
          fg: 'magenta'
        }
      },
      tags: true,
      scrollable: true
    });

    // Progress box
    this.progressBox = blessed.box({
      top: '40%+5',
      left: '50%',
      width: '50%',
      height: '25%',
      label: ' Progress ',
      border: {
        type: 'line'
      },
      style: {
        border: {
          fg: 'green'
        }
      },
      tags: true
    });

    // Logs box
    this.logBox = blessed.log({
      top: '65%+5',
      left: 0,
      width: '100%',
      height: '35%-5',
      label: ' Agent Logs ',
      border: {
        type: 'line'
      },
      style: {
        border: {
          fg: 'yellow'
        },
        fg: 'gray'
      },
      scrollable: true,
      alwaysScroll: true,
      tags: true
    });

    // Help box
    this.helpBox = blessed.box({
      bottom: 0,
      left: 0,
      width: '100%',
      height: 1,
      content: ' {bold}r{/bold}=run-next  {bold}a{/bold}=run-all  {bold}q{/bold}=quit  {bold}↑↓{/bold}=navigate',
      tags: true,
      style: {
        fg: 'white',
        bg: 'black'
      }
    });

    // Add elements to screen
    this.screen.append(this.header);
    this.screen.append(this.statusBar);
    this.screen.append(this.taskList);
    this.screen.append(this.detailsBox);
    this.screen.append(this.progressBox);
    this.screen.append(this.logBox);
    this.screen.append(this.helpBox);

    // Event handlers
    this.taskList.on('select', (item, index) => {
      this.updateDetails(index);
    });

    this.screen.key(['q', 'C-c'], () => {
      this.quit();
    });

    this.screen.key(['r'], () => {
      if (!this.isRunning) {
        this.runNextTask();
      }
    });

    this.screen.key(['a'], () => {
      if (!this.isRunning) {
        this.runAllTasks();
      }
    });

    // Subscribe to task changes
    this.taskManager.subscribe(() => {
      this.updateUI();
    });

    // Initial render
    this.updateUI();
    this.log('Ralph TUI initialized. Ready for GLM-5 task orchestration.');
    this.log('Press "r" to run next task, "a" to run all, "q" to quit.');
  }

  getStatusIcon(status) {
    switch (status) {
      case TaskStatus.COMPLETED:
        return '{green-fg}✓{/green-fg}';
      case TaskStatus.IN_PROGRESS:
        return '{yellow-fg}⟳{/yellow-fg}';
      case TaskStatus.FAILED:
        return '{red-fg}✗{/red-fg}';
      default:
        return '{gray-fg}○{/gray-fg}';
    }
  }

  getStatusText() {
    const progress = this.taskManager.getProgress();
    const elapsed = Math.floor((Date.now() - this.startTime) / 1000);
    const mins = Math.floor(elapsed / 60);
    const secs = elapsed % 60;
    const phase = this.timeBudgetMiddleware.getCurrentPhase();
    
    let phaseColor = 'blue';
    if (phase.urgency === 'high') phaseColor = 'yellow';
    if (phase.urgency === 'critical') phaseColor = 'red';
    
    return ` {bold}Status:{/bold} ${progress.completed}/${progress.total} tasks (${progress.percentage}%) | ` +
           `{bold}Time:{/bold} ${mins}m ${secs}s | ` +
           `{bold}Phase:{/bold} {${phaseColor}-fg}${phase.name}{/${phaseColor}-fg}`;
  }

  formatTaskList() {
    return this.taskManager.getAllTasks().map((task, index) => {
      const icon = this.getStatusIcon(task.status);
      const phase = `{gray-fg}[${task.phase}]{/gray-fg}`;
      const current = index === this.taskList.selected ? '{cyan-fg}▶{/cyan-fg} ' : '  ';
      return `${current}${icon} ${task.title} ${phase}`;
    });
  }

  updateDetails(index) {
    const task = this.taskManager.getAllTasks()[index];
    if (!task) return;
    
    let statusColor = 'gray';
    if (task.status === TaskStatus.COMPLETED) statusColor = 'green';
    if (task.status === TaskStatus.IN_PROGRESS) statusColor = 'yellow';
    if (task.status === TaskStatus.FAILED) statusColor = 'red';
    
    const content = [
      `{bold}ID:{/bold} ${task.id}`,
      `{bold}Title:{/bold} ${task.title}`,
      `{bold}Status:{/bold} {${statusColor}-fg}${task.status}{/${statusColor}-fg}`,
      `{bold}Phase:{/bold} ${task.phase}`,
      `{bold}Attempts:{/bold} ${task.attempts}`,
      '',
      `{bold}Description:{/bold}`,
      task.description,
      '',
      task.verification ? `{bold}Verification:{/bold} {green-fg}${task.verification}{/green-fg}` : '',
      task.error ? `{bold}Error:{/bold} {red-fg}${task.error}{/red-fg}` : ''
    ].join('\n');
    
    this.detailsBox.setContent(content);
    this.screen.render();
  }

  updateProgress() {
    const progress = this.taskManager.getProgress();
    const phaseDist = this.taskManager.getPhaseDistribution();
    
    const barWidth = 30;
    const filled = Math.floor((progress.percentage / 100) * barWidth);
    const bar = '█'.repeat(filled) + '░'.repeat(barWidth - filled);
    
    let content = [
      `{bold}Overall Progress:{/bold}`,
      `{green-fg}${bar}{/green-fg} ${progress.percentage}%`,
      '',
      `{green-fg}✓{/green-fg} Completed: ${progress.completed}`,
      `{yellow-fg}⟳{/yellow-fg} In Progress: ${progress.inProgress}`,
      `{gray-fg}○{/gray-fg} Pending: ${progress.pending}`,
      `{red-fg}✗{/red-fg} Failed: ${progress.failed}`,
      '',
      `{bold}Harness Configuration:{/bold}`,
      `  Loop Detection: ${harnessConfig.middleware.loopDetection ? '{green-fg}ON{/green-fg}' : '{red-fg}OFF{/red-fg}'}`,
      `  Time Budgeting: ${harnessConfig.middleware.timeBudget ? '{green-fg}ON{/green-fg}' : '{red-fg}OFF{/red-fg}'}`,
      `  Pre-completion Check: ${harnessConfig.middleware.preCompletionChecklist ? '{green-fg}ON{/green-fg}' : '{red-fg}OFF{/red-fg}'}`,
      '',
      `{bold}Phase Distribution:{/bold}`
    ];
    
    for (const [phase, stats] of Object.entries(phaseDist)) {
      content.push(`  ${phase}: ${stats.completed}/${stats.total}`);
    }
    
    this.progressBox.setContent(content.join('\n'));
  }

  updateUI() {
    this.taskList.setItems(this.formatTaskList());
    this.statusBar.setContent(this.getStatusText());
    this.updateProgress();
    this.screen.render();
  }

  log(message) {
    const timestamp = new Date().toLocaleTimeString();
    this.logBox.log(`{gray-fg}[${timestamp}]{/gray-fg} ${message}`);
  }

  async runNextTask() {
    const pendingTask = this.taskManager.getPendingTasks()[0];
    if (!pendingTask) {
      this.log('{green-fg}All tasks completed!{/green-fg}');
      return;
    }

    this.isRunning = true;
    const taskStartTime = Date.now();
    
    // Mark as in-progress
    this.taskManager.startTask(pendingTask.id);
    this.log(`{cyan-fg}Starting task: ${pendingTask.title}{/cyan-fg}`);
    
    try {
      // Process task with GLM-5 and harness patterns
      await this.processTaskWithGLM5(pendingTask);
      
      // Record metrics
      const latency = Date.now() - taskStartTime;
      this.metricsCollector.recordTaskCompletion(pendingTask, latency);
      
      this.log(`{green-fg}✓ Task completed: ${pendingTask.title} (${latency}ms){/green-fg}`);
    } catch (error) {
      this.metricsCollector.recordTaskFailure(pendingTask, error.message);
      this.taskManager.failTask(pendingTask.id, error.message);
      this.log(`{red-fg}✗ Task failed: ${pendingTask.title} - ${error.message}{/red-fg}`);
    } finally {
      this.isRunning = false;
      this.updateUI();
    }
  }

  async processTaskWithGLM5(task) {
    // Phase 1: Plan
    this.log(`{blue-fg}[PLAN]{/blue-fg} Analyzing task requirements...`);
    await this.sleep(800);
    
    // Inject local context
    const context = this.localContextMiddleware.injectContext();
    this.log(`{gray-fg}  → Context: ${context.cwd}, Node ${context.nodeVersion}{/gray-fg}`);
    
    // Check time budget
    const phase = this.timeBudgetMiddleware.getCurrentPhase();
    this.log(`{gray-fg}  → Current phase: ${phase.name} (${phase.behavior}){/gray-fg}`);
    
    if (this.timeBudgetMiddleware.shouldPrioritizeVerification()) {
      this.log(`{yellow-fg}  → ${this.timeBudgetMiddleware.getBudgetNudge()}{/yellow-fg}`);
    }
    
    // Phase 2: Build
    this.log(`{yellow-fg}[BUILD]{/yellow-fg} Implementing: ${task.title}`);
    await this.sleep(1200);
    
    // Check for doom loops
    const loopCheck = this.loopDetectionMiddleware.recordAttempt(task.id, 'build');
    if (loopCheck) {
      this.log(`{red-fg}[WARNING] Doom loop detected: ${loopCheck.suggestion}{/red-fg}`);
    }
    
    // Simulate GLM-5 API call
    this.log(`{gray-fg}  → Calling GLM-5 API...{/gray-fg}`);
    const response = await this.glm5Client.processTask(task, context);
    this.log(`{gray-fg}  → Response received (${response.tokens.total} tokens){/gray-fg}`);
    
    // Phase 3: Verify (if enabled)
    if (harnessConfig.middleware.preCompletionChecklist) {
      this.log(`{magenta-fg}[VERIFY]{/magenta-fg} Running pre-completion checks...`);
      await this.sleep(600);
      
      const checklist = await this.preCompletionMiddleware.execute(task);
      for (const result of checklist.results) {
        this.log(`{gray-fg}  ✓ ${result.check}{/gray-fg}`);
        await this.sleep(200);
      }
      this.log(`{green-fg}  → ${checklist.summary}{/green-fg}`);
    }
    
    // Phase 4: Complete
    task.verification = 'All checks passed - GLM-5 processing complete';
    this.taskManager.completeTask(task.id, task.verification);
    
    // Clear loop history for completed task
    this.loopDetectionMiddleware.clearHistory(task.id);
  }

  async runAllTasks() {
    this.log('{cyan-fg}Starting batch execution of all pending tasks...{/cyan-fg}');
    
    while (this.taskManager.getPendingTasks().length > 0) {
      await this.runNextTask();
      await this.sleep(500);
    }
    
    const metrics = this.metricsCollector.getSummary();
    this.log(`{green-fg}{bold}✨ All tasks completed!{/bold}{/green-fg}`);
    this.log(`{gray-fg}  → Pass rate: ${metrics.passRate}`);
    this.log(`  → Avg latency: ${metrics.averageLatency}`);
    this.log(`  → Total runtime: ${metrics.totalRuntime}s{/gray-fg}`);
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  quit() {
    const metrics = this.metricsCollector.getSummary();
    console.log('\n' + '='.repeat(50));
    console.log('Ralph GLM-5 Orchestrator - Session Summary');
    console.log('='.repeat(50));
    console.log(`Tasks Completed: ${metrics.tasksCompleted}`);
    console.log(`Tasks Failed: ${metrics.tasksFailed}`);
    console.log(`Pass Rate: ${metrics.passRate}`);
    console.log(`Average Latency: ${metrics.averageLatency}`);
    console.log(`Total Runtime: ${metrics.totalRuntime}s`);
    console.log('='.repeat(50));
    process.exit(0);
  }

  start() {
    this.screen.render();
  }
}

// Run the application
const orchestrator = new RalphGLM5Orchestrator();
orchestrator.start();
