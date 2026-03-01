# Implementation Plan: Language-Specific Tool Configurations for Ralph Loop

## Overview
Add three reference files to the Ralph task orchestrator skill that define testing and linting tools with decision trees for Go, Swift, and JavaScript. These will help the AI make informed decisions about tooling when generating projects.

## Files to Create

### 1. File Structure
```
~/.claude/skills/ralph-task-orchestrator-guide/
├── SKILL.md (existing - update to reference new files)
├── go-tools.md (NEW)
├── swift-tools.md (NEW)
└── javascript-tools.md (NEW)

~/.codex/skills/ralph-task-orchestrator-guide/
├── SKILL.md (existing - update to reference new files)
├── go-tools.md (NEW)
├── swift-tools.md (NEW)
└── javascript-tools.md (NEW)

~/.opencode/skills/ralph-task-orchestrator-guide/
├── SKILL.md (existing - update to reference new files)
├── go-tools.md (NEW)
├── swift-tools.md (NEW)
└── javascript-tools.md (NEW)
```

### 2. File: `go-tools.md`

**Decision Tree: Go Tooling Selection**

```
Starting a Go project?
│
├── Need linting?
│   ├── YES
│   │   ├── Need comprehensive checks?
│   │   │   ├── YES → golangci-lint (recommended)
│   │   │   └── NO → go vet (built-in, quick)
│   │   └── Need security scanning?
│   │       └── YES → Add gosec
│   └── NO → Skip linting
│
├── Need formatting?
│   ├── YES
│   │   ├── Want stricter formatting?
│   │   │   ├── YES → gofumpt
│   │   │   └── NO → gofmt (standard)
│   │   └── Use with pre-commit hooks?
│   │       └── YES → Configure in .pre-commit-config.yaml
│   └── NO → Skip formatting
│
├── Need testing?
│   ├── YES
│   │   ├── Need assertions?
│   │   │   ├── YES → testify
│   │   │   └── NO → standard go test
│   │   ├── Need mocking?
│   │   │   └── YES → gomock or testify/mock
│   │   └── Need coverage reports?
│   │       └── YES → go test -cover
│   └── NO → Skip testing framework
│
└── Need static analysis?
    └── YES → staticcheck (advanced)
```

**Quick Reference Table:**

| Tool | Purpose | When to Use | Install |
|------|---------|-------------|---------|
| `go vet` | Static analysis | Always (built-in) | Built-in |
| `golangci-lint` | Comprehensive linting | Production projects | `go install` |
| `staticcheck` | Advanced analysis | Code quality focus | `go install` |
| `gofmt` | Formatting | Standard formatting | Built-in |
| `gofumpt` | Stricter formatting | Enforced style | `go install` |
| `gosec` | Security scanning | Security-critical | `go install` |
| `go test` | Testing | All projects | Built-in |
| `testify` | Test assertions | Better test readability | `go get` |

**Recommended Configuration Files:**

`.golangci.yml`:
```yaml
run:
  timeout: 5m
  skip-dirs:
    - vendor
linters:
  enable:
    - errcheck
    - gosimple
    - govet
    - ineffassign
    - staticcheck
    - unused
```

### 3. File: `swift-tools.md`

**Decision Tree: Swift Tooling Selection**

```
Starting a Swift project?
│
├── Need linting?
│   ├── YES → SwiftLint (industry standard)
│   │   ├── Using UIKit or SwiftUI?
│   │   │   ├── UIKit → Enable UIKit-specific rules
│   │   │   └── SwiftUI → Configure SwiftUI-specific rules
│   │   └── Want strict rules?
│   │       └── YES → Use --strict mode
│   └── NO → Skip linting
│
├── Need formatting?
│   ├── YES → SwiftFormat (recommended)
│   │   ├── Want custom style?
│   │   │   └── YES → Create .swiftformat file
│   │   └── Use with Xcode?
│   │       └── YES → Add build phase script
│   └── NO → Skip formatting
│
├── Need testing?
│   ├── YES → XCTest (built-in)
│   │   ├── Want BDD style?
│   │   │   └── YES → Add Quick/Nimble
│   │   ├── Need async testing?
│   │   │   └── Use XCTest async/await support
│   │   └── Need performance tests?
│   │       └── Use XCTMeasure
│   └── NO → Skip testing setup
│
├── Need code generation?
│   ├── YES → SwiftGen (assets, strings, colors)
│   │   ├── Generating from Assets?
│   │   │   └── YES → swiftgen.yml for xcassets
│   │   ├── Generating from Strings?
│   │   │   └── YES → swiftgen.yml for Localizable.strings
│   │   └── Add to build process?
│   │       └── YES → Xcode build phase
│   └── NO → Skip code generation
│
└── Need dead code detection?
    └── YES → Periphery (detect unused code)
```

**Quick Reference Table:**

| Tool | Purpose | When to Use | Install |
|------|---------|-------------|---------|
| `SwiftLint` | Linting | All Swift projects | Homebrew/SPM |
| `SwiftFormat` | Formatting | Code consistency | Homebrew/SPM |
| `XCTest` | Testing | All projects | Built-in |
| `Quick/Nimble` | BDD testing | Readable tests | SPM |
| `SwiftGen` | Code generation | Type-safe resources | SPM/Mint |
| `Periphery` | Dead code detection | Cleanup projects | Homebrew |

**Recommended Configuration Files:**

`.swiftlint.yml`:
```yaml
disabled_rules:
  - trailing_whitespace
opt_in_rules:
  - empty_count
  - explicit_self
line_length: 120
```

`.swiftformat`:
```
--swiftversion 5.9
--indent 4
--self remove
--stripunusedargs closure-only
```

### 4. File: `javascript-tools.md`

**Decision Tree: JavaScript/TypeScript Tooling Selection**

```
Starting a JavaScript/TypeScript project?
│
├── Which language?
│   ├── TypeScript
│   │   ├── Need type checking?
│   │   │   ├── YES → tsc --noEmit (required)
│   │   │   └── NO → Skip (not recommended)
│   │   └── Need linting?
│   │       └── YES → ESLint + @typescript-eslint
│   └── JavaScript
│       └── Need linting?
│           └── YES → ESLint with recommended rules
│
├── Need linting? (ESLint)
│   ├── YES
│   │   ├── TypeScript project?
│   │   │   ├── YES → @typescript-eslint/parser + plugin
│   │   │   └── NO → Standard ESLint
│   │   ├── React/Vue/Angular?
│   │   │   ├── React → eslint-plugin-react + hooks
│   │   │   ├── Vue → eslint-plugin-vue
│   │   │   └── Angular → @angular-eslint
│   │   ├── Want strict rules?
│   │   │   └── YES → eslint:strict + TypeScript strict
│   │   └── Want formatting integration?
│   │       └── YES → eslint-config-prettier
│   └── NO → Skip linting (not recommended)
│
├── Need testing?
│   ├── YES → Vitest (recommended)
│   │   ├── Unit tests only?
│   │   │   └── YES → Vitest default config
│   │   ├── Need DOM testing?
│   │   │   └── YES → Add @testing-library/jest-dom
│   │   ├── Need coverage?
│   │   │   └── YES → @vitest/coverage-v8
│   │   └── Need CI integration?
│   │       └── YES → GitHub Actions workflow
│   └── NO → Skip testing (not recommended)
│
├── Need formatting?
│   ├── YES → Prettier (recommended)
│   │   ├── Integrate with ESLint?
│   │   │   └── YES → eslint-config-prettier
│   │   ├── Format on save?
│   │   │   └── YES → VSCode settings
│   │   └── Check format in CI?
│   │       └── YES → Add to GitHub Actions
│   └── NO → Use ESLint formatting only
│
├── Need unused code detection?
│   └── YES → Knip (recommended)
│       ├── Check production code only?
│       │   └── YES → knip --production
│       ├── Include tests in check?
│       │   └── NO → knip --exclude tests
│       └── Run in CI?
│           └── YES → Add to pre-commit or CI
│
└── Need git hooks?
    └── YES → Husky + lint-staged
        ├── Run linting on commit?
        │   └── YES → lint-staged with ESLint
        ├── Run tests on push?
        │   └── YES → pre-push hook
        └── Run formatting?
            └── YES → lint-staged with Prettier
```

**Quick Reference Table:**

| Tool | Purpose | When to Use | Install |
|------|---------|-------------|---------|
| `ESLint` | Linting | All projects | npm/pnpm/yarn |
| `@typescript-eslint` | TS linting | TypeScript projects | npm |
| `TypeScript` | Type checking | TypeScript projects | npm |
| `Vitest` | Testing | Fast unit tests | npm |
| `Knip` | Unused code detection | Cleanup/optimization | npm |
| `Prettier` | Formatting | Code consistency | npm |
| `Husky` | Git hooks | Pre-commit validation | npm |
| `lint-staged` | Staged file linting | With Husky | npm |

**Recommended Configuration Files:**

`eslint.config.js` (Flat Config):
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
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
    },
    rules: {
      ...tsPlugin.configs.recommended.rules,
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

`vitest.config.ts`:
```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
  },
});
```

`knip.json`:
```json
{
  "$schema": "https://unpkg.com/knip@latest/schema.json",
  "entry": ["src/index.ts"],
  "project": ["src/**/*.ts"],
  "ignore": ["**/*.test.ts", "**/*.spec.ts"]
}
```

## Integration with Ralph Loop

### Option 1: Auto-Detection in Planning Phase

Modify `ralph-task.js` to:
1. Detect language from task description or file extensions
2. Load appropriate tool configuration
3. Include in planning prompt to GLM-5

**Implementation:**
```javascript
// In runPlanningPhase()
const detectedLanguage = detectLanguage(task.description);
if (detectedLanguage) {
  const toolGuide = loadToolGuide(detectedLanguage);
  task.description += `\n\n[Recommended Tools for ${detectedLanguage}]:\n${toolGuide}`;
}
```

### Option 2: Interactive Mode Enhancement

When `--interactive` flag is used:
1. Ask user to confirm or select language
2. Show recommended tools with decision tree
3. Let user customize selection

**Example:**
```
🤖 Agent Question:
──────────────────────────────────────────────────────────────
What language are you using?

Options:
  1. Go
  2. Swift
  3. JavaScript/TypeScript
  4. Other

Select option: 3

🤖 Agent Question:
For TypeScript projects, I recommend:
- ESLint + @typescript-eslint (linting)
- Vitest (testing)
- Knip (unused code detection)

Would you like me to configure all of these?
Options:
  1. Yes, all recommended tools
  2. Let me customize
  3. No tools needed

Select option: 1
```

### Option 3: Update SKILL.md

Add section to main skill file:

```markdown
## Language Tooling Guides

For language-specific tooling recommendations, see:

- [Go Tools Reference](go-tools.md) - golangci-lint, go vet, testify, etc.
- [Swift Tools Reference](swift-tools.md) - SwiftLint, SwiftFormat, XCTest, etc.
- [JavaScript Tools Reference](javascript-tools.md) - ESLint, Vitest, Knip, TypeScript, etc.

These guides provide decision trees for selecting the right tools and
configuration examples for your projects.
```

## Implementation Steps

1. **Create Tool Files** (3 files × 3 locations = 9 total)
   - `go-tools.md` with decision tree and configs
   - `swift-tools.md` with decision tree and configs
   - `javascript-tools.md` with decision tree and configs
   - Copy to Claude, Codex, and Opencode directories

2. **Update SKILL.md** (3 locations)
   - Add "Language Tooling Guides" section
   - Link to new reference files
   - Add to table of contents

3. **Update Ralph Task Orchestrator** (optional enhancement)
   - Add language detection to `detectProjectType()`
   - Integrate tool guides into prompts
   - Enhance interactive mode with tool selection

## Success Criteria

- [ ] Three tool reference files created (go, swift, javascript)
- [ ] Each file contains decision tree for tool selection
- [ ] Each file includes configuration examples
- [ ] Files copied to all 3 locations (Claude, Codex, Opencode)
- [ ] SKILL.md updated to reference new files
- [ ] Tool recommendations align with user specifications:
  - Go: golangci-lint, go vet, go test (defaults)
  - Swift: SwiftLint, SwiftFormat, XCTest
  - JavaScript: ESLint, TypeScript, Vitest, Knip
