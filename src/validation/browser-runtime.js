/**
 * Browser Runtime Validator
 * Opens browser with Puppeteer and checks for runtime errors
 */

import puppeteer from 'puppeteer';
import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import { join } from 'path';

export class BrowserRuntimeValidator {
  constructor(options = {}) {
    this.options = {
      headless: true,
      timeout: 60000,
      waitTime: 10000,
      screenshotOnError: true,
      ports: [5173, 5174, 5175],
      ...options
    };
    
    this.runtimeErrors = [];
    this.serverProcess = null;
    this.browser = null;
  }

  /**
   * Validate runtime by opening browser and checking for errors
   */
  async validate(codeDir, projectType = {}) {
    const errors = [];
    const warnings = [];
    let screenshotPath = null;
    
    console.log('[RUNTIME] Starting runtime validation...');
    
    try {
      // Find available port
      const port = await this.findAvailablePort();
      console.log(`[RUNTIME] Using port ${port}`);
      
      // Start dev server
      const serverStarted = await this.startDevServer(codeDir, port);
      if (!serverStarted) {
        errors.push({
          file: 'runtime',
          line: 0,
          message: 'Failed to start dev server within timeout',
          type: 'runtime'
        });
        return { passed: false, errors, warnings, screenshot: null };
      }
      
      console.log(`[RUNTIME] Server started on port ${port}`);
      
      // Launch browser
      this.browser = await puppeteer.launch({
        headless: this.options.headless,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
      });
      
      const page = await this.browser.newPage();
      
      // Capture console messages
      page.on('console', (msg) => {
        const type = msg.type();
        const text = msg.text();
        
        if (type === 'error') {
          if (!this.shouldFilterError(text)) {
            this.runtimeErrors.push({
              type: 'console.error',
              message: text
            });
          }
        } else if (type === 'warning') {
          if (!this.shouldFilterWarning(text)) {
            warnings.push({
              file: 'runtime',
              message: text
            });
          }
        }
      });
      
      // Capture page errors
      page.on('pageerror', (error) => {
        if (!this.shouldFilterError(error.message)) {
          this.runtimeErrors.push({
            type: 'pageerror',
            message: error.message,
            stack: error.stack
          });
        }
      });
      
      // Navigate to app
      const url = `http://localhost:${port}`;
      console.log(`[RUNTIME] Opening browser at ${url}`);
      
      await page.goto(url, {
        waitUntil: 'networkidle2',
        timeout: 30000
      });
      
      // Wait for runtime errors to occur
      console.log(`[RUNTIME] Waiting ${this.options.waitTime}ms for runtime errors...`);
      await new Promise(resolve => setTimeout(resolve, this.options.waitTime));
      
      // Check for errors
      if (this.runtimeErrors.length > 0) {
        console.log(`[RUNTIME] Found ${this.runtimeErrors.length} runtime error(s)`);
        
        // Take screenshot if enabled
        if (this.options.screenshotOnError) {
          screenshotPath = join(codeDir, '..', 'runtime-error.jpg');
          await page.screenshot({
            path: screenshotPath,
            type: 'jpeg',
            quality: 80
          });
          console.log(`[RUNTIME] Screenshot saved: ${screenshotPath}`);
        }
        
        // Format errors
        for (const error of this.runtimeErrors) {
          errors.push({
            file: 'runtime',
            line: 0,
            message: `[${error.type}] ${error.message}`,
            type: 'runtime',
            details: error.stack || ''
          });
        }
      } else {
        console.log('[RUNTIME] No runtime errors detected ✓');
      }
      
    } catch (error) {
      errors.push({
        file: 'runtime',
        line: 0,
        message: `Runtime validation error: ${error.message}`,
        type: 'runtime'
      });
    } finally {
      // Cleanup
      await this.cleanup();
    }
    
    return {
      passed: errors.length === 0,
      errors,
      warnings,
      screenshot: screenshotPath
    };
  }

  /**
   * Find available port from the list
   */
  async findAvailablePort() {
    for (const port of this.options.ports) {
      const isAvailable = await this.checkPort(port);
      if (isAvailable) {
        return port;
      }
    }
    throw new Error(`No available ports found: ${this.options.ports.join(', ')}`);
  }

  /**
   * Check if port is available
   */
  checkPort(port) {
    return new Promise(async (resolve) => {
      const net = await import('net');
      const tester = net.createServer()
        .once('error', () => resolve(false))
        .once('listening', () => {
          tester.close();
          resolve(true);
        })
        .listen(port);
    });
  }

  /**
   * Start dev server
   */
  async startDevServer(codeDir, port) {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        resolve(false);
      }, this.options.timeout);
      
      this.serverProcess = spawn('npm', ['run', 'dev'], {
        cwd: codeDir,
        shell: true,
        env: { ...process.env, PORT: port.toString() }
      });
      
      let output = '';
      
      const checkReady = (data) => {
        output += data.toString();
        // Check for Vite ready message or any server started indicator
        if (output.includes('Local:') || output.includes('ready') || output.includes('http://localhost')) {
          clearTimeout(timeout);
          resolve(true);
        }
      };
      
      this.serverProcess.stdout.on('data', checkReady);
      this.serverProcess.stderr.on('data', checkReady);
      
      this.serverProcess.on('error', () => {
        clearTimeout(timeout);
        resolve(false);
      });
    });
  }

  /**
   * Filter out known non-critical errors
   */
  shouldFilterError(message) {
    const filters = [
      /React DevTools/,
      /Download the React DevTools/,
      /Download the Apollo DevTools/,
      /\[HMR\]/,
      /WebSocket/,
      /ws:/
    ];
    
    return filters.some(pattern => pattern.test(message));
  }

  /**
   * Filter out known non-critical warnings
   */
  shouldFilterWarning(message) {
    const filters = [
      /React StrictMode/,
      /StrictMode/,
      /DevTools/,
      /source-map/,
      /Source map/,
      /performance/,
      /Performance/,
      /Download the React DevTools/,
      /Hot Module Replacement/,
      /HMR/,
      /\[Fast Refresh\]/
    ];
    
    return filters.some(pattern => pattern.test(message));
  }

  /**
   * Cleanup resources
   */
  async cleanup() {
    // Close browser
    if (this.browser) {
      try {
        await this.browser.close();
      } catch (e) {
        // Ignore
      }
      this.browser = null;
    }
    
    // Kill server
    if (this.serverProcess) {
      try {
        this.serverProcess.kill('SIGTERM');
        // Force kill after 5 seconds if still running
        setTimeout(() => {
          try {
            this.serverProcess.kill('SIGKILL');
          } catch (e) {
            // Ignore
          }
        }, 5000);
      } catch (e) {
        // Ignore
      }
      this.serverProcess = null;
    }
  }
}

export default BrowserRuntimeValidator;