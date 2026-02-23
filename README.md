# Ralph GLM-5 Task Orchestrator

A Terminal User Interface (TUI) for managing AI agent tasks with GLM-5 model integration, implementing harness engineering patterns for improved task completion reliability.

## Features

### Task Management
- Visual task list with status indicators (pending, in-progress, completed, failed)
- Task details panel showing description, phase, and verification status
- Progress tracking with completion percentage
- Real-time agent logs
- **NEW**: Interactive mode with custom task descriptions

### GLM-5 Integration
- **Real GLM-5 API client** with automatic fallback to simulation
- Token usage tracking
- Response latency monitoring
- Context injection
- Support for custom tasks via command line

### Harness Engineering Patterns
Based on `harness-engineering.md`:

1. **Build-Verify-Fix Loop**
   - Plan → Build → Verify → Fix workflow
   - Pre-completion verification checklist

2. **Middleware Stack**
   - `LocalContextMiddleware`: Inject filesystem/tool context at startup
   - `PreCompletionChecklistMiddleware`: Force verification before exit
   - `LoopDetectionMiddleware`: Detect repeated failed edits
   - `TimeBudgetMiddleware`: Time-aware nudges and phase-based behavior

3. **Failure Classification**
   - Tracks reasoning_error, instruction_miss, verification_gap, tooling_gap, doom_loop, timeout

4. **Metrics Collection**
   - Task pass rate, latency tracking
   - Token usage monitoring
   - Phase distribution analysis

## Installation

```bash
cd prototypes/ralph-glm5-tasks
npm install
```

## Configuration

### Using .env File

Create a `.env` file in the project root (copy from `.env.example`):

```bash
cp .env.example .env
```

Then edit `.env` and add your API key:

```bash
GLM5_API_KEY=your-api-key-here
```

### Supported Environment Variables

```bash
# Required
GLM5_API_KEY=your-api-key-here

# Optional API Configuration
GLM5_BASE_URL=https://api.z.ai/api/coding/paas/v4
GLM5_MODEL=glm-4.7
GLM5_TIMEOUT=60000

# Optional Harness Configuration
HARNESS_LOOP_DETECTION=true
HARNESS_TIME_BUDGET=true
HARNESS_PRE_COMPLETION=true

# Optional Logging
LOG_LEVEL=info          # debug, info, warn, error
```

**Note**: The `.env` file is automatically loaded when you run any script. If no API key is provided, the system will fall back to simulated mode.

## Usage

### Full TUI Mode

```bash
npm start
```

Keyboard shortcuts:
- `r` - Run next pending task
- `a` - Run all pending tasks
- `↑/↓` - Navigate task list
- `q` or `Ctrl+C` - Quit

### Interactive Mode with Custom Tasks

Run with a custom task description:

```bash
# Using npm script
npm run task "Create a function that calculates fibonacci numbers"

# Or directly
node interactive-demo.js "Your task description here"

# Examples:
node interactive-demo.js "Write a REST API endpoint for user authentication"
node interactive-demo.js "Refactor the database connection to use connection pooling"
node interactive-demo.js "Add input validation to the login form"
```

The interactive mode will:
1. Create a single task with your description
2. Run it through the Plan → Build → Verify → Fix workflow
3. Display GLM-5's response with analysis and recommendations
4. Show token usage and latency metrics

### Quick Test Mode

For rapid testing without prompts:

```bash
node quick-test.js "Your task here"
```

### Demo Mode

Run with default tasks (no API required):

```bash
npm run demo
```

## API Configuration

### Using Real GLM-5 API

The recommended way is to use a `.env` file:

```bash
cp .env.example .env
# Edit .env and add your API key
```

Or set the environment variable directly:

```bash
export GLM5_API_KEY="your-api-key-here"
npm run task "Your task description"
```

### Simulated Mode

If no API key is found (no `.env` file and no environment variable), the system automatically falls back to simulated mode:
- Displays a warning message
- Provides realistic mock responses  
- Perfect for testing the harness without API costs
- No network requests made

## Project Structure

```
ralph-glm5-tasks/
├── index.js                    # Main TUI application (blessed)
├── interactive-demo.js         # Interactive CLI with custom tasks
├── quick-test.js              # Quick test mode
├── demo.js                    # Demo with default tasks
├── src/
│   ├── tasks.js               # Task management
│   ├── glm5-client.js         # GLM-5 API client (real + simulated)
│   └── harness/
│       ├── config.js          # Harness configuration & initial tasks
│       └── middleware.js      # Middleware implementations
└── package.json
```

## Harness Configuration

### Environment-Based Configuration

All configuration can be set via `.env` file or environment variables. See [Configuration](#configuration) section above.

### Code-Based Configuration

Edit `src/harness/config.js` to customize:

- Task definitions
- Time budget phases
- Loop detection thresholds
- Reasoning budget allocation
- Middleware enablement

## Harness Engineering Patterns

### Time Budget Phases
- **Discovery** (0-5 min): Focus on understanding and planning
- **Implementation** (5-10 min): Focus on building and convergence
- **Verification** (10-15 min): Focus on testing and submission

### Pre-Completion Checklist
Before marking a task complete, the system verifies:
1. Run relevant tests or validation commands
2. Read full command output
3. Confirm required file paths and output contracts
4. Confirm edge-case behavior where applicable

### Loop Detection
Tracks repeated attempts on the same task and triggers reconsideration after 3 repeats to avoid doom loops.

### Build-Verify-Fix Workflow

Every task goes through:

1. **PLAN**: GLM-5 analyzes requirements and creates a strategy
2. **BUILD**: Implement solution with minimal changes
3. **VERIFY**: Run checks and validate against requirements
4. **FIX**: Resolve any issues and re-verify

## Example Output

```
🚀 Ralph GLM-5 Interactive Orchestrator

Task: Custom Task
Description: Create a function that reverses a string in JavaScript

[PLAN] Analyzing task requirements with GLM-5...
  → Environment: Node v25.0.0
  → Working directory: /project/path
  → Time phase: discovery

[BUILD] Sending request to GLM-5 API...
  → API Endpoint: https://api.z.ai/api/coding/paas/v4
  → Model: glm-4.7
  → Mode: REAL API
✓ Response received [REAL]
  → Tokens: 1087 (prompt: 483, completion: 604)
  → Latency: 2847ms

────────────────────────────────────────────────────────────────
GLM-5 Response:
────────────────────────────────────────────────────────────────
## Implementation

Here's the solution:

1. **Step 1**: Review requirements...
2. **Step 2**: Implement core functionality...

The solution follows best practices...
────────────────────────────────────────────────────────────────

[VERIFY] Running pre-completion checks...
  ✓ Run relevant tests or validation commands
  ✓ Read full command output
  ✓ Confirm required file paths and output contracts
  ✓ Confirm edge-case behavior where applicable
✓ Task completed successfully (3247ms)
```

## Scripts

- `npm start` - Run full TUI
- `npm run demo` - Run demo with default tasks
- `npm run interactive` - Run interactive mode (prompts for task)
- `npm run task "description"` - Run with custom task
- `node quick-test.js "description"` - Quick test mode

## Next Steps

1. **Step 2**: ✓ Complete - Real GLM-5 API integration with fallback
2. **Step 3**: Add file system operations for actual task execution
3. **Step 4**: Implement persistent task state (save/load from disk)
4. **Step 5**: Add test suite integration for verification middleware

## License

ISC
