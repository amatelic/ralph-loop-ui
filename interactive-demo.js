#!/usr/bin/env node

/**
 * Interactive Demo with Real GLM-5 API
 * Run with: node interactive-demo.js "Your task description here"
 */

import './src/config/env.js';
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
import readline from 'readline';

class InteractiveOrchestrator {
  constructor(customTask = null) {
    this.startTime = Date.now();
    
    if (customTask) {
      // Create single custom task
      this.taskManager = new TaskManager([{
        id: 1,
        title: 'Custom Task',
        description: customTask,
        status: TaskStatus.PENDING,
        phase: 'execution',
        verification: null,
        attempts: 0
      }]);
    } else {
      this.taskManager = new TaskManager();
    }
    
    this.glm5Client = new GLM5Client();
    this.localContextMiddleware = new LocalContextMiddleware();
    this.preCompletionMiddleware = new PreCompletionChecklistMiddleware();
    this.loopDetectionMiddleware = new LoopDetectionMiddleware();
    this.timeBudgetMiddleware = new TimeBudgetMiddleware(this.startTime);
    this.metricsCollector = new MetricsCollector();
    
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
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

  async prompt(question) {
    return new Promise((resolve) => {
      this.rl.question(question, (answer) => {
        resolve(answer);
      });
    });
  }

  async run() {
    console.log('\n' + '='.repeat(70));
    console.log('🚀 Ralph GLM-5 Interactive Orchestrator');
    console.log('='.repeat(70));
    
    this.log('Initializing harness middleware...', 'cyan');
    this.log('  → LocalContextMiddleware: ENABLED', 'gray');
    this.log('  → PreCompletionChecklistMiddleware: ENABLED', 'gray');
    this.log('  → LoopDetectionMiddleware: ENABLED', 'gray');
    this.log('  → TimeBudgetMiddleware: ENABLED', 'gray');
    this.log('  → GLM-5 API Client: READY', 'gray');
    
    console.log('\n' + '-'.repeat(70));
    console.log('Tasks to Complete:');
    console.log('-'.repeat(70));
    
    const tasks = this.taskManager.getAllTasks();
    tasks.forEach((task, idx) => {
      const status = task.status === TaskStatus.COMPLETED ? '✓' : 
                    task.status === TaskStatus.IN_PROGRESS ? '⟳' : '○';
      console.log(`  ${idx + 1}. ${status} ${task.title}`);
      console.log(`     ${task.description}`);
      if (idx < tasks.length - 1) console.log('');
    });
    
    const answer = await this.prompt('\nExecute tasks? (y/n): ');
    if (answer.toLowerCase() !== 'y') {
      console.log('Aborted.');
      this.rl.close();
      return;
    }
    
    console.log('\n' + '-'.repeat(70));
    this.log('Starting task execution...', 'cyan');
    console.log('-'.repeat(70) + '\n');
    
    while (this.taskManager.getPendingTasks().length > 0) {
      await this.processNextTask();
      console.log('');
    }
    
    await this.printSummary();
    this.rl.close();
  }

  async processNextTask() {
    const pendingTask = this.taskManager.getPendingTasks()[0];
    const taskStartTime = Date.now();
    
    this.taskManager.startTask(pendingTask.id);
    this.log(`Task: ${pendingTask.title}`, 'cyan');
    this.log(`Description: ${pendingTask.description}`, 'gray');
    console.log('');
    
    try {
      // Phase 1: Plan
      this.log('[PLAN] Analyzing task requirements with GLM-5...', 'blue');
      const context = this.localContextMiddleware.injectContext();
      this.log(`  → Environment: Node ${context.nodeVersion}`, 'gray');
      this.log(`  → Working directory: ${context.cwd}`, 'gray');
      
      const phase = this.timeBudgetMiddleware.getCurrentPhase();
      this.log(`  → Time phase: ${phase.name}`, 'gray');
      
      // Phase 2: Build - Real API call
      this.log('[BUILD] Sending request to GLM-5 API...', 'yellow');
      this.log(`  → API Endpoint: ${this.glm5Client.baseUrl}`, 'gray');
      this.log(`  → Model: ${this.glm5Client.model}`, 'gray');
      if (this.glm5Client.simulated) {
        this.log(`  → Mode: SIMULATED (no API key)`, 'yellow');
      } else {
        this.log(`  → Mode: REAL API`, 'green');
      }
      
      const loopCheck = this.loopDetectionMiddleware.recordAttempt(pendingTask.id, 'build');
      if (loopCheck) {
        this.log(`  ⚠️ Doom loop detected!`, 'red');
      }
      
      const response = await this.glm5Client.processTask(pendingTask, context);
      
      const modeLabel = response.mode === 'real' ? 'REAL' : 'SIMULATED';
      const modeColor = response.mode === 'real' ? 'green' : 'yellow';
      this.log(`  ✓ Response received [${modeLabel}]`, modeColor);
      this.log(`  → Tokens: ${response.tokens.total} (prompt: ${response.tokens.prompt}, completion: ${response.tokens.completion})`, 'gray');
      this.log(`  → Latency: ${response.latency}ms`, 'gray');
      
      // Display GLM-5 output
      console.log('\n  ' + '─'.repeat(66));
      console.log('  GLM-5 Response:');
      console.log('  ' + '─'.repeat(66));
      console.log('  ' + response.content.split('\n').join('\n  '));
      console.log('  ' + '─'.repeat(66) + '\n');
      
      // Phase 3: Verify
      this.log('[VERIFY] Running pre-completion checks...', 'magenta');
      const checklist = await this.preCompletionMiddleware.execute(pendingTask);
      checklist.results.forEach(result => {
        this.log(`  ✓ ${result.check}`, 'gray');
      });
      
      // Phase 4: Complete
      const latency = Date.now() - taskStartTime;
      this.taskManager.completeTask(pendingTask.id, 'GLM-5 processing complete');
      this.metricsCollector.recordTaskCompletion(pendingTask, latency);
      this.loopDetectionMiddleware.clearHistory(pendingTask.id);
      
      this.log(`✓ Task completed successfully (${latency}ms)`, 'green');
      
    } catch (error) {
      this.taskManager.failTask(pendingTask.id, error.message);
      this.metricsCollector.recordTaskFailure(pendingTask, error.message);
      this.log(`✗ Task failed: ${error.message}`, 'red');
      
      if (error.message.includes('API')) {
        this.log('  → Check your GLM5_API_KEY environment variable', 'gray');
        this.log('  → Ensure you have internet connectivity', 'gray');
      }
    }
  }

  async printSummary() {
    console.log('='.repeat(70));
    console.log('📊 Session Summary');
    console.log('='.repeat(70));
    
    const metrics = this.metricsCollector.getSummary();
    const progress = this.taskManager.getProgress();
    
    console.log(`\nTasks Completed: ${metrics.tasksCompleted}/${progress.total}`);
    console.log(`Pass Rate: ${metrics.passRate}`);
    console.log(`Average Latency: ${metrics.averageLatency}`);
    console.log(`Total Runtime: ${metrics.totalRuntime}s`);
    
    if (Object.keys(metrics.failuresByType).length > 0) {
      console.log('\nFailures by Type:');
      for (const [type, count] of Object.entries(metrics.failuresByType)) {
        console.log(`  ${type}: ${count}`);
      }
    }
    
    console.log('\nHarness Configuration:');
    console.log(`  Loop Detection: ${harnessConfig.middleware.loopDetection ? '✓ ON' : '✗ OFF'}`);
    console.log(`  Time Budgeting: ${harnessConfig.middleware.timeBudget ? '✓ ON' : '✗ OFF'}`);
    console.log(`  Pre-completion: ${harnessConfig.middleware.preCompletionChecklist ? '✓ ON' : '✗ OFF'}`);
    
    console.log('\n' + '='.repeat(70));
    console.log('Session complete!');
    console.log('='.repeat(70) + '\n');
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Parse command line arguments
const args = process.argv.slice(2);
const customTask = args.join(' ') || null;

if (customTask) {
  console.log('\n📝 Custom task provided:');
  console.log(`   "${customTask}"\n`);
}

// Run interactive orchestrator
const orchestrator = new InteractiveOrchestrator(customTask);
orchestrator.run().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
