/**
 * File Manifest System
 * Tracks file state, deletions, and orphans
 */

import { readFile, writeFile, access, readdir, stat } from 'fs/promises';
import { createHash } from 'crypto';
import { join, relative, basename } from 'path';

export class FileManifest {
  constructor(codeDir) {
    this.codeDir = codeDir;
    this.manifestPath = join(codeDir, '..', 'manifest.json');
    this.data = {
      version: '1.0.0',
      created: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      files: {},
      orphans: []
    };
  }

  /**
   * Load existing manifest or create new one
   */
  async load() {
    try {
      const content = await readFile(this.manifestPath, 'utf8');
      this.data = JSON.parse(content);
      return this;
    } catch (error) {
      // No existing manifest, start fresh
      this.data = {
        version: '1.0.0',
        created: new Date().toISOString(),
        lastUpdated: new Date().toISOString(),
        files: {},
        orphans: []
      };
      return this;
    }
  }

  /**
   * Save manifest to disk
   */
  async save() {
    this.data.lastUpdated = new Date().toISOString();
    await writeFile(this.manifestPath, JSON.stringify(this.data, null, 2), 'utf8');
  }

  /**
   * Add or update a file in the manifest
   */
  async addFile(filepath, content = null) {
    const fullPath = join(this.codeDir, filepath);
    let fileContent = content;
    
    if (!fileContent) {
      try {
        fileContent = await readFile(fullPath, 'utf8');
      } catch {
        fileContent = '';
      }
    }

    const hash = createHash('md5').update(fileContent).digest('hex');
    const stats = await stat(fullPath).catch(() => ({ size: 0, mtime: new Date() }));

    this.data.files[filepath] = {
      hash,
      size: stats.size,
      created: this.data.files[filepath]?.created || new Date().toISOString(),
      modified: new Date(stats.mtime).toISOString(),
      status: 'active'
    };

    return this;
  }

  /**
   * Mark a file as deleted
   */
  deleteFile(filepath, reason = 'Deleted', deletedBy = 'user') {
    if (this.data.files[filepath]) {
      this.data.files[filepath].status = 'deleted';
      this.data.files[filepath].deletedAt = new Date().toISOString();
      this.data.files[filepath].deletedReason = reason;
      this.data.files[filepath].deletedBy = deletedBy;
    } else {
      // Track files that were never in manifest
      this.data.files[filepath] = {
        status: 'deleted',
        deletedAt: new Date().toISOString(),
        deletedReason: reason,
        deletedBy: deletedBy,
        created: new Date().toISOString(),
        modified: new Date().toISOString(),
        hash: '',
        size: 0
      };
    }
    return this;
  }

  /**
   * Mark a directory as deleted (and all files within it)
   */
  deleteDirectory(dirpath, reason = 'Directory deleted', deletedBy = 'user') {
    // Mark all files in this directory as deleted
    for (const [filepath, fileData] of Object.entries(this.data.files)) {
      if (filepath.startsWith(dirpath + '/')) {
        fileData.status = 'deleted';
        fileData.deletedAt = new Date().toISOString();
        fileData.deletedReason = reason;
        fileData.deletedBy = deletedBy;
      }
    }
    return this;
  }

  /**
   * Check if a file exists in manifest
   */
  hasFile(filepath) {
    return filepath in this.data.files;
  }

  /**
   * Check if a file is currently active
   */
  isActive(filepath) {
    return this.data.files[filepath]?.status === 'active';
  }

  /**
   * Check if a file was deleted
   */
  isDeleted(filepath) {
    return this.data.files[filepath]?.status === 'deleted';
  }

  /**
   * Get deletion reason for a file
   */
  getDeletionReason(filepath) {
    return this.data.files[filepath]?.deletedReason || null;
  }

  /**
   * Get all active files
   */
  getActiveFiles() {
    return Object.entries(this.data.files)
      .filter(([_, data]) => data.status === 'active')
      .map(([filepath, _]) => filepath);
  }

  /**
   * Get all deleted files
   */
  getDeletedFiles() {
    return Object.entries(this.data.files)
      .filter(([_, data]) => data.status === 'deleted')
      .map(([filepath, data]) => ({
        filepath,
        deletedAt: data.deletedAt,
        reason: data.deletedReason,
        by: data.deletedBy
      }));
  }

  /**
   * Read file content with line limit
   * @param {string} filepath - Path to file
   * @param {number} maxLines - Maximum lines to read (default 100)
   * @returns {string} File content
   */
  async readFileContent(filepath, maxLines = 100) {
    try {
      const fullPath = join(this.codeDir, filepath);
      const content = await readFile(fullPath, 'utf8');
      const lines = content.split('\n');
      
      if (lines.length > maxLines) {
        return lines.slice(0, maxLines).join('\n') + '\n... [truncated, ' + (lines.length - maxLines) + ' more lines]';
      }
      
      return content;
    } catch (error) {
      return `[Error reading file: ${error.message}]`;
    }
  }

  /**
   * Get context for resuming work
   * @param {number} maxFiles - Maximum files to include (default 10)
   * @param {number} maxLines - Maximum lines per file (default 100)
   * @returns {Object} Resume context
   */
  async getResumeContext(maxFiles = 10, maxLines = 100) {
    const activeFiles = this.getActiveFiles();
    const deletedFiles = this.getDeletedFiles();
    
    // Sort active files by most recently modified
    const sortedFiles = activeFiles
      .map(filepath => ({
        filepath,
        ...this.data.files[filepath]
      }))
      .sort((a, b) => new Date(b.modified) - new Date(a.modified))
      .slice(0, maxFiles);
    
    // Read content for each file
    const fileContents = [];
    for (const file of sortedFiles) {
      const content = await this.readFileContent(file.filepath, maxLines);
      fileContents.push({
        filepath: file.filepath,
        content: content,
        lines: content.split('\n').length,
        size: file.size
      });
    }
    
    // Get recent deletions (last 5)
    const recentDeletions = deletedFiles
      .sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt))
      .slice(0, 5);
    
    return {
      activeFiles: fileContents,
      totalActiveFiles: activeFiles.length,
      recentDeletions: recentDeletions,
      totalDeletedFiles: deletedFiles.length,
      stats: this.getStats()
    };
  }

  /**
   * Find orphaned files (exist on disk but not in manifest as active)
   */
  async findOrphans() {
    const orphans = [];
    const activeFiles = new Set(this.getActiveFiles());

    try {
      await this.scanDirectory('', activeFiles, orphans);
    } catch (error) {
      console.error('Error scanning for orphans:', error);
    }

    this.data.orphans = orphans;
    return orphans;
  }

  /**
   * Recursively scan directory for orphans
   */
  async scanDirectory(dir, activeFiles, orphans) {
    const fullDir = join(this.codeDir, dir);
    
    try {
      const entries = await readdir(fullDir, { withFileTypes: true });
      
      for (const entry of entries) {
        const relativePath = dir ? `${dir}/${entry.name}` : entry.name;
        
        if (entry.isDirectory()) {
          await this.scanDirectory(relativePath, activeFiles, orphans);
        } else {
          // Check if this file is in the manifest as active
          if (!activeFiles.has(relativePath)) {
            // Check if it's in node_modules or other excluded dirs
            if (!relativePath.includes('node_modules') && 
                !relativePath.startsWith('.git')) {
              orphans.push(relativePath);
            }
          }
        }
      }
    } catch (error) {
      // Directory might not exist
    }
  }

  /**
   * Clean up orphaned files (mark as deleted)
   */
  async cleanupOrphans(reason = 'Orphaned file cleanup') {
    const orphans = await this.findOrphans();
    
    for (const orphan of orphans) {
      this.deleteFile(orphan, reason, 'cleanup');
    }

    return orphans;
  }

  /**
   * Get statistics about the project
   */
  getStats() {
    const allFiles = Object.values(this.data.files);
    const active = allFiles.filter(f => f.status === 'active');
    const deleted = allFiles.filter(f => f.status === 'deleted');

    return {
      total: allFiles.length,
      active: active.length,
      deleted: deleted.length,
      orphans: this.data.orphans.length,
      totalSize: active.reduce((sum, f) => sum + (f.size || 0), 0)
    };
  }

  /**
   * Generate a summary for logging
   */
  getSummary() {
    const active = this.getActiveFiles();
    const deleted = this.getDeletedFiles();

    return {
      activeCount: active.length,
      deletedCount: deleted.length,
      activeFiles: active,
      recentDeletions: deleted.slice(-10) // Last 10 deletions
    };
  }

  /**
   * Sync manifest with actual disk state
   */
  async sync() {
    // Find all files on disk
    const diskFiles = new Set();
    await this.scanDirectoryForSync('', diskFiles);

    // Mark files not on disk as deleted if they were active
    for (const [filepath, data] of Object.entries(this.data.files)) {
      if (data.status === 'active' && !diskFiles.has(filepath)) {
        data.status = 'deleted';
        data.deletedAt = new Date().toISOString();
        data.deletedReason = 'File removed from disk';
        data.deletedBy = 'sync';
      }
    }

    // Add new files found on disk
    for (const filepath of diskFiles) {
      if (!this.hasFile(filepath)) {
        await this.addFile(filepath);
      }
    }

    await this.save();
  }

  /**
   * Scan directory for sync operation
   */
  async scanDirectoryForSync(dir, fileSet) {
    const fullDir = join(this.codeDir, dir);
    
    try {
      const entries = await readdir(fullDir, { withFileTypes: true });
      
      for (const entry of entries) {
        const relativePath = dir ? `${dir}/${entry.name}` : entry.name;
        
        if (entry.isDirectory()) {
          // Skip certain directories
          if (entry.name === 'node_modules' || entry.name === '.git') {
            continue;
          }
          await this.scanDirectoryForSync(relativePath, fileSet);
        } else {
          fileSet.add(relativePath);
        }
      }
    } catch (error) {
      // Directory might not exist
    }
  }
}

export default FileManifest;