/**
 * Executor Agent
 * Runs commands, manages file system operations, and executes build tasks
 */

import { Agent } from '../base/Agent.js';
import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import { join } from 'path';

export class ExecutorAgent extends Agent {
  constructor(orchestrator) {
    super('Executor', orchestrator);
    this.commands = [];
    this.processes = [];
  }

  async receiveMessage(message) {
    await super.receiveMessage(message);

    switch (message.type) {
      case 'execute_command':
        await this.executeCommand(message.content.command, message.content.options);
        break;
      
      case 'save_file':
        await this.saveFile(message.content.filepath, message.content.content);
        break;
      
      case 'delete_file':
        await this.deleteFile(message.content.filepath);
        break;
      
      case 'start_dev_server':
        await this.startDevServer(message.content.codeDir);
        break;
    }
  }

  async run() {
    this.log('Starting execution phase...', 'info');
    this.reportProgress(0, 'Preparing execution');

    const codeDir = this.getCodeDir();
    if (!codeDir) {
      throw new Error('Code directory not available');
    }

    // Step 1: Check package.json exists
    this.reportProgress(10, 'Checking project structure');
    const hasPackageJson = await this.fileExists(join(codeDir, 'package.json'));
    
    if (!hasPackageJson) {
      throw new Error('package.json not found. Cannot execute without dependencies.');
    }

    // Step 2: Install dependencies
    this.reportProgress(20, 'Installing dependencies');
    await this.runNpmCommand('install', codeDir);

    // Step 3: Build project
    this.reportProgress(50, 'Building project');
    const buildResult = await this.runNpmCommand('run build', codeDir);
    
    if (!buildResult.success) {
      throw new Error(`Build failed: ${buildResult.error}`);
    }

    // Step 4: Start dev server (if requested)
    if (this.context.user.executeSetup !== false) {
      this.reportProgress(80, 'Starting development server');
      await this.startDevServer(codeDir);
    }

    this.reportProgress(100, 'Execution complete');
    this.log('Execution phase completed successfully', 'info');

    return {
      success: true,
      codeDir,
      buildSuccess: true,
      serverStarted: this.context.user.executeSetup !== false
    };
  }

  async executeCommand(command, options = {}) {
    this.log(`Executing: ${command}`, 'info');
    
    const codeDir = options.cwd || this.getCodeDir();
    
    return new Promise((resolve) => {
      const timeout = options.timeout || 60000;
      const timeoutId = setTimeout(() => {
        resolve({
          success: false,
          error: `Command timed out after ${timeout}ms`,
          output: ''
        });
      }, timeout);

      const child = spawn(command, {
        cwd: codeDir,
        shell: true,
        stdio: options.silent ? 'pipe' : 'inherit'
      });

      this.processes.push(child);

      let output = '';
      let errorOutput = '';

      if (child.stdout) {
        child.stdout.on('data', (data) => {
          output += data.toString();
        });
      }

      if (child.stderr) {
        child.stderr.on('data', (data) => {
          errorOutput += data.toString();
        });
      }

      child.on('close', (code) => {
        clearTimeout(timeoutId);
        
        const index = this.processes.indexOf(child);
        if (index > -1) {
          this.processes.splice(index, 1);
        }

        resolve({
          success: code === 0,
          exitCode: code,
          output,
          error: errorOutput
        });
      });

      child.on('error', (error) => {
        clearTimeout(timeoutId);
        resolve({
          success: false,
          error: error.message,
          output
        });
      });
    });
  }

  async runNpmCommand(command, codeDir) {
    this.log(`Running: npm ${command}`, 'info');
    
    return new Promise((resolve) => {
      const timeout = 120000; // 2 minute timeout
      const timeoutId = setTimeout(() => {
        resolve({
          success: false,
          error: 'npm command timed out after 2 minutes'
        });
      }, timeout);

      const child = spawn('npm', [command], {
        cwd: codeDir,
        shell: true
      });

      let output = '';
      let errorOutput = '';

      child.stdout.on('data', (data) => {
        const text = data.toString();
        output += text;
        // Log progress for npm install
        if (text.includes('added') || text.includes('packages')) {
          this.log(text.trim(), 'gray');
        }
      });

      child.stderr.on('data', (data) => {
        errorOutput += data.toString();
      });

      child.on('close', (code) => {
        clearTimeout(timeoutId);
        
        if (code === 0) {
          resolve({ success: true, output });
        } else {
          resolve({
            success: false,
            error: errorOutput || `npm ${command} failed with exit code ${code}`,
            output
          });
        }
      });

      child.on('error', (error) => {
        clearTimeout(timeoutId);
        resolve({
          success: false,
          error: error.message
        });
      });
    });
  }

  async startDevServer(codeDir) {
    this.log('Starting development server...', 'info');
    
    // Find available port
    const port = await this.findAvailablePort(5173);
    
    return new Promise((resolve) => {
      const child = spawn('npm', ['run', 'dev'], {
        cwd: codeDir,
        shell: true,
        env: { ...process.env, PORT: port.toString() }
      });

      let output = '';
      let serverStarted = false;

      const checkTimeout = setTimeout(() => {
        if (!serverStarted) {
          child.kill();
          resolve({
            success: false,
            error: 'Server failed to start within 30 seconds'
          });
        }
      }, 30000);

      child.stdout.on('data', (data) => {
        const text = data.toString();
        output += text;
        
        // Check for server ready indicators
        if (text.includes('ready') || text.includes('Local:') || text.includes('http://localhost')) {
          serverStarted = true;
          clearTimeout(checkTimeout);
          
          const url = `http://localhost:${port}`;
          this.log(`✓ Dev server running at ${url}`, 'green');
          
          // Store server info in context
          this.context.execution.devServer = {
            url,
            port,
            process: child,
            started: new Date().toISOString()
          };

          resolve({
            success: true,
            url,
            port,
            process: child
          });
        }
      });

      child.stderr.on('data', (data) => {
        const text = data.toString();
        // Some warnings go to stderr but server still starts
        if (text.includes('error') || text.includes('Error')) {
          this.log(text.trim(), 'warn');
        }
      });

      child.on('error', (error) => {
        clearTimeout(checkTimeout);
        resolve({
          success: false,
          error: error.message
        });
      });

      child.on('close', (code) => {
        if (!serverStarted) {
          clearTimeout(checkTimeout);
          resolve({
            success: false,
            error: `Server process exited with code ${code}`
          });
        }
      });
    });
  }

  async saveFile(filepath, content) {
    const codeDir = this.getCodeDir();
    const fullPath = join(codeDir, filepath);
    
    try {
      // Ensure directory exists
      await fs.mkdir(join(fullPath, '..'), { recursive: true });
      
      // Write file
      await fs.writeFile(fullPath, content, 'utf8');
      
      this.log(`Saved: ${filepath}`, 'info');
      
      // Update context
      this.context.addFile(filepath, content);
      
      return { success: true };
    } catch (error) {
      this.log(`Failed to save ${filepath}: ${error.message}`, 'error');
      return { success: false, error: error.message };
    }
  }

  async deleteFile(filepath) {
    const codeDir = this.getCodeDir();
    const fullPath = join(codeDir, filepath);
    
    try {
      await fs.unlink(fullPath);
      
      this.log(`Deleted: ${filepath}`, 'info');
      
      // Update context
      this.context.deleteFile(filepath, 'Executor deleted');
      
      return { success: true };
    } catch (error) {
      this.log(`Failed to delete ${filepath}: ${error.message}`, 'error');
      return { success: false, error: error.message };
    }
  }

  async fileExists(filepath) {
    try {
      await fs.access(filepath);
      return true;
    } catch {
      return false;
    }
  }

  async findAvailablePort(startPort) {
    for (let port = startPort; port < startPort + 10; port++) {
      const isAvailable = await this.checkPort(port);
      if (isAvailable) {
        return port;
      }
    }
    return startPort; // Fallback
  }

  checkPort(port) {
    return new Promise((resolve) => {
      const net = require('net');
      const tester = net.createServer()
        .once('error', () => resolve(false))
        .once('listening', () => {
          tester.close();
          resolve(true);
        })
        .listen(port);
    });
  }

  getCodeDir() {
    if (this.context.project.codeDir) {
      return this.context.project.codeDir;
    }
    
    const taskDir = this.orchestrator.storage?.getCurrentTaskDir();
    if (taskDir) {
      return join(taskDir, 'build', 'code');
    }

    return null;
  }

  /**
   * Cleanup all running processes
   */
  cleanup() {
    this.log('Cleaning up executor processes...', 'info');
    
    for (const process of this.processes) {
      try {
        process.kill('SIGTERM');
        
        // Force kill after 5 seconds
        setTimeout(() => {
          try {
            process.kill('SIGKILL');
          } catch (e) {
            // Process already dead
          }
        }, 5000);
      } catch (e) {
        // Process already dead
      }
    }
    
    this.processes = [];
  }
}

export default ExecutorAgent;