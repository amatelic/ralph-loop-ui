/**
 * Demo script to showcase Ralph GLM-5 Orchestrator functionality
 * Run with: node demo.js
 */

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

class DemoOrchestrator {
  constructor() {
    this.taskManager = new TaskManager();
    this.glm5Client = new GLM5Client();
    this.startTime = Date.now();
    
    this.localContextMiddleware = new LocalContextMiddleware();
    this.preCompletionMiddleware = new PreCompletionChecklistMiddleware();
    this.loopDetectionMiddleware = new LoopDetectionMiddleware();
    this.timeBudgetMiddleware = new TimeBudgetMiddleware(this.startTime);
    this.metricsCollector = new MetricsCollector();
  }

  log(message, color = 'white') {
    const timestamp = new Date().toLocaleTimeString();
    const colors = {
      white: '\x1b[37m',
      gray: '\x1b[90m',
      cyan: '\x1b[36m',
      green: '\x1b[32m',
      yellow: '\x1b[33m',
      red: '\x1b[31m',
      blue: '\x1b[34m',
      magenta: '\x1b[35m',
      reset: '\x1b[0m'
    };
    console.log(`${colors.gray}[${timestamp}]${colors.reset} ${colors[color]}${message}${colors.reset}`);
  }

  async run() {
    console.log('\n' + '='.repeat(60));
    console.log('🚀 Ralph GLM-5 Task Orchestrator - Demo');
    console.log('='.repeat(60));
    
    this.log('Initializing harness middleware...', 'cyan');
    this.log('  → LocalContextMiddleware: ENABLED', 'gray');
    this.log('  → PreCompletionChecklistMiddleware: ENABLED', 'gray');
    this.log('  → LoopDetectionMiddleware: ENABLED', 'gray');
    this.log('  → TimeBudgetMiddleware: ENABLED', 'gray');
    
    console.log('\n' + '-'.repeat(60));
    console.log('Task Overview:');
    console.log('-'.repeat(60));
    
    const tasks = this.taskManager.getAllTasks();
    tasks.forEach(task => {
      const status = task.status === TaskStatus.COMPLETED ? '✓' : 
                    task.status === TaskStatus.IN_PROGRESS ? '⟳' : '○';
      console.log(`  ${status} [${task.phase}] ${task.title}`);
    });
    
    console.log('\n' + '-'.repeat(60));
    this.log('Starting task execution...', 'cyan');
    console.log('-'.repeat(60));
    
    while (this.taskManager.getPendingTasks().length > 0) {
      await this.processNextTask();
      console.log('');
    }
    
    this.printSummary();
  }

  async processNextTask() {
    const pendingTask = this.taskManager.getPendingTasks()[0];
    const taskStartTime = Date.now();
    
    this.taskManager.startTask(pendingTask.id);
    this.log(`Starting: ${pendingTask.title}`, 'cyan');
    
    try {
      // Phase 1: Plan
      this.log('[PLAN] Analyzing task requirements...', 'blue');
      await this.sleep(500);
      
      const context = this.localContextMiddleware.injectContext();
      this.log(`  → Context: ${context.cwd}`, 'gray');
      
      const phase = this.timeBudgetMiddleware.getCurrentPhase();
      this.log(`  → Phase: ${phase.name} (${phase.behavior})`, 'gray');
      
      // Phase 2: Build
      this.log('[BUILD] Implementing task...', 'yellow');
      await this.sleep(700);
      
      const loopCheck = this.loopDetectionMiddleware.recordAttempt(pendingTask.id, 'build');
      if (loopCheck) {
        this.log(`  ⚠️ Doom loop detected!`, 'red');
      }
      
      this.log(`  → Calling GLM-5 API...`, 'gray');
      const response = await this.glm5Client.processTask(pendingTask, context);
      this.log(`  → Response: ${response.tokens.total} tokens`, 'gray');
      
      // Phase 3: Verify
      this.log('[VERIFY] Running pre-completion checks...', 'magenta');
      const checklist = await this.preCompletionMiddleware.execute(pendingTask);
      checklist.results.forEach(result => {
        this.log(`  ✓ ${result.check}`, 'gray');
      });
      
      // Phase 4: Complete
      const latency = Date.now() - taskStartTime;
      this.taskManager.completeTask(pendingTask.id, 'All checks passed');
      this.metricsCollector.recordTaskCompletion(pendingTask, latency);
      this.loopDetectionMiddleware.clearHistory(pendingTask.id);
      
      this.log(`✓ Completed: ${pendingTask.title} (${latency}ms)`, 'green');
      
    } catch (error) {
      this.taskManager.failTask(pendingTask.id, error.message);
      this.metricsCollector.recordTaskFailure(pendingTask, error.message);
      this.log(`✗ Failed: ${pendingTask.title} - ${error.message}`, 'red');
    }
  }

  printSummary() {
    console.log('='.repeat(60));
    console.log('📊 Session Summary');
    console.log('='.repeat(60));
    
    const metrics = this.metricsCollector.getSummary();
    const progress = this.taskManager.getProgress();
    
    console.log(`\nTasks Completed: ${metrics.tasksCompleted}/${progress.total}`);
    console.log(`Pass Rate: ${metrics.passRate}`);
    console.log(`Average Latency: ${metrics.averageLatency}`);
    console.log(`Total Runtime: ${metrics.totalRuntime}s`);
    
    console.log('\nPhase Distribution:');
    const phaseDist = this.taskManager.getPhaseDistribution();
    for (const [phase, stats] of Object.entries(phaseDist)) {
      const bar = '█'.repeat(stats.completed) + '░'.repeat(stats.total - stats.completed);
      console.log(`  ${phase.padEnd(15)} ${bar} ${stats.completed}/${stats.total}`);
    }
    
    console.log('\nHarness Configuration:');
    console.log(`  Loop Detection: ${harnessConfig.middleware.loopDetection ? '✓ ON' : '✗ OFF'}`);
    console.log(`  Time Budgeting: ${harnessConfig.middleware.timeBudget ? '✓ ON' : '✗ OFF'}`);
    console.log(`  Pre-completion: ${harnessConfig.middleware.preCompletionChecklist ? '✓ ON' : '✗ OFF'}`);
    
    console.log('\n' + '='.repeat(60));
    console.log('Demo complete! Run `npm start` for the full TUI.');
    console.log('='.repeat(60) + '\n');
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Run demo
const demo = new DemoOrchestrator();
demo.run().catch(console.error);
