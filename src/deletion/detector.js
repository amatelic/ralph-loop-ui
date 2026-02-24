/**
 * Deletion Detector
 * Parses AI responses for file deletion commands and refactoring intent
 */

export class DeletionDetector {
  constructor() {
    // Patterns for explicit deletion commands
    this.deletionPatterns = [
      /DELETE:\s*([^\n]+)/i,                                    // DELETE: path/to/file
      /remove\s+(?:the\s+)?(?:old\s+)?file\s*:?\s*([^\n]+)/i,   // Remove the old file: path
      /delete\s+(?:the\s+)?file\s*:?\s*([^\n]+)/i,             // Delete file: path
      /drop\s+(?:the\s+)?(?:file\s+)?([^\n]+)/i,               // Drop file path
      /get\s+rid\s+of\s+([^\n]+)/i,                            // Get rid of path
      /clean\s+up\s*:?\s*([^\n]+)/i,                           // Clean up: path
      /remove\s+(?:the\s+)?directory\s*:?\s*([^\n]+)/i,        // Remove directory: path
      /delete\s+(?:the\s+)?folder\s*:?\s*([^\n]+)/i,           // Delete folder: path
      /consolidate.*(?:delete|remove)\s*:?\s*([^\n]+)/i,       // Consolidate and delete: path
      /merge.*(?:delete|remove)\s*:?\s*([^\n]+)/i,             // Merge and delete: path
      /(?:no\s+longer\s+need|not\s+needed).*:\s*([^\n]+)/i,    // No longer need: path
    ];

    // Refactoring intent keywords
    this.refactoringKeywords = [
      'refactor', 'reorganize', 'restructure', 'consolidate',
      'merge', 'split', 'extract', 'simplify', 'cleanup',
      'convert', 'migrate', 'upgrade', 'modernize', 'optimize',
      'rework', 'redesign', 'streamline', 'unify', 'centralize'
    ];

    // Patterns that suggest file reorganization
    this.reorganizationPatterns = [
      /move\s+(?:to|into)\s+([^\n]+)/i,                        // Move to components/
      /consolidate\s+(?:into|to)\s+([^\n]+)/i,                // Consolidate into one file
      /extract\s+(?:to|into)\s+([^\n]+)/i,                    // Extract to utils/
      /(?:reorganize|restructure)\s+(?:files?|code)/i,        // Reorganize files
      /(?:update|upgrade)\s+(?:to|from)\s+(?:typescript|tsx)/i, // Update to TypeScript
      /switch\s+(?:from|to)\s+(?:js|jsx|ts|tsx)/i,           // Switch from JS to TS
    ];
  }

  /**
   * Detect all deletions from AI response
   * @param {string} aiResponse - The AI's response text
   * @param {string[]} existingFiles - List of files currently in the project
   * @returns {Object} Detected deletions { files: [], directories: [], hasRefactoringIntent: boolean }
   */
  detectDeletions(aiResponse, existingFiles = []) {
    const files = [];
    const directories = [];
    const reasons = new Map();

    // Check for explicit DELETE patterns
    for (const pattern of this.deletionPatterns) {
      let match;
      const regex = new RegExp(pattern.source, pattern.flags);
      while ((match = regex.exec(aiResponse)) !== null) {
        const target = match[1].trim();
        const fullMatch = match[0];
        
        // Check if it's a directory
        if (this.isDirectoryPattern(target)) {
          directories.push(target);
          reasons.set(target, this.extractReason(fullMatch, target));
        } else {
          files.push(target);
          reasons.set(target, this.extractReason(fullMatch, target));
        }
      }
    }

    // Check for refactoring intent
    const hasRefactoringIntent = this.detectRefactoringIntent(aiResponse);

    return {
      files: [...new Set(files)], // Remove duplicates
      directories: [...new Set(directories)],
      hasRefactoringIntent,
      reasons
    };
  }

  /**
   * Detect extension conflicts between new and existing files
   * @param {Array} newFiles - New files being saved [{ filename: 'src/App.tsx' }]
   * @param {string[]} existingFiles - Existing files in project
   * @returns {Array} Conflicts [{ old: 'src/App.jsx', new: 'src/App.tsx', reason: '' }]
   */
  detectExtensionConflicts(newFiles, existingFiles) {
    const conflicts = [];
    const newBasenames = new Map();

    // Index new files by basename
    for (const file of newFiles) {
      const filename = file.filename || file;
      if (!filename) continue;
      
      const basename = filename.replace(/\.[^.]+$/, '');
      const ext = filename.match(/\.[^.]+$/)?.[0] || '';
      
      if (basename && ext) {
        newBasenames.set(basename, { ext, full: filename });
      }
    }

    // Check existing files for conflicts
    for (const existing of existingFiles) {
      if (!existing) continue;
      
      const basename = existing.replace(/\.[^.]+$/, '');
      const ext = existing.match(/\.[^.]+$/)?.[0] || '';
      
      if (newBasenames.has(basename)) {
        const newFile = newBasenames.get(basename);
        if (ext !== newFile.ext) {
          conflicts.push({
            old: existing,
            new: newFile.full,
            reason: `Extension conflict: ${ext} → ${newFile.ext}`,
            type: 'extension-conflict'
          });
        }
      }
    }

    return conflicts;
  }

  /**
   * Detect if AI is indicating refactoring intent
   * @param {string} aiResponse - AI response text
   * @returns {boolean}
   */
  detectRefactoringIntent(aiResponse) {
    const lower = aiResponse.toLowerCase();
    
    // Check for refactoring keywords
    const hasKeyword = this.refactoringKeywords.some(keyword => 
      lower.includes(keyword.toLowerCase())
    );

    // Check for reorganization patterns
    const hasReorganization = this.reorganizationPatterns.some(pattern => 
      pattern.test(aiResponse)
    );

    // Check for "delete", "remove", "drop" near file mentions
    const hasDeletionLanguage = /\b(delete|remove|drop|clean\s+up)\b.*\b(file|component|files|components)\b/i.test(aiResponse) ||
                                  /\b(file|component|files|components)\b.*\b(delete|remove|drop|clean\s+up)\b/i.test(aiResponse);

    return hasKeyword || hasReorganization || hasDeletionLanguage;
  }

  /**
   * Check if a target string indicates a directory
   * @param {string} target - Target path from AI
   * @returns {boolean}
   */
  isDirectoryPattern(target) {
    return target.endsWith('/') || 
           target.endsWith('/*') ||
           /\b(directory|folder|dir)\b/i.test(target) ||
           (!target.includes('.') && !target.includes('/')); // Assume bare names are dirs
  }

  /**
   * Extract reason for deletion from match context
   * @param {string} fullMatch - Full matched text
   * @param {string} target - Target file/dir
   * @returns {string}
   */
  extractReason(fullMatch, target) {
    // Try to find explanatory text after the deletion command
    const afterMatch = fullMatch.slice(fullMatch.indexOf(target) + target.length);
    
    if (afterMatch.includes('(') && afterMatch.includes(')')) {
      const reason = afterMatch.match(/\(([^)]+)\)/);
      if (reason) return reason[1];
    }

    // Look for "because", "since", "as", "to" explanations
    const explanationMatch = fullMatch.match(/(?:because|since|as|to|for)\s+(.+?)(?:\.|$)/i);
    if (explanationMatch) {
      return explanationMatch[1].trim();
    }

    // Default reasons based on context
    if (fullMatch.toLowerCase().includes('consolidate')) {
      return 'Consolidated into other files';
    }
    if (fullMatch.toLowerCase().includes('merge')) {
      return 'Merged with other components';
    }
    if (fullMatch.toLowerCase().includes('move')) {
      return 'Moved to different location';
    }
    if (fullMatch.toLowerCase().includes('old')) {
      return 'Replaced by newer implementation';
    }

    return 'AI requested deletion';
  }

  /**
   * Normalize file paths (handle relative paths, etc.)
   * @param {string} filepath - File path from AI
   * @param {string} baseDir - Base directory (e.g., 'src')
   * @returns {string}
   */
  normalizePath(filepath, baseDir = 'src') {
    // Remove quotes if present
    filepath = filepath.replace(/^["']|["']$/g, '');
    
    // Add src/ prefix if not present and doesn't start with /
    if (!filepath.startsWith('/') && !filepath.startsWith(baseDir + '/')) {
      filepath = `${baseDir}/${filepath}`;
    }

    // Clean up path
    return filepath.replace(/\/+/g, '/').replace(/^\//, '');
  }

  /**
   * Get all files that should be deleted based on analysis
   * @param {string} aiResponse - AI response
   * @param {Array} newFiles - New files being added
   * @param {string[]} existingFiles - Current files in project
   * @returns {Object} Full deletion analysis
   */
  analyze(aiResponse, newFiles, existingFiles) {
    const deletions = this.detectDeletions(aiResponse, existingFiles);
    const conflicts = this.detectExtensionConflicts(newFiles, existingFiles);
    const hasRefactoringIntent = this.detectRefactoringIntent(aiResponse);

    // Combine explicit deletions with extension conflicts
    const allDeletions = {
      explicit: {
        files: deletions.files.map(f => this.normalizePath(f)),
        directories: deletions.directories.map(d => this.normalizePath(d)),
        reasons: deletions.reasons
      },
      conflicts: conflicts.map(c => ({
        ...c,
        old: this.normalizePath(c.old),
        new: this.normalizePath(c.new)
      })),
      hasRefactoringIntent,
      totalCount: deletions.files.length + deletions.directories.length + conflicts.length
    };

    return allDeletions;
  }
}

export default DeletionDetector;