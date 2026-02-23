#!/usr/bin/env node

/**
 * Ralph GLM-5 Task Orchestrator with Adaptive Validation
 * 
 * Usage:
 *   node ralph-task.js "Your task description"
 *   node ralph-task.js "Your task" --auto-fix --max-attempts 5
 *   node ralph-task.js "Your task" --no-save
 *   node ralph-task.js "Your task" --interactive
 */

import './src/config/env.js';
import { TaskManager } from './src/tasks.js';
import { GLM5Client } from './src/glm5-client.js';
import { StorageManager } from './src/storage/manager.js';
import { ValidationEngine } from './src/validation/engine.js';
import { TaskSplitter } from './src/task-splitter.js';
import { 
  LocalContextMiddleware,
  PreCompletionChecklistMiddleware,
  LoopDetectionMiddleware,
  TimeBudgetMiddleware,
  MetricsCollector
} from './src/harness/middleware.js';
import { harnessConfig, TaskStatus } from './src/harness/config.js';
import { parseArgs } from 'util';
import { CommandExecutor } from './src/executor/command-executor.js';

class RalphTaskOrchestrator {
  constructor(taskDescription, options = {}) {
    this.startTime = Date.now();
    this.taskDescription = taskDescription;
    this.options = {
      saveOutput: options.save !== false,
      autoFix: options.autoFix !== false,
      maxAttempts: parseInt(options.maxAttempts) || 3,
      maxTokens: parseInt(options.maxTokens) || 10000,
      interactive: options.interactive || false,
      outputDir: options.outputDir || 'outputs',
      executeSetup: options.executeSetup || false,
      dryRun: options.dryRun || false,
      ...options
    };
    
    // Initialize components
    this.taskManager = new TaskManager([{
      id: 1,
      title: taskDescription.substring(0, 50) + (taskDescription.length > 50 ? '...' : ''),
      description: taskDescription,
      status: TaskStatus.PENDING,
      phase: 'execution',
      verification: null,
      attempts: 0
    }]);
    
    this.glm5Client = new GLM5Client();
    this.storage = this.options.saveOutput ? new StorageManager(this.options.outputDir) : null;
    this.validation = new ValidationEngine();
    this.localContextMiddleware = new LocalContextMiddleware();
    this.preCompletionMiddleware = new PreCompletionChecklistMiddleware();
    this.loopDetectionMiddleware = new LoopDetectionMiddleware();
    this.timeBudgetMiddleware = new TimeBudgetMiddleware(this.startTime);
    this.metricsCollector = new MetricsCollector();
    this.taskSplitter = new TaskSplitter(this.glm5Client);
    
    this.logs = [];
    this.tokenUsage = 0;
    this.attemptHistory = [];
    this.currentAttempt = 0;
    this.subtaskResults = [];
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
    
    const formatted = `${colors.gray}[${timestamp}]${colors.reset} ${colors[color]}${message}${colors.reset}`;
    console.log(formatted);
    
    this.logs.push(formatted);
    
    // Also save to file if storage is ready
    if (this.storage?.getCurrentTaskDir()) {
      this.storage.appendToLog(message).catch(() => {});
    }
  }

  async run() {
    console.log('\n' + '='.repeat(70));
    console.log('🚀 Ralph GLM-5 Task Orchestrator with Adaptive Validation');
    console.log('='.repeat(70));
    
    const task = this.taskManager.getAllTasks()[0];
    
    this.log(`Task: ${task.title}`, 'cyan');
    this.log(`Description: ${task.description}`, 'gray');
    this.log(`Auto-fix: ${this.options.autoFix ? 'ENABLED' : 'DISABLED'}`, 'gray');
    this.log(`Max attempts: ${this.options.maxAttempts}`, 'gray');
    this.log(`Save output: ${this.options.saveOutput ? 'YES' : 'NO'}`, 'gray');
    if (this.options.executeSetup) {
      this.log(`Execute setup: ${this.options.dryRun ? 'DRY RUN' : 'YES'}`, 'gray');
      this.log(`Auto-start server: ${this.options.autoStart ? 'YES' : 'NO'}`, 'gray');
    }
    console.log('');
    
    // Create output directory if saving
    if (this.options.saveOutput) {
      await this.storage.createTaskDirectory(task.description);
      this.log(`Output directory created`, 'green');
    }
    
    // Start task
    this.taskManager.startTask(task.id);
    
    try {
      // Check if task should be split
      if (this.taskSplitter.shouldSplit(task.description)) {
        this.log('\n📋 Task is complex. Splitting into subtasks...', 'cyan');
        await this.runSplitTaskWorkflow(task);
      } else {
        // Original single-task workflow
        // Phase 1: PLAN
        await this.runPlanningPhase(task);
        
        // Phase 2: BUILD-VERIFY-FIX Loop
        const result = await this.runBuildVerifyFixLoop(task);
        
        // Phase 3: Final verification
        await this.runFinalVerification(task, result);
        
        // Phase 4: Execute setup instructions (optional)
        if (this.options.executeSetup && this.options.saveOutput) {
          await this.executeSetupInstructions();
        }
        
        // Save final metrics
        if (this.options.saveOutput) {
          await this.saveFinalMetrics(result);
        }
        
        // Print summary
        this.printSummary(result);
      }
      
    } catch (error) {
      this.log(`✗ Task failed: ${error.message}`, 'red');
      throw error;
    }
  }

  async runSplitTaskWorkflow(task) {
    // Split task into subtasks
    const subtasks = await this.taskSplitter.splitTask(task.description);
    
    this.log(`✓ Task split into ${subtasks.length} subtasks:\n`, 'green');
    subtasks.forEach((subtask, idx) => {
      this.log(`  ${idx + 1}. ${subtask.title}`, 'cyan');
      this.log(`     ${subtask.description.substring(0, 80)}...`, 'gray');
    });
    console.log('');
    
    // Save subtask plan
    if (this.options.saveOutput) {
      await this.storage.savePlanning({
        plan: JSON.stringify(subtasks, null, 2),
        strategy: 'task-splitting',
        phase: 'split-planning',
        subtasks: subtasks
      });
    }
    
    // Execute each subtask
    this.subtaskResults = [];
    
    for (let i = 0; i < subtasks.length; i++) {
      const subtask = subtasks[i];
      this.log(`\n${'='.repeat(70)}`, 'magenta');
      this.log(`SUBTASK ${i + 1}/${subtasks.length}: ${subtask.title.toUpperCase()}`, 'magenta');
      this.log(`${'='.repeat(70)}\n`, 'magenta');
      
      // Create a task object for this subtask
      const subtaskObj = {
        id: `${task.id}.${i + 1}`,
        title: subtask.title,
        description: subtask.description,
        status: TaskStatus.PENDING,
        phase: 'execution',
        verification: null,
        attempts: 0
      };
      
      this.taskManager.startTask(subtaskObj.id);
      
      try {
        // Run planning for this subtask
        const context = this.localContextMiddleware.injectContext();
        const planPrompt = this.buildPlanPrompt(subtaskObj, context);
        const planResponse = await this.glm5Client.generateCompletion(planPrompt, { 
          phase: 'plan',
          maxTokens: 2000
        });
        this.tokenUsage += planResponse.tokens.total;
        this.log(`  → Planning complete (${planResponse.tokens.total} tokens)`, 'green');
        
        // Build-Verify-Fix for this subtask
        const result = await this.runBuildVerifyFixLoop(subtaskObj);
        
        this.subtaskResults.push({
          id: subtask.id,
          title: subtask.title,
          code: result.code,
          files: result.files || [],
          validation: result.validation,
          success: result.validation?.passed || false
        });
        
        this.taskManager.completeTask(subtaskObj.id, { passed: result.validation?.passed });
        
      } catch (error) {
        this.log(`  ✗ Subtask failed: ${error.message}`, 'red');
        this.subtaskResults.push({
          id: subtask.id,
          title: subtask.title,
          code: '',
          files: [],
          validation: { passed: false, errors: [error.message] },
          success: false
        });
      }
    }
    
    // Merge results
    this.log('\n' + '='.repeat(70), 'cyan');
    this.log('MERGING SUBTASK RESULTS', 'cyan');
    this.log('='.repeat(70) + '\n', 'cyan');
    
    const mergedResult = this.taskSplitter.mergeResults(this.subtaskResults);
    
    // Save merged results
    if (this.options.saveOutput) {
      await this.storage.saveBuild({
        implementation: mergedResult.code,
        codeFiles: mergedResult.files,
        verification: mergedResult.validation,
        subtasks: this.subtaskResults
      }, 'merged');
    }
    
    // Final verification
    await this.runFinalVerification(task, {
      code: mergedResult.code,
      validation: mergedResult.validation,
      isMerged: true
    });
    
    // Print summary
    this.printSplitTaskSummary();
  }

  async runPlanningPhase(task) {
    this.log('[PLAN] Analyzing task requirements...', 'blue');
    
    const context = this.localContextMiddleware.injectContext();
    this.log(`  → Environment: Node ${context.nodeVersion}`, 'gray');
    this.log(`  → Working directory: ${context.cwd}`, 'gray');
    
    const phase = this.timeBudgetMiddleware.getCurrentPhase();
    this.log(`  → Time phase: ${phase.name}`, 'gray');
    
    // Get planning from GLM-5
    const planPrompt = this.buildPlanPrompt(task, context);
    const planResponse = await this.glm5Client.generateCompletion(planPrompt, { phase: 'plan' });
    
    this.tokenUsage += planResponse.tokens.total;
    this.log(`  → Planning complete (${planResponse.tokens.total} tokens)`, 'green');
    
    // Save planning data
    if (this.options.saveOutput) {
      await this.storage.savePlanning({
        plan: planResponse.content,
        strategy: 'adaptive-validation',
        phase: 'planning',
        context
      });
    }
    
    return {
      plan: planResponse.content,
      context
    };
  }

  async runBuildVerifyFixLoop(task) {
    this.log('\n[BUILD] Starting Build-Verify-Fix loop...', 'yellow');
    
    let currentCode = null;
    let success = false;
    let finalResult = null;
    
    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt++) {
      this.currentAttempt = attempt;
      this.log(`\n--- Attempt ${attempt}/${this.options.maxAttempts} ---`, 'cyan');
      
      // Get implementation from GLM-5 (or fix if not first attempt)
      let response;
      if (attempt === 1) {
        this.log('Generating initial implementation...', 'gray');
        const buildPrompt = this.buildBuildPrompt(task, task.description);
        response = await this.glm5Client.generateCompletion(buildPrompt, { phase: 'build' });
      } else {
        this.log('Requesting fix from GLM-5...', 'gray');
        const fixPrompt = this.buildFixPrompt(task, currentCode, finalResult.validation);
        response = await this.glm5Client.generateCompletion(fixPrompt, { phase: 'fix' });
      }
      
      this.tokenUsage += response.tokens.total;
      
      // Check if response was successful
      if (!response.success) {
        this.log(`  ⚠️  GLM-5 error: ${response.error}`, 'red');
        
        // Create artificial validation failure
        const validationResult = {
          passed: false,
          strategies: {},
          errors: [{
            file: 'api',
            line: 0,
            message: response.error || 'API returned empty response',
            type: 'api'
          }],
          warnings: [],
          extractedCode: []
        };
        
        this.displayValidationResults(validationResult);
        
        // Save failed attempt
        if (this.options.saveOutput) {
          await this.storage.saveBuild({
            implementation: `Error: ${response.error}`,
            codeFiles: [],
            verification: {
              passed: false,
              errors: validationResult.errors,
              attempt
            }
          }, attempt);
        }
        
        finalResult = {
          code: currentCode || '',
          validation: validationResult,
          attempt,
          apiError: true
        };
        
        // Try next attempt or break
        if (attempt < this.options.maxAttempts && this.options.autoFix) {
          this.log('  Will retry...', 'yellow');
          continue;
        } else {
          break;
        }
      }
      
      currentCode = response.content;
      this.log(`  → Implementation generated (${response.tokens.total} tokens)`, 'green');
      
      // Validate the code
      this.log('Running validation...', 'magenta');
      const validationResult = await this.validation.validate(
        currentCode,
        task.description,
        { availableDependencies: [] }
      );
      
      // Display validation results
      this.displayValidationResults(validationResult);
      
      // Save this version
      if (this.options.saveOutput) {
        await this.storage.saveBuild({
          implementation: currentCode,
          codeFiles: validationResult.extractedCode,
          verification: {
            passed: validationResult.passed,
            errors: validationResult.errors,
            warnings: validationResult.warnings,
            attempt
          }
        }, attempt > 1 ? attempt : null);
        
        await this.storage.saveValidationHistory({
          attempt,
          passed: validationResult.passed,
          errors: validationResult.errors,
          warnings: validationResult.warnings
        });
      }
      
      // Check for doom loop
      const doomCheck = this.checkDoomLoop(validationResult.errors);
      if (doomCheck.isDoomLoop) {
        this.log(`⚠️  Doom loop detected: ${doomCheck.reason}`, 'red');
        this.log('  Switching to manual verification mode', 'yellow');
        
        if (this.options.interactive) {
          // In interactive mode, ask user
          this.log('  Current code saved for manual review', 'gray');
        }
        
        finalResult = {
          code: currentCode,
          validation: validationResult,
          attempt,
          doomLoop: true
        };
        break;
      }
      
      // Check if passed
      if (validationResult.passed) {
        this.log('✓ Validation passed!', 'green');
        success = true;
        finalResult = {
          code: currentCode,
          validation: validationResult,
          attempt
        };
        break;
      }
      
      // Validation failed
      this.log(`✗ Validation failed (${validationResult.errors.length} errors)`, 'red');
      
      // Always set finalResult so next attempt can access validation
      finalResult = {
        code: currentCode,
        validation: validationResult,
        attempt
      };
      
      if (!this.options.autoFix || attempt === this.options.maxAttempts) {
        this.log('Auto-fix disabled or max attempts reached', 'yellow');
        finalResult.maxAttemptsReached = attempt === this.options.maxAttempts;
        break;
      }
      
      // Track for doom loop detection
      this.attemptHistory.push({
        attempt,
        errors: validationResult.errors,
        code: currentCode.substring(0, 500) // Sample for comparison
      });
      
      // Check budget
      if (this.tokenUsage > this.options.maxTokens) {
        this.log(`⚠️  Token budget exceeded (${this.tokenUsage}/${this.options.maxTokens})`, 'red');
        finalResult = {
          code: currentCode,
          validation: validationResult,
          attempt,
          budgetExceeded: true
        };
        break;
      }
    }
    
    return { success, ...finalResult };
  }

  async runFinalVerification(task, result) {
    this.log('\n[VERIFY] Running final verification...', 'magenta');
    
    const checklist = await this.preCompletionMiddleware.execute(task);
    
    for (const item of checklist.results) {
      this.log(`  ✓ ${item.check}`, 'gray');
    }
    
    this.log(`✓ ${checklist.summary}`, 'green');
    
    // Mark task complete
    this.taskManager.completeTask(task.id, result.success ? 'Validation passed' : 'Validation failed - manual review needed');
    this.metricsCollector.recordTaskCompletion(task, Date.now() - this.startTime);
  }

  async executeSetupInstructions() {
    this.log('\n[EXECUTE] Running setup instructions from README...', 'cyan');
    
    const buildDir = this.storage.getCurrentTaskDir() + '/build';
    const task = this.taskManager.getAllTasks()[0];
    const executor = new CommandExecutor({
      dryRun: this.options.dryRun,
      timeout: 120000,
      projectSetup: true,
      autoStart: this.options.autoStart
    });
    
    try {
      // Run README commands
      const result = await executor.executeInstructions(buildDir);
      
      if (result.success) {
        this.log(`✓ Setup completed successfully`, 'green');
        if (result.commands.length > 0) {
          this.log(`  → Executed ${result.commands.length} command(s)`, 'gray');
        }
      } else {
        this.log(`✗ Setup failed`, 'red');
        if (result.commands.length > 0) {
          const failedCmd = result.commands.find(c => !c.success);
          if (failedCmd) {
            this.log(`  → Failed at: ${failedCmd.command}`, 'red');
          }
        }
      }
      
      // Save execution report
      await executor.saveExecutionReport(buildDir, result);
      
      // Run project setup (detect stack, generate configs, install deps, start dev server)
      const projectName = task.title.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
      const setupResult = await executor.runProjectSetup(buildDir, projectName);
      
      if (setupResult.setup?.devServer?.success) {
        const url = setupResult.setup.devServer.url || 'http://localhost:5173';
        this.log(`\n🚀 Project ready!`, 'green');
        this.log(`  → Open: ${url}`, 'cyan');
        
        if (setupResult.setup.devServer.alreadyRunning) {
          this.log(`  → (Server was already running)`, 'gray');
        }
      }
      
    } catch (error) {
      this.log(`✗ Execution error: ${error.message}`, 'red');
    }
  }

  async saveFinalMetrics(result) {
    await this.storage.saveMetrics({
      logs: this.logs,
      tokens: {
        total: this.tokenUsage,
        attempts: this.currentAttempt
      },
      latency: Date.now() - this.startTime,
      timeline: this.attemptHistory,
      custom: {
        success: result.success,
        doomLoopDetected: result.doomLoop || false,
        maxAttemptsReached: result.maxAttemptsReached || false,
        budgetExceeded: result.budgetExceeded || false
      }
    });
  }

  displayValidationResults(result) {
    if (result.extractedCode.length > 0) {
      this.log(`  → Extracted ${result.extractedCode.length} code block(s)`, 'gray');
      result.extractedCode.forEach(block => {
        this.log(`    - ${block.filename} (${block.lines} lines)`, 'gray');
      });
    }
    
    if (result.errors.length > 0) {
      this.log(`  → ${result.errors.length} error(s):`, 'red');
      result.errors.slice(0, 5).forEach(err => {
        this.log(`    ✗ ${err.file}:${err.line} - ${err.message.substring(0, 60)}`, 'red');
      });
      if (result.errors.length > 5) {
        this.log(`    ... and ${result.errors.length - 5} more`, 'gray');
      }
    }
    
    if (result.warnings.length > 0) {
      this.log(`  → ${result.warnings.length} warning(s)`, 'yellow');
    }
  }

  checkDoomLoop(currentErrors) {
    if (this.attemptHistory.length < 2) {
      return { isDoomLoop: false };
    }
    
    const lastAttempt = this.attemptHistory[this.attemptHistory.length - 1];
    const prevAttempt = this.attemptHistory[this.attemptHistory.length - 2];
    
    // Check for identical errors
    const lastErrors = lastAttempt.errors.map(e => e.message).sort().join(',');
    const prevErrors = prevAttempt.errors.map(e => e.message).sort().join(',');
    
    if (lastErrors === prevErrors) {
      return {
        isDoomLoop: true,
        reason: 'Same errors recurring'
      };
    }
    
    // Check for flip-flopping
    if (this.attemptHistory.length >= 3) {
      const thirdLast = this.attemptHistory[this.attemptHistory.length - 3];
      const thirdErrors = thirdLast.errors.map(e => e.message).sort().join(',');
      
      if (lastErrors === thirdErrors && lastErrors !== prevErrors) {
        return {
          isDoomLoop: true,
          reason: 'Flip-flopping between states'
        };
      }
    }
    
    return { isDoomLoop: false };
  }

  buildPlanPrompt(task, context) {
    return `Task: ${task.title}
Description: ${task.description}

Please analyze this task and create a plan. Consider:
1. What needs to be built
2. What technologies/libraries are needed
3. What validation strategies should be used
4. Potential challenges

Provide your analysis in a structured format.`;
  }

  buildBuildPrompt(task, description) {
    return `Task: ${task.title}
Description: ${task.description}

Please implement the solution. Provide complete, working code in markdown code blocks.
Make sure to:
1. Include all necessary imports
2. Provide complete implementation
3. Follow best practices
4. Include comments explaining key parts

Output your code with clear file names in comments, e.g.:
\`\`\`javascript
// File: App.js
[code here]
\`\`\``;
  }

  buildFixPrompt(task, code, validation) {
    const errors = validation.errors.map(e => 
      `- ${e.file}:${e.line}: ${e.message}`
    ).join('\n');
    
    return `The following code has validation errors:

## Task
${task.description}

## Current Code
${code}

## Errors
${errors}

Please fix ALL errors and provide the corrected complete code.`;
  }

  printSummary(result) {
    console.log('\n' + '='.repeat(70));
    console.log('📊 Task Summary');
    console.log('='.repeat(70));
    
    console.log(`\nStatus: ${result.success ? '✓ SUCCESS' : '✗ FAILED'}`);
    console.log(`Attempts: ${result.attempt}/${this.options.maxAttempts}`);
    console.log(`Token Usage: ${this.tokenUsage}/${this.options.maxTokens}`);
    console.log(`Total Time: ${((Date.now() - this.startTime) / 1000).toFixed(1)}s`);
    
    if (result.doomLoop) {
      console.log(`⚠️  Doom loop detected: ${result.doomLoop}`);
    }
    
    if (this.options.saveOutput && this.storage.getCurrentTaskDir()) {
      console.log(`\nOutput saved to: ${this.storage.getCurrentTaskDir()}`);
      console.log('  → planning/plan.md');
      console.log('  → build/implementation.md');
      console.log('  → build/code/ (extracted files)');
      console.log('  → metrics/execution.log');
    }
    
    console.log('\n' + '='.repeat(70));
  }

  printSplitTaskSummary() {
    console.log('\n' + '='.repeat(70));
    console.log('📊 Split Task Summary');
    console.log('='.repeat(70));
    
    const successfulSubtasks = this.subtaskResults.filter(r => r.success).length;
    const totalSubtasks = this.subtaskResults.length;
    
    console.log(`\n✓ Task split into ${totalSubtasks} subtasks`);
    console.log(`✓ Successful subtasks: ${successfulSubtasks}/${totalSubtasks}`);
    console.log(`Token Usage: ${this.tokenUsage}/${this.options.maxTokens}`);
    console.log(`Total Time: ${((Date.now() - this.startTime) / 1000).toFixed(1)}s`);
    
    console.log('\nSubtask Results:');
    this.subtaskResults.forEach((result, idx) => {
      const status = result.success ? '✓' : '✗';
      console.log(`  ${status} ${idx + 1}. ${result.title}`);
    });
    
    if (this.options.saveOutput && this.storage.getCurrentTaskDir()) {
      console.log(`\nOutput saved to: ${this.storage.getCurrentTaskDir()}`);
      console.log('  → planning/plan.md (subtask breakdown)');
      console.log('  → build/merged/ (combined implementation)');
      console.log('  → build/code/ (individual subtask files)');
      console.log('  → metrics/execution.log');
    }
    
    console.log('\n' + '='.repeat(70));
  }
}

// Parse command line arguments
const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: {
    'auto-fix': { type: 'boolean', default: true },
    'no-auto-fix': { type: 'boolean' },
    'max-attempts': { type: 'string', default: '3' },
    'max-tokens': { type: 'string', default: '10000' },
    'save': { type: 'boolean', default: true },
    'no-save': { type: 'boolean' },
    'interactive': { type: 'boolean', default: false },
    'output-dir': { type: 'string', default: 'outputs' },
    'execute': { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    'no-start': { type: 'boolean', default: false },
    'help': { type: 'boolean', short: 'h' }
  },
  strict: true,
  allowPositionals: true
});

// Handle --no-* flags
const options = {
  autoFix: values['no-auto-fix'] ? false : values['auto-fix'],
  save: values['no-save'] ? false : values['save'],
  maxAttempts: values['max-attempts'],
  maxTokens: values['max-tokens'],
  interactive: values['interactive'],
  outputDir: values['output-dir'],
  executeSetup: values['execute'],
  dryRun: values['dry-run'],
  autoStart: values['no-start'] ? false : true
};

// Show help
if (values.help || positionals.length === 0) {
  console.log(`
🚀 Ralph GLM-5 Task Orchestrator with Task Splitting

Usage: node ralph-task.js "Your task description" [options]

Options:
  --auto-fix              Enable auto-fix (default: true)
  --no-auto-fix           Disable auto-fix
  --max-attempts N        Max validation attempts (default: 3)
  --max-tokens N          Max token budget (default: 10000)
  --save                  Save output to files (default: true)
  --no-save               Don't save output
  --interactive           Interactive mode
  --output-dir PATH       Output directory (default: outputs)
  --execute               Execute setup instructions from README
  --dry-run               Show commands without executing (with --execute)
  --no-start              Don't auto-start dev server (with --execute)
  -h, --help              Show this help

Features:
  ✓ Auto task splitting - Complex tasks are broken into smaller subtasks
  ✓ Adaptive validation - Multiple validation strategies
  ✓ Auto-fix loop - Automatically fixes validation errors
  ✓ Context management - Manages token budget and context window

Examples:
  node ralph-task.js "Create a React component"
  node ralph-task.js "Build API endpoint" --max-attempts 5
  node ralph-task.js "Fix bug" --no-auto-fix
  node ralph-task.js "Refactor code" --interactive
  node ralph-task.js "Create app" --execute          # Full auto-setup + dev server
  node ralph-task.js "Create app" --execute --dry-run # Preview setup
  node ralph-task.js "Create app" --execute --no-start # Setup without starting

Task Splitting:
  Complex tasks are automatically split into smaller subtasks to avoid
  token limits. Each subtask is processed independently and results are
  merged at the end. This is especially useful for tasks with multiple
  features like "Create a Three.js app with React and animations".
`);
  process.exit(0);
}

const taskDescription = positionals.join(' ');

console.log(`\n📝 Task: ${taskDescription}\n`);

const orchestrator = new RalphTaskOrchestrator(taskDescription, options);
orchestrator.run().catch(err => {
  console.error('\n✗ Fatal error:', err.message);
  process.exit(1);
});
