/**
 * Planner Agent
 * Analyzes task and creates implementation strategy
 */

import { Agent } from '../base/Agent.js';
import { GLM5Client } from '../../glm5-client.js';

export class PlannerAgent extends Agent {
  constructor(orchestrator) {
    super('Planner', orchestrator);
    this.glm5Client = new GLM5Client();
  }

  async run() {
    this.log('Starting planning phase...', 'info');
    this.reportProgress(0, 'Analyzing task requirements');

    const taskDescription = this.context.task.description;
    
    // Step 1: Detect project type
    this.reportProgress(10, 'Detecting project type');
    const projectType = await this.detectProjectType(taskDescription);
    this.context.setProjectType(projectType);

    // Step 2: Check if resuming
    const isResuming = this.context.project.files.size > 0;
    
    if (isResuming) {
      this.log(`Resuming existing project with ${this.context.project.files.size} files`, 'info');
    }

    // Step 3: Create task plan
    this.reportProgress(30, 'Creating implementation plan');
    const plan = await this.createPlan(taskDescription, projectType, isResuming);
    
    // Step 4: Define file structure
    this.reportProgress(60, 'Defining file structure');
    const fileStructure = await this.defineFileStructure(plan, projectType, isResuming);

    // Step 5: Identify dependencies
    this.reportProgress(80, 'Identifying dependencies');
    const dependencies = this.identifyDependencies(projectType, plan);

    // Step 6: Create subtasks
    this.reportProgress(90, 'Creating subtasks');
    const subtasks = this.createSubtasks(plan, fileStructure, isResuming);

    // Store plan in context
    this.context.execution.plan = {
      projectType,
      fileStructure,
      dependencies,
      subtasks,
      acceptanceCriteria: plan.acceptanceCriteria || []
    };

    // Send plan to Coder
    await this.sendMessage('Coder', {
      type: 'plan',
      content: {
        projectType,
        fileStructure,
        dependencies,
        subtasks,
        isResuming
      }
    });

    this.reportProgress(100, 'Planning complete');
    this.log('Planning phase completed', 'info');

    return {
      success: true,
      plan: this.context.execution.plan
    };
  }

  async detectProjectType(description) {
    const lower = description.toLowerCase();
    
    // Detect language
    const isTypeScript = lower.includes('typescript') || lower.includes('type script');
    
    // Detect framework
    let framework = 'vanilla';
    if (lower.includes('react')) framework = 'react';
    else if (lower.includes('vue')) framework = 'vue';
    else if (lower.includes('angular')) framework = 'angular';
    else if (lower.includes('svelte')) framework = 'svelte';
    
    // Detect libraries
    const libraries = [];
    if (lower.includes('three.js') || lower.includes('threejs')) libraries.push('three.js');
    if (lower.includes('framer')) libraries.push('framer-motion');
    if (lower.includes('tailwind')) libraries.push('tailwindcss');
    if (lower.includes('styled')) libraries.push('styled-components');
    if (lower.includes('d3')) libraries.push('d3');
    if (lower.includes('chart')) libraries.push('chart.js');
    
    // Use AI for more complex detection
    const prompt = `Analyze this task and determine the project requirements:

Task: "${description}"

Return a JSON object with:
{
  "language": "typescript" or "javascript",
  "framework": "react" or "vue" or "angular" or "vanilla",
  "libraries": ["list", "of", "libraries"],
  "fileExtension": "tsx" or "jsx" or "ts" or "js"
}

Only return the JSON, no other text.`;

    try {
      const response = await this.glm5Client.generateCompletion(prompt, {
        phase: 'detect',
        maxTokens: 500
      });

      if (response.success) {
        const jsonMatch = response.content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const aiDetection = JSON.parse(jsonMatch[0]);
          return {
            language: aiDetection.language || (isTypeScript ? 'typescript' : 'javascript'),
            framework: aiDetection.framework || framework,
            libraries: [...new Set([...libraries, ...(aiDetection.libraries || [])])],
            fileExtension: aiDetection.fileExtension || (isTypeScript ? 'tsx' : 'jsx')
          };
        }
      }
    } catch (error) {
      this.log(`AI detection failed: ${error.message}`, 'warn');
    }

    // Fallback to rule-based detection
    return {
      language: isTypeScript ? 'typescript' : 'javascript',
      framework,
      libraries,
      fileExtension: isTypeScript ? 'tsx' : 'jsx'
    };
  }

  async createPlan(description, projectType, isResuming) {
    const fileExt = projectType.fileExtension;
    
    const prompt = `Create an implementation plan for this task:

Task: "${description}"

Project Type: ${projectType.language} + ${projectType.framework}
Libraries: ${projectType.libraries.join(', ') || 'None'}
File Extension: .${fileExt}
${isResuming ? 'Note: This is resuming an existing project. Focus on improvements/modifications.' : 'Note: This is a new project.'}

Create a detailed plan that includes:
1. Main components/modules needed
2. File structure
3. Key implementation steps
4. Acceptance criteria

Format your response as a structured plan.`;

    const response = await this.glm5Client.generateCompletion(prompt, {
      phase: 'plan',
      maxTokens: 2000
    });

    if (!response.success) {
      throw new Error(`Planning failed: ${response.error}`);
    }

    // Parse plan (in real implementation, would parse more structured)
    return {
      description: response.content,
      acceptanceCriteria: this.extractAcceptanceCriteria(response.content)
    };
  }

  async defineFileStructure(plan, projectType, isResuming) {
    // If resuming, get existing files
    if (isResuming) {
      const existingFiles = this.context.getActiveFiles();
      
      // Ask user if they want to see file structure
      const shouldShowFiles = await this.askUser(
        `Project has ${existingFiles.length} existing files. Show file structure?`,
        ['yes', 'no']
      );
      
      if (shouldShowFiles === 'yes') {
        this.log('Existing files:', 'info');
        existingFiles.forEach(f => this.log(`  - ${f}`, 'info'));
      }
    }

    // Define new/modified files based on plan
    const prompt = `Based on this implementation plan, list the files that need to be created or modified:

Plan: ${plan.description}

Project Type: ${projectType.language} + ${projectType.framework}
File Extension: .${projectType.fileExtension}

List files in this format:
- src/components/ComponentName.${projectType.fileExtension}
- src/utils/helpers.${projectType.fileExtension === 'tsx' ? 'ts' : 'js'}
etc.

Only list files that need to be created, one per line.`;

    const response = await this.glm5Client.generateCompletion(prompt, {
      phase: 'structure',
      maxTokens: 1000
    });

    if (!response.success) {
      throw new Error(`File structure definition failed: ${response.error}`);
    }

    // Parse file list
    const files = response.content
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.startsWith('- ') || line.startsWith('src/'))
      .map(line => line.replace(/^- /, ''));

    return files;
  }

  identifyDependencies(projectType, plan) {
    const deps = {
      dependencies: {},
      devDependencies: {}
    };

    // Base dependencies
    if (projectType.framework === 'react') {
      deps.dependencies['react'] = '^18.2.0';
      deps.dependencies['react-dom'] = '^18.2.0';
      deps.devDependencies['@vitejs/plugin-react'] = '^4.2.0';
    }

    if (projectType.language === 'typescript') {
      deps.devDependencies['typescript'] = '^5.3.0';
      if (projectType.framework === 'react') {
        deps.devDependencies['@types/react'] = '^18.2.0';
        deps.devDependencies['@types/react-dom'] = '^18.2.0';
      }
    }

    // Library dependencies
    if (projectType.libraries.includes('three.js')) {
      deps.dependencies['three'] = '^0.160.0';
      if (projectType.framework === 'react') {
        deps.dependencies['@react-three/fiber'] = '^8.15.0';
        deps.dependencies['@react-three/drei'] = '^9.92.0';
      }
      if (projectType.language === 'typescript') {
        deps.devDependencies['@types/three'] = '^0.160.0';
      }
    }

    // Build tools
    deps.devDependencies['vite'] = '^5.0.0';

    return deps;
  }

  createSubtasks(plan, fileStructure, isResuming) {
    // If resuming, don't create backbone subtask
    const subtasks = [];
    
    if (!isResuming) {
      subtasks.push({
        id: 0,
        title: 'Setup Project Backbone',
        description: 'Create project structure and configuration files',
        dependencies: [],
        files: ['package.json', 'vite.config.ts', 'tsconfig.json', 'index.html']
      });
    }

    // Create subtask for each main component
    const componentFiles = fileStructure.filter(f => 
      f.includes('components/') || f.includes('Component')
    );

    componentFiles.forEach((file, idx) => {
      subtasks.push({
        id: isResuming ? idx : idx + 1,
        title: `Implement ${file.split('/').pop()}`,
        description: `Create and implement ${file}`,
        dependencies: isResuming ? [] : ['Setup Project Backbone'],
        files: [file]
      });
    });

    return subtasks;
  }

  extractAcceptanceCriteria(planText) {
    // Extract acceptance criteria from plan
    const criteria = [];
    const lines = planText.split('\n');
    let inCriteriaSection = false;

    for (const line of lines) {
      if (line.toLowerCase().includes('acceptance criteria')) {
        inCriteriaSection = true;
        continue;
      }
      
      if (inCriteriaSection) {
        if (line.match(/^\s*[-*]\s+(.+)/)) {
          criteria.push(line.replace(/^\s*[-*]\s+/, '').trim());
        } else if (line.match(/^\s*\d+\.\s+(.+)/)) {
          criteria.push(line.replace(/^\s*\d+\.\s+/, '').trim());
        } else if (line.trim() === '' || line.match(/^[A-Z]/)) {
          inCriteriaSection = false;
        }
      }
    }

    return criteria;
  }
}

export default PlannerAgent;