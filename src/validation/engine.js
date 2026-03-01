/**
 * Validation Engine
 * Multiple validation strategies for code quality assurance
 */

import { parse as parseJS } from 'esprima';
import { ESLint } from 'eslint';
import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import { join } from 'path';
import { BrowserRuntimeValidator } from './browser-runtime.js';

export class ValidationEngine {
  constructor(options = {}) {
    this.options = {
      maxSyntaxErrors: 10,
      eslintConfig: {
        overrideConfig: {
          languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            parserOptions: {
              ecmaFeatures: {
                jsx: true
              }
            }
          },
          rules: {
            'no-unused-vars': 'warn',
            'no-undef': 'error',
            'no-console': 'off'
          }
        }
      },
      ...options
    };
    
    this.eslint = new ESLint({
      overrideConfig: this.options.eslintConfig.overrideConfig
    });
  }

  /**
   * Select best validation strategy based on task analysis
   * Uses AI to determine what validations to run
   */
  async selectStrategy(taskDescription, code, glm5Client = null) {
    // First try AI-based strategy selection if client available
    if (glm5Client) {
      try {
        const aiStrategy = await this.getAIStrategy(taskDescription, code, glm5Client);
        if (aiStrategy && aiStrategy.strategies && aiStrategy.strategies.length > 0) {
          return aiStrategy.strategies;
        }
      } catch (error) {
        console.warn(`AI strategy selection failed: ${error.message}`);
      }
    }
    
    // Fallback to rule-based detection
    return this.fallbackSelectStrategy(taskDescription, code);
  }

  /**
   * Use AI to determine validation strategy
   */
  async getAIStrategy(taskDescription, code, glm5Client) {
    const prompt = `Analyze this task and code to determine what validations should be run.

Task: "${taskDescription}"

Code Preview (first 500 chars):
${code.substring(0, 500)}

Available validation strategies:
- syntax: Check for syntax errors
- imports: Validate import statements and dependencies  
- jsx: Check JSX/React specific issues
- consistency: Check file extension consistency (no mixing .js/.ts)
- build: Run npm install and npm run build
- static: Static code analysis

Return ONLY a JSON object:
{
  "strategies": ["syntax", "consistency", "build"],
  "reasoning": "Brief explanation of why these validations are needed",
  "criticalChecks": ["Must validate TypeScript files don't mix with JS", "Must run build validation"]
}`;

    try {
      const response = await glm5Client.generateCompletion(prompt, {
        phase: 'validate-strategy',
        maxTokens: 500
      });
      
      if (response.success) {
        const jsonMatch = response.content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          return JSON.parse(jsonMatch[0]);
        }
      }
    } catch (error) {
      console.warn(`AI validation strategy failed: ${error.message}`);
    }
    
    return null;
  }

  /**
   * Fallback strategy selection using regex patterns
   */
  fallbackSelectStrategy(taskDescription, code) {
    const lower = taskDescription.toLowerCase();
    const hasReact = lower.includes('react') || lower.includes('jsx');
    const hasThree = lower.includes('three') || lower.includes('three.js') || lower.includes('3d');
    const hasCSS = lower.includes('css') || lower.includes('style');
    const hasAPI = lower.includes('api') || lower.includes('backend') || lower.includes('server');
    const isTypeScript = lower.includes('typescript') || lower.includes('type script');
    
    const strategies = ['syntax', 'consistency']; // Always check syntax and file consistency
    
    // For TypeScript projects, add build validation
    if (isTypeScript || hasReact) {
      strategies.push('build');
    }
    
    // For React/TypeScript projects, add runtime browser validation
    if (hasReact || isTypeScript) {
      strategies.push('runtime');
    }
    
    if (hasReact || code.includes('import') || code.includes('require')) {
      strategies.push('imports');
    }
    
    if (hasReact || hasThree) {
      strategies.push('jsx');
    }
    
    // For React/Three.js, we can try static analysis but not execution
    if (hasReact || hasThree) {
      strategies.push('static');
    }
    
    // For backend/API, we might be able to dry-run
    if (hasAPI && !hasReact && !hasThree) {
      strategies.push('dry-run');
    }
    
    return strategies;
  }

  /**
   * Run all selected validations
   * Now supports AI-based strategy selection
   */
  async validate(code, taskDescription, context = {}, glm5Client = null) {
    // Use AI-based strategy selection if client available
    const strategies = await this.selectStrategy(taskDescription, code, glm5Client);
    
    const results = {
      passed: true,
      strategies: {},
      errors: [],
      warnings: [],
      extractedCode: null
    };

    // Extract code blocks from markdown
    const codeBlocks = this.extractCodeBlocks(code);
    results.extractedCode = codeBlocks;

    // Check if we actually got code blocks
    if (codeBlocks.length === 0) {
      results.passed = false;
      results.errors.push({
        file: 'response',
        line: 0,
        column: 0,
        message: 'No code blocks found in GLM-5 response. The response may be empty or not contain properly formatted code.',
        type: 'content'
      });
    }

    for (const strategy of strategies) {
      try {
        const strategyResult = await this.runStrategy(strategy, codeBlocks, context);
        
        // Defensive: ensure strategyResult has required properties
        const safeResult = {
          passed: strategyResult?.passed ?? true,
          errors: strategyResult?.errors || [],
          warnings: strategyResult?.warnings || []
        };
        
        results.strategies[strategy] = safeResult;
        
        if (!safeResult.passed) {
          results.passed = false;
          results.errors.push(...safeResult.errors);
        }
        
        if (safeResult.warnings.length > 0) {
          results.warnings.push(...safeResult.warnings);
        }
      } catch (error) {
        console.error(`[VALIDATION ERROR] Strategy '${strategy}' failed:`, error.message);
        results.passed = false;
        results.errors.push({
          file: 'validation',
          line: 0,
          message: `Validation strategy '${strategy}' failed: ${error.message}`,
          type: 'validation'
        });
        results.strategies[strategy] = {
          passed: false,
          errors: [{
            file: 'validation',
            line: 0,
            message: `Strategy failed: ${error.message}`,
            type: 'validation'
          }],
          warnings: []
        };
      }
    }

    return results;
  }

  /**
   * Extract code blocks from markdown
   * Improved: Better file path extraction and automatic directory organization
   */
  extractCodeBlocks(text) {
    const blocks = [];
    const codeBlockRegex = /```(\w+)?\n([\s\S]*?)```/g;
    let match;

    while ((match = codeBlockRegex.exec(text)) !== null) {
      const lang = match[1] || 'javascript';
      const code = match[2].trim();
      
      // Determine file extension
      let ext = 'js';
      if (lang === 'jsx' || lang === 'react') ext = 'jsx';
      else if (lang === 'ts' || lang === 'typescript') ext = 'ts';
      else if (lang === 'tsx') ext = 'tsx';
      else if (lang === 'css') ext = 'css';
      else if (lang === 'html') ext = 'html';
      else if (lang === 'json') ext = 'json';
      
      // Try to extract filename from various patterns
      let filename = null;
      
      // Pattern 1: // File: path/to/file.ts
      const fileMatch1 = code.match(/\/\/\s*File:\s*(.+)/i);
      if (fileMatch1) filename = fileMatch1[1].trim();
      
      // Pattern 2: /* File: path/to/file.ts */
      if (!filename) {
        const fileMatch2 = code.match(/\/\*\s*File:\s*(.+?)\*\//i);
        if (fileMatch2) filename = fileMatch2[1].trim();
      }
      
      // Pattern 3: // src/components/File.tsx
      if (!filename) {
        const fileMatch3 = code.match(/\/\/\s*(src\/.+\.(tsx?|jsx?|css))\s*$/im);
        if (fileMatch3) filename = fileMatch3[1].trim();
      }
      
      // Pattern 4: Parse from code structure
      if (!filename) {
        filename = this.inferFilenameFromCode(code, ext);
      }
      
      // Clean up filename
      if (filename) {
        // Remove leading slashes
        filename = filename.replace(/^\/+/, '');
        
        // Ensure it has proper extension
        if (!filename.match(/\.(tsx?|jsx?|css|html|json)$/)) {
          filename = `${filename}.${ext}`;
        }
        
        // Organize TypeScript/JavaScript source files into src/ directory
        // Don't move config files (vite.config.ts, etc.) or root files
        const isConfigFile = filename.match(/\.(config|rc)\./);
        const isRootFile = filename.match(/^(package\.json|tsconfig|README|index\.html|\.gitignore)$/i);
        const isSourceFile = filename.match(/\.(tsx?|jsx?)$/) && !isConfigFile && !isRootFile;
        
        if (isSourceFile && !filename.startsWith('src/')) {
          filename = `src/${filename}`;
        }
      } else {
        filename = `code.${ext}`;
      }
      
      blocks.push({
        language: lang,
        extension: ext,
        filename,
        code,
        lines: code.split('\n').length
      });
    }

    return blocks;
  }
  
  /**
   * Infer filename from code content and structure
   */
  inferFilenameFromCode(code, ext) {
    // Check for React component
    const componentMatch = code.match(/(?:export\s+(?:default\s+)?)?(?:function|class|const)\s+(\w+)/);
    if (componentMatch) {
      const name = componentMatch[1];
      
      // Skip generic names
      if (['App', 'Main', 'Index'].includes(name)) {
        return `src/${name}.${ext}`;
      }
      
      // Check if it's a component (has JSX or returns JSX)
      if (code.includes('return') && (code.includes('<') || code.includes('jsx'))) {
        return `src/components/${name}.${ext}`;
      }
      
      // Check if it's a utility/hook
      if (code.includes('export') && !code.includes('return')) {
        if (name.startsWith('use')) {
          return `src/hooks/${name}.${ext}`;
        }
        return `src/utils/${name}.${ext}`;
      }
      
      return `src/${name}.${ext}`;
    }
    
    return null;
  }

  /**
   * Run specific validation strategy
   */
  async runStrategy(strategy, codeBlocks, context) {
    switch (strategy) {
      case 'syntax':
        return this.validateSyntax(codeBlocks);
      case 'imports':
        return this.validateImports(codeBlocks, context);
      case 'jsx':
        return this.validateJSX(codeBlocks);
      case 'static':
        return this.validateStatic(codeBlocks);
      case 'dry-run':
        return this.validateDryRun(codeBlocks);
      case 'consistency':
        return this.validateFileConsistency(codeBlocks);
      case 'build':
        if (context.codeDir) {
          return this.validateBuild(context.codeDir, context.projectType);
        }
        return { passed: true, errors: [], warnings: [] };
      case 'runtime':
        if (context.codeDir) {
          const runtimeValidator = new BrowserRuntimeValidator();
          return await runtimeValidator.validate(context.codeDir, context.projectType);
        }
        return { passed: true, errors: [], warnings: [] };
      default:
        return { passed: true, errors: [], warnings: [] };
    }
  }

  /**
   * Validate JavaScript/JSX syntax
   */
  validateSyntax(codeBlocks) {
    const errors = [];
    const warnings = [];

    for (const block of codeBlocks) {
      if (block.language === 'javascript' || block.language === 'jsx' || 
          block.extension === 'js' || block.extension === 'jsx') {
        try {
          parseJS(block.code, {
            sourceType: 'module',
            ecmaVersion: 2022,
            jsx: block.language === 'jsx' || block.extension === 'jsx'
          });
        } catch (e) {
          errors.push({
            file: block.filename,
            line: e.lineNumber || 'unknown',
            column: e.column || 'unknown',
            message: e.message,
            type: 'syntax'
          });
        }
      }
    }

    return {
      passed: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate imports/dependencies
   */
  validateImports(codeBlocks, context) {
    const errors = [];
    const warnings = [];
    const availableDeps = context.availableDependencies || [];
    
    const importRegex = /import\s+(?:(?:\{[^}]*\}|[^'"]*)\s+from\s+)?['"]([^'"]+)['"];?/g;
    const requireRegex = /require\(['"]([^'"]+)['"]\)/g;

    for (const block of codeBlocks) {
      if (block.language === 'javascript' || block.language === 'jsx') {
        let match;
        
        // Check imports
        while ((match = importRegex.exec(block.code)) !== null) {
          const module = match[1];
          if (!module.startsWith('.') && !module.startsWith('/') && 
              !availableDeps.includes(module) && !this.isBuiltIn(module)) {
            warnings.push({
              file: block.filename,
              message: `External dependency not verified: ${module}`,
              type: 'dependency'
            });
          }
        }
        
        // Check requires
        while ((match = requireRegex.exec(block.code)) !== null) {
          const module = match[1];
          if (!module.startsWith('.') && !module.startsWith('/') && 
              !availableDeps.includes(module) && !this.isBuiltIn(module)) {
            warnings.push({
              file: block.filename,
              message: `External dependency not verified: ${module}`,
              type: 'dependency'
            });
          }
        }
      }
    }

    return {
      passed: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate JSX specifically
   */
  validateJSX(codeBlocks) {
    const errors = [];
    
    for (const block of codeBlocks) {
      if (block.language === 'jsx' || block.extension === 'jsx' ||
          block.code.includes('React') || block.code.includes('react')) {
        try {
          parseJS(block.code, {
            sourceType: 'module',
            ecmaVersion: 2022,
            jsx: true
          });
        } catch (e) {
          // JSX errors are already caught in syntax validation
          // This is for JSX-specific checks if needed
        }
      }
    }

    return {
      passed: errors.length === 0,
      errors,
      warnings: []
    };
  }

  /**
   * Static analysis with ESLint
   */
  async validateStatic(codeBlocks) {
    const errors = [];
    const warnings = [];

    for (const block of codeBlocks) {
      if (block.language === 'javascript' || block.language === 'jsx') {
        try {
          const results = await this.eslint.lintText(block.code, {
            filePath: block.filename
          });
          
          for (const result of results) {
            for (const message of result.messages) {
              const item = {
                file: block.filename,
                line: message.line,
                column: message.column,
                message: message.message,
                rule: message.ruleId,
                type: message.severity === 2 ? 'error' : 'warning'
              };
              
              if (message.severity === 2) {
                errors.push(item);
              } else {
                warnings.push(item);
              }
            }
          }
        } catch (e) {
          // ESLint might fail on invalid syntax, that's ok
          // Syntax errors are caught by syntax validation
        }
      }
    }

    return {
      passed: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Dry run validation (for backend code)
   */
  async validateDryRun(codeBlocks) {
    // This would require actually executing the code
    // For now, just return passed with a note
    return {
      passed: true,
      errors: [],
      warnings: [{
        message: 'Dry-run validation not implemented in this version',
        type: 'info'
      }]
    };
  }

  /**
   * Check if module is built-in
   */
  isBuiltIn(module) {
    const builtIns = [
      'fs', 'path', 'http', 'https', 'url', 'util', 'stream', 'events',
      'crypto', 'os', 'child_process', 'cluster', 'dns', 'net', 'tls',
      'dgram', 'querystring', 'string_decoder', 'punycode', 'readline',
      'repl', 'vm', 'zlib', 'buffer', 'timers', 'console', 'module',
      'process', 'global', 'Buffer'
    ];
    return builtIns.includes(module);
  }

  /**
   * Format validation results for display
   */
  formatResults(results) {
    const lines = [];
    
    lines.push(`Validation: ${results.passed ? '✓ PASSED' : '✗ FAILED'}`);
    lines.push(`Strategies: ${Object.keys(results.strategies).join(', ')}`);
    
    if (results.errors.length > 0) {
      lines.push(`\nErrors (${results.errors.length}):`);
      results.errors.forEach(err => {
        lines.push(`  ✗ ${err.file}:${err.line} - ${err.message}`);
      });
    }
    
    if (results.warnings.length > 0) {
      lines.push(`\nWarnings (${results.warnings.length}):`);
      results.warnings.forEach(warn => {
        lines.push(`  ⚠ ${warn.file || ''} ${warn.message}`);
      });
    }
    
    if (results.extractedCode.length > 0) {
      lines.push(`\nExtracted ${results.extractedCode.length} code block(s)`);
    }
    
    return lines.join('\n');
  }

  /**
   * Validate file extension consistency
   * Ensures no mixing of .js/.jsx with .ts/.tsx
   */
  validateFileConsistency(codeBlocks) {
    const errors = [];
    const warnings = [];
    
    // Group files by base name (without extension)
    const fileGroups = new Map();
    
    for (const block of codeBlocks) {
      const filename = block.filename || '';
      if (!filename) continue;
      
      // Extract base name without extension
      const baseName = filename.replace(/\.(tsx?|jsx?|css|html|json)$/, '');
      
      if (!fileGroups.has(baseName)) {
        fileGroups.set(baseName, []);
      }
      fileGroups.get(baseName).push({
        filename,
        extension: filename.match(/\.(tsx?|jsx?|css|html|json)$/)[0] || ''
      });
    }
    
    // Check for duplicate base names with different extensions
    for (const [baseName, files] of fileGroups) {
      if (files.length > 1) {
        const extensions = files.map(f => f.extension);
        
        // Check for .js + .ts or .jsx + .tsx mixing
        const hasJs = extensions.some(ext => ext === '.js');
        const hasTs = extensions.some(ext => ext === '.ts');
        const hasJsx = extensions.some(ext => ext === '.jsx');
        const hasTsx = extensions.some(ext => ext === '.tsx');
        
        if ((hasJs && hasTs) || (hasJsx && hasTsx) || (hasJs && hasTsx) || (hasJsx && hasTs)) {
          errors.push({
            file: baseName,
            line: 0,
            message: `Mixed file extensions: ${files.map(f => f.filename).join(', ')}. Use only ONE extension type (.ts/.tsx or .js/.jsx).`,
            type: 'consistency'
          });
        }
        
        // Check for duplicate component names with same base
        if (files.length > 1 && !baseName.includes('/')) {
          warnings.push({
            file: baseName,
            message: `Multiple files with same base name: ${files.map(f => f.filename).join(', ')}`
          });
        }
      }
    }
    
    // Check for React components not using .tsx
    const reactComponents = codeBlocks.filter(block => {
      const code = block.code || '';
      const hasJsx = code.includes('return') && (code.includes('<') || code.includes('jsx'));
      const hasReact = code.includes('import React') || code.includes('from "react"') || code.includes("from 'react'");
      return hasJsx && hasReact;
    });
    
    for (const component of reactComponents) {
      const filename = component.filename || '';
      if (filename.endsWith('.js') || filename.endsWith('.jsx')) {
        warnings.push({
          file: filename,
          message: `React component should use .tsx extension for TypeScript projects. Consider renaming to ${filename.replace(/\.jsx?$/, '.tsx')}`
        });
      }
    }
    
    return {
      passed: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Validate project can be built
   * Runs npm install and npm run build
   */
  async validateBuild(codeDir, projectType = {}) {
    const errors = [];
    const warnings = [];
    
    console.log(`[VALIDATION] Running build validation in ${codeDir}...`);
    
    try {
      // Check if package.json exists
      const packageJsonPath = join(codeDir, 'package.json');
      try {
        await fs.access(packageJsonPath);
      } catch {
        errors.push({
          file: 'package.json',
          line: 0,
          message: 'package.json not found. Project cannot be built without dependencies.',
          type: 'build'
        });
        return { passed: false, errors, warnings };
      }
      
      // Run npm install
      console.log(`  → Running npm install...`);
      const installResult = await this.runNpmCommand('install', codeDir);
      
      if (!installResult.success) {
        errors.push({
          file: 'package.json',
          line: 0,
          message: `npm install failed: ${installResult.error}`,
          type: 'build'
        });
        return { passed: false, errors, warnings };
      }
      
      console.log(`  ✓ npm install completed`);
      
      // Run npm run build
      console.log(`  → Running npm run build...`);
      const buildResult = await this.runNpmCommand('run', codeDir, ['build']);
      
      if (!buildResult.success) {
        errors.push({
          file: 'build',
          line: 0,
          message: `Build failed: ${buildResult.error}`,
          type: 'build'
        });
        return { passed: false, errors, warnings };
      }
      
      console.log(`  ✓ Build completed successfully`);
      
    } catch (error) {
      errors.push({
        file: 'build',
        line: 0,
        message: `Build validation error: ${error.message}`,
        type: 'build'
      });
      return { passed: false, errors, warnings };
    }
    
    return {
      passed: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Run npm command and capture output
   */
  async runNpmCommand(command, cwd, args = []) {
    return new Promise((resolve) => {
      const timeout = 120000; // 2 minute timeout
      
      const child = spawn('npm', [command, ...args], {
        cwd,
        shell: true,
        timeout
      });
      
      let stdout = '';
      let stderr = '';
      
      child.stdout.on('data', (data) => {
        stdout += data.toString();
      });
      
      child.stderr.on('data', (data) => {
        stderr += data.toString();
      });
      
      child.on('close', (code) => {
        const success = code === 0;
        
        if (!success && stderr) {
          // Extract meaningful error
          const errorLines = stderr.split('\n').filter(line => 
            line.includes('error') || 
            line.includes('Error') || 
            line.includes('Cannot find module') ||
            line.includes('SyntaxError')
          );
          
          resolve({
            success: false,
            error: errorLines.slice(0, 3).join('; ') || stderr.substring(0, 200),
            output: stdout
          });
        } else {
          resolve({ success, output: stdout });
        }
      });
      
      child.on('error', (error) => {
        resolve({
          success: false,
          error: error.message
        });
      });
    });
  }

  /**
   * Run full validation including build check
   */
  async validateWithBuild(code, taskDescription, context = {}) {
    // First run standard validation
    const results = await this.validate(code, taskDescription, context);
    
    // If standard validation passed and we have a code directory, run build validation
    if (results.passed && context.codeDir) {
      console.log(`[VALIDATION] Running build validation...`);
      const buildResults = await this.validateBuild(context.codeDir, context.projectType);
      
      // Merge build results
      if (!buildResults.passed) {
        results.passed = false;
        results.errors.push(...buildResults.errors);
      }
      results.warnings.push(...buildResults.warnings);
      results.strategies.build = buildResults;
    }
    
    // Check file consistency
    const consistencyResults = this.validateFileConsistency(results.extractedCode);
    if (!consistencyResults.passed) {
      results.passed = false;
      results.errors.push(...consistencyResults.errors);
    }
    results.warnings.push(...consistencyResults.warnings);
    results.strategies.consistency = consistencyResults;
    
    return results;
  }
}

export default ValidationEngine;
