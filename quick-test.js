#!/usr/bin/env node

/**
 * Quick test of the interactive demo with auto-execution
 * Run with: node quick-test.js "Your task description"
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

class QuickTest {
  constructor(customTask) {
    this.startTime = Date.now();
    
    this.taskManager = new TaskManager([{
      id: 1,
      title: 'Custom Task',
      description: customTask,
      status: TaskStatus.PENDING,
      phase: 'execution',
      verification: null,
      attempts: 0
    }]);
    
    this.glm5Client = new GLM5Client();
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
    console.log('\n' + '='.repeat(70));
    console.log('🚀 Ralph GLM-5 Quick Test');
    console.log('='.repeat(70));
    
    const task = this.taskManager.getAllTasks()[0];
    console.log('\nTask:', task.title);
    console.log('Description:', task.description);
    console.log('');
    
    await this.processTask(task);
    
    console.log('\n' + '='.repeat(70));
    console.log('✓ Test complete!');
    console.log('='.repeat(70) + '\n');
  }

  async processTask(task) {
    const taskStartTime = Date.now();
    
    this.taskManager.startTask(task.id);
    
    try {
      this.log('[PLAN] Analyzing...', 'blue');
      const context = this.localContextMiddleware.injectContext();
      
      this.log('[BUILD] Calling GLM-5...', 'yellow');
      const response = await this.glm5Client.processTask(task, context);
      
      const modeLabel = response.mode === 'real' ? 'REAL' : 'SIMULATED';
      const modeColor = response.mode === 'real' ? 'green' : 'yellow';
      this.log(`✓ Response received [${modeLabel}]`, modeColor);
      this.log(`  → ${response.tokens.total} tokens, ${response.latency}ms`, 'gray');
      
      console.log('\n' + '─'.repeat(70));
      console.log('GLM-5 Response:');
      console.log('─'.repeat(70));
      console.log(response.content);
      console.log('─'.repeat(70) + '\n');
      
      this.log('[VERIFY] Checking...', 'magenta');
      const checklist = await this.preCompletionMiddleware.execute(task);
      this.log(`✓ ${checklist.summary}`, 'green');
      
      const latency = Date.now() - taskStartTime;
      this.taskManager.completeTask(task.id, 'Complete');
      this.metricsCollector.recordTaskCompletion(task, latency);
      
      this.log(`✓ Done (${latency}ms)`, 'green');
      
    } catch (error) {
      this.taskManager.failTask(task.id, error.message);
      this.log(`✗ Failed: ${error.message}`, 'red');
    }
  }
}

// Get task from command line
const taskDescription = process.argv.slice(2).join(' ') || 
  'Write a hello world program in Python';

console.log('\n📝 Task:', taskDescription);

const test = new QuickTest(taskDescription);
test.run().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
