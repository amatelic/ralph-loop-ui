/**
 * Git Version Manager
 * Manages versioning using Git instead of folders
 */

import { spawn } from 'child_process';
import { writeFile, mkdir } from 'fs/promises';
import { existsSync } from 'fs';
import { join } from 'path';

export class GitVersionManager {
  constructor(buildDir) {
    this.buildDir = buildDir;
    this.isGitRepo = false;
  }

  /**
   * Initialize Git repository if not exists
   */
  async init() {
    const gitDir = join(this.buildDir, '.git');
    
    if (!existsSync(gitDir)) {
      console.log('  → Initializing Git repository...');
      await this.execGit(['init']);
      
      // Configure git user (required for commits)
      await this.execGit(['config', 'user.email', 'ralph@localhost']);
      await this.execGit(['config', 'user.name', 'Ralph GLM-5']);
      
      // Create .gitignore - exclude metadata and build artifacts
      await writeFile(
        join(this.buildDir, '.gitignore'),
        'node_modules/\ndist/\n*.log\n.env\n.DS_Store\nversions.json\n\n# TypeScript compiled output\n*.js.map\n*.d.ts\n!src/**/*.d.ts\n',
        'utf8'
      );
      
      this.isGitRepo = true;
      console.log('  ✓ Git repository initialized');
    } else {
      this.isGitRepo = true;
    }
  }

  /**
   * Create a new version commit
   * @param {string|number} versionNum - Version number for tracking
   * @param {string} message - Commit message (should include tag name prefix)
   * @param {string} tagName - Optional explicit tag name (extracted from message if not provided)
   */
  async createVersion(versionNum, message = null, tagName = null) {
    if (!this.isGitRepo) {
      await this.init();
    }

    const commitMessage = message || `Version ${versionNum}: Auto-generated`;
    
    // Extract tag name from message if not provided (format: "tagname: rest of message")
    const finalTagName = tagName || (commitMessage.includes(':') 
      ? commitMessage.split(':')[0] 
      : `v${versionNum}`);
    
    try {
      // Add all files
      await this.execGit(['add', '.']);
      
      // Commit
      await this.execGit(['commit', '-m', commitMessage]);
      
      // Create tag (use the provided/extracted tag name)
      await this.execGit(['tag', '-a', finalTagName, '-m', `Version ${versionNum}`]);
      
      console.log(`  ✓ Committed: ${commitMessage}`);
      console.log(`  → Tagged: ${finalTagName}`);
      
      return {
        success: true,
        version: versionNum,
        tag: finalTagName,
        message: commitMessage
      };
    } catch (error) {
      // If nothing to commit, that's ok
      if (error.message.includes('nothing to commit')) {
        console.log('  → No changes to commit');
        return { success: true, skipped: true };
      }
      
      // If tag already exists, try to delete and recreate
      if (error.message.includes('already exists')) {
        try {
          console.log(`  → Tag ${finalTagName} exists, updating...`);
          await this.execGit(['tag', '-d', finalTagName]);
          await this.execGit(['tag', '-a', finalTagName, '-m', `Version ${versionNum}`]);
          console.log(`  ✓ Committed: ${commitMessage}`);
          console.log(`  → Tagged: ${finalTagName}`);
          return {
            success: true,
            version: versionNum,
            tag: finalTagName,
            message: commitMessage
          };
        } catch (tagError) {
          console.error(`  ✗ Git tag update failed: ${tagError.message}`);
          return { success: false, error: tagError.message };
        }
      }
      
      console.error(`  ✗ Git commit failed: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get commit history
   */
  async getHistory() {
    try {
      const result = await this.execGit([
        'log', '--oneline', '--decorate', '--all',
        '--format=%H|%s|%ai|%D'
      ]);
      
      return result.stdout
        .split('\n')
        .filter(line => line.trim())
        .map(line => {
          const [hash, subject, date, refs] = line.split('|');
          return { hash, subject, date, refs };
        });
    } catch {
      return [];
    }
  }

  /**
   * Get current commit info
   */
  async getCurrentCommit() {
    try {
      const result = await this.execGit([
        'log', '-1', '--format=%H|%s|%ai'
      ]);
      
      const [hash, message, date] = result.stdout.trim().split('|');
      return { hash, message, date };
    } catch {
      return null;
    }
  }

  /**
   * Checkout specific version
   */
  async checkout(version) {
    try {
      await this.execGit(['checkout', `v${version}`]);
      console.log(`  → Checked out v${version}`);
      return { success: true };
    } catch (error) {
      console.error(`  ✗ Checkout failed: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * Execute git command
   */
  execGit(args) {
    return new Promise((resolve, reject) => {
      const child = spawn('git', args, {
        cwd: this.buildDir,
        shell: false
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
        if (code === 0) {
          resolve({ stdout, stderr, code });
        } else {
          reject(new Error(stderr || `Git command failed with code ${code}`));
        }
      });
      
      child.on('error', (error) => {
        reject(error);
      });
    });
  }

  /**
   * Save version metadata to JSON
   */
  async saveVersionsJson(versions) {
    const versionsData = {
      versions,
      latest: versions[versions.length - 1]?.version || 1,
      totalVersions: versions.length,
      type: 'git'
    };
    
    await writeFile(
      join(this.buildDir, 'versions.json'),
      JSON.stringify(versionsData, null, 2),
      'utf8'
    );
  }
}

export default GitVersionManager;
