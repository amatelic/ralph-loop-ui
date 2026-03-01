# Implementation Plan: Interactive Mode & Progress File Features

## Overview
Add two major features to Ralph GLM-5 Task Orchestrator:
1. **Interactive Mode**: Two-way conversation where agent can ask clarifying questions
2. **Progress File**: Auto-generated skill-formatted documentation after task completion

## Feature 1: Interactive Mode

### Description
When `--interactive` flag is used, the agent can automatically detect when it needs clarification and pause execution to ask the user questions.

### Implementation Details

#### New File: `src/interactive/manager.js`
**Purpose**: Handle question/answer flow between agent and user

**Key Methods**:
- `init()` - Initialize readline interface
- `detectQuestions(response)` - Parse LLM response to find questions
- `askUser(question, options)` - Prompt user and capture answer
- `processResponse(response)` - Main entry point to handle responses
- `checkClarificationNeeded(taskDescription)` - Proactive clarification checks

**Question Detection Patterns**:
- Lines ending with `?`
- Phrases like "could you clarify", "can you specify", "please provide"
- Wh-questions (what, which, how, when, where, why)
- Need-based phrases ("I need", "to proceed I need")

**User Interface**:
```
──────────────────────────────────────────────────────────────────────
🤖 Agent Question:
──────────────────────────────────────────────────────────────────────
What technology stack would you like to use?

Options:
  1. React
  2. Vue
  3. Vanilla JavaScript
  4. TypeScript

Select option (number) or type your answer: 
```

#### Integration Points in `ralph-task.js`:

1. **Constructor**:
   - Initialize `InteractiveModeManager` if `options.interactive` is true

2. **Planning Phase** (`runPlanningPhase`):
   - After receiving plan, check if clarification is needed
   - If tech stack not specified, proactively ask
   - Feed answers back into context

3. **Build Phase** (`runBuildVerifyFixLoop`):
   - After each GLM response, call `processResponse()`
   - If questions detected, pause execution
   - Append user answers to prompt context
   - Continue with modified context

4. **Cleanup**:
   - Close readline interface in finally block

### Example Flow:
```
User: node ralph-task.js "Create a todo app" --interactive

Agent: I'd be happy to help create a todo app! 
🤖 Agent Question:
What technology stack would you like to use?
Options:
  1. React
  2. Vue
  3. Vanilla JavaScript
  4. TypeScript

User: 1

Agent: Great! I'll use React. 
🤖 Agent Question:
Do you need persistent storage (localStorage) or is in-memory state okay?

User: localStorage please

Agent: Perfect! Proceeding with React + localStorage...
[Continues with implementation]
```

## Feature 2: Progress File Generation

### Description
After task completion, automatically generate a `PROGRESS.md` file formatted as a "How-To Skill" template. Captures all knowledge gained during the task.

### Implementation Details

#### New File: `src/progress/generator.js`
**Purpose**: Generate skill-formatted progress documentation

**Key Methods**:
- `generate(taskData, subtaskResults, conversationHistory)` - Main generation method
- `extractTechnologies(code)` - Detect technologies used
- `extractFileStructure(files)` - Document created files
- `extractDecisions(logs)` - Find key architectural decisions
- `formatAsSkill(data)` - Apply How-To skill template

#### Data Collection Points:

During task execution, collect:

1. **Technologies**:
   - Parse file extensions (.tsx → TypeScript)
   - Detect imports (react, three.js, etc.)
   - Identify frameworks from package.json

2. **File Structure**:
   - All created files with purposes
   - Directory organization
   - Entry points

3. **Key Decisions**:
   - Why specific libraries were chosen
   - Architecture patterns used
   - Validation strategies applied

4. **Challenges & Solutions**:
   - Validation errors encountered
   - How they were fixed
   - Lessons learned

5. **Conversation History**:
   - All Q&A from interactive mode
   - Clarifications provided

#### Skill Template Structure (How-To Style):

```markdown
---
name: {{task-name}}-implementation
description: Step-by-step guide for implementing {{task-description}}. Use this skill when building similar {{task-type}} applications. Triggers on: {{keywords}}.
---

# How to Implement {{Task Name}}

## Task Overview

**Original Request**: {task description}
**Date Completed**: {date}
**Status**: {success/failure}

## Technologies Used

- {Tech 1} - {purpose}
- {Tech 2} - {purpose}

## Prerequisites

- {Requirement 1}
- {Requirement 2}

## File Structure

```
project/
├── src/
│   ├── {file} - {purpose}
│   └── {file} - {purpose}
└── {config} - {purpose}
```

## Implementation Steps

### Step 1: {First Step}

{What was done and why}

```
{code snippet or file reference}
```

### Step 2: {Second Step}

...

## Key Architectural Decisions

1. **{Decision}**: {Rationale}
2. **{Decision}**: {Rationale}

## Challenges Encountered

| Challenge | Solution |
|-----------|----------|
| {Problem} | {How it was solved} |

## Validation Approach

- {Validation strategy 1}
- {Validation strategy 2}

## Lessons Learned

- {Insight 1}
- {Insight 2}

## Reuse Checklist

When implementing similar tasks:
- [ ] {Check item based on this task}
- [ ] {Check item based on this task}

## Metrics

- **Total Time**: {duration}
- **Token Usage**: {tokens}
- **Attempts**: {attempts}
- **Subtasks**: {count}
```

#### Integration Points:

1. **End of Task** (`printSummary` / `printSplitTaskSummary`):
   - Call progress generator with all collected data
   - Save to `{taskDir}/PROGRESS.md`

2. **Always Save**: Progress file saved by default (no flag needed)

### Example Progress File:

```markdown
---
name: interactive-globe-implementation
description: Step-by-step guide for creating an interactive 3D globe with Three.js. Use this skill when building Three.js visualization projects with markers and interactivity. Triggers on: three.js, globe, 3d visualization, interactive markers.
---

# How to Implement an Interactive 3D Globe

## Task Overview

**Original Request**: Presentation webpage with globe where we see markers on the globe of the world with rotating globe, gray scale coloring, orange markers, and city name popups.
**Date Completed**: 2026-02-28
**Status**: ✓ Success

## Technologies Used

- Three.js (r160) - 3D rendering and scene management
- Tailwind CSS - Styling via CDN
- HTML5 Canvas - Procedural texture generation

## Prerequisites

- Modern browser with WebGL support
- Basic understanding of 3D coordinates (lat/lon conversion)
- Internet connection for CDN resources

## File Structure

```
├── index.html          # Single-file application with embedded Three.js
├── README.md          # User documentation
└── package.json       # Project metadata
```

## Implementation Steps

### Step 1: Setup Three.js Scene

Created scene, camera, renderer with orbit controls for interaction.

Key code:
```javascript
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
```

### Step 2: Generate Grayscale Earth Texture

Used HTML5 Canvas API to create procedural grayscale texture with continent-like patterns.

Approach:
- Generate noise using sine wave combinations
- Apply threshold to create land/ocean separation
- Vary brightness for terrain variation

### Step 3: Add City Markers

Converted lat/lon to 3D coordinates and placed orange markers.

Important: Used `latLonToVector3()` helper with proper spherical coordinate math.

## Key Architectural Decisions

1. **Single HTML file**: Kept everything in one file for easy deployment, using importmap for Three.js
2. **Procedural textures**: Generated earth texture programmatically instead of loading external images
3. **Auto-rotation**: Enabled by default, pauses on marker click for focus

## Challenges Encountered

| Challenge | Solution |
|-----------|----------|
| GLM-5 API failed during generation | Created implementation manually with proper Three.js patterns |
| Marker positioning accuracy | Used correct spherical coordinate conversion formula |
| Popup positioning in 3D space | Used raycaster intersection and screen coordinates |

## Validation Approach

- Manual visual testing of globe rotation
- Verified all 12 city markers appear correctly
- Tested hover interactions and popup display
- Confirmed responsive behavior

## Lessons Learned

- Procedural generation is powerful for standalone demos
- Three.js import maps work great for single-file examples
- Always test marker positioning with known coordinates

## Reuse Checklist

When implementing similar Three.js visualizations:
- [ ] Determine if procedural textures or external assets needed
- [ ] Plan coordinate conversion strategy early
- [ ] Consider interaction patterns (hover, click, drag)
- [ ] Test on multiple screen sizes
- [ ] Verify WebGL compatibility

## Metrics

- **Total Time**: 95.3s
- **Token Usage**: 4969/20000
- **Attempts**: 1
- **Subtasks**: 3
```

## Files to Create/Modify

### New Files:
1. `src/interactive/manager.js` - Interactive mode handler
2. `src/progress/generator.js` - Progress file generator

### Modified Files:
1. `ralph-task.js`:
   - Import new modules
   - Initialize interactive manager
   - Integrate question detection in build loop
   - Generate progress file at end
   - Close interactive mode cleanup

## Testing Plan

1. **Interactive Mode Test**:
   ```bash
   node ralph-task.js "Create a simple app" --interactive
   ```
   - Verify agent asks about tech stack
   - Answer questions
   - Verify answers are incorporated

2. **Progress File Test**:
   ```bash
   node ralph-task.js "Create a React component"
   ```
   - Check that PROGRESS.md is created
   - Verify it follows skill template format
   - Confirm all sections are populated

3. **Combined Test**:
   ```bash
   node ralph-task.js "Create a todo app" --interactive
   ```
   - Answer interactive questions
   - Verify PROGRESS.md includes Q&A section

## Success Criteria

- [ ] `--interactive` flag enables two-way conversation
- [ ] Agent automatically detects when to ask questions
- [ ] User answers are fed back into task context
- [ ] PROGRESS.md is created after every task (by default)
- [ ] Progress file follows How-To skill template
- [ ] All technologies, decisions, and challenges documented
- [ ] Progress file can be used as reference for similar tasks
