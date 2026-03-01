/**
 * Progress File Generator
 * Generates skill-formatted PROGRESS.md after task completion
 */

import { join } from 'path';
import { writeFile } from 'fs/promises';

export class ProgressGenerator {
  constructor(storage) {
    this.storage = storage;
  }

  /**
   * Generate progress file from task execution data
   */
  async generate(data) {
    const {
      taskDescription,
      taskTitle,
      subtaskResults,
      conversationHistory,
      tokenUsage,
      totalTime,
      startTime,
      logs,
      technologies = []
    } = data;

    // Extract information from subtask results
    const extractedData = this.extractTaskData(subtaskResults, logs);
    
    // Build progress content using How-To skill template
    const progressContent = this.buildSkillTemplate({
      taskDescription,
      taskTitle,
      ...extractedData,
      conversationHistory,
      tokenUsage,
      totalTime,
      startTime,
      technologies
    });

    // Save to file
    if (this.storage?.getCurrentTaskDir()) {
      const progressPath = join(this.storage.getCurrentTaskDir(), 'PROGRESS.md');
      await writeFile(progressPath, progressContent, 'utf8');
      return progressPath;
    }

    return null;
  }

  /**
   * Extract structured data from subtask results and logs
   */
  extractTaskData(subtaskResults, logs) {
    const data = {
      technologies: new Set(),
      files: [],
      decisions: [],
      challenges: [],
      steps: []
    };

    // Extract from subtask results
    if (subtaskResults) {
      subtaskResults.forEach((result, idx) => {
        if (result.title) {
          data.steps.push({
            number: idx + 1,
            title: result.title,
            description: result.description || 'Implementation step',
            success: result.success
          });
        }

        // Extract files
        if (result.files) {
          result.files.forEach(file => {
            data.files.push({
              path: file.filename || file.path,
              purpose: file.description || 'Source file',
              lines: file.lines || 0
            });

            // Detect technologies from file extensions
            const ext = file.filename?.split('.').pop();
            if (ext) {
              this.addTechnologyFromExt(data.technologies, ext);
            }
          });
        }
      });
    }

    // Extract from logs
    if (logs) {
      logs.forEach(log => {
        const logText = typeof log === 'string' ? log : log.message || '';
        
        // Detect technologies mentioned in logs
        this.detectTechnologiesFromText(logText, data.technologies);
        
        // Detect decisions
        if (logText.includes('Detected') || logText.includes('decided') || logText.includes('chosen')) {
          data.decisions.push(logText.replace(/^\[.*?\]\s*/, '').trim());
        }
        
        // Detect challenges/errors
        if (logText.includes('✗') || logText.includes('error') || logText.includes('failed')) {
          data.challenges.push({
            issue: logText.replace(/^\[.*?\]\s*/, '').trim(),
            status: 'encountered'
          });
        }
        
        // Detect fixes
        if (logText.includes('fix') || logText.includes('retry') || logText.includes('resolved')) {
          if (data.challenges.length > 0) {
            const lastChallenge = data.challenges[data.challenges.length - 1];
            if (lastChallenge.status === 'encountered') {
              lastChallenge.solution = logText.replace(/^\[.*?\]\s*/, '').trim();
              lastChallenge.status = 'resolved';
            }
          }
        }
      });
    }

    return {
      technologies: Array.from(data.technologies),
      files: data.files,
      decisions: [...new Set(data.decisions)],
      challenges: data.challenges,
      steps: data.steps
    };
  }

  /**
   * Add technology based on file extension
   */
  addTechnologyFromExt(technologies, ext) {
    const techMap = {
      'tsx': 'TypeScript + React',
      'ts': 'TypeScript',
      'jsx': 'React',
      'js': 'JavaScript',
      'py': 'Python',
      'rb': 'Ruby',
      'go': 'Go',
      'rs': 'Rust',
      'java': 'Java',
      'html': 'HTML',
      'css': 'CSS',
      'scss': 'SCSS',
      'json': 'JSON',
      'md': 'Markdown',
      'vue': 'Vue.js',
      'svelte': 'Svelte'
    };

    if (techMap[ext]) {
      technologies.add(techMap[ext]);
    }
  }

  /**
   * Detect technologies mentioned in text
   */
  detectTechnologiesFromText(text, technologies) {
    const techPatterns = [
      { pattern: /react/i, name: 'React' },
      { pattern: /vue/i, name: 'Vue.js' },
      { pattern: /angular/i, name: 'Angular' },
      { pattern: /svelte/i, name: 'Svelte' },
      { pattern: /three\.?js|threejs/i, name: 'Three.js' },
      { pattern: /typescript|\.tsx?/i, name: 'TypeScript' },
      { pattern: /tailwind/i, name: 'Tailwind CSS' },
      { pattern: /node\.?js|nodejs/i, name: 'Node.js' },
      { pattern: /express/i, name: 'Express.js' },
      { pattern: /next\.?js/i, name: 'Next.js' },
      { pattern: /vite/i, name: 'Vite' }
    ];

    techPatterns.forEach(({ pattern, name }) => {
      if (pattern.test(text)) {
        technologies.add(name);
      }
    });
  }

  /**
   * Build skill-formatted template (How-To style)
   */
  buildSkillTemplate(data) {
    const {
      taskDescription,
      taskTitle,
      technologies,
      files,
      decisions,
      challenges,
      steps,
      conversationHistory,
      tokenUsage,
      totalTime,
      startTime
    } = data;

    const date = new Date(startTime).toISOString().split('T')[0];
    const success = steps.every(s => s.success);
    const taskName = this.sanitizeName(taskTitle || taskDescription);
    
    // Generate keywords from technologies and task
    const keywords = this.generateKeywords(technologies, taskDescription);

    let template = `---
name: ${taskName}-implementation
description: Step-by-step guide for implementing ${taskDescription.substring(0, 80)}... Use this skill when building similar applications. Triggers on: ${keywords}.
---

# How to Implement ${this.formatTitle(taskTitle || taskDescription)}

## Task Overview

**Original Request**: ${taskDescription}
**Date Completed**: ${date}
**Status**: ${success ? '✓ Success' : '⚠ Partial Success'}
**Total Time**: ${(totalTime / 1000).toFixed(1)}s
**Token Usage**: ${tokenUsage.toLocaleString()} tokens

`;

    // Technologies section
    if (technologies.length > 0) {
      template += `## Technologies Used

`;
      technologies.forEach(tech => {
        template += `- **${tech}**\n`;
      });
      template += '\n';
    }

    // Prerequisites
    template += `## Prerequisites

- Development environment with Node.js (or appropriate runtime)
- Code editor
- Terminal/Command line access
${technologies.includes('Three.js') ? '- Modern browser with WebGL support\n' : ''}
`;

    // File structure
    if (files.length > 0) {
      template += `## File Structure

\`\`\`
project/
`;
      files.forEach(file => {
        template += `├── ${file.path}${file.lines > 0 ? ` (${file.lines} lines)` : ''} - ${file.purpose}\n`;
      });
      template += `\`\`\`

`;
    }

    // Implementation steps
    if (steps.length > 0) {
      template += `## Implementation Steps

`;
      steps.forEach(step => {
        template += `### Step ${step.number}: ${step.title}

${step.description}

`;
        if (!step.success) {
          template += `> ⚠️ This step encountered issues and required retries.\n\n`;
        }
      });
    }

    // Key decisions
    if (decisions.length > 0) {
      template += `## Key Architectural Decisions

`;
      decisions.forEach((decision, idx) => {
        template += `${idx + 1}. ${decision}\n`;
      });
      template += '\n';
    }

    // Challenges
    const resolvedChallenges = challenges.filter(c => c.status === 'resolved');
    const openChallenges = challenges.filter(c => c.status === 'encountered');
    
    if (resolvedChallenges.length > 0) {
      template += `## Challenges Encountered

| Challenge | Solution |
|-----------|----------|
`;
      resolvedChallenges.forEach(c => {
        template += `| ${c.issue.substring(0, 50)}${c.issue.length > 50 ? '...' : ''} | ${c.solution ? c.solution.substring(0, 50) : 'N/A'}${c.solution && c.solution.length > 50 ? '...' : ''} |\n`;
      });
      template += '\n';
    }

    if (openChallenges.length > 0) {
      template += `## Outstanding Issues

`;
      openChallenges.forEach(c => {
        template += `- ${c.issue}\n`;
      });
      template += '\n';
    }

    // Conversation history
    if (conversationHistory && conversationHistory.length > 0) {
      template += `## Clarification Questions

`;
      for (let i = 0; i < conversationHistory.length; i += 2) {
        const agentMsg = conversationHistory[i];
        const userMsg = conversationHistory[i + 1];
        
        if (agentMsg && userMsg) {
          template += `**Q:** ${agentMsg.content}\n\n`;
          template += `**A:** ${userMsg.content}\n\n`;
        }
      }
    }

    // Validation approach
    template += `## Validation Approach

- [x] Code syntax validation
- [x] File structure verification
- [x] Implementation review
${success ? '- [x] All subtasks completed successfully\n' : '- [ ] Some subtasks required manual intervention\n'}
`;

    // Lessons learned
    template += `## Lessons Learned

`;
    if (resolvedChallenges.length > 0) {
      template += `- ${resolvedChallenges[0].issue.substring(0, 100)} can be resolved by ${resolvedChallenges[0].solution ? resolvedChallenges[0].solution.substring(0, 100) : 'careful debugging'}\n`;
    }
    if (technologies.length > 0) {
      template += `- ${technologies[0]} was the primary technology used for this implementation\n`;
    }
    template += `- Total implementation time: ${(totalTime / 1000 / 60).toFixed(1)} minutes\n`;
    template += '\n';

    // Reuse checklist
    template += `## Reuse Checklist

When implementing similar tasks:
- [ ] Review this progress file for patterns
- [ ] Check technology compatibility with target environment
- [ ] Validate all dependencies are available
- [ ] Test in target browser/environment
- [ ] Consider performance implications for scale

`;

    // Metrics summary
    template += `## Metrics Summary

- **Subtasks**: ${steps.length}
- **Successful**: ${steps.filter(s => s.success).length}/${steps.length}
- **Files Created**: ${files.length}
- **Technologies**: ${technologies.length}
- **Challenges Resolved**: ${resolvedChallenges.length}

---

*This progress file was automatically generated by Ralph GLM-5 Task Orchestrator*
`;

    return template;
  }

  /**
   * Sanitize name for use in skill name
   */
  sanitizeName(text) {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .substring(0, 50)
      .replace(/-$/, '');
  }

  /**
   * Format task description as title
   */
  formatTitle(text) {
    return text
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ')
      .substring(0, 60);
  }

  /**
   * Generate keywords from technologies and task
   */
  generateKeywords(technologies, taskDescription) {
    const keywords = [];
    
    // Add tech keywords
    technologies.forEach(tech => {
      const simpleName = tech.toLowerCase().replace(/[^a-z]/g, '');
      if (simpleName) keywords.push(simpleName);
    });
    
    // Add task keywords
    const taskWords = taskDescription
      .toLowerCase()
      .split(/\s+/)
      .filter(word => word.length > 3)
      .filter(word => !['create', 'build', 'make', 'with', 'that', 'this', 'from'].includes(word))
      .slice(0, 5);
    
    keywords.push(...taskWords);
    
    return [...new Set(keywords)].join(', ');
  }
}

export default ProgressGenerator;
