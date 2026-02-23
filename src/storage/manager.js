/**
 * Storage Manager
 * Handles directory creation and file persistence with Git versioning
 */

import { mkdir, writeFile, readFile, appendFile } from 'fs/promises';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { GitVersionManager } from './git-version-manager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export class StorageManager {
  constructor(baseDir = 'outputs') {
    this.baseDir = baseDir;
    this.currentTaskDir = null;
    this.versionCounter = 1;
    this.versions = [];
    this.gitManager = null;
  }

  /**
   * Create task directory with timestamp
   */
  async createTaskDirectory(taskTitle) {
    const timestamp = new Date().toISOString()
      .replace(/:/g, '-')
      .replace(/\.[0-9]{3}Z$/, '');
    
    const sanitizedTitle = taskTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .substring(0, 50)
      .replace(/-+$/, '');
    
    this.currentTaskDir = join(this.baseDir, `${timestamp}_${sanitizedTitle}`);
    
    // Create main directories
    await mkdir(join(this.currentTaskDir, 'planning'), { recursive: true });
    await mkdir(join(this.currentTaskDir, 'build'), { recursive: true });
    await mkdir(join(this.currentTaskDir, 'build', 'code'), { recursive: true });
    await mkdir(join(this.currentTaskDir, 'metrics'), { recursive: true });
    
    // Initialize Git version manager
    const buildDir = join(this.currentTaskDir, 'build');
    this.gitManager = new GitVersionManager(buildDir);
    
    console.log(`✓ Created output directory: ${this.currentTaskDir}`);
    
    return this.currentTaskDir;
  }

  /**
   * Save planning phase data
   */
  async savePlanning(data) {
    const planningDir = join(this.currentTaskDir, 'planning');
    
    await writeFile(
      join(planningDir, 'plan.md'),
      data.plan || '',
      'utf8'
    );
    
    await writeFile(
      join(planningDir, 'strategy.json'),
      JSON.stringify({
        strategy: data.strategy,
        timestamp: new Date().toISOString(),
        phase: data.phase
      }, null, 2),
      'utf8'
    );
    
    if (data.context) {
      await writeFile(
        join(planningDir, 'context.json'),
        JSON.stringify(data.context, null, 2),
        'utf8'
      );
    }
    
    console.log(`  → Saved planning data`);
  }

  /**
   * Save build phase data with Git versioning
   * New behavior: Saves to build/code/ and commits each version
   */
  async saveBuild(data, version = null) {
    const buildDir = join(this.currentTaskDir, 'build');
    const codeDir = join(buildDir, 'code');
    const versionNum = version || this.versionCounter;
    
    // Save full implementation
    await writeFile(
      join(buildDir, 'implementation.md'),
      data.implementation || '',
      'utf8'
    );
    
    // Separate code files and documentation (bash blocks)
    const codeFiles = [];
    const docBlocks = [];
    
    if (data.codeFiles && data.codeFiles.length > 0) {
      for (const file of data.codeFiles) {
        const lang = file.language?.toLowerCase() || '';
        const ext = file.extension?.toLowerCase() || '';
        
        // Check if it's a documentation block (bash, shell, text)
        if (['bash', 'shell', 'sh', 'text', 'markdown', 'md'].includes(lang) || 
            ['sh', 'bash'].includes(ext)) {
          docBlocks.push(file);
        } else {
          codeFiles.push(file);
        }
      }
    }
    
    // Save actual code files (overwrites previous versions)
    if (codeFiles.length > 0) {
      for (const file of codeFiles) {
        const filename = file.filename || `${file.name}.${file.ext}`;
        
        // Ensure parent directories exist
        const filePath = join(codeDir, filename);
        const fileDir = dirname(filePath);
        await mkdir(fileDir, { recursive: true });
        
        await writeFile(
          filePath,
          file.code || file.content,
          'utf8'
        );
      }
      console.log(`  → Saved ${codeFiles.length} code files`);
    }
    
    // Create README.md
    if (docBlocks.length > 0 || data.implementation) {
      await this.createReadme(buildDir, docBlocks, data.implementation, codeFiles);
    }
    
    // Save verification results
    if (data.verification) {
      await writeFile(
        join(buildDir, 'verification.json'),
        JSON.stringify(data.verification, null, 2),
        'utf8'
      );
    }
    
    // Initialize git if first save
    await this.gitManager.init();
    
    // Create commit with version tag
    const commitMessage = this.generateCommitMessage(versionNum, data);
    const gitResult = await this.gitManager.createVersion(versionNum, commitMessage);
    
    // Track this version
    this.versions.push({
      version: versionNum,
      timestamp: new Date().toISOString(),
      codeFiles: codeFiles.map(f => f.filename || `${f.name}.${f.ext}`),
      verification: data.verification,
      git: gitResult
    });
    
    // Update versions.json
    await this.gitManager.saveVersionsJson(this.versions);
    
    if (!version) {
      this.versionCounter++;
    }
    
    console.log(`  → Saved build data (version ${versionNum})`);
  }

  /**
   * Generate commit message based on changes
   */
  generateCommitMessage(versionNum, data) {
    const attempt = data.verification?.attempt || versionNum;
    
    if (data.verification?.passed) {
      if (attempt === 1) {
        return `v${versionNum}: Initial implementation`;
      } else {
        return `v${versionNum}: Fixed validation errors`;
      }
    } else {
      if (data.verification?.errors?.length > 0) {
        const errorCount = data.verification.errors.length;
        return `v${versionNum}: WIP - ${errorCount} validation error(s)`;
      }
      return `v${versionNum}: Auto-generated`;
    }
  }

  /**
   * Create README.md with installation instructions and documentation
   */
  async createReadme(buildDir, docBlocks, implementation, codeFiles) {
    let readmeContent = '# Project Setup Instructions\n\n';
    
    // Add installation instructions from bash blocks
    if (docBlocks.length > 0) {
      readmeContent += '## Installation\n\n';
      for (const block of docBlocks) {
        if (block.code && block.code.trim()) {
          readmeContent += '```bash\n';
          readmeContent += block.code.trim();
          readmeContent += '\n```\n\n';
        }
      }
    }
    
    // Extract text content from implementation (non-code parts)
    if (implementation) {
      // Remove code blocks to get descriptive text
      const textContent = implementation
        .replace(/```[\s\S]*?```/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      
      if (textContent) {
        readmeContent += '## Description\n\n';
        readmeContent += textContent;
        readmeContent += '\n\n';
      }
    }
    
    // Add file structure section
    if (codeFiles && codeFiles.length > 0) {
      readmeContent += '## File Structure\n\n';
      readmeContent += '```\n';
      for (const file of codeFiles) {
        const filename = file.filename || `${file.name}.${file.extension}`;
        readmeContent += `${filename}\n`;
      }
      readmeContent += '```\n\n';
    }
    
    // Add how to run section
    readmeContent += '## How to Run\n\n';
    readmeContent += '1. Install dependencies using the commands above\n';
    readmeContent += '2. Import the components into your React application\n';
    readmeContent += '3. Start your development server\n\n';
    
    // Add Git versioning info
    readmeContent += '## Version History\n\n';
    readmeContent += 'This project uses Git for version control.\n';
    readmeContent += 'View history: `git log --oneline`\n';
    readmeContent += 'View changes: `git diff v1 v2`\n';
    readmeContent += 'Checkout version: `git checkout v1`\n\n';
    
    await writeFile(
      join(buildDir, 'README.md'),
      readmeContent,
      'utf8'
    );
    
    console.log(`  → Saved README.md with setup instructions`);
  }

  /**
   * Save validation history
   */
  async saveValidationHistory(validationData) {
    const buildDir = join(this.currentTaskDir, 'build');
    const historyPath = join(buildDir, 'validation-history.json');
    
    let history = [];
    if (existsSync(historyPath)) {
      const existing = await readFile(historyPath, 'utf8');
      history = JSON.parse(existing);
    }
    
    history.push({
      timestamp: new Date().toISOString(),
      ...validationData
    });
    
    await writeFile(
      historyPath,
      JSON.stringify(history, null, 2),
      'utf8'
    );
  }

  /**
   * Save version metadata
   */
  async saveVersionMetadata(version, metadata) {
    const buildDir = join(this.currentTaskDir, 'build');
    const metadataPath = join(buildDir, 'metadata.json');
    
    let allMetadata = {};
    if (existsSync(metadataPath)) {
      const existing = await readFile(metadataPath, 'utf8');
      allMetadata = JSON.parse(existing);
    }
    
    allMetadata[`v${version}`] = {
      version,
      timestamp: new Date().toISOString(),
      ...metadata
    };
    
    await writeFile(
      metadataPath,
      JSON.stringify(allMetadata, null, 2),
      'utf8'
    );
  }

  /**
   * Save metrics
   */
  async saveMetrics(data) {
    const metricsDir = join(this.currentTaskDir, 'metrics');
    
    // Execution log
    await writeFile(
      join(metricsDir, 'execution.log'),
      data.logs.join('\n'),
      'utf8'
    );
    
    // Metrics JSON
    await writeFile(
      join(metricsDir, 'metrics.json'),
      JSON.stringify({
        tokens: data.tokens,
        latency: data.latency,
        timestamp: new Date().toISOString(),
        ...data.custom
      }, null, 2),
      'utf8'
    );
    
    // Timeline
    await writeFile(
      join(metricsDir, 'timeline.json'),
      JSON.stringify(data.timeline, null, 2),
      'utf8'
    );
    
    console.log(`  → Saved metrics`);
  }

  /**
   * Append to execution log in real-time
   */
  async appendToLog(message) {
    const logPath = join(this.currentTaskDir, 'metrics', 'execution.log');
    const timestamp = new Date().toISOString();
    const line = `[${timestamp}] ${message}\n`;
    
    // Append to file
    await appendFile(logPath, line, 'utf8');
  }

  /**
   * Get current task directory
   */
  getCurrentTaskDir() {
    return this.currentTaskDir;
  }

  /**
   * Get Git version manager
   */
  getGitManager() {
    return this.gitManager;
  }
}

export default StorageManager;
