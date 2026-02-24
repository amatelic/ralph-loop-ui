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
   * Split a large task into smaller subtasks with AI-based project type detection
   * @param {string} taskDescription - The task description
   * @param {Object} options - Options for splitting
   * @param {boolean} options.isResuming - If true, skip backbone setup (project already exists)
   */
  async splitTask(taskDescription, options = {}) {
    const isResuming = options.isResuming || false;
    
    // First, detect project type using AI
    const projectType = await this.detectProjectType(taskDescription);
    
    // Use GLM-5 to analyze and split the task
    const splitPrompt = this.buildSplitPrompt(taskDescription, projectType, isResuming);
    
    try {
      const response = await this.glm5Client.generateCompletion(splitPrompt, { 
        phase: 'plan',
        maxTokens: 2000 // Keep split analysis small
      });
      
      if (!response.success) {
        // Fallback to simple splitting with project type
        return this.fallbackSplit(taskDescription, projectType, isResuming);
      }
      
      // Parse the subtasks from the response
      let subtasks = this.parseSubtasks(response.content);
      
      if (subtasks.length === 0) {
        return this.fallbackSplit(taskDescription, projectType, isResuming);
      }
      
      // Insert backbone setup as first subtask if applicable (only if not resuming)
      if (!isResuming && this.needsBackboneSetup(projectType)) {
        subtasks = this.insertBackboneSubtask(subtasks, projectType);
      }
      
      return subtasks;
      
    } catch (error) {
      console.warn(`Task splitting failed: ${error.message}`);
      return this.fallbackSplit(taskDescription, projectType, isResuming);
    }
  }

  /**
   * Use AI to detect project type from task description
   */
  async detectProjectType(taskDescription) {
    const detectionPrompt = `Analyze this task description and identify the project requirements.

Task: "${taskDescription}"

Return ONLY a JSON object with this exact structure:
{
  "language": "typescript" | "javascript",
  "framework": "react" | "vue" | "angular" | "next" | "vanilla",
  "libraries": ["three.js", "framer-motion", "tailwindcss", etc],
  "fileExtensions": "tsx" | "jsx" | "ts" | "js",
  "needsBackboneSetup": true | false
}

Base your detection on:
- Explicit mentions (e.g., "TypeScript", "React")
- Implicit requirements (e.g., "Three.js app" often needs React)
- Common patterns (React apps typically use TypeScript)

Return ONLY the JSON, no other text.`;

    try {
      const response = await this.glm5Client.generateCompletion(detectionPrompt, {
        phase: 'detect',
        maxTokens: 500
      });
      
      if (response.success) {
        // Extract JSON from response
        const jsonMatch = response.content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const projectType = JSON.parse(jsonMatch[0]);
          return {
            language: projectType.language || 'javascript',
            framework: projectType.framework || 'vanilla',
            libraries: projectType.libraries || [],
            fileExtensions: projectType.fileExtensions || 'js',
            needsBackboneSetup: projectType.needsBackboneSetup || false
          };
        }
      }
    } catch (error) {
      console.warn(`Project type detection failed: ${error.message}`);
    }
    
    // Fallback detection
    return this.fallbackProjectType(taskDescription);
  }

  /**
   * Fallback project type detection using regex
   */
  fallbackProjectType(taskDescription) {
    const lower = taskDescription.toLowerCase();
    
    const isTypeScript = lower.includes('typescript') || lower.includes('type script');
    const isReact = lower.includes('react');
    const hasThreeJS = lower.includes('three.js') || lower.includes('threejs');
    const hasVue = lower.includes('vue');
    const hasAngular = lower.includes('angular');
    
    let framework = 'vanilla';
    if (isReact) framework = 'react';
    else if (hasVue) framework = 'vue';
    else if (hasAngular) framework = 'angular';
    
    const libraries = [];
    if (hasThreeJS) libraries.push('three.js');
    if (lower.includes('framer')) libraries.push('framer-motion');
    if (lower.includes('tailwind')) libraries.push('tailwindcss');
    if (lower.includes('styled')) libraries.push('styled-components');
    
    const fileExtensions = isTypeScript ? 'tsx' : 'jsx';
    const needsBackboneSetup = isReact || hasThreeJS || isTypeScript;
    
    return {
      language: isTypeScript ? 'typescript' : 'javascript',
      framework,
      libraries,
      fileExtensions,
      needsBackboneSetup
    };
  }

  /**
   * Check if project needs backbone setup subtask
   */
  needsBackboneSetup(projectType) {
    return projectType.needsBackboneSetup || 
           projectType.language === 'typescript' ||
           projectType.framework === 'react' ||
           projectType.libraries.includes('three.js');
  }

  /**
   * Insert backbone setup as first subtask
   */
  insertBackboneSubtask(subtasks, projectType) {
    const backboneSubtask = {
      id: 0,
      title: 'Setup Project Backbone',
      description: `Create the foundational project structure: ${projectType.language} + ${projectType.framework} with ${projectType.libraries.join(', ') || 'core dependencies'}. Set up main entry point (${projectType.fileExtensions === 'tsx' ? 'main.tsx' : 'main.jsx'}), root component (App.${projectType.fileExtensions}), and all configuration files (package.json, vite.config, tsconfig.json). CRITICAL: Use only ${projectType.fileExtensions} files - NO mixing of .js/.ts extensions!`,
      dependencies: [],
      isBackboneSetup: true,
      projectType: projectType
    };
    
    // Renumber all subtasks
    subtasks.forEach((subtask, idx) => {
      subtask.id = idx + 1;
    });
    
    return [backboneSubtask, ...subtasks];
  }

  /**
   * Build prompt for task splitting with project type context
   * @param {string} taskDescription - The task description
   * @param {Object} projectType - Project type info
   * @param {boolean} isResuming - If true, skip backbone setup
   */
  buildSplitPrompt(taskDescription, projectType, isResuming = false) {
    const backboneInstruction = isResuming 
      ? `This is a RESUMED task. The project backbone already exists (main entry point, App component, config files are already set up). DO NOT create a backbone setup subtask. Focus on improvements, new features, or refactoring existing code.`
      : `IMPORTANT: 
- The first subtask (SUBTASK 1) should already be "Setup Project Backbone" 
- Subsequent subtasks should build on the backbone
- Each subtask must use ONLY .${projectType.fileExtensions} files
- Never generate .js files if .${projectType.fileExtensions} is specified`;

    const subtaskFormat = isResuming
      ? `SUBTASK 1: [Short title]
Description: [Detailed description of improvement/feature/refactoring]
Dependencies: None (project backbone already exists)
Acceptance Criteria:
- [Specific requirement 1]
- [Specific requirement 2]

SUBTASK 2: [Short title]
Description: [Detailed description]
Dependencies: SUBTASK 1
Acceptance Criteria:
- [Specific requirement 1]
- [Specific requirement 2]`
      : `SUBTASK 1: Setup Project Backbone
Description: Create the foundational project structure with main entry point, root App component, and all configuration files. Use only .${projectType.fileExtensions} files.
Dependencies: None
Acceptance Criteria:
- Project backbone is complete
- All config files present
- No mixed file extensions

SUBTASK 2: [Short title]
Description: [Detailed description of what to implement]
Dependencies: Setup Project Backbone
Acceptance Criteria:
- [Specific requirement 1]
- [Specific requirement 2]`;

    return `Analyze this task and break it into 2-5 smaller, independent subtasks.

Task: ${taskDescription}

Project Requirements:
- Language: ${projectType.language}
- Framework: ${projectType.framework}
- File Extensions: .${projectType.fileExtensions} ONLY (NO mixing with .js/.ts)
- Key Libraries: ${projectType.libraries.join(', ') || 'None specified'}

${backboneInstruction}

Instructions:
1. Each subtask should be complete and buildable on its own
2. Subtasks should have a logical order (what to do first, second, etc.)
3. Each subtask should be simple enough to fit in a small context window
4. Include specific acceptance criteria for each subtask
${isResuming ? '5. You can DELETE files if needed: "DELETE: src/OldFile.tsx (reason)"' : ''}

Format your response exactly like this:

${subtaskFormat}

Provide 2-5 subtasks maximum${isResuming ? '' : ' (including the backbone setup)'}.

When working with existing code:
- You can modify existing files
- You can delete files: "DELETE: path/to/file (reason)"
- You can add new files
- You can refactor/reorganize structure`;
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
   * @param {string} taskDescription - The task description
   * @param {Object} projectType - Project type info
   * @param {boolean} isResuming - If true, skip backbone setup
   */
  fallbackSplit(taskDescription, projectType, isResuming = false) {
    const subtasks = [];
    const ext = projectType.fileExtensions;
    const hasThreeJS = projectType.libraries.includes('three.js');
    const isReact = projectType.framework === 'react';
    
    // Only add backbone setup if NOT resuming
    if (!isResuming) {
      subtasks.push({
        id: 0,
        title: 'Setup Project Backbone',
        description: `Create foundational structure: main.${ext}, App.${ext}, and config files. Use ONLY .${ext} files.`,
        dependencies: [],
        isBackboneSetup: true,
        projectType: projectType
      });
    }
    
    // Determine base dependencies
    const baseDependency = isResuming ? [] : ['Setup Project Backbone'];
    
    // Check for specific patterns
    if (hasThreeJS && taskDescription.toLowerCase().includes('planet')) {
      subtasks.push({
        id: isResuming ? 0 : 1,
        title: 'Create Planet Component',
        description: 'Build the 3D planet visualization with basic rotation and camera controls',
        dependencies: baseDependency,
        acceptanceCriteria: ['Planet renders', 'Can rotate view', 'Smooth animation']
      });
      
      subtasks.push({
        id: isResuming ? 1 : 2,
        title: 'Add City Pins',
        description: 'Implement city markers/pins that appear on the planet surface with correct positioning',
        dependencies: ['Create Planet Component'],
        acceptanceCriteria: ['Pins render on planet', 'Correct 3D positioning', 'Visible markers']
      });
      
      subtasks.push({
        id: isResuming ? 2 : 3,
        title: 'Implement Info Display',
        description: 'Add information panel that shows city details and animates every 10 seconds',
        dependencies: ['Add City Pins'],
        acceptanceCriteria: ['Info panel displays', 'Auto-updates every 10s', 'Shows city facts']
      });
    } else {
      // Generic split
      subtasks.push({
        id: isResuming ? 0 : 1,
        title: isResuming ? 'Improve/Refactor Core' : 'Core Component',
        description: isResuming 
          ? `Improve existing code: ${taskDescription.substring(0, 100)}...`
          : `Implement main feature: ${taskDescription.substring(0, 100)}...`,
        dependencies: baseDependency,
        acceptanceCriteria: ['Basic functionality works', 'All .' + ext + ' files consistent']
      });
      
      subtasks.push({
        id: isResuming ? 1 : 2,
        title: isResuming ? 'Additional Improvements' : 'Add Features',
        description: isResuming ? 'Add improvements and polish' : 'Add additional features and polish',
        dependencies: [isResuming ? 'Improve/Refactor Core' : 'Core Component'],
        acceptanceCriteria: ['All features working', 'Build succeeds', 'No errors']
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
