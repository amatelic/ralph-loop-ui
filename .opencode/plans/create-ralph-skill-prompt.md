# Skill Prompt: How to Use Ralph Task Orchestrator

## Skill Overview

Create a comprehensive skill that teaches users how to effectively use the Ralph GLM-5 Task Orchestrator with its new interactive and progress tracking features.

## Skill Details

**Name**: ralph-task-orchestrator-guide
**Type**: How-To Skill
**Format**: SKILL.md following the How-To template

## Content Sections to Include

### 1. Frontmatter (YAML)
```yaml
---
name: ralph-task-orchestrator-guide
description: Step-by-step guide for using Ralph GLM-5 Task Orchestrator to automate software development tasks. Use this skill when running ralph-task.js, managing AI-assisted coding workflows, or leveraging interactive mode and progress tracking features. Triggers on: ralph, task orchestrator, automated coding, AI agent, --interactive, PROGRESS.md.
---
```

### 2. Quick Reference Table
Create a table showing all command-line options:
- Basic flags (--auto-fix, --max-attempts, etc.)
- Interactive mode (--interactive)
- Output control (--save, --output-dir)
- Execution (--execute, --dry-run)
- Resume capability (--resume-from, --resume-dir)

### 3. Prerequisites
- Node.js installed
- Environment setup (.env file with GLM5_API_KEY)
- Understanding of the project structure

### 4. Step-by-Step Usage Guide

#### Step 1: Basic Task Execution
- Simple command structure
- What happens behind the scenes
- Expected outputs

#### Step 2: Using Interactive Mode
- When to use it
- How it works
- Example conversation flow
- Best practices

#### Step 3: Understanding Progress Files
- What is PROGRESS.md
- How to read it
- How to reuse it for similar tasks

#### Step 5: Advanced Features
- Task splitting
- Resume from failure
- Auto-execution

### 5. Common Workflows

#### Workflow 1: Quick Prototyping
```bash
node ralph-task.js "Create a React counter component"
```

#### Workflow 2: Complex Project with Clarification
```bash
node ralph-task.js "Build a full-stack todo app" --interactive
```

#### Workflow 3: Resuming Failed Tasks
```bash
node ralph-task.js "Continue project" --resume-from 2 --resume-dir outputs/...
```

#### Workflow 4: Auto-Deploy
```bash
node ralph-task.js "Create landing page" --execute --no-start
```

### 6. Understanding Output Structure
Explain what files are created:
- planning/plan.md
- build/implementation.md
- build/code/
- metrics/execution.log
- PROGRESS.md
- state.json

### 7. Best Practices
- When to use interactive mode
- How to craft good task descriptions
- Managing token budgets
- Using progress files for documentation

### 8. Troubleshooting
| Problem | Solution |
|---------|----------|
| API errors | Check .env file |
| Validation failures | Increase --max-attempts |
| Out of tokens | Adjust --max-tokens |
| Need clarification | Use --interactive |

### 9. Decision Tree
```
Is your task complex or ambiguous?
├── Yes → Use --interactive flag
└── No
    ├── Do you want to run it immediately?
    │   ├── Yes → Use --execute flag
    │   └── No → Basic command
    └── Did a previous attempt fail?
        └── Yes → Use --resume-from with --resume-dir
```

### 10. Examples Section
Provide 5-10 real-world examples:
1. Creating a component
2. Building an API endpoint
3. Refactoring code
4. Creating a full app
5. Fixing bugs
6. Adding tests

## Implementation Steps

1. Create file: `.claude/skills/ralph-task-orchestrator-guide/SKILL.md`
2. Follow the How-To skill template structure
3. Include practical examples
4. Add the frontmatter with proper triggers
5. Test with various task descriptions

## Success Criteria

- [ ] Skill file follows template format
- [ ] All major features documented
- [ ] Practical examples included
- [ ] Clear decision tree for when to use features
- [ ] Proper trigger keywords in frontmatter
- [ ] Can be used as reference for future Ralph users
