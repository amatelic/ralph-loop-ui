/**
 * Project Setup Orchestrator
 * Coordinates project detection, config generation, and dev server startup
 */

import { spawn } from 'child_process';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { ProjectSetupDetector } from './detector.js';
import { ConfigGenerator } from './config-generator.js';

export class ProjectSetupOrchestrator {
  constructor(options = {}) {
    this.options = {
      autoStart: options.autoStart !== false,
      dryRun: options.dryRun || false,
      timeout: options.timeout || 30000,
      ...options
    };
    this.setupLog = [];
  }

  /**
   * Run complete project setup
   */
  async setup(codeDir, projectName) {
    this.log('Analyzing project requirements...', 'info');
    
    // 1. Detect tech stack
    const detector = new ProjectSetupDetector();
    const detections = await detector.detect(codeDir);
    
    this.log(`Detected: ${detections.framework || 'Vanilla'} ${detections.language === 'typescript' ? '+ TypeScript' : ''}`, 'info');
    if (detections.hasThreeJS) {
      this.log('  → Three.js detected', 'info');
    }
    
    // 2. Check existing configs
    const existingConfigs = await detector.configsExist(codeDir);
    if (existingConfigs.length > 0) {
      this.log(`Existing configs found: ${existingConfigs.join(', ')}`, 'warning');
      this.log('  → Skipping config generation (use --force to overwrite)', 'warning');
      return { 
        success: true, 
        skipped: true, 
        reason: 'Configs already exist',
        detections 
      };
    }
    
    // 3. Generate configs
    if (this.options.dryRun) {
      this.log('[DRY RUN] Would generate configs:', 'info');
      this.log('  - package.json', 'info');
      this.log('  - vite.config.js/ts', 'info');
      if (detections.language === 'typescript') {
        this.log('  - tsconfig.json', 'info');
      }
      this.log('  - .gitignore', 'info');
      this.log('  - index.html', 'info');
    } else {
      this.log('Generating project configuration...', 'info');
      
      const generator = new ConfigGenerator(detections, projectName);
      const generatedFiles = await generator.generateAll(codeDir);
      
      generatedFiles.forEach(file => {
        this.log(`  ✓ Created ${file}`, 'success');
      });
      
      // Create src directory if not exists
      const srcDir = join(codeDir, 'src');
      await mkdir(srcDir, { recursive: true });
      
      // Generate main entry if needed
      const mainEntry = generator.generateMainEntry();
      if (mainEntry) {
        await writeFile(join(codeDir, mainEntry.name), mainEntry.content, 'utf8');
        this.log(`  ✓ Created ${mainEntry.name}`, 'success');
      }
      
      // Generate index.css
      const indexCss = generator.generateIndexCss();
      await writeFile(join(srcDir, 'index.css'), indexCss, 'utf8');
      this.log(`  ✓ Created src/index.css`, 'success');
    }
    
    return {
      success: true,
      skipped: false,
      detections,
      needsInstall: !this.options.dryRun
    };
  }

  /**
   * Install dependencies
   */
  async installDependencies(codeDir) {
    if (this.options.dryRun) {
      this.log('[DRY RUN] Would run: npm install', 'info');
      return { success: true, output: 'Dry run mode' };
    }
    
    this.log('Installing dependencies (this may take a minute)...', 'info');
    
    return new Promise((resolve) => {
      const startTime = Date.now();
      
      const child = spawn('npm', ['install'], {
        cwd: codeDir,
        shell: true,
        timeout: 300000 // 5 minute timeout for npm install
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
        
        if (success) {
          this.log(`  ✓ Dependencies installed in ${(duration / 1000).toFixed(1)}s`, 'success');
        } else {
          this.log(`  ✗ npm install failed (exit code ${code})`, 'error');
          if (stderr) {
            this.log(`  Error: ${stderr.substring(0, 200)}`, 'error');
          }
        }
        
        resolve({
          success,
          exitCode: code,
          output: stdout,
          error: stderr,
          duration
        });
      });
      
      child.on('error', (error) => {
        this.log(`  ✗ Failed to start npm: ${error.message}`, 'error');
        resolve({
          success: false,
          exitCode: -1,
          error: error.message
        });
      });
    });
  }

  /**
   * Start dev server
   */
  async startDevServer(codeDir) {
    if (this.options.dryRun) {
      this.log('[DRY RUN] Would run: npm run dev', 'info');
      this.log('[DRY RUN] Dev server would start at http://localhost:5173', 'info');
      return { success: true, process: null };
    }
    
    if (!this.options.autoStart) {
      this.log('Skipping dev server startup (--no-start flag used)', 'info');
      this.log('To start manually, run:', 'info');
      this.log(`  cd ${codeDir}`, 'info');
      this.log('  npm run dev', 'info');
      return { success: true, process: null };
    }
    
    this.log('Starting development server...', 'info');
    
    return new Promise((resolve) => {
      const child = spawn('npm', ['run', 'dev'], {
        cwd: codeDir,
        shell: true,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      
      let serverStarted = false;
      
      child.stdout.on('data', (data) => {
        const output = data.toString();
        
        // Look for successful server start message
        if (output.includes('5173') || output.includes('Local:') || output.includes('ready')) {
          if (!serverStarted) {
            serverStarted = true;
            this.log('  ✓ Dev server started!', 'success');
            this.log('  → http://localhost:5173', 'success');
            
            // Give it a moment to fully start
            setTimeout(() => {
              resolve({ 
                success: true, 
                process: child,
                url: 'http://localhost:5173'
              });
            }, 1000);
          }
        }
        
        // Check for port already in use
        if (output.includes('EADDRINUSE') || output.includes('already in use')) {
          this.log('  ⚠ Port 5173 is already in use', 'warning');
          this.log('  → Server might already be running', 'info');
          resolve({ 
            success: true, 
            process: child,
            url: 'http://localhost:5173',
            alreadyRunning: true
          });
        }
      });
      
      child.stderr.on('data', (data) => {
        const error = data.toString();
        if (!serverStarted && !error.includes('DeprecationWarning')) {
          this.log(`  Server output: ${error.substring(0, 100)}`, 'info');
        }
      });
      
      // Timeout if server doesn't start
      setTimeout(() => {
        if (!serverStarted) {
          this.log('  ⚠ Server startup timeout (but it might still be starting)', 'warning');
          this.log('  → Check http://localhost:5173 in a few seconds', 'info');
          resolve({ 
            success: true, 
            process: child,
            url: 'http://localhost:5173',
            timeout: true
          });
        }
      }, this.options.timeout);
      
      child.on('error', (error) => {
        this.log(`  ✗ Failed to start dev server: ${error.message}`, 'error');
        resolve({
          success: false,
          error: error.message
        });
      });
    });
  }

  /**
   * Complete setup workflow
   */
  async runCompleteSetup(codeDir, projectName) {
    const results = {
      setup: null,
      install: null,
      devServer: null
    };
    
    // Step 1: Setup project configs
    results.setup = await this.setup(codeDir, projectName);
    
    if (!results.setup.success || results.setup.skipped) {
      return results;
    }
    
    // Step 2: Install dependencies
    if (results.setup.needsInstall) {
      results.install = await this.installDependencies(codeDir);
      
      if (!results.install.success) {
        this.log('Setup incomplete due to install failure', 'error');
        return results;
      }
    }
    
    // Step 3: Start dev server
    results.devServer = await this.startDevServer(codeDir);
    
    return results;
  }

  /**
   * Log helper
   */
  log(message, level) {
    const timestamp = new Date().toLocaleTimeString();
    const colors = {
      info: '\x1b[36m',    // cyan
      success: '\x1b[32m', // green
      warning: '\x1b[33m', // yellow
      error: '\x1b[31m',   // red
      reset: '\x1b[0m'
    };
    
    const color = colors[level] || colors.info;
    console.log(`${color}[${timestamp}] ${message}${colors.reset}`);
    
    this.setupLog.push({
      timestamp,
      level,
      message
    });
  }

  /**
   * Save setup report
   */
  async saveSetupReport(codeDir, results) {
    const report = {
      timestamp: new Date().toISOString(),
      log: this.setupLog,
      results
    };
    
    await writeFile(
      join(codeDir, 'project-setup.json'),
      JSON.stringify(report, null, 2),
      'utf8'
    );
  }
}

export default ProjectSetupOrchestrator;
