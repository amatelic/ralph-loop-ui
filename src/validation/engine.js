/**
 * Validation Engine
 * Multiple validation strategies for code quality assurance
 */

import { parse as parseJS } from 'esprima';
import { ESLint } from 'eslint';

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
   */
  selectStrategy(taskDescription, code) {
    const lower = taskDescription.toLowerCase();
    const hasReact = lower.includes('react') || lower.includes('jsx');
    const hasThree = lower.includes('three') || lower.includes('three.js') || lower.includes('3d');
    const hasCSS = lower.includes('css') || lower.includes('style');
    const hasAPI = lower.includes('api') || lower.includes('backend') || lower.includes('server');
    
    const strategies = ['syntax']; // Always check syntax
    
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
   */
  async validate(code, taskDescription, context = {}) {
    const strategies = this.selectStrategy(taskDescription, code);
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
      const strategyResult = await this.runStrategy(strategy, codeBlocks, context);
      results.strategies[strategy] = strategyResult;
      
      if (!strategyResult.passed) {
        results.passed = false;
        results.errors.push(...strategyResult.errors);
      }
      
      if (strategyResult.warnings) {
        results.warnings.push(...strategyResult.warnings);
      }
    }

    return results;
  }

  /**
   * Extract code blocks from markdown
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
      
      // Try to extract filename from comments
      const filenameMatch = code.match(/\/\/\s*File:\s*(.+)/i) || 
                           code.match(/\/\*\s*File:\s*(.+?)\*\//i);
      const filename = filenameMatch ? filenameMatch[1].trim() : `code.${ext}`;
      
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
}

export default ValidationEngine;
