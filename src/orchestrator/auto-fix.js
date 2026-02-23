/**
 * Auto-Fix Orchestrator
 * Implements the Ralph loop with adaptive validation and auto-fix
 */

import { StorageManager } from '../storage/manager.js';
import { ValidationEngine } from '../validation/engine.js';
import { GLM5Client } from '../glm5-client.js';
import { MetricsCollector } from '../harness/middleware.js';

export class AutoFixOrchestrator {
  constructor(options = {}) {
    this.options = {
      maxAttempts: 3,
      maxTokens: 10000,
      enableAutoFix: true,
      interactive: false,
      ...options
    };
    
    this.storage = new StorageManager(options.outputDir);
    this.validation = new ValidationEngine();
    this.glm5 = new GLM5Client();
    this.metrics = new MetricsCollector();
    
    this.attemptHistory = [];
    this.tokenUsage = 0;
    this.currentAttempt = 0;
  }

  /**
   * Main orchestration method
   */
  async orchestrate(task, initialResponse) {
    // Create output directory
    await this.storage.createTaskDirectory(task.title || task.description.substring(0, 50));
    
    // Save initial planning
    await this.storage.savePlanning({
      plan: initialResponse.plan,
      strategy: initialResponse.strategy,
      phase: 'planning',
      context: initialResponse.context
    });
    
    // Start the build-verify-fix loop
    let currentCode = initialResponse.implementation;
    let success = false;
    let finalResult = null;
    
    this.log('Starting Build-Verify-Fix loop...');
    
    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt++) {
      this.currentAttempt = attempt;
      this.log(`\n--- Attempt ${attempt}/${this.options.maxAttempts} ---`);
      
      // Validate current code
      const validationResult = await this.validation.validate(
        currentCode,
        task.description,
        { availableDependencies: task.dependencies || [] }
      );
      
      // Save validation history
      await this.storage.saveValidationHistory({
        attempt,
        passed: validationResult.passed,
        errors: validationResult.errors,
        warnings: validationResult.warnings,
        strategies: Object.keys(validationResult.strategies)
      });
      
      // Check for doom loop
      const doomCheck = this.checkDoomLoop(validationResult.errors);
      if (doomCheck.isDoomLoop) {
        this.log(`⚠️  Doom loop detected: ${doomCheck.reason}`);
        
        if (this.options.interactive) {
          const shouldContinue = await this.promptUser('Continue anyway? (y/n): ');
          if (!shouldContinue) {
            break;
          }
        } else {
          this.log('Switching to manual mode. Saving current version.');
          break;
        }
      }
      
      // Check budget
      if (this.tokenUsage > this.options.maxTokens) {
        this.log(`⚠️  Token budget exceeded (${this.tokenUsage}/${this.options.maxTokens})`);
        break;
      }
      
      if (validationResult.passed) {
        this.log('✓ Validation passed!');
        success = true;
        finalResult = {
          code: currentCode,
          validation: validationResult,
          attempt
        };
        break;
      }
      
      // Validation failed - need to fix
      this.log(`✗ Validation failed with ${validationResult.errors.length} error(s)`);
      
      if (!this.options.enableAutoFix) {
        this.log('Auto-fix disabled. Saving current version.');
        finalResult = {
          code: currentCode,
          validation: validationResult,
          attempt,
          aborted: true
        };
        break;
      }
      
      // Generate fix prompt
      const fixPrompt = this.buildFixPrompt(task, currentCode, validationResult);
      
      // Call GLM-5 for fix
      this.log('Requesting fix from GLM-5...');
      const fixResponse = await this.glm5.generateCompletion(fixPrompt, { phase: 'fix' });
      
      // Track token usage
      this.tokenUsage += fixResponse.tokens.total;
      this.log(`  → Used ${fixResponse.tokens.total} tokens (total: ${this.tokenUsage})`);
      
      // Extract new code
      const newCode = this.extractImplementation(fixResponse.content);
      
      // Save this version
      await this.storage.saveBuild({
        implementation: newCode,
        codeFiles: validationResult.extractedCode,
        verification: {
          passed: false,
          errors: validationResult.errors,
          attempt
        }
      }, attempt);
      
      // Save version metadata
      await this.storage.saveVersionMetadata(attempt, {
        errors: validationResult.errors.map(e => e.message),
        tokens: fixResponse.tokens,
        latency: fixResponse.latency
      });
      
      // Update for next iteration
      currentCode = newCode;
      this.attemptHistory.push({
        attempt,
        errors: validationResult.errors,
        code: currentCode
      });
    }
    
    // Save final result
    if (finalResult) {
      await this.storage.saveBuild({
        implementation: finalResult.code,
        codeFiles: finalResult.validation?.extractedCode || [],
        verification: {
          passed: finalResult.validation?.passed || false,
          errors: finalResult.validation?.errors || [],
          attempt: finalResult.attempt
        }
      });
      
      // Save metrics
      await this.storage.saveMetrics({
        logs: this.logs || [],
        tokens: {
          total: this.tokenUsage,
          attempts: this.currentAttempt
        },
        latency: Date.now() - this.startTime,
        timeline: this.attemptHistory,
        custom: {
          success,
          doomLoopDetected: this.checkDoomLoop([]).isDoomLoop
        }
      });
    }
    
    return {
      success,
      finalResult,
      attempts: this.currentAttempt,
      outputDir: this.storage.getCurrentTaskDir(),
      tokenUsage: this.tokenUsage
    };
  }

  /**
   * Check for doom loop patterns
   */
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
        reason: 'Same errors recurring across attempts'
      };
    }
    
    // Check for flip-flopping (A→B→A pattern)
    if (this.attemptHistory.length >= 3) {
      const thirdLast = this.attemptHistory[this.attemptHistory.length - 3];
      const thirdErrors = thirdLast.errors.map(e => e.message).sort().join(',');
      
      if (lastErrors === thirdErrors && lastErrors !== prevErrors) {
        return {
          isDoomLoop: true,
          reason: 'Flip-flopping between error states'
        };
      }
    }
    
    // Check for error count not decreasing
    const errorCounts = this.attemptHistory.map(a => a.errors.length);
    const notImproving = errorCounts.slice(-3).every((count, i, arr) => 
      i === 0 || count >= arr[i-1]
    );
    
    if (notImproving && this.attemptHistory.length >= 3) {
      return {
        isDoomLoop: true,
        reason: 'Error count not improving over last 3 attempts'
      };
    }
    
    return { isDoomLoop: false };
  }

  /**
   * Build fix prompt for GLM-5
   */
  buildFixPrompt(task, code, validationResult) {
    const errors = validationResult.errors.map(e => 
      `- ${e.file}:${e.line}: ${e.message}`
    ).join('\n');
    
    return `The following code has validation errors that need to be fixed:

## Task
${task.description}

## Current Code
\`\`\`
${code}
\`\`\`

## Validation Errors
${errors}

## Instructions
Please fix ALL the errors above. Provide the complete corrected code.
Make sure to:
1. Fix every error listed
2. Maintain the original functionality
3. Follow best practices
4. Test your changes mentally before responding

Provide the corrected code in markdown code blocks.`;
  }

  /**
   * Extract implementation from GLM-5 response
   */
  extractImplementation(content) {
    // If content contains code blocks, extract them
    const codeBlockMatch = content.match(/```[\s\S]*?```/);
    if (codeBlockMatch) {
      return content;
    }
    
    // Otherwise, wrap the whole thing
    return content;
  }

  /**
   * Log messages (and save to file if storage is ready)
   */
  log(message) {
    console.log(message);
    
    if (!this.logs) {
      this.logs = [];
    }
    this.logs.push(`[${new Date().toISOString()}] ${message}`);
    
    // Also append to file if storage is initialized
    if (this.storage?.getCurrentTaskDir()) {
      this.storage.appendToLog(message).catch(() => {
        // Ignore errors during logging
      });
    }
  }

  /**
   * Interactive prompt (if interactive mode enabled)
   */
  async promptUser(question) {
    if (!this.options.interactive) {
      return true;
    }
    
    // This would use readline in real implementation
    // For now, just return true
    return true;
  }
}

export default AutoFixOrchestrator;
