/**
 * Coder Agent
 * Generates and modifies code based on plans and validation feedback
 */

import { Agent } from '../base/Agent.js';
import { GLM5Client } from '../../glm5-client.js';

export class CoderAgent extends Agent {
  constructor(orchestrator) {
    super('Coder', orchestrator);
    this.glm5Client = new GLM5Client();
    this.currentPlan = null;
    this.validationErrors = [];
  }

  async receiveMessage(message) {
    await super.receiveMessage(message);

    switch (message.type) {
      case 'plan':
        this.currentPlan = message.content;
        break;
      
      case 'validation_failed':
        this.validationErrors = message.content.errors || [];
        this.log(`Received ${this.validationErrors.length} validation errors to fix`, 'warn');
        break;
      
      case 'fix_request':
        // Request from user or other agent to fix specific issues
        await this.fixCode(message.content);
        break;
    }
  }

  async run() {
    if (!this.currentPlan) {
      throw new Error('No plan received. Waiting for Planner...');
    }

    this.log('Starting code generation...', 'info');
    
    const isFixing = this.validationErrors.length > 0;
    
    if (isFixing) {
      this.reportProgress(0, `Fixing ${this.validationErrors.length} errors`);
      await this.fixErrors();
    } else {
      this.reportProgress(0, 'Generating new code');
      await this.generateNewCode();
    }

    // Send generated code to Validator
    await this.sendMessage('Validator', {
      type: 'code_generated',
      content: {
        files: Array.from(this.context.project.files.entries()),
        isFix: isFixing
      }
    });

    this.reportProgress(100, 'Code generation complete');
    return { success: true };
  }

  async generateNewCode() {
    const { projectType, fileStructure, subtasks, isResuming } = this.currentPlan;
    
    // Get context about existing files if resuming
    let existingContext = '';
    if (isResuming) {
      const activeFiles = this.context.getActiveFiles();
      existingContext = `\n\nExisting project files:\n${activeFiles.map(f => `- ${f}`).join('\n')}`;
    }

    // Generate each file
    for (let i = 0; i < fileStructure.length; i++) {
      const filepath = fileStructure[i];
      const progress = Math.round((i / fileStructure.length) * 100);
      this.reportProgress(progress, `Generating ${filepath}`);

      try {
        const code = await this.generateFile(filepath, projectType, existingContext);
        this.context.addFile(filepath, code);
        this.log(`Generated: ${filepath}`, 'info');
      } catch (error) {
        this.log(`Failed to generate ${filepath}: ${error.message}`, 'error');
        throw error;
      }
    }
  }

  async generateFile(filepath, projectType, existingContext) {
    const fileExt = projectType.fileExtension;
    const isComponent = filepath.includes('components/');
    const isMain = filepath.includes('main.') || filepath.includes('App.');
    
    const prompt = `Generate the complete code for this file:

File: ${filepath}
Project Type: ${projectType.language} + ${projectType.framework}
Libraries: ${projectType.libraries.join(', ') || 'None'}

${isComponent ? 'This is a React component file.' : ''}
${isMain ? 'This is the main entry point.' : ''}

Task: ${this.context.task.description}
${existingContext}

Requirements:
1. Use ONLY ${fileExt} extension
2. Follow best practices for ${projectType.framework}
3. Include all necessary imports
4. Add helpful comments
5. Make code production-ready

Generate the complete file content.`;

    const response = await this.glm5Client.generateCompletion(prompt, {
      phase: 'build',
      maxTokens: 4000
    });

    if (!response.success) {
      throw new Error(`Code generation failed: ${response.error}`);
    }

    // Extract code from markdown
    const code = this.extractCode(response.content, filepath);
    
    // Validate file extension consistency
    if (!filepath.endsWith(fileExt)) {
      this.log(`Warning: File ${filepath} doesn't match expected extension .${fileExt}`, 'warn');
    }

    return code;
  }

  async fixErrors() {
    if (this.validationErrors.length === 0) {
      this.log('No errors to fix', 'info');
      return;
    }

    this.log(`Attempting to fix ${this.validationErrors.length} validation errors...`, 'info');

    // Group errors by file
    const errorsByFile = {};
    for (const error of this.validationErrors) {
      const file = error.file || 'unknown';
      if (!errorsByFile[file]) {
        errorsByFile[file] = [];
      }
      errorsByFile[file].push(error);
    }

    // Fix each file
    let fixedCount = 0;
    for (const [filepath, errors] of Object.entries(errorsByFile)) {
      if (filepath === 'unknown' || filepath === 'validation' || filepath === 'runtime') {
        continue;
      }

      this.reportProgress(
        Math.round((fixedCount / this.validationErrors.length) * 100),
        `Fixing errors in ${filepath}`
      );

      try {
        await this.fixFile(filepath, errors);
        fixedCount += errors.length;
      } catch (error) {
        this.log(`Failed to fix ${filepath}: ${error.message}`, 'error');
      }
    }

    // Clear errors after fixing attempt
    this.validationErrors = [];
  }

  async fixFile(filepath, errors) {
    const currentCode = this.context.getFile(filepath)?.content;
    
    if (!currentCode) {
      this.log(`File not found in context: ${filepath}`, 'error');
      return;
    }

    const errorList = errors.map(e => 
      `- Line ${e.line}: ${e.message}`
    ).join('\n');

    const prompt = `Fix the following errors in this code:

File: ${filepath}

## Current Code
\`\`\`
${currentCode}
\`\`\`

## Errors to Fix
${errorList}

## Instructions
1. Fix ALL errors listed above
2. Return the complete corrected code
3. Do not change functionality unless necessary to fix errors
4. Ensure the code is syntactically correct

Provide the corrected code.`;

    const response = await this.glm5Client.generateCompletion(prompt, {
      phase: 'fix',
      maxTokens: 4000
    });

    if (!response.success) {
      throw new Error(`Fix generation failed: ${response.error}`);
    }

    const fixedCode = this.extractCode(response.content, filepath);
    
    // Update context with fixed code
    this.context.addFile(filepath, fixedCode);
    this.log(`Fixed: ${filepath} (${errors.length} errors)`, 'info');
  }

  extractCode(content, filepath) {
    // Try to extract code from markdown code blocks
    const codeBlockRegex = /```(?:\w+)?\n([\s\S]*?)```/g;
    const blocks = [];
    let match;
    
    while ((match = codeBlockRegex.exec(content)) !== null) {
      blocks.push(match[1].trim());
    }

    if (blocks.length === 1) {
      return blocks[0];
    }

    if (blocks.length > 1) {
      // Multiple blocks - try to find the right one based on filepath
      for (const block of blocks) {
        if (block.includes(`// File: ${filepath}`) || block.includes(`/* File: ${filepath}`)) {
          return block;
        }
      }
      // Return the largest block as fallback
      return blocks.reduce((a, b) => a.length > b.length ? a : b);
    }

    // No code blocks found - return raw content
    return content.trim();
  }

  async fixCode(request) {
    const { filepath, issues } = request;
    
    this.log(`Manual fix requested for ${filepath}`, 'info');
    
    // Convert issues to error format
    const errors = issues.map(issue => ({
      file: filepath,
      line: issue.line || 0,
      message: issue.message,
      type: 'manual'
    }));

    await this.fixFile(filepath, errors);
    
    // Notify validator to re-validate
    await this.sendMessage('Validator', {
      type: 'code_generated',
      content: {
        files: [[filepath, this.context.getFile(filepath)]],
        isFix: true
      }
    });
  }
}

export default CoderAgent;