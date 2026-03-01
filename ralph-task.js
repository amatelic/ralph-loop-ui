#!/usr/bin/env node

/**
 * Ralph GLM-5 Task Orchestrator with Adaptive Validation
 * 
 * Usage:
 *   node ralph-task.js "Your task description"
 *   node ralph-task.js "Your task" --auto-fix --max-attempts 5
 *   node ralph-task.js "Your task" --no-save
 *   node ralph-task.js "Your task" --interactive
 *   node ralph-task.js "Your task" --verbose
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
import { join } from 'path';
import { CommandExecutor } from './src/executor/command-executor.js';
import { ErrorHistoryLogger } from './src/logging/error-logger.js';
import { InteractiveModeManager } from './src/interactive/manager.js';
import { ProgressGenerator } from './src/progress/generator.js';

class RalphTaskOrchestrator {
  constructor(taskDescription, options = {}) {
    this.startTime = Date.now();
    this.taskDescription = taskDescription;
    this.options = {
      saveOutput: options.save !== false,
      autoFix: options.autoFix !== false,
      maxAttempts: parseInt(options.maxAttempts) || 5,
      maxTokens: parseInt(options.maxTokens) || 20000,
      interactive: options.interactive || false,
      verbose: options.verbose || false,
      outputDir: options.outputDir || 'outputs',
      executeSetup: options.executeSetup || false,
      dryRun: options.dryRun || false,
      resumeFrom: parseInt(options.resumeFrom) || null,
      resumeDir: options.resumeDir || null,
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
    this.errorLogger = null; // Will be initialized when storage is ready
    
    // Initialize interactive mode and progress tracking
    this.interactiveManager = new InteractiveModeManager(this);
    this.progressGenerator = null; // Will be initialized when storage is ready
    
    this.logs = [];
    this.tokenUsage = 0;
    this.attemptHistory = [];
    this.currentAttempt = 0;
    this.subtaskResults = [];
    this.currentSubtaskIndex = 0;
    this.subtasks = [];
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

  /**
   * Debug logging (only in verbose mode)
   */
  debug(label, data) {
    if (!this.options.verbose) return;
    
    console.log('\n[DEBUG] ' + '='.repeat(60));
    console.log(`[DEBUG] ${label}`);
    console.log('[DEBUG] ' + '-'.repeat(60));
    
    if (typeof data === 'object') {
      console.log(JSON.stringify(data, null, 2));
    } else {
      console.log(data);
    }
    
    console.log('[DEBUG] ' + '='.repeat(60) + '\n');
  }

  /**
   * Detect project type and language from task description
   */
  detectProjectType(description) {
    const lower = description.toLowerCase();
    
    // Language detection
    const languages = {
      isGo: /\bgo\b|golang|\b\.go\b/i.test(description),
      isSwift: /\bswift\b|\b\.swift\b/i.test(description),
      isJavaScript: /\bjavascript\b|\bjs\b/i.test(description),
      isTypeScript: /\btypescript\b|\bts\b|\.tsx?\b/i.test(description),
    };
    
    // Framework detection
    const frameworks = {
      isReact: lower.includes('react'),
      isTypeScript: lower.includes('typescript') || lower.includes('type script'),
      hasThreeJS: lower.includes('three.js') || lower.includes('threejs') || lower.includes('3d'),
      hasVue: lower.includes('vue'),
      hasAngular: lower.includes('angular'),
    };
    
    return {
      ...languages,
      ...frameworks,
      primaryLanguage: this.determinePrimaryLanguage(languages),
    };
  }

  /**
   * Determine primary language for tooling recommendations
   */
  determinePrimaryLanguage(languages) {
    if (languages.isGo) return 'go';
    if (languages.isSwift) return 'swift';
    if (languages.isTypeScript) return 'typescript';
    if (languages.isJavaScript) return 'javascript';
    return null;
  }

  /**
   * Load tool recommendations for detected language
   */
  loadToolGuide(language) {
    if (!language) return null;
    
    const guides = {
      go: `Recommended Go Tools:
- golangci-lint (comprehensive linting)
- go vet (static analysis)
- go test (testing)
- testify (assertions)
- gofmt (formatting)

Configuration: Create .golangci.yml for production projects.`,
      swift: `Recommended Swift Tools:
- SwiftLint (linting)
- SwiftFormat (formatting)
- XCTest (testing)
- Swift Package Manager

Configuration: Add .swiftlint.yml and .swiftformat files.`,
      typescript: `Recommended TypeScript Tools (as configured):
- ESLint + @typescript-eslint (linting)
- TypeScript compiler (type checking)
- Vitest (testing)
- Knip (unused code detection)

Configuration: Create eslint.config.js, vitest.config.ts, knip.json`,
      javascript: `Recommended JavaScript Tools (as configured):
- ESLint (linting)
- Vitest (testing)
- Knip (unused code detection)

Configuration: Create eslint.config.js, vitest.config.ts, knip.json`,
    };
    
    return guides[language] || null;
  }

  /**
   * Get brief tool summary for interactive mode
   */
  getToolSummary(language) {
    const summaries = {
      go: 'golangci-lint, go vet, and testify',
      swift: 'SwiftLint, SwiftFormat, and XCTest',
      typescript: 'ESLint, TypeScript, Vitest, and Knip',
      javascript: 'ESLint, Vitest, and Knip',
    };
    return summaries[language] || 'standard tools';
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
    this.log(`Interactive mode: ${this.options.interactive ? 'ON' : 'OFF'}`, 'gray');
    if (this.options.resumeFrom) {
      this.log(`Resuming from subtask: ${this.options.resumeFrom}`, 'yellow');
    }
    if (this.options.executeSetup) {
      this.log(`Execute setup: ${this.options.dryRun ? 'DRY RUN' : 'YES'}`, 'gray');
      this.log(`Auto-start server: ${this.options.autoStart ? 'YES' : 'NO'}`, 'gray');
    }
    console.log('');
    
    // Initialize interactive mode if enabled
    if (this.options.interactive) {
      this.log('Initializing interactive mode...', 'cyan');
      this.interactiveManager.init();
    }
    
    // Create output directory if saving
    if (this.options.saveOutput) {
      if (this.options.resumeDir) {
        // Use existing directory when resuming
        await this.storage.setCurrentTaskDir(this.options.resumeDir);
        this.log(`Resuming in directory: ${this.options.resumeDir}`, 'green');
      } else {
        await this.storage.createTaskDirectory(task.description);
        this.log(`Output directory created`, 'green');
      }
      
      // Initialize error logger
      const metricsDir = join(this.storage.getCurrentTaskDir(), 'metrics');
      this.errorLogger = new ErrorHistoryLogger(metricsDir);
      await this.errorLogger.load();
      this.log(`Error history loaded`, 'gray');
      
      // Initialize progress generator
      this.progressGenerator = new ProgressGenerator(this.storage);
    }
    
    // Check if in edit mode
    if (this.options.editMode) {
      return await this.runEditMode(task);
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
        
        // Generate progress file
        if (this.options.saveOutput) {
          await this.generateProgressFile(task, result);
        }
        
        // Print summary
        this.printSummary(result);
      }
      
    } catch (error) {
      this.log(`✗ Task failed: ${error.message}`, 'red');
      throw error;
    } finally {
      // Cleanup interactive mode
      this.interactiveManager.close();
    }
  }

  async runSplitTaskWorkflow(task) {
    // Load state if resuming
    let subtasks;
    if (this.options.resumeFrom && this.options.resumeDir) {
      const state = await this.loadState();
      if (state) {
        subtasks = state.subtasks;
        this.subtaskResults = state.subtaskResults || [];
        this.tokenUsage = state.tokenUsage || 0;
        this.log(`✓ Loaded previous state with ${this.subtaskResults.length} completed subtasks`, 'green');
      }
    }
    
    // Split task into subtasks if not resuming
    const isResuming = !!(this.options.resumeFrom && this.options.resumeDir);
    if (!subtasks) {
      subtasks = await this.taskSplitter.splitTask(task.description, { isResuming });
    }
    
    this.subtasks = subtasks;
    
    this.log(`✓ Task split into ${subtasks.length} subtasks:\n`, 'green');
    subtasks.forEach((subtask, idx) => {
      const status = this.subtaskResults[idx]?.success ? '✓' : 
                     this.subtaskResults[idx] ? '✗' : '○';
      this.log(`  ${status} ${idx + 1}. ${subtask.title}`, 'cyan');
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
    
    // Calculate starting index
    const startIndex = this.options.resumeFrom ? this.options.resumeFrom - 1 : 0;
    if (startIndex > 0) {
      this.log(`Resuming from subtask ${startIndex + 1}...`, 'yellow');
    }
    
    // Execute each subtask
    for (let i = startIndex; i < subtasks.length; i++) {
      this.currentSubtaskIndex = i;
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
        
        // Process response for interactive questions
        if (this.options.interactive && planResponse.content) {
          const processed = await this.interactiveManager.processResponse(planResponse.content);
          if (processed.hasQuestions) {
            planResponse.content = processed.content;
            this.log(`  → User provided clarifications (${processed.userAnswers.length} answers)`, 'green');
          }
        }
        
        // Build-Verify-Fix for this subtask
        const result = await this.runBuildVerifyFixLoop(subtaskObj, i + 1);
        
        // Update or add result
        const resultData = {
          id: subtask.id,
          title: subtask.title,
          code: result.code,
          files: result.files || [],
          validation: result.validation,
          success: result.validation?.passed || false
        };
        
        if (i < this.subtaskResults.length) {
          this.subtaskResults[i] = resultData;
        } else {
          this.subtaskResults.push(resultData);
        }
        
        this.taskManager.completeTask(subtaskObj.id, { passed: result.validation?.passed });
        
        // Save state after each subtask
        await this.saveState();
        
      } catch (error) {
        this.log(`  ✗ Subtask failed: ${error.message}`, 'red');
        const resultData = {
          id: subtask.id,
          title: subtask.title,
          code: '',
          files: [],
          validation: { passed: false, errors: [error.message] },
          success: false
        };
        
        if (i < this.subtaskResults.length) {
          this.subtaskResults[i] = resultData;
        } else {
          this.subtaskResults.push(resultData);
        }
        
        // Save state even on failure
        await this.saveState();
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
    
    // Generate progress file
    if (this.options.saveOutput) {
      await this.generateProgressFile(task, {
        code: mergedResult.code,
        validation: mergedResult.validation,
        isMerged: true,
        success: this.subtaskResults.some(r => r.success)
      });
    }
    
    // Print summary
    this.printSplitTaskSummary();
  }
  
  async saveState() {
    if (!this.options.saveOutput || !this.storage?.getCurrentTaskDir()) {
      return;
    }
    
    const state = {
      taskDescription: this.taskDescription,
      subtasks: this.subtasks,
      subtaskResults: this.subtaskResults,
      currentSubtaskIndex: this.currentSubtaskIndex,
      tokenUsage: this.tokenUsage,
      timestamp: new Date().toISOString()
    };
    
    try {
      const { writeFile } = await import('fs/promises');
      const { join } = await import('path');
      await writeFile(
        join(this.storage.getCurrentTaskDir(), 'state.json'),
        JSON.stringify(state, null, 2),
        'utf8'
      );
    } catch (error) {
      this.log(`  ⚠️  Failed to save state: ${error.message}`, 'gray');
    }
  }
  
  async loadState() {
    if (!this.options.resumeDir) {
      return null;
    }
    
    try {
      const { readFile } = await import('fs/promises');
      const { join } = await import('path');
      const statePath = join(this.options.resumeDir, 'state.json');
      const data = await readFile(statePath, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      this.log(`  ⚠️  Failed to load state: ${error.message}`, 'gray');
      return null;
    }
  }

  async runPlanningPhase(task) {
    this.log('[PLAN] Analyzing task requirements...', 'blue');
    
    // Detect project type and language
    const projectType = this.detectProjectType(task.description);
    
    // Load tool guide if language detected
    const toolGuide = this.loadToolGuide(projectType.primaryLanguage);
    if (toolGuide) {
      this.log(`  → Detected ${projectType.primaryLanguage} project`, 'cyan');
      this.log(`  → Loading tool recommendations`, 'gray');
    }
    
    // Check if clarification is needed in interactive mode
    if (this.options.interactive) {
      const clarification = await this.interactiveManager.checkClarificationNeeded(task.description);
      if (clarification) {
        this.log(`  → Clarification received: ${clarification.context}`, 'cyan');
        // Append clarification to task description for context
        task.description += `\n\n[Additional Context: ${clarification.context}]`;
      }
      
      // Ask about tools in interactive mode
      if (projectType.primaryLanguage && toolGuide) {
        const toolAnswer = await this.interactiveManager.askUser(
          `I detected a ${projectType.primaryLanguage} project. Would you like me to configure ${this.getToolSummary(projectType.primaryLanguage)}?`,
          ['Yes, configure all recommended tools', 'Let me customize', 'No tools needed']
        );
        
        if (toolAnswer && !toolAnswer.includes('No')) {
          task.description += `\n\n[Tool Configuration: ${toolAnswer}]\n${toolGuide}`;
          this.log(`  → Tool configuration added to task`, 'green');
        }
      }
    } else {
      // Auto-append tool guide in non-interactive mode if language detected
      if (toolGuide) {
        task.description += `\n\n[Recommended Tools for ${projectType.primaryLanguage}]:\n${toolGuide}`;
      }
    }
    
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
    
    // Process response for interactive questions
    if (this.options.interactive && planResponse.content) {
      const processed = await this.interactiveManager.processResponse(planResponse.content);
      if (processed.hasQuestions) {
        planResponse.content = processed.content;
        this.log(`  → User provided clarifications (${processed.userAnswers.length} answers)`, 'green');
      }
    }
    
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

  async runBuildVerifyFixLoop(task, subtaskIndex = null) {
    this.log('\n[BUILD] Starting Build-Verify-Fix loop...', 'yellow');
    
    let currentCode = null;
    let success = false;
    let finalResult = null;
    
    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt++) {
      this.currentAttempt = attempt;
      this.log(`\n--- Attempt ${attempt}/${this.options.maxAttempts} ---`, 'cyan');
      
      // Detect project type from task description
      const projectType = this.detectProjectType(task.description);
      if (attempt === 1 && projectType.isTypeScript) {
        this.log(`Detected TypeScript project (React: ${projectType.isReact}, Three.js: ${projectType.hasThreeJS})`, 'cyan');
      }
      
      // Get implementation from GLM-5 (or fix if not first attempt)
      let response;
      if (attempt === 1) {
        this.log('Generating initial implementation...', 'gray');
        const buildPrompt = await this.buildBuildPrompt(task, task.description, projectType);
        response = await this.glm5Client.generateCompletion(buildPrompt, { phase: 'build' });
      } else {
        this.log('Requesting fix from GLM-5...', 'gray');
        const fixPrompt = this.buildFixPrompt(task, currentCode, finalResult.validation);
        response = await this.glm5Client.generateCompletion(fixPrompt, { phase: 'fix' });
      }
      
      this.tokenUsage += response.tokens.total;
      
      // Process response for interactive questions in planning/build phases
      if (this.options.interactive && response.content) {
        const processed = await this.interactiveManager.processResponse(response.content);
        if (processed.hasQuestions) {
          response.content = processed.content;
          this.log(`  → User provided clarifications (${processed.userAnswers.length} answers)`, 'green');
        }
      }
      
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
        const versionTag = subtaskIndex !== null 
          ? `${subtaskIndex}.${attempt}` 
          : (attempt > 1 ? attempt : null);
        
        await this.storage.saveBuild({
          implementation: currentCode,
          codeFiles: validationResult.extractedCode,
          verification: {
            passed: validationResult.passed,
            errors: validationResult.errors,
            warnings: validationResult.warnings,
            attempt,
            subtaskIndex
          }
        }, versionTag);
        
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

  /**
   * Generate progress file with task learnings
   */
  async generateProgressFile(task, result) {
    if (!this.progressGenerator) {
      this.log('Progress generator not initialized, skipping...', 'gray');
      return;
    }

    try {
      this.log('Generating progress file...', 'cyan');
      
      const progressData = {
        taskDescription: this.taskDescription,
        taskTitle: task.title,
        subtaskResults: this.subtaskResults,
        conversationHistory: this.interactiveManager.getConversationHistory(),
        tokenUsage: this.tokenUsage,
        totalTime: Date.now() - this.startTime,
        startTime: this.startTime,
        logs: this.logs
      };
      
      const progressPath = await this.progressGenerator.generate(progressData);
      
      if (progressPath) {
        this.log(`✓ Progress file saved: ${progressPath}`, 'green');
      }
    } catch (error) {
      this.log(`⚠️  Failed to generate progress file: ${error.message}`, 'yellow');
    }
  }

  /**
   * Validate that edited file is complete and not truncated
   */
  async validateFileCompleteness(filePath, originalContent) {
    const { readFile } = await import('fs/promises');
    const content = await readFile(filePath, 'utf8');
    
    const lines = content.split('\n');
    const originalLines = originalContent.split('\n');
    const trimmed = content.trim();
    
    // Check 1: File ends with expected closing tags
    const expectedEndings = ['</html>', '</body>', '</script>', '</div>', '})', '];'];
    const hasProperEnding = expectedEndings.some(ending => 
      trimmed.toLowerCase().endsWith(ending.toLowerCase())
    );
    
    // Check 2: Last line appears complete
    const lastLine = lines[lines.length - 1] || '';
    const lastLineComplete = 
      lastLine.trim().length === 0 ||
      lastLine.includes(';') ||
      lastLine.includes('}') ||
      lastLine.includes(']') ||
      lastLine.includes(')') ||
      lastLine.includes('</') ||
      lastLine.includes('/>') ||
      lastLine.startsWith('//') ||
      lastLine.startsWith('*') ||
      lastLine.startsWith(' *');
    
    // Check 3: Line count is reasonable (allow 90% of original or at least 50 lines, max 5x for large additions)
    const minExpectedLines = Math.max(50, Math.floor(originalLines.length * 0.9));
    const maxExpectedLines = Math.floor(originalLines.length * 5); // Allow up to 5x for large additions like pixel data
    const hasReasonableLineCount = lines.length >= minExpectedLines && lines.length <= maxExpectedLines;
    
    // Check 4: No obvious truncation markers (only standalone [...] or [truncated] markers)
    const hasTruncationMarker = /\[\.\.\.\]|\[truncated\]|\[cut off\]|\[incomplete\]/i.test(content);
    
    // Check 5: Missing expected endings from original
    const missingEndings = expectedEndings.filter(ending => {
      const hadEnding = originalContent.toLowerCase().includes(ending.toLowerCase());
      const hasEnding = content.toLowerCase().includes(ending.toLowerCase());
      return hadEnding && !hasEnding;
    });
    
    const isComplete = hasProperEnding && 
                       lastLineComplete && 
                       hasReasonableLineCount && 
                       !hasTruncationMarker &&
                       missingEndings.length === 0;
    
    return {
      isComplete,
      lineCount: lines.length,
      originalLineCount: originalLines.length,
      expectedLines: originalLines.length,
      lastLineSnippet: lastLine.substring(0, 50),
      missingEndings,
      checks: {
        hasProperEnding,
        lastLineComplete,
        hasReasonableLineCount,
        hasTruncationMarker
      }
    };
  }

  /**
   * Run in edit mode - modify existing file instead of creating new project
   */
  async runEditMode(task) {
    const filePath = this.options.editFile;
    const maxRetries = 3;
    let attempt = 0;
    let success = false;
    let lastError = null;
    
    if (!filePath) {
      this.log('✗ Edit mode requires --file PATH', 'red');
      throw new Error('No file specified for edit mode. Use --file PATH');
    }
    
    this.log('\n' + '='.repeat(70), 'cyan');
    this.log('📝 EDIT MODE - Modifying existing file', 'cyan');
    this.log('='.repeat(70), 'cyan');
    this.log(`File: ${filePath}`, 'cyan');
    this.log(`Task: ${task.description}`, 'gray');
    this.log(`Max retries: ${maxRetries}`, 'gray');
    console.log('');
    
    try {
      // Read existing file (outside retry loop)
      const { readFile, writeFile } = await import('fs/promises');
      const { existsSync } = await import('fs');
      
      if (!existsSync(filePath)) {
        throw new Error(`File not found: ${filePath}`);
      }
      
      this.log(`Reading file...`, 'gray');
      const originalContent = await readFile(filePath, 'utf8');
      this.log(`✓ File loaded (${originalContent.length} chars, ${originalContent.split('\n').length} lines)`, 'green');
      
      // Retry loop
      while (attempt < maxRetries && !success) {
        attempt++;
        this.log(`\n--- Edit Attempt ${attempt}/${maxRetries} ---`, 'cyan');
        
        try {
          // Build edit prompt with retry context if needed
          let editPrompt = `You are editing an existing file. Please modify it according to the task below.`;
          
          if (attempt > 1 && lastError) {
            editPrompt += `\n\n⚠️  IMPORTANT: Previous attempt failed because: ${lastError}\nPlease ensure the file is COMPLETE and not truncated. Include all closing tags and complete all statements.`;
          }
          
          editPrompt += `\n\n## Task\n${task.description}\n\n## Current File Content\n\`\`\`\n${originalContent}\n\`\`\`\n\n## Instructions\n1. Modify the file to complete the task\n2. Return the COMPLETE updated file content\n3. Do not include any explanations, only the code\n4. Preserve the file structure and existing functionality unless instructed otherwise\n5. Make minimal necessary changes\n6. CRITICAL: Ensure the file ends with proper closing tags (</html>, </body>, etc.)\n7. CRITICAL: Do not truncate the file - include all content to the very end\n\n## Output\nProvide the complete updated file content in a code block:`;

          // Send to GLM-5
          this.log('Sending to GLM-5 for modification...', 'blue');
          const response = await this.glm5Client.generateCompletion(editPrompt, { 
            phase: 'build',
            maxTokens: 8000
          });
          
          this.tokenUsage += response.tokens.total;
          this.log(`✓ Received modified content (${response.tokens.total} tokens)`, 'green');
          
          // Extract code from response
          let modifiedContent = response.content;
          const codeBlockMatch = modifiedContent.match(/```[\w]*\n?([\s\S]*?)```/);
          if (codeBlockMatch) {
            modifiedContent = codeBlockMatch[1].trim();
          }
          
          // Write back to file
          this.log('Writing changes to file...', 'blue');
          await writeFile(filePath, modifiedContent, 'utf8');
          this.log(`✓ File written`, 'green');
          
          // VALIDATE FILE COMPLETENESS
          this.log('Validating file completeness...', 'gray');
          const validation = await this.validateFileCompleteness(filePath, originalContent);
          
          if (!validation.isComplete) {
            this.log(`⚠️  File appears incomplete:`, 'yellow');
            this.log(`  Lines: ${validation.lineCount} (original: ${validation.originalLineCount}, expected: ${Math.max(50, Math.floor(validation.originalLineCount * 0.9))}-${Math.floor(validation.originalLineCount * 1.5)})`, 'gray');
            this.log(`  Last line: "${validation.lastLineSnippet}..."`, 'gray');
            if (validation.missingEndings.length > 0) {
              this.log(`  Missing endings: ${validation.missingEndings.join(', ')}`, 'gray');
            }
            // Show which checks failed
            if (!validation.checks.hasProperEnding) this.log(`  ✗ Missing proper ending tag`, 'gray');
            if (!validation.checks.lastLineComplete) this.log(`  ✗ Last line appears truncated`, 'gray');
            if (!validation.checks.hasReasonableLineCount) this.log(`  ✗ Line count out of expected range`, 'gray');
            if (validation.checks.hasTruncationMarker) this.log(`  ✗ Found truncation markers in content`, 'gray');
            
            lastError = `File incomplete: ${validation.missingEndings.length > 0 ? 'missing ' + validation.missingEndings.join(', ') : (!validation.checks.hasProperEnding ? 'missing proper ending' : (!validation.checks.lastLineComplete ? 'last line truncated' : 'line count mismatch'))}`;
            
            if (attempt < maxRetries) {
              this.log(`  → Retrying with explicit completeness instruction...`, 'cyan');
              continue; // Retry loop
            } else {
              throw new Error(`File incomplete after ${maxRetries} attempts. ${lastError}`);
            }
          }
          
          this.log(`✓ File validated (${validation.lineCount} lines, complete)`, 'green');
          success = true;
          
          // Save backup if output directory exists
          if (this.options.saveOutput && this.storage && this.storage.getCurrentTaskDir()) {
            const backupPath = `${this.storage.getCurrentTaskDir()}/edit-backup-${Date.now()}.txt`;
            await writeFile(backupPath, `ORIGINAL:\n\n${originalContent}\n\n\nMODIFIED:\n\n${modifiedContent}`, 'utf8');
            this.log(`✓ Backup saved: ${backupPath}`, 'gray');
          }
          
        } catch (error) {
          lastError = error.message;
          if (attempt >= maxRetries) {
            throw error;
          }
          this.log(`⚠️  Attempt ${attempt} failed: ${error.message}`, 'yellow');
        }
      }
      
      // Execute setup if requested
      if (this.options.executeSetup) {
        this.log('\nExecuting setup...', 'cyan');
        try {
          const buildDir = filePath.substring(0, filePath.lastIndexOf('/'));
          const executor = new CommandExecutor({
            dryRun: this.options.dryRun,
            timeout: 120000,
            projectSetup: true,
            autoStart: this.options.autoStart
          });
          
          const result = await executor.executeInstructions(buildDir);
          if (result.success) {
            this.log(`✓ Setup completed`, 'green');
          } else {
            this.log(`⚠️  Setup had issues`, 'yellow');
          }
        } catch (error) {
          this.log(`⚠️  Setup error: ${error.message}`, 'yellow');
        }
      }
      
      // Print summary
      console.log('\n' + '='.repeat(70));
      console.log('📊 Edit Summary');
      console.log('='.repeat(70));
      console.log(`\nFile: ${filePath}`);
      console.log(`Original: ${originalContent.length} characters`);
      console.log(`Attempts: ${attempt}/${maxRetries}`);
      console.log(`Token Usage: ${this.tokenUsage}`);
      console.log(`Status: ✓ SUCCESS`);
      console.log('\n' + '='.repeat(70));
      
    } catch (error) {
      this.log(`✗ Edit failed: ${error.message}`, 'red');
      throw error;
    } finally {
      this.interactiveManager.close();
    }
  }

  async displayValidationResults(result, context = {}) {
    // Defensive: ensure arrays exist
    const extractedCode = result.extractedCode || [];
    const errors = result.errors || [];
    const warnings = result.warnings || [];
    
    // Debug logging
    this.debug('Validation Result Structure', {
      passed: result.passed,
      errorCount: errors.length,
      warningCount: warnings.length,
      codeBlockCount: extractedCode.length,
      strategies: Object.keys(result.strategies || {})
    });
    
    if (extractedCode.length > 0) {
      this.log(`  → Extracted ${extractedCode.length} code block(s)`, 'gray');
      extractedCode.forEach(block => {
        this.log(`    - ${block.filename} (${block.lines} lines)`, 'gray');
      });
    }
    
    if (errors.length > 0) {
      this.log(`  → ${errors.length} error(s):`, 'red');
      errors.slice(0, 5).forEach((err, idx) => {
        const file = err.file || 'unknown';
        const line = err.line || '?';
        const message = (err.message || '').substring(0, 60);
        this.log(`    ✗ ${file}:${line} - ${message}`, 'red');
        
        // Log to error history
        if (this.errorLogger) {
          this.errorLogger.logError(err, {
            attempt: context.attempt || this.currentAttempt,
            phase: context.phase || 'validation',
            strategy: context.strategy || null,
            task: this.taskDescription
          }).catch(() => {});
        }
      });
      if (errors.length > 5) {
        this.log(`    ... and ${errors.length - 5} more`, 'gray');
      }
    }
    
    if (warnings.length > 0) {
      this.log(`  → ${warnings.length} warning(s)`, 'yellow');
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

  async buildBuildPrompt(task, description, projectType = {}) {
    const isReact = task.description.toLowerCase().includes('react');
    const isTypeScript = task.description.toLowerCase().includes('typescript') || 
                         task.description.toLowerCase().includes('type script');
    const isThreeJS = task.description.toLowerCase().includes('three.js') || 
                      task.description.toLowerCase().includes('threejs') ||
                      task.description.toLowerCase().includes('3d');
    
    let languageInstruction = '';
    let fileExtension = '';
    
    if (isTypeScript) {
      languageInstruction = `
**CRITICAL: Use TypeScript ONLY - NO JavaScript files allowed!**

File Extension Rules:
- React components (JSX): MUST use .tsx extension (e.g., App.tsx, components/Earth.tsx)
- TypeScript utilities/hooks: MUST use .ts extension (e.g., utils.ts, types.ts)
- NEVER generate .js or .jsx files - these will cause build failures
- NEVER mix .ts and .js files with the same name

Setup the project backbone FIRST:
1. Create src/main.tsx - React entry point
2. Create src/App.tsx - Main app component  
3. Then create child components`;
      fileExtension = 'tsx';
    } else {
      languageInstruction = `
Use consistent file extensions throughout.
React components should use .jsx extension.
Never mix different file extensions for the same component.`;
      fileExtension = 'jsx';
    }

    // Add context when resuming
    let resumeContext = '';
    if (this.options.resumeDir && this.storage?.manifest) {
      const activeFiles = this.storage.manifest.getActiveFiles();
      const deletedFiles = this.storage.manifest.getDeletedFiles().slice(-5);
      
      if (activeFiles.length > 0) {
        resumeContext = `

========================================
📁 EXISTING PROJECT CONTEXT (Resuming)
========================================

Active Files (${activeFiles.length}):
${activeFiles.map(f => `- ${f}`).join('\n')}

${deletedFiles.length > 0 ? `Recently Deleted Files:
${deletedFiles.map(d => `- ${d.filepath} (${d.reason})`).join('\n')}

` : ''}You can:
- Modify existing files (provide full updated content)
- Delete files: "DELETE: src/OldFile.tsx (reason)"
- Add new files
- Refactor/reorganize structure

========================================
`;
      }
    }

    return `Task: ${task.title}
Description: ${task.description}

${languageInstruction}

Project Type: ${isReact ? 'React' : 'Vanilla'} ${isThreeJS ? '+ Three.js' : ''} ${isTypeScript ? '+ TypeScript' : ''}

CRITICAL - DO NOT GENERATE:
- index.html (will be auto-generated with correct paths)
- package.json (will be auto-generated with correct dependencies)
- vite.config.${fileExtension === 'tsx' ? 'ts' : 'js'} (will be auto-generated)
- tsconfig.json (will be auto-generated)

ONLY generate source files in src/ directory!
${resumeContext}

Please implement the solution. Provide complete, working code in markdown code blocks.
Make sure to:
1. Include all necessary imports
2. Provide complete implementation
3. Follow best practices
4. Include comments explaining key parts
5. Use consistent file naming (ALL files must be ${fileExtension} extension)
6. CRITICAL: Do NOT generate index.html, package.json, or config files - only source files!

Output your code with clear file names in comments, e.g.:
\`\`\`typescript
// File: src/App.${fileExtension}
[code here]
\`\`\`

\`\`\`typescript
// File: src/components/Earth.${fileExtension}
[code here]
\`\`\``;
  }

  buildFixPrompt(task, code, validation) {
    // Defensive: ensure validation.errors exists and is an array
    const errors = (validation?.errors || []).map(e => 
      `- ${e.file}:${e.line}: ${e.message}`
    ).join('\n');
    
    const warnings = (validation?.warnings || []).map(w => 
      `- ${w.file || 'general'}: ${w.message}`
    ).join('\n');
    
    return `The following code has validation errors:

## Task
${task.description}

## Current Code
${code}

## Errors
${errors || 'No specific errors provided'}

${warnings ? `## Warnings\n${warnings}\n` : ''}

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
      console.log('  → PROGRESS.md (reusable skill documentation)');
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
      console.log('  → PROGRESS.md (reusable skill documentation)');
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
    'max-tokens': { type: 'string', default: '20000' },
    'save': { type: 'boolean', default: true },
    'no-save': { type: 'boolean' },
    'interactive': { type: 'boolean', default: false },
    'output-dir': { type: 'string', default: 'outputs' },
    'execute': { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    'no-start': { type: 'boolean', default: false },
    'resume-from': { type: 'string' },
    'resume-dir': { type: 'string' },
    'verbose': { type: 'boolean', default: false },
    'edit': { type: 'boolean', default: false },
    'file': { type: 'string' },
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
  autoStart: values['no-start'] ? false : true,
  resumeFrom: values['resume-from'],
  resumeDir: values['resume-dir'],
  verbose: values['verbose'],
  editMode: values['edit'],
  editFile: values['file']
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
  --max-tokens N          Max token budget (default: 20000)
  --save                  Save output to files (default: true)
  --no-save               Don't save output
  --interactive           Interactive mode
  --verbose               Enable verbose/debug logging
  --output-dir PATH       Output directory (default: outputs)
  --execute               Execute setup instructions from README
  --dry-run               Show commands without executing (with --execute)
  --no-start              Don't auto-start dev server (with --execute)
  --resume-from N         Resume from subtask N (requires --resume-dir)
  --resume-dir PATH       Path to previous output directory to resume from
  --edit                  Edit mode - modify existing file instead of creating new project
  --file PATH             Path to file to edit (required with --edit)
  -h, --help              Show this help

Features:
  ✓ Auto task splitting - Complex tasks are broken into smaller subtasks
  ✓ Adaptive validation - Multiple validation strategies
  ✓ Auto-fix loop - Automatically fixes validation errors
  ✓ Context management - Manages token budget and context window
  ✓ Resume capability - Continue from failed subtasks
  ✓ Interactive mode - Two-way conversation with the agent
  ✓ Progress tracking - Auto-generates reusable skill documentation

Examples:
  # Basic usage
  node ralph-task.js "Create a React component"
  node ralph-task.js "Build API endpoint" --max-attempts 5
  node ralph-task.js "Fix bug" --no-auto-fix
  
  # Interactive mode (agent asks clarifying questions)
  node ralph-task.js "Create a todo app" --interactive
  # The agent will ask about tech stack, features, etc.
  
  # Auto-setup (run the generated project)
  node ralph-task.js "Create app" --execute          # Full auto-setup + dev server
  node ralph-task.js "Create app" --execute --dry-run # Preview setup
  node ralph-task.js "Create app" --execute --no-start # Setup without starting
  
  # Resume from a failed subtask
  node ralph-task.js "Create a Three.js planet app" \\
    --resume-from 2 \\
    --resume-dir outputs/2026-02-23T10-59-41_create-a-threejs-and-react-animation-of-a-planet-w
  
  # Edit existing file
  node ralph-task.js "Update function to use async/await" --edit --file src/api.js
  node ralph-task.js "Fix bug in component" --edit --file components/Button.tsx --execute

Task Splitting:
  Complex tasks are automatically split into smaller subtasks to avoid
  token limits. Each subtask is processed independently and results are
  merged at the end. This is especially useful for tasks with multiple
  features like "Create a Three.js app with React and animations".
  
  State is saved after each subtask, allowing you to resume if one fails.
  Use --resume-from N to restart from a specific subtask number.
`);
  process.exit(0);
}

// Validate resume options
if (options.resumeFrom && !options.resumeDir) {
  console.error('\n✗ Error: --resume-from requires --resume-dir');
  console.error('   Usage: node ralph-task.js "task" --resume-from 2 --resume-dir outputs/...');
  process.exit(1);
}

if (options.resumeDir && !options.resumeFrom) {
  console.log('\n⚠️  Warning: --resume-dir specified without --resume-from');
  console.log('   Will check for existing state and resume from last completed subtask.');
}

// Validate edit mode options
if (options.editMode && !options.editFile) {
  console.error('\n✗ Error: --edit requires --file PATH');
  console.error('   Usage: node ralph-task.js "task" --edit --file /path/to/file');
  process.exit(1);
}

const taskDescription = positionals.join(' ');

console.log(`\n📝 Task: ${taskDescription}\n`);

const orchestrator = new RalphTaskOrchestrator(taskDescription, options);
orchestrator.run().catch(err => {
  console.error('\n✗ Fatal error:', err.message);
  process.exit(1);
});
