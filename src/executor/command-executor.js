/**
 * Command Executor
 * Executes setup instructions from README (npm install, etc.)
 */

import { spawn } from 'child_process';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { ProjectSetupOrchestrator } from '../setup/orchestrator.js';

export class CommandExecutor {
  constructor(options = {}) {
    this.options = {
      dryRun: options.dryRun || false,
      timeout: options.timeout || 120000,
      projectSetup: options.projectSetup || false,
      autoStart: options.autoStart !== false,
      allowedCommands: options.allowedCommands || [
        'npm', 'yarn', 'pnpm', 'npx',
        'mkdir', 'cp', 'mv', 'touch',
        'cd', 'ls', 'cat', 'echo',
        'find', 'grep', 'rg', 'ack'
      ],
      blockedCommands: options.blockedCommands || [
        'rm', 'rmdir', 'del', 'format', 'sudo',
        'chmod', 'chown', 'kill', 'shutdown'
      ],
      ...options
    };
    this.executionLog = [];
  }

  /**
   * Parse README.md and extract bash commands
   */
  async extractCommandsFromReadme(buildDir) {
    const readmePath = join(buildDir, 'README.md');
    
    try {
      const content = await readFile(readmePath, 'utf8');
      const commands = [];
      
      // Extract bash code blocks
      const bashBlockRegex = /```(?:bash|shell|sh)\n([\s\S]*?)```/g;
      let match;
      
      while ((match = bashBlockRegex.exec(content)) !== null) {
        const blockContent = match[1].trim();
        const lines = blockContent.split('\n').filter(line => line.trim());
        
        for (const line of lines) {
          const cmd = this.parseCommand(line);
          if (cmd) {
            commands.push(cmd);
          }
        }
      }
      
      return commands;
    } catch (error) {
      console.error('Error reading README:', error.message);
      return [];
    }
  }

  /**
   * Parse a command line into structured format
   */
  parseCommand(line) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      return null;
    }
    
    // Extract command and args
    const parts = trimmed.split(' ').filter(p => p.trim());
    if (parts.length === 0) return null;
    
    const command = parts[0];
    const args = parts.slice(1);
    
    return {
      raw: trimmed,
      command,
      args,
      safe: this.isCommandSafe(command)
    };
  }

  /**
   * Check if command is safe to execute
   */
  isCommandSafe(command) {
    // Check blocked list first
    if (this.options.blockedCommands.includes(command)) {
      return false;
    }
    
    // Check allowed list
    if (this.options.allowedCommands.includes(command)) {
      return true;
    }
    
    // Unknown commands are unsafe by default
    return false;
  }

  /**
   * Execute a single command
   */
  async executeCommand(cmd, cwd) {
    return new Promise((resolve) => {
      const startTime = Date.now();
      
      this.executionLog.push({
        command: cmd.raw,
        status: 'running',
        timestamp: new Date().toISOString()
      });
      
      const logIndex = this.executionLog.length - 1;
      
      if (this.options.dryRun) {
        console.log(`[DRY RUN] Would execute: ${cmd.raw}`);
        this.executionLog[logIndex].status = 'dry-run';
        this.executionLog[logIndex].duration = 0;
        resolve({ success: true, output: 'Dry run mode - command not executed', duration: 0 });
        return;
      }
      
      if (!cmd.safe) {
        console.log(`[BLOCKED] Command not allowed: ${cmd.command}`);
        this.executionLog[logIndex].status = 'blocked';
        this.executionLog[logIndex].duration = 0;
        resolve({ success: false, output: `Command '${cmd.command}' is not allowed`, duration: 0 });
        return;
      }
      
      console.log(`[EXECUTING] ${cmd.raw}`);
      
      const child = spawn(cmd.command, cmd.args, {
        cwd,
        shell: true,
        timeout: this.options.timeout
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
        const duration = Date.now() - startTime;
        const success = code === 0;
        
        this.executionLog[logIndex].status = success ? 'success' : 'failed';
        this.executionLog[logIndex].exitCode = code;
        this.executionLog[logIndex].duration = duration;
        this.executionLog[logIndex].stdout = stdout;
        this.executionLog[logIndex].stderr = stderr;
        
        resolve({
          success,
          exitCode: code,
          output: stdout,
          error: stderr,
          duration
        });
      });
      
      child.on('error', (error) => {
        const duration = Date.now() - startTime;
        
        this.executionLog[logIndex].status = 'error';
        this.executionLog[logIndex].error = error.message;
        this.executionLog[logIndex].duration = duration;
        
        resolve({
          success: false,
          exitCode: -1,
          output: '',
          error: error.message,
          duration
        });
      });
    });
  }

  /**
   * Execute all commands from README
   */
  async executeInstructions(buildDir, options = {}) {
    const commands = await this.extractCommandsFromReadme(buildDir);
    
    if (commands.length === 0) {
      return {
        success: true,
        message: 'No commands found in README',
        commands: [],
        log: []
      };
    }
    
    console.log(`\n[SETUP] Found ${commands.length} command(s) to execute:\n`);
    
    const results = [];
    
    for (let i = 0; i < commands.length; i++) {
      const cmd = commands[i];
      console.log(`\n[${i + 1}/${commands.length}] ${cmd.raw}`);
      
      const result = await this.executeCommand(cmd, buildDir);
      results.push(result);
      
      if (!result.success && !options.continueOnError) {
        console.log(`  ✗ Failed after ${result.duration}ms`);
        if (result.error) {
          console.log(`  Error: ${result.error.substring(0, 200)}`);
        }
        break;
      } else if (result.success) {
        console.log(`  ✓ Completed in ${result.duration}ms`);
      }
    }
    
    const allSuccess = results.every(r => r.success);
    
    return {
      success: allSuccess,
      commands: commands.map((c, i) => ({
        command: c.raw,
        ...results[i]
      })),
      log: this.executionLog
    };
  }

  /**
   * Save execution report
   */
  async saveExecutionReport(buildDir, result) {
    const { writeFile } = await import('fs/promises');
    
    const report = {
      timestamp: new Date().toISOString(),
      ...result
    };
    
    await writeFile(
      join(buildDir, 'execution-report.json'),
      JSON.stringify(report, null, 2),
      'utf8'
    );
    
    console.log(`  → Saved execution report`);
  }

  /**
   * Run project setup (detect stack, generate configs, install deps, start dev server)
   */
  async runProjectSetup(buildDir, projectName) {
    if (!this.options.projectSetup) {
      return { success: true, skipped: true, reason: 'Project setup not enabled' };
    }

    console.log('\n[PROJECT SETUP] Initializing project...\n');

    const orchestrator = new ProjectSetupOrchestrator({
      dryRun: this.options.dryRun,
      autoStart: this.options.autoStart
    });

    const results = await orchestrator.runCompleteSetup(buildDir, projectName);

    // Save setup report
    await orchestrator.saveSetupReport(buildDir, results);

    return results;
  }

  /**
   * Get execution log
   */
  getExecutionLog() {
    return this.executionLog;
  }
}

export default CommandExecutor;
