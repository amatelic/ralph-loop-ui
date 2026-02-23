/**
 * Task Splitter - Breaks large tasks into manageable subtasks
 * Helps avoid token/context window limits
 */

export class TaskSplitter {
  constructor(glm5Client) {
    this.glm5Client = glm5Client;
  }

  /**
   * Analyze if a task needs to be split based on complexity
   */
  shouldSplit(taskDescription) {
    const lowerDesc = taskDescription.toLowerCase();
    
    // Strong indicators (any one of these triggers splitting)
    const strongIndicators = [
      /create.*and.*(add|implement|build)/i,
      /build.*and.*(add|implement|create)/i,
      /implement.*and.*(add|build|create)/i,
      /with.*and.*(add|implement|create|build)/i,
      /full.*app/i,
      /complete.*(application|project|system)/i,
      /comprehensive/i,
    ];
    
    const hasStrongIndicator = strongIndicators.some(pattern => pattern.test(lowerDesc));
    
    // Check for multiple components/features
    const componentWords = [
      'planet', 'city', 'pins', 'animation', 'component', 'function', 
      'api', 'database', 'ui', 'test', 'react', 'three.js', 'threejs',
      'visualization', 'panel', 'dashboard', 'map', 'chart', 'graph',
      'frontend', 'backend', 'server', 'database', 'auth', 'login'
    ];
    const componentCount = componentWords.filter(word => lowerDesc.includes(word)).length;
    
    // Check for feature keywords
    const featureWords = ['animation', 'component', 'function', 'api', 'database', 'ui', 'test', 'visualization'];
    const featureCount = featureWords.filter(word => lowerDesc.includes(word)).length;
    
    // Check action verbs (indicates multiple actions)
    const actionWords = ['create', 'build', 'implement', 'add', 'design', 'develop', 'make'];
    const actionsInDesc = actionWords.filter(word => lowerDesc.includes(word));
    const hasMultipleActions = actionsInDesc.length >= 2;
    
    // Length checks
    const isMedium = taskDescription.length > 60;
    const isLong = taskDescription.length > 120;
    
    // Decision logic
    if (hasStrongIndicator) return true;
    if (componentCount >= 3) return true;
    if (featureCount >= 2 && isMedium) return true;
    if (hasMultipleActions && componentCount >= 2) return true;
    if (isLong) return true;
    
    return false;
  }

  /**
   * Split a large task into smaller subtasks
   */
  async splitTask(taskDescription) {
    // Use GLM-5 to analyze and split the task
    const splitPrompt = this.buildSplitPrompt(taskDescription);
    
    try {
      const response = await this.glm5Client.generateCompletion(splitPrompt, { 
        phase: 'plan',
        maxTokens: 2000 // Keep split analysis small
      });
      
      if (!response.success) {
        // Fallback to simple splitting
        return this.fallbackSplit(taskDescription);
      }
      
      // Parse the subtasks from the response
      const subtasks = this.parseSubtasks(response.content);
      
      if (subtasks.length === 0) {
        return this.fallbackSplit(taskDescription);
      }
      
      return subtasks;
      
    } catch (error) {
      console.warn(`Task splitting failed: ${error.message}`);
      return this.fallbackSplit(taskDescription);
    }
  }

  /**
   * Build prompt for task splitting
   */
  buildSplitPrompt(taskDescription) {
    return `Analyze this task and break it into 2-5 smaller, independent subtasks.

Task: ${taskDescription}

Instructions:
1. Each subtask should be complete and buildable on its own
2. Subtasks should have a logical order (what to do first, second, etc.)
3. Each subtask should be simple enough to fit in a small context window
4. Include specific acceptance criteria for each subtask

Format your response exactly like this:

SUBTASK 1: [Short title]
Description: [Detailed description of what to implement]
Dependencies: [None or list of previous subtasks]
Acceptance Criteria:
- [Specific requirement 1]
- [Specific requirement 2]

SUBTASK 2: [Short title]
Description: [...]
...

Provide 2-5 subtasks maximum.`;
  }

  /**
   * Parse subtasks from GLM-5 response
   */
  parseSubtasks(content) {
    const subtasks = [];
    const subtaskRegex = /SUBTASK\s*\d+:\s*([^\n]+)\nDescription:\s*([^\n]+)(?:\nDependencies:\s*([^\n]+))?/gi;
    
    let match;
    let index = 0;
    while ((match = subtaskRegex.exec(content)) !== null) {
      subtasks.push({
        id: index + 1,
        title: match[1].trim(),
        description: match[2].trim(),
        dependencies: match[3] ? match[3].trim().split(',').map(d => d.trim()) : [],
        fullContent: match[0]
      });
      index++;
    }
    
    // If regex didn't work, try simple line-based parsing
    if (subtasks.length === 0) {
      const lines = content.split('\n');
      let currentSubtask = null;
      
      for (const line of lines) {
        const subtaskMatch = line.match(/^SUBTASK\s*\d+:\s*(.+)/i);
        if (subtaskMatch) {
          if (currentSubtask) subtasks.push(currentSubtask);
          currentSubtask = {
            id: subtasks.length + 1,
            title: subtaskMatch[1].trim(),
            description: '',
            dependencies: [],
            fullContent: line
          };
        } else if (currentSubtask && line.trim()) {
          currentSubtask.description += line + ' ';
          currentSubtask.fullContent += '\n' + line;
        }
      }
      
      if (currentSubtask) subtasks.push(currentSubtask);
    }
    
    return subtasks;
  }

  /**
   * Fallback splitting when GLM-5 fails
   */
  fallbackSplit(taskDescription) {
    const lowerDesc = taskDescription.toLowerCase();
    const subtasks = [];
    
    // Check for specific patterns
    if (lowerDesc.includes('animation') && lowerDesc.includes('information') && lowerDesc.includes('typescript')) {
      // Three.js + React animation pattern
      subtasks.push({
        id: 1,
        title: 'Setup Project Structure',
        description: 'Create TypeScript React project with Three.js dependencies and basic folder structure',
        dependencies: [],
        acceptanceCriteria: ['Project compiles', 'Three.js installed', 'TypeScript configured']
      });
      
      subtasks.push({
        id: 2,
        title: 'Create Planet Component',
        description: 'Build the 3D planet visualization with basic rotation and camera controls',
        dependencies: ['Setup Project Structure'],
        acceptanceCriteria: ['Planet renders', 'Can rotate view', 'Smooth animation']
      });
      
      subtasks.push({
        id: 3,
        title: 'Add City Pins',
        description: 'Implement city markers/pins that appear on the planet surface with correct positioning',
        dependencies: ['Create Planet Component'],
        acceptanceCriteria: ['Pins render on planet', 'Correct 3D positioning', 'Visible markers']
      });
      
      subtasks.push({
        id: 4,
        title: 'Implement Info Display',
        description: 'Add information panel that shows city details and animates every 10 seconds',
        dependencies: ['Add City Pins'],
        acceptanceCriteria: ['Info panel displays', 'Auto-updates every 10s', 'Shows city facts']
      });
    } else {
      // Generic split
      subtasks.push({
        id: 1,
        title: 'Setup and Foundation',
        description: 'Create project structure and install dependencies',
        dependencies: [],
        acceptanceCriteria: ['Project runs', 'Dependencies installed']
      });
      
      subtasks.push({
        id: 2,
        title: 'Core Implementation',
        description: `Implement main feature: ${taskDescription.substring(0, 100)}...`,
        dependencies: ['Setup and Foundation'],
        acceptanceCriteria: ['Basic functionality works']
      });
    }
    
    return subtasks;
  }

  /**
   * Merge results from multiple subtasks
   */
  mergeResults(subtaskResults) {
    const merged = {
      code: '',
      files: [],
      validation: {
        passed: true,
        errors: [],
        warnings: []
      },
      subtasks: subtaskResults
    };
    
    for (const result of subtaskResults) {
      // Merge code
      if (result.code) {
        merged.code += `\n\n/* === SUBTASK ${result.id}: ${result.title} === */\n\n`;
        merged.code += result.code;
      }
      
      // Merge files
      if (result.files) {
        merged.files.push(...result.files);
      }
      
      // Merge validation
      if (result.validation) {
        if (!result.validation.passed) {
          merged.validation.passed = false;
        }
        merged.validation.errors.push(...(result.validation.errors || []));
        merged.validation.warnings.push(...(result.validation.warnings || []));
      }
    }
    
    return merged;
  }
}

export default TaskSplitter;
