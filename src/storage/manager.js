/**
 * Storage Manager
 * Handles directory creation and file persistence with Git versioning
 */

import { mkdir, writeFile, readFile, appendFile, rm } from 'fs/promises';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { GitVersionManager } from './git-version-manager.js';
import { DeletionDetector } from '../deletion/detector.js';
import { FileManifest } from './manifest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Project configuration templates
 */
const PROJECT_CONFIGS = {
  typescript: {
    'tsconfig.json': {
      compilerOptions: {
        target: "ES2020",
        useDefineForClassFields: true,
        lib: ["ES2020", "DOM", "DOM.Iterable"],
        module: "ESNext",
        skipLibCheck: true,
        moduleResolution: "bundler",
        allowImportingTsExtensions: true,
        resolveJsonModule: true,
        isolatedModules: true,
        noEmit: true,
        jsx: "react-jsx",
        strict: true,
        noUnusedLocals: true,
        noUnusedParameters: true,
        noFallthroughCasesInSwitch: true,
        outDir: "./dist",
        rootDir: "."
      },
      include: ["src/**/*", "*.ts", "*.tsx"],
      exclude: ["node_modules", "dist"],
      references: [{ path: "./tsconfig.node.json" }]
    },
    'tsconfig.node.json': {
      compilerOptions: {
        composite: true,
        skipLibCheck: true,
        module: "ESNext",
        moduleResolution: "bundler",
        allowSyntheticDefaultImports: true,
        noEmit: true
      },
      include: ["vite.config.ts"]
    }
  },
  vite: {
    'vite.config.ts': `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
})`,
    'vite.config.js': `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
})`
  }
};

export class StorageManager {
  constructor(baseDir = 'outputs') {
    this.baseDir = baseDir;
    this.currentTaskDir = null;
    this.versionCounter = 1;
    this.versions = [];
    this.gitManager = null;
    this.deletionDetector = new DeletionDetector();
    this.manifest = null;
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
    
    // Initialize Git version manager in code directory (the project itself)
    const codeDir = join(this.currentTaskDir, 'build', 'code');
    this.gitManager = new GitVersionManager(codeDir);
    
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
   * Detect project type from code files
   */
  detectProjectType(codeFiles, implementation) {
    const hasTypeScript = codeFiles.some(f => 
      f.extension === 'ts' || f.extension === 'tsx' ||
      f.filename?.endsWith('.ts') || f.filename?.endsWith('.tsx')
    );
    
    const hasReact = codeFiles.some(f => {
      const content = f.code || '';
      return content.includes('import React') || 
             content.includes('from "react"') ||
             content.includes("from 'react'") ||
             content.includes('return <') ||
             content.includes('jsx');
    });
    
    const hasThreeJS = codeFiles.some(f => {
      const content = f.code || '';
      return content.includes('three') ||
             content.includes('@react-three/fiber') ||
             content.includes('@react-three/drei') ||
             content.includes('THREE.');
    });
    
    return {
      isTypeScript: hasTypeScript,
      isReact: hasReact,
      hasThreeJS: hasThreeJS
    };
  }

  /**
   * Generate package.json with proper dependencies
   */
  generatePackageJson(projectType) {
    const deps = {};
    const devDeps = {};
    
    if (projectType.isReact) {
      deps['react'] = '^18.2.0';
      deps['react-dom'] = '^18.2.0';
    }
    
    if (projectType.hasThreeJS) {
      deps['three'] = '^0.160.0';
      if (projectType.isReact) {
        deps['@react-three/fiber'] = '^8.15.0';
        deps['@react-three/drei'] = '^9.92.0';
      }
    }
    
    devDeps['vite'] = '^5.0.0';
    
    if (projectType.isReact) {
      devDeps['@vitejs/plugin-react'] = '^4.2.0';
    }
    
    if (projectType.isTypeScript) {
      devDeps['typescript'] = '^5.3.0';
      if (projectType.isReact) {
        devDeps['@types/react'] = '^18.2.0';
        devDeps['@types/react-dom'] = '^18.2.0';
      }
      if (projectType.hasThreeJS) {
        devDeps['@types/three'] = '^0.160.0';
      }
    }
    
    return {
      name: 'generated-project',
      private: true,
      version: '0.0.0',
      type: 'module',
      scripts: {
        dev: 'vite',
        build: 'vite build',
        preview: 'vite preview'
      },
      dependencies: deps,
      devDependencies: devDeps
    };
  }

  /**
   * Generate index.html entry point
   */
  generateIndexHtml(projectType) {
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/vite.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Generated Project</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${projectType.isTypeScript ? '/src/main.tsx' : '/src/main.jsx'}"></script>
  </body>
</html>`;
  }

  /**
   * Save build phase data with Git versioning
   * New behavior: Saves to build/code/ and commits each version
   * @param {Object} data - Build data
   * @param {string|number|null} version - Version identifier (can be "subtask.attempt" format)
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
    
    // Detect project type BEFORE filtering (need all files for detection)
    const projectType = this.detectProjectType(codeFiles, data.implementation);
    console.log(`  → Detected project type: ${projectType.isTypeScript ? 'TypeScript' : 'JavaScript'} + ${projectType.isReact ? 'React' : 'Vanilla'}${projectType.hasThreeJS ? ' + Three.js' : ''}`);
    
    // Filter out config files that should be auto-generated
    const configFiles = ['package.json', 'index.html', 'vite.config.ts', 'vite.config.js', 'tsconfig.json', 'tsconfig.node.json'];
    const sourceFiles = codeFiles.filter(file => {
      const filename = file.filename || `${file.name}.${file.ext}`;
      const basename = filename.split('/').pop().toLowerCase();
      const isConfig = configFiles.includes(basename);
      if (isConfig) {
        console.log(`  ⚠️  Skipping AI-generated config file: ${filename} (will use auto-generated)`);
      }
      return !isConfig;
    });
    
    // Load or initialize manifest
    if (!this.manifest) {
      this.manifest = new FileManifest(codeDir);
      await this.manifest.load();
    }
    
    // Handle deletions and conflicts
    await this.handleDeletionsAndConflicts(data.implementation, sourceFiles, codeDir);
    
    // Save actual code files (overwrites previous versions)
    if (sourceFiles.length > 0) {
      for (const file of sourceFiles) {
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
        
        // Update manifest
        await this.manifest.addFile(filename, file.code || file.content);
      }
      console.log(`  → Saved ${sourceFiles.length} code files`);
    }
    
    // Save manifest
    await this.manifest.save();
    
    // Generate project configs if this is a TypeScript/React project
    if (projectType.isTypeScript || projectType.isReact) {
      await this.generateProjectConfigs(codeDir, projectType);
    }
    
    // Create README.md in the project directory (codeDir) so it's tracked by Git
    if (docBlocks.length > 0 || data.implementation || codeFiles.length > 0) {
      await this.createReadme(codeDir, docBlocks, data.implementation, codeFiles, projectType);
    }
    
    // Save verification results in buildDir (not tracked by Git)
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
    // Extract tag name from commit message (it's at the start before the colon)
    const tagName = commitMessage.split(':')[0];
    const gitResult = await this.gitManager.createVersion(versionNum, commitMessage, tagName);
    
    // Track this version
    this.versions.push({
      version: versionNum,
      timestamp: new Date().toISOString(),
      codeFiles: codeFiles.map(f => f.filename || `${f.name}.${f.ext}`),
      verification: data.verification,
      git: gitResult
    });
    
    // Update versions.json in buildDir (not in codeDir, not tracked by Git)
    await this.saveVersionsJson(this.versions);
    
    if (!version) {
      this.versionCounter++;
    }
    
    console.log(`  ✓ Generated project configs (${projectType.isTypeScript ? 'TypeScript' : 'JavaScript'} + ${projectType.isReact ? 'React' : 'Vanilla'}${projectType.hasThreeJS ? ' + Three.js' : ''})`);
    console.log(`  → Saved build data (version ${versionNum})`);
  }

  /**
   * Generate project configuration files
   */
  async generateProjectConfigs(codeDir, projectType) {
    // Generate package.json
    const packageJson = this.generatePackageJson(projectType);
    await writeFile(
      join(codeDir, 'package.json'),
      JSON.stringify(packageJson, null, 2),
      'utf8'
    );
    
    // Generate index.html
    const indexHtml = this.generateIndexHtml(projectType);
    await writeFile(
      join(codeDir, 'index.html'),
      indexHtml,
      'utf8'
    );
    
    // Generate vite.config
    if (projectType.isTypeScript) {
      await writeFile(
        join(codeDir, 'vite.config.ts'),
        PROJECT_CONFIGS.vite['vite.config.ts'],
        'utf8'
      );
      
      // Generate tsconfig files
      await writeFile(
        join(codeDir, 'tsconfig.json'),
        JSON.stringify(PROJECT_CONFIGS.typescript['tsconfig.json'], null, 2),
        'utf8'
      );
      await writeFile(
        join(codeDir, 'tsconfig.node.json'),
        JSON.stringify(PROJECT_CONFIGS.typescript['tsconfig.node.json'], null, 2),
        'utf8'
      );
    } else {
      await writeFile(
        join(codeDir, 'vite.config.js'),
        PROJECT_CONFIGS.vite['vite.config.js'],
        'utf8'
      );
    }
  }

  /**
   * Generate commit message based on changes
   * @param {string|number} versionNum - Version number (can be "subtask.attempt" format)
   * @param {Object} data - Build data with verification info
   */
  generateCommitMessage(versionNum, data) {
    const subtaskIdx = data.verification?.subtaskIndex;
    const attempt = data.verification?.attempt || versionNum;
    
    // Format version tag - if subtask is specified, use format like "s2-v1" or "2.1"
    let tagName;
    if (typeof versionNum === 'string' && versionNum.includes('.')) {
      // Already in subtask.attempt format
      tagName = `v${versionNum}`;
    } else if (subtaskIdx !== null && subtaskIdx !== undefined) {
      tagName = `s${subtaskIdx}-v${attempt}`;
    } else {
      tagName = `v${versionNum}`;
    }
    
    // Generate message
    let message;
    if (data.verification?.passed) {
      if (attempt === 1) {
        message = 'Initial implementation';
      } else {
        message = 'Fixed validation errors';
      }
    } else {
      if (data.verification?.errors?.length > 0) {
        const errorCount = data.verification.errors.length;
        message = `WIP - ${errorCount} validation error(s)`;
      } else {
        message = 'Auto-generated';
      }
    }
    
    return `${tagName}: ${message}`;
  }

  /**
   * Create README.md with installation instructions and documentation
   * @param {string} buildDir - Build directory path
   * @param {Array} docBlocks - Documentation blocks
   * @param {string} implementation - Implementation text
   * @param {Array} codeFiles - Code files
   * @param {Object} projectType - Project type info {isTypeScript, isReact, hasThreeJS}
   */
  async createReadme(buildDir, docBlocks, implementation, codeFiles, projectType = {}) {
    let readmeContent = '# Project Setup Instructions\n\n';
    
    // Add installation instructions section with proper npm commands
    readmeContent += '## Installation\n\n';
    readmeContent += 'Install dependencies and start the development server:\n\n';
    readmeContent += '```bash\n';
    readmeContent += '# Install dependencies\n';
    readmeContent += 'npm install\n\n';
    readmeContent += '# Start development server\n';
    readmeContent += 'npm run dev\n';
    readmeContent += '```\n\n';
    
    // Add project type info
    if (projectType.isReact || projectType.isTypeScript || projectType.hasThreeJS) {
      readmeContent += '## Project Type\n\n';
      const types = [];
      if (projectType.isTypeScript) types.push('TypeScript');
      if (projectType.isReact) types.push('React');
      if (projectType.hasThreeJS) types.push('Three.js');
      readmeContent += `This project uses: ${types.join(' + ')}\n\n`;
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
    readmeContent += '1. **Install dependencies**: Run `npm install` to install all required packages\n';
    readmeContent += '2. **Start the dev server**: Run `npm run dev` to start the development server\n';
    readmeContent += '3. **Open your browser**: Navigate to `http://localhost:5173`\n\n';
    readmeContent += '### Available Scripts\n\n';
    readmeContent += '- `npm run dev` - Start development server with hot reload\n';
    readmeContent += '- `npm run build` - Build for production\n';
    readmeContent += '- `npm run preview` - Preview production build\n\n';
    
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
   * Save versions metadata to buildDir (not tracked by Git)
   */
  async saveVersionsJson(versions) {
    const buildDir = join(this.currentTaskDir, 'build');
    const versionsData = {
      versions,
      latest: versions[versions.length - 1]?.version || 1,
      totalVersions: versions.length,
      type: 'git'
    };
    
    await writeFile(
      join(buildDir, 'versions.json'),
      JSON.stringify(versionsData, null, 2),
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
   * Set current task directory (for resuming)
   */
  async setCurrentTaskDir(dir) {
    this.currentTaskDir = dir;
    
    // Reinitialize git manager for the resumed directory
    const codeDir = join(dir, 'build', 'code');
    this.gitManager = new GitVersionManager(codeDir);
    
    // Load manifest if exists (for resuming)
    this.manifest = new FileManifest(codeDir);
    await this.manifest.load();
  }

  /**
   * Get Git version manager
   */
  getGitManager() {
    return this.gitManager;
  }

  /**
   * Handle deletions and extension conflicts
   */
  async handleDeletionsAndConflicts(aiResponse, newFiles, codeDir) {
    const deletions = [];
    
    // Get existing files from manifest
    const existingFiles = this.manifest.getActiveFiles();
    
    // Detect deletions from AI response
    const deletionAnalysis = this.deletionDetector.analyze(aiResponse, newFiles, existingFiles);
    
    // Handle explicit deletions
    for (const file of deletionAnalysis.explicit.files) {
      const normalizedPath = this.deletionDetector.normalizePath(file);
      if (await this.deleteFile(normalizedPath, codeDir, deletionAnalysis.explicit.reasons.get(file) || 'AI requested')) {
        deletions.push({ type: 'file', path: normalizedPath, reason: 'AI requested' });
      }
    }
    
    // Handle directory deletions
    for (const dir of deletionAnalysis.explicit.directories) {
      const normalizedDir = this.deletionDetector.normalizePath(dir);
      if (await this.deleteDirectory(normalizedDir, codeDir, deletionAnalysis.explicit.reasons.get(dir) || 'AI requested')) {
        deletions.push({ type: 'directory', path: normalizedDir, reason: 'AI requested' });
      }
    }
    
    // Handle extension conflicts
    for (const conflict of deletionAnalysis.conflicts) {
      if (await this.deleteFile(conflict.old, codeDir, conflict.reason)) {
        deletions.push({ type: 'extension-conflict', path: conflict.old, reason: conflict.reason });
      }
    }
    
    // Log deletions prominently
    if (deletions.length > 0) {
      console.log('\n========================================');
      console.log('🗑️  File Operations');
      console.log('========================================');
      
      const filesDeleted = deletions.filter(d => d.type === 'file');
      const dirsDeleted = deletions.filter(d => d.type === 'directory');
      const conflictsResolved = deletions.filter(d => d.type === 'extension-conflict');
      
      if (filesDeleted.length > 0) {
        console.log(`\nFiles Deleted (${filesDeleted.length}):`);
        filesDeleted.forEach(d => console.log(`  ✗ ${d.path} (${d.reason})`));
      }
      
      if (dirsDeleted.length > 0) {
        console.log(`\nDirectories Deleted (${dirsDeleted.length}):`);
        dirsDeleted.forEach(d => console.log(`  ✗ ${d.path}/ (${d.reason})`));
      }
      
      if (conflictsResolved.length > 0) {
        console.log(`\nExtension Conflicts Resolved (${conflictsResolved.length}):`);
        conflictsResolved.forEach(d => console.log(`  ✗ ${d.path} (${d.reason})`));
      }
      
      const stats = this.manifest.getStats();
      console.log(`\nActive Files: ${stats.active}`);
      console.log('========================================\n');
    }
  }

  /**
   * Delete a file and update manifest
   */
  async deleteFile(filepath, codeDir, reason) {
    const fullPath = join(codeDir, filepath);
    
    try {
      // Check if file exists
      await access(fullPath);
      
      // Delete the file
      await rm(fullPath);
      
      // Update manifest
      this.manifest.deleteFile(filepath, reason, 'ai');
      
      return true;
    } catch (error) {
      // File doesn't exist or already deleted
      return false;
    }
  }

  /**
   * Delete a directory and update manifest
   */
  async deleteDirectory(dirpath, codeDir, reason) {
    const fullPath = join(codeDir, dirpath);
    
    try {
      // Check if directory exists
      await access(fullPath);
      
      // Delete the directory recursively
      await rm(fullPath, { recursive: true, force: true });
      
      // Update manifest
      this.manifest.deleteDirectory(dirpath, reason, 'ai');
      
      return true;
    } catch (error) {
      // Directory doesn't exist or already deleted
      return false;
    }
  }
}

export default StorageManager;
