/**
 * Validator Agent
 * Coordinates parallel validation of generated code
 */

import { Agent } from '../base/Agent.js';
import { ValidationEngine } from '../../validation/engine.js';
import { BrowserRuntimeValidator } from '../../validation/browser-runtime.js';

export class ValidatorAgent extends Agent {
  constructor(orchestrator) {
    super('Validator', orchestrator);
    this.validationEngine = new ValidationEngine();
    this.runtimeValidator = new BrowserRuntimeValidator();
    this.subValidators = new Map();
  }

  async receiveMessage(message) {
    await super.receiveMessage(message);

    if (message.type === 'code_generated') {
      // Trigger validation
      await this.run();
    }
  }

  async run() {
    this.log('Starting validation phase...', 'info');
    this.reportProgress(0, 'Preparing validation');

    const codeDir = this.getCodeDir();
    if (!codeDir) {
      throw new Error('Code directory not set in context');
    }

    // Get all generated files
    const files = Array.from(this.context.project.files.entries());
    if (files.length === 0) {
      this.log('No files to validate', 'warn');
      return { passed: true, errors: [], warnings: [] };
    }

    this.log(`Validating ${files.length} files...`, 'info');

    // Prepare validation context
    const validationContext = {
      codeDir,
      projectType: {
        isTypeScript: this.context.project.language === 'typescript',
        isReact: this.context.project.framework === 'react',
        hasThreeJS: this.context.project.libraries.includes('three.js')
      }
    };

    // Run validations in parallel where possible
    const validationPromises = [];

    // 1. Syntax validation (can run immediately)
    this.reportProgress(10, 'Running syntax validation');
    validationPromises.push(
      this.runSyntaxValidation(files, validationContext)
    );

    // 2. Import validation (can run immediately)
    this.reportProgress(20, 'Running import validation');
    validationPromises.push(
      this.runImportValidation(files, validationContext)
    );

    // 3. File consistency validation (can run immediately)
    this.reportProgress(30, 'Running consistency validation');
    validationPromises.push(
      this.runConsistencyValidation(files, validationContext)
    );

    // Wait for initial validations
    const initialResults = await Promise.all(validationPromises);
    
    // Check if we should continue with build validation
    const hasSyntaxErrors = initialResults.some(r => 
      r.errors.some(e => e.type === 'syntax')
    );

    let buildResult = { passed: true, errors: [], warnings: [] };
    let runtimeResult = { passed: true, errors: [], warnings: [] };

    if (!hasSyntaxErrors) {
      // 4. Build validation (only if no syntax errors)
      this.reportProgress(50, 'Running build validation');
      buildResult = await this.runBuildValidation(codeDir, validationContext);

      // 5. Runtime validation (only if build passes)
      if (buildResult.passed) {
        this.reportProgress(80, 'Running runtime validation');
        runtimeResult = await this.runRuntimeValidation(codeDir, validationContext);
      }
    } else {
      this.log('Skipping build/runtime validation due to syntax errors', 'warn');
    }

    // Combine all results
    const combinedResult = this.combineResults([
      ...initialResults,
      buildResult,
      runtimeResult
    ]);

    // Store in context
    this.context.validation.lastResult = combinedResult;
    this.context.validation.history.push({
      timestamp: new Date().toISOString(),
      attempt: this.context.execution.currentAttempt,
      result: combinedResult
    });

    // Log errors to error logger
    if (combinedResult.errors.length > 0) {
      for (const error of combinedResult.errors) {
        this.context.addError(error, {
          attempt: this.context.execution.currentAttempt,
          phase: 'validation'
        });
      }
    }

    // Send result back
    if (combinedResult.passed) {
      this.log('✓ All validations passed!', 'info');
      await this.sendMessage('Orchestrator', {
        type: 'validation_passed',
        content: combinedResult
      });
    } else {
      this.log(`✗ Validation failed with ${combinedResult.errors.length} errors`, 'error');
      await this.sendMessage('Coder', {
        type: 'validation_failed',
        content: combinedResult
      });
    }

    this.reportProgress(100, 'Validation complete');
    return combinedResult;
  }

  async runSyntaxValidation(files, context) {
    this.log('Running syntax validation...', 'info');
    
    const errors = [];
    const warnings = [];

    for (const [filepath, fileData] of files) {
      try {
        // Use validation engine for syntax check
        const codeBlocks = [{
          filename: filepath,
          code: fileData.content,
          language: this.getLanguageFromExtension(filepath),
          extension: filepath.split('.').pop()
        }];

        const result = await this.validationEngine.runStrategy('syntax', codeBlocks, context);
        
        if (result.errors) {
          errors.push(...result.errors);
        }
        if (result.warnings) {
          warnings.push(...result.warnings);
        }
      } catch (error) {
        errors.push({
          file: filepath,
          line: 0,
          message: `Syntax validation error: ${error.message}`,
          type: 'syntax'
        });
      }
    }

    return {
      passed: errors.length === 0,
      errors,
      warnings,
      strategy: 'syntax'
    };
  }

  async runImportValidation(files, context) {
    this.log('Running import validation...', 'info');
    
    const errors = [];
    const warnings = [];

    for (const [filepath, fileData] of files) {
      const result = await this.validationEngine.runStrategy('imports', [{
        filename: filepath,
        code: fileData.content,
        language: this.getLanguageFromExtension(filepath)
      }], context);

      if (result.errors) {
        errors.push(...result.errors);
      }
      if (result.warnings) {
        warnings.push(...result.warnings);
      }
    }

    return {
      passed: errors.length === 0,
      errors,
      warnings,
      strategy: 'imports'
    };
  }

  async runConsistencyValidation(files, context) {
    this.log('Running consistency validation...', 'info');
    
    const codeBlocks = files.map(([filepath, fileData]) => ({
      filename: filepath,
      code: fileData.content,
      extension: filepath.split('.').pop()
    }));

    const result = await this.validationEngine.runStrategy('consistency', codeBlocks, context);

    return {
      passed: result.passed,
      errors: result.errors || [],
      warnings: result.warnings || [],
      strategy: 'consistency'
    };
  }

  async runBuildValidation(codeDir, context) {
    this.log('Running build validation...', 'info');

    try {
      const result = await this.validationEngine.validateBuild(codeDir, context.projectType);
      
      return {
        passed: result.passed,
        errors: result.errors || [],
        warnings: result.warnings || [],
        strategy: 'build'
      };
    } catch (error) {
      return {
        passed: false,
        errors: [{
          file: 'build',
          line: 0,
          message: `Build validation failed: ${error.message}`,
          type: 'build'
        }],
        warnings: [],
        strategy: 'build'
      };
    }
  }

  async runRuntimeValidation(codeDir, context) {
    this.log('Running runtime validation...', 'info');

    try {
      const result = await this.runtimeValidator.validate(codeDir, context.projectType);
      
      return {
        passed: result.passed,
        errors: result.errors || [],
        warnings: result.warnings || [],
        strategy: 'runtime',
        screenshot: result.screenshot
      };
    } catch (error) {
      return {
        passed: false,
        errors: [{
          file: 'runtime',
          line: 0,
          message: `Runtime validation failed: ${error.message}`,
          type: 'runtime'
        }],
        warnings: [],
        strategy: 'runtime'
      };
    }
  }

  combineResults(results) {
    const allErrors = [];
    const allWarnings = [];
    let passed = true;
    const strategies = {};

    for (const result of results) {
      if (result.errors) {
        allErrors.push(...result.errors);
      }
      if (result.warnings) {
        allWarnings.push(...result.warnings);
      }
      if (!result.passed) {
        passed = false;
      }
      if (result.strategy) {
        strategies[result.strategy] = {
          passed: result.passed,
          errorCount: result.errors?.length || 0,
          warningCount: result.warnings?.length || 0
        };
      }
    }

    return {
      passed,
      errors: allErrors,
      warnings: allWarnings,
      strategies
    };
  }

  getCodeDir() {
    // Get code directory from context or storage
    if (this.context.project.codeDir) {
      return this.context.project.codeDir;
    }
    
    // Try to construct from output dir
    const taskDir = this.orchestrator.storage?.getCurrentTaskDir();
    if (taskDir) {
      return join(taskDir, 'build', 'code');
    }

    return null;
  }

  getLanguageFromExtension(filepath) {
    const ext = filepath.split('.').pop();
    switch (ext) {
      case 'ts': return 'typescript';
      case 'tsx': return 'tsx';
      case 'jsx': return 'jsx';
      case 'js': return 'javascript';
      case 'css': return 'css';
      case 'html': return 'html';
      case 'json': return 'json';
      default: return 'javascript';
    }
  }
}

import { join } from 'path';

export default ValidatorAgent;