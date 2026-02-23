/**
 * Harness Engineering Configuration
 * Based on harness-engineering.md patterns
 */

export const TaskStatus = {
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  FAILED: 'failed'
};

export const FailureType = {
  REASONING_ERROR: 'reasoning_error',
  INSTRUCTION_MISS: 'instruction_miss',
  VERIFICATION_GAP: 'verification_gap',
  TOOLING_GAP: 'tooling_gap',
  DOOM_LOOP: 'doom_loop',
  TIMEOUT: 'timeout'
};

export const harnessConfig = {
  // Middleware enabled
  middleware: {
    localContext: true,
    preCompletionChecklist: true,
    loopDetection: true,
    timeBudget: true
  },
  
  // Time budget phases (in seconds)
  timeBudget: {
    early: { max: 300, behavior: 'discovery' },      // First 5 minutes
    mid: { max: 600, behavior: 'implementation' },   // 5-10 minutes
    late: { max: 900, behavior: 'verification' }     // 10-15 minutes
  },
  
  // Loop detection config
  loopDetection: {
    maxRepeats: 3,
    triggerReconsideration: true
  },
  
  // Reasoning budget by phase
  reasoningBudget: {
    plan: 'xhigh',
    build: 'high',
    verify: 'xhigh'
  },
  
  // Build-Verify-Fix workflow prompt
  workflowPrompt: `Follow this workflow:
1) Plan: read task requirements, inspect codebase, define a verification strategy.
2) Build: implement minimal changes that satisfy the spec and remain testable.
3) Verify: run tests/checks, read full output, and compare results to task requirements.
4) Fix: resolve failures, revisit the original spec, and re-run verification.
Do not finish until verification is complete or you report a concrete external blocker.`,
  
  // Pre-completion checklist
  completionChecklist: [
    'Run relevant tests or validation commands',
    'Read full command output',
    'Confirm required file paths and output contracts',
    'Confirm edge-case behavior where applicable'
  ]
};

export const initialTasks = [
  {
    id: 1,
    title: 'Initialize project structure',
    description: 'Set up directories and basic files',
    status: TaskStatus.COMPLETED,
    phase: 'setup',
    verification: 'Directories created successfully',
    attempts: 1
  },
  {
    id: 2,
    title: 'Install dependencies',
    description: 'Install blessed, chalk, and ora packages',
    status: TaskStatus.COMPLETED,
    phase: 'setup',
    verification: 'All packages installed',
    attempts: 1
  },
  {
    id: 3,
    title: 'Configure GLM-5 integration',
    description: 'Set up GLM-5 API client and authentication',
    status: TaskStatus.IN_PROGRESS,
    phase: 'integration',
    verification: null,
    attempts: 1
  },
  {
    id: 4,
    title: 'Implement task loop',
    description: 'Build the main task processing loop with harness patterns',
    status: TaskStatus.PENDING,
    phase: 'core',
    verification: null,
    attempts: 0
  },
  {
    id: 5,
    title: 'Add verification middleware',
    description: 'Implement pre-completion verification checklist',
    status: TaskStatus.PENDING,
    phase: 'core',
    verification: null,
    attempts: 0
  },
  {
    id: 6,
    title: 'Add loop detection',
    description: 'Detect and break doom loops in task execution',
    status: TaskStatus.PENDING,
    phase: 'optimization',
    verification: null,
    attempts: 0
  },
  {
    id: 7,
    title: 'Implement time budgeting',
    description: 'Add time-aware nudges and phase-based behavior',
    status: TaskStatus.PENDING,
    phase: 'optimization',
    verification: null,
    attempts: 0
  },
  {
    id: 8,
    title: 'Final testing',
    description: 'Run full test suite and verify all tasks complete',
    status: TaskStatus.PENDING,
    phase: 'verification',
    verification: null,
    attempts: 0
  }
];
