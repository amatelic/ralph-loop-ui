# Implementation Plan: Language Tool Configs + Ralph Orchestrator Updates

## Part 1: Create Language Tool Reference Files

### Files to Create (9 total)

**For each of 3 locations (~/.claude, ~/.codex, ~/.opencode):**
- `skills/ralph-task-orchestrator-guide/go-tools.md`
- `skills/ralph-task-orchestrator-guide/swift-tools.md`
- `skills/ralph-task-orchestrator-guide/javascript-tools.md`

### File Contents

#### go-tools.md
```markdown
# Go Language Tooling Guide

## Quick Decision Tree

```
Starting a Go project?
│
├── Linting
│   ├── Comprehensive checks needed? → golangci-lint (RECOMMENDED)
│   └── Quick check? → go vet (built-in)
│
├── Formatting
│   ├── Strict style? → gofumpt
│   └── Standard? → gofmt (built-in)
│
├── Testing
│   ├── Assertions needed? → testify
│   └── Basic? → go test (built-in)
│
└── Security? → gosec
```

## Recommended Stack

### Minimal Setup (Quick Scripts)
```bash
# Just use built-in tools
go vet ./...
go test ./...
gofmt -w .
```

### Production Setup (Recommended)
```bash
# Install tools
go install github.com/golangci/golangci-lint/cmd/golangci-lint@latest
go install mvdan.cc/gofumpt@latest
go install github.com/securego/gosec/v2/cmd/gosec@latest

# Run checks
golangci-lint run
gofumpt -w .
go test -v -race -cover ./...
gosec ./...
```

## Configuration Files

### .golangci.yml
```yaml
run:
  timeout: 5m
linters:
  enable:
    - errcheck
    - gosimple
    - govet
    - ineffassign
    - staticcheck
    - unused
    - gocritic
    - gosec
linters-settings:
  govet:
    check-shadowing: true
issues:
  exclude-use-default: false
```

### GitHub Actions
```yaml
name: Go CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-go@v4
      - run: golangci-lint run
      - run: go test -race -cover ./...
```

## Tools Reference

| Tool | Install | Purpose | Priority |
|------|---------|---------|----------|
| go vet | Built-in | Static analysis | Required |
| golangci-lint | `go install` | Comprehensive linting | Required |
| gofmt | Built-in | Formatting | Required |
| gofumpt | `go install` | Strict formatting | Optional |
| gosec | `go install` | Security scanning | Recommended |
| testify | `go get` | Test assertions | Recommended |
| gomock | `go install` | Mocking | Optional |
| staticcheck | `go install` | Deep analysis | Optional |
```

#### swift-tools.md
```markdown
# Swift Language Tooling Guide

## Quick Decision Tree

```
Starting a Swift project?
│
├── Linting → SwiftLint (REQUIRED)
│   ├── UIKit? → Enable UIKit rules
│   └── SwiftUI? → Enable SwiftUI rules
│
├── Formatting → SwiftFormat (RECOMMENDED)
│   └── Custom style? → Create .swiftformat
│
├── Testing → XCTest (built-in)
│   └── BDD style wanted? → Quick/Nimble
│
├── Code Generation? → SwiftGen
│   ├── Assets? → swiftgen xcassets
│   └── Strings? → swiftgen strings
│
└── Dead code detection? → Periphery
```

## Recommended Stack

### Standard Setup
```bash
# Install via Homebrew
brew install swiftlint swiftformat periphery

# Or via Mint
mint install realm/SwiftLint
mint install nicklockwood/SwiftFormat
mint install peripheryapp/periphery

# Run checks
swiftlint
swiftformat .
swift test
```

### Xcode Integration
Add to Build Phases:
```bash
# SwiftLint
if which swiftlint > /dev/null; then
  swiftlint
else
  echo "warning: SwiftLint not installed"
fi

# SwiftFormat
if which swiftformat > /dev/null; then
  swiftformat .
fi
```

## Configuration Files

### .swiftlint.yml
```yaml
disabled_rules:
  - trailing_whitespace
opt_in_rules:
  - empty_count
  - explicit_self
  - force_unwrapping
line_length: 120
file_length: 500
type_body_length: 300
```

### .swiftformat
```
--swiftversion 5.9
--indent 4
--self remove
--stripunusedargs closure-only
--wrapparameters after-first
--importgrouping testable-bottom
```

### swiftgen.yml
```yaml
xcassets:
  inputs: Resources/Assets.xcassets
  outputs:
    - templateName: swift5
      output: Generated/Assets.swift
strings:
  inputs: Resources/en.lproj/Localizable.strings
  outputs:
    - templateName: structured-swift5
      output: Generated/Strings.swift
```

## Tools Reference

| Tool | Install | Purpose | Priority |
|------|---------|---------|----------|
| SwiftLint | Homebrew/Mint | Linting | Required |
| SwiftFormat | Homebrew/Mint | Formatting | Required |
| XCTest | Built-in | Testing | Required |
| Quick/Nimble | SPM | BDD testing | Optional |
| SwiftGen | Mint/SPM | Code generation | Recommended |
| Periphery | Homebrew | Dead code detection | Optional |
```

#### javascript-tools.md
```markdown
# JavaScript/TypeScript Tooling Guide

## Quick Decision Tree

```
Starting a JavaScript/TypeScript project?
│
├── TypeScript?
│   └── YES → tsc --noEmit (type checking)
│
├── Linting → ESLint (REQUIRED)
│   ├── TypeScript? → @typescript-eslint
│   ├── React? → eslint-plugin-react
│   └── Strict mode? → Enable all recommended
│
├── Testing → Vitest (RECOMMENDED)
│   ├── DOM testing? → @testing-library/jest-dom
│   ├── Coverage? → @vitest/coverage-v8
│   └── CI? → GitHub Actions
│
├── Unused code? → Knip (RECOMMENDED)
│   ├── Production only? → knip --production
│   └── CI check? → Add to workflow
│
├── Formatting? → Prettier (RECOMMENDED)
│   └── ESLint integration? → eslint-config-prettier
│
└── Git hooks? → Husky + lint-staged
```

## Recommended Stack (As Requested)

### Required Tools
1. **ESLint** - Linting with TypeScript support
2. **TypeScript** - Type checking
3. **Vitest** - Fast unit testing
4. **Knip** - Find unused exports

### Optional but Recommended
5. **Prettier** - Code formatting
6. **Husky** - Git hooks
7. **lint-staged** - Run linters on staged files

### Installation
```bash
npm install --save-dev \
  eslint \
  @typescript-eslint/parser \
  @typescript-eslint/eslint-plugin \
  typescript \
  vitest \
  @vitest/coverage-v8 \
  knip \
  prettier \
  husky \
  lint-staged
```

## Configuration Files

### eslint.config.js (Flat Config)
```javascript
import js from '@eslint/js';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import vitest from 'eslint-plugin-vitest';

export default [
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        project: './tsconfig.json',
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': 'error',
      '@typescript-eslint/explicit-function-return-type': 'warn',
    },
  },
  {
    files: ['**/*.test.ts', '**/*.spec.ts'],
    plugins: {
      vitest,
    },
    rules: {
      ...vitest.configs.recommended.rules,
    },
  },
];
```

### vitest.config.ts
```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
```

### knip.json
```json
{
  "$schema": "https://unpkg.com/knip@latest/schema.json",
  "entry": ["src/index.ts", "src/cli.ts"],
  "project": ["src/**/*.ts"],
  "ignore": ["**/*.test.ts", "**/*.spec.ts", "**/__mocks__/**"],
  "ignoreDependencies": ["@types/*"]
}
```

### package.json scripts
```json
{
  "scripts": {
    "lint": "eslint .",
    "lint:fix": "eslint . --fix",
    "typecheck": "tsc --noEmit",
    "test": "vitest",
    "test:ci": "vitest run",
    "test:coverage": "vitest run --coverage",
    "knip": "knip",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "validate": "npm run typecheck && npm run lint && npm run test:ci && npm run knip"
  }
}
```

### .husky/pre-commit
```bash
#!/bin/sh
. "$(dirname "$0")/_/husky.sh"

npx lint-staged
```

### .lintstagedrc.json
```json
{
  "*.{ts,tsx}": ["eslint --fix", "prettier --write"],
  "*.{json,md}": ["prettier --write"]
}
```

## Tools Reference

| Tool | Install | Purpose | Priority |
|------|---------|---------|----------|
| ESLint | npm | Linting | Required |
| @typescript-eslint | npm | TS linting | Required |
| TypeScript | npm | Type checking | Required |
| Vitest | npm | Testing | Required |
| Knip | npm | Unused code detection | Required |
| Prettier | npm | Formatting | Recommended |
| Husky | npm | Git hooks | Recommended |
| lint-staged | npm | Staged file linting | Recommended |
```

## Part 2: Update SKILL.md

Add section to all 3 SKILL.md files:

```markdown
## Language Tooling Guides

For language-specific testing and linting recommendations, see the 
following reference guides with decision trees:

- **[Go Tools](go-tools.md)** - golangci-lint, go vet, testify, gosec
- **[Swift Tools](swift-tools.md)** - SwiftLint, SwiftFormat, XCTest, SwiftGen  
- **[JavaScript Tools](javascript-tools.md)** - ESLint, TypeScript, Vitest, Knip, Prettier

Each guide includes:
- Decision trees for tool selection
- Configuration file examples
- CI/CD integration examples
- Installation instructions
```

## Part 3: Update Ralph Orchestrator

### 1. Enhance `detectProjectType()` in `ralph-task.js`

```javascript
/**
 * Detect project type and language from task description
 */
detectProjectType(description) {
  const lower = description.toLowerCase();
  
  // Language detection
  const languages = {
    isGo: /\bgo\b|golang|\b\.go\b/i.test(description),
    isSwift: /\bswift\b|\b\.swift\b/i.test(description),
    isJavaScript: /\bjavascript\b|\bjs\b/i.test(description),
    isTypeScript: /\btypescript\b|\bts\b|\.tsx?\b/i.test(description),
  };
  
  // Framework detection (existing)
  const frameworks = {
    isReact: lower.includes('react'),
    isTypeScript: lower.includes('typescript') || lower.includes('type script'),
    hasThreeJS: lower.includes('three.js') || lower.includes('threejs') || lower.includes('3d'),
    hasVue: lower.includes('vue'),
    hasAngular: lower.includes('angular'),
  };
  
  return {
    ...languages,
    ...frameworks,
    primaryLanguage: this.determinePrimaryLanguage(languages),
  };
}

/**
 * Determine primary language for tooling recommendations
 */
determinePrimaryLanguage(languages) {
  if (languages.isGo) return 'go';
  if (languages.isSwift) return 'swift';
  if (languages.isTypeScript) return 'typescript';
  if (languages.isJavaScript) return 'javascript';
  return null;
}
```

### 2. Add Tool Guide Integration

```javascript
/**
 * Load tool recommendations for detected language
 */
loadToolGuide(language) {
  if (!language) return null;
  
  const guides = {
    go: `
Recommended Go Tools:
- golangci-lint (comprehensive linting)
- go vet (static analysis)
- go test (testing)
- testify (assertions)
- gofmt (formatting)

Configuration: Create .golangci.yml for production projects.
`,
    swift: `
Recommended Swift Tools:
- SwiftLint (linting)
- SwiftFormat (formatting)
- XCTest (testing)
- Swift Package Manager

Configuration: Add .swiftlint.yml and .swiftformat files.
`,
    typescript: `
Recommended TypeScript Tools (as configured):
- ESLint + @typescript-eslint (linting)
- TypeScript compiler (type checking)
- Vitest (testing)
- Knip (unused code detection)

Configuration: Create eslint.config.js, vitest.config.ts, knip.json
`,
    javascript: `
Recommended JavaScript Tools (as configured):
- ESLint (linting)
- Vitest (testing)
- Knip (unused code detection)

Configuration: Create eslint.config.js, vitest.config.ts, knip.json
`,
  };
  
  return guides[language] || null;
}
```

### 3. Integrate into Planning Phase

```javascript
async runPlanningPhase(task) {
  this.log('[PLAN] Analyzing task requirements...', 'blue');
  
  // Detect project type and language
  const projectType = this.detectProjectType(task.description);
  
  // Load tool guide if language detected
  const toolGuide = this.loadToolGuide(projectType.primaryLanguage);
  if (toolGuide) {
    this.log(`  → Detected ${projectType.primaryLanguage} project`, 'cyan');
    this.log(`  → Loading tool recommendations`, 'gray');
  }
  
  // Check if clarification is needed in interactive mode
  if (this.options.interactive) {
    const clarification = await this.interactiveManager.checkClarificationNeeded(task.description);
    if (clarification) {
      this.log(`  → Clarification received: ${clarification.context}`, 'cyan');
      task.description += `\n\n[Additional Context: ${clarification.context}]`;
    }
    
    // Ask about tools in interactive mode
    if (projectType.primaryLanguage && toolGuide) {
      const toolAnswer = await this.interactiveManager.askUser(
        `I detected a ${projectType.primaryLanguage} project. Would you like me to configure ${this.getToolSummary(projectType.primaryLanguage)}?`,
        ['Yes, configure all recommended tools', 'Let me customize', 'No tools needed']
      );
      
      if (toolAnswer && !toolAnswer.includes('No')) {
        task.description += `\n\n[Tool Configuration: ${toolAnswer}]\n${toolGuide}`;
        this.log(`  → Tool configuration added to task`, 'green');
      }
    }
  } else {
    // Auto-append tool guide in non-interactive mode if language detected
    if (toolGuide) {
      task.description += `\n\n[Recommended Tools for ${projectType.primaryLanguage}]:\n${toolGuide}`;
    }
  }
  
  // ... rest of planning phase
}

/**
 * Get brief tool summary for interactive mode
 */
getToolSummary(language) {
  const summaries = {
    go: 'golangci-lint, go vet, and testify',
    swift: 'SwiftLint, SwiftFormat, and XCTest',
    typescript: 'ESLint, TypeScript, Vitest, and Knip',
    javascript: 'ESLint, Vitest, and Knip',
  };
  return summaries[language] || 'standard tools';
}
```

### 4. Enhance Interactive Mode

Add to `InteractiveModeManager`:

```javascript
/**
 * Ask about tooling preferences
 */
async askToolingPreferences(language) {
  if (!this.isInteractive) return null;
  
  const questions = {
    go: [
      {
        question: 'Do you need comprehensive linting?',
        options: ['Yes - Use golangci-lint', 'No - Use basic go vet'],
        key: 'linting'
      },
      {
        question: 'Do you need test assertions?',
        options: ['Yes - Use testify', 'No - Standard testing'],
        key: 'testing'
      }
    ],
    swift: [
      {
        question: 'Which UI framework?',
        options: ['UIKit', 'SwiftUI', 'Both/Other'],
        key: 'ui'
      },
      {
        question: 'Do you want code generation for assets?',
        options: ['Yes - Use SwiftGen', 'No'],
        key: 'codegen'
      }
    ],
    typescript: [
      {
        question: 'Do you want strict type checking?',
        options: ['Yes - Strict mode', 'No - Standard'],
        key: 'strict'
      },
      {
        question: 'Do you need coverage reporting?',
        options: ['Yes - With Vitest', 'No'],
        key: 'coverage'
      }
    ]
  };
  
  const languageQuestions = questions[language];
  if (!languageQuestions) return null;
  
  const preferences = {};
  
  for (const q of languageQuestions) {
    const answer = await this.askUser(q.question, q.options);
    if (answer) {
      preferences[q.key] = answer;
    }
  }
  
  return preferences;
}
```

## Part 4: Files to Modify

### Create (9 files):
1. `~/.claude/skills/ralph-task-orchestrator-guide/go-tools.md`
2. `~/.claude/skills/ralph-task-orchestrator-guide/swift-tools.md`
3. `~/.claude/skills/ralph-task-orchestrator-guide/javascript-tools.md`
4. `~/.codex/skills/ralph-task-orchestrator-guide/go-tools.md`
5. `~/.codex/skills/ralph-task-orchestrator-guide/swift-tools.md`
6. `~/.codex/skills/ralph-task-orchestrator-guide/javascript-tools.md`
7. `~/.opencode/skills/ralph-task-orchestrator-guide/go-tools.md`
8. `~/.opencode/skills/ralph-task-orchestrator-guide/swift-tools.md`
9. `~/.opencode/skills/ralph-task-orchestrator-guide/javascript-tools.md`

### Update (3 files):
1. `~/.claude/skills/ralph-task-orchestrator-guide/SKILL.md` - Add tooling section
2. `~/.codex/skills/ralph-task-orchestrator-guide/SKILL.md` - Add tooling section
3. `~/.opencode/skills/ralph-task-orchestrator-guide/SKILL.md` - Add tooling section

### Modify (1 file):
1. `ralph-task.js` - Add language detection and tool integration

### Optionally Update (1 file):
1. `src/interactive/manager.js` - Add tooling preference questions

## Implementation Checklist

- [ ] Create 3 tool guide files with decision trees
- [ ] Copy files to all 3 locations (Claude, Codex, Opencode)
- [ ] Update SKILL.md in all 3 locations
- [ ] Add `detectProjectType()` enhancements for language detection
- [ ] Add `loadToolGuide()` method
- [ ] Integrate tools into planning phase
- [ ] Add tool questions to interactive mode
- [ ] Test with Go, Swift, and JavaScript tasks
- [ ] Verify configuration examples are correct

## Success Criteria

- [ ] Go projects get golangci-lint, go vet, testify recommendations
- [ ] Swift projects get SwiftLint, SwiftFormat, XCTest recommendations  
- [ ] JavaScript/TypeScript projects get ESLint, Vitest, Knip recommendations
- [ ] Tool guides include decision trees
- [ ] Tool guides include configuration files
- [ ] Interactive mode asks about tooling
- [ ] Non-interactive mode auto-detects and includes tools
- [ ] All files exist in Claude, Codex, and Opencode
