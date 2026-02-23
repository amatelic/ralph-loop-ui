/**
 * Config Generator
 * Generates project configuration files based on detected stack
 */

import { writeFile } from 'fs/promises';
import { join } from 'path';

export class ConfigGenerator {
  constructor(detections, projectName) {
    this.detections = detections;
    this.projectName = projectName;
  }

  /**
   * Generate all config files
   */
  async generateAll(codeDir) {
    const files = [];
    
    // Generate package.json
    files.push({
      name: 'package.json',
      content: this.generatePackageJson()
    });
    
    // Generate vite.config
    const viteConfig = this.generateViteConfig();
    if (viteConfig) {
      files.push(viteConfig);
    }
    
    // Generate tsconfig.json if TypeScript
    if (this.detections.language === 'typescript') {
      files.push({
        name: 'tsconfig.json',
        content: this.generateTsConfig()
      });
      files.push({
        name: 'tsconfig.node.json',
        content: this.generateTsConfigNode()
      });
    }
    
    // Generate .gitignore
    files.push({
      name: '.gitignore',
      content: this.generateGitignore()
    });
    
    // Generate index.html
    files.push({
      name: 'index.html',
      content: this.generateIndexHtml()
    });
    
    // Generate tailwind config if needed
    if (this.detections.styling === 'tailwind') {
      files.push({
        name: 'tailwind.config.js',
        content: this.generateTailwindConfig()
      });
      files.push({
        name: 'postcss.config.js',
        content: this.generatePostcssConfig()
      });
    }
    
    // Write all files
    for (const file of files) {
      await writeFile(join(codeDir, file.name), file.content, 'utf8');
    }
    
    return files.map(f => f.name);
  }

  /**
   * Generate package.json
   */
  generatePackageJson() {
    const { dependencies, devDependencies } = this.detections.getDependencies 
      ? this.detections.getDependencies() 
      : { dependencies: {}, devDependencies: {} };
    
    const scripts = this.detections.getScripts 
      ? this.detections.getScripts()
      : {
          "dev": "vite",
          "build": "vite build",
          "preview": "vite preview"
        };
    
    const packageJson = {
      "name": this.projectName.replace(/[^a-z0-9-]/g, '-').toLowerCase(),
      "private": true,
      "version": "0.0.0",
      "type": "module",
      "scripts": scripts,
      "dependencies": dependencies,
      "devDependencies": devDependencies
    };
    
    return JSON.stringify(packageJson, null, 2);
  }

  /**
   * Generate vite.config.js
   */
  generateViteConfig() {
    const isTS = this.detections.language === 'typescript';
    const filename = isTS ? 'vite.config.ts' : 'vite.config.js';
    
    let imports = '';
    let plugins = '';
    
    if (this.detections.framework === 'react') {
      imports = "import react from '@vitejs/plugin-react'";
      plugins = 'react()';
    } else if (this.detections.framework === 'vue') {
      imports = "import vue from '@vitejs/plugin-vue'";
      plugins = 'vue()';
    } else {
      plugins = '';
    }
    
    const config = `${imports ? imports + '\n' : ''}import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [${plugins}],
  server: {
    port: 5173,
    open: true
  }
})`;
    
    return { name: filename, content: config };
  }

  /**
   * Generate tsconfig.json
   */
  generateTsConfig() {
    const config = {
      "compilerOptions": {
        "target": "ES2020",
        "useDefineForClassFields": true,
        "lib": ["ES2020", "DOM", "DOM.Iterable"],
        "module": "ESNext",
        "skipLibCheck": true,
        "moduleResolution": "bundler",
        "allowImportingTsExtensions": true,
        "resolveJsonModule": true,
        "isolatedModules": true,
        "noEmit": true,
        "jsx": this.detections.framework === 'react' ? "react-jsx" : "preserve",
        "strict": true,
        "noUnusedLocals": true,
        "noUnusedParameters": true,
        "noFallthroughCasesInSwitch": true
      },
      "include": ["src"],
      "references": [{ "path": "./tsconfig.node.json" }]
    };
    
    return JSON.stringify(config, null, 2);
  }

  /**
   * Generate tsconfig.node.json
   */
  generateTsConfigNode() {
    const config = {
      "compilerOptions": {
        "composite": true,
        "skipLibCheck": true,
        "module": "ESNext",
        "moduleResolution": "bundler",
        "allowSyntheticDefaultImports": true
      },
      "include": ["vite.config.ts"]
    };
    
    return JSON.stringify(config, null, 2);
  }

  /**
   * Generate .gitignore
   */
  generateGitignore() {
    return `# Dependencies
node_modules
.pnp
.pnp.js

# Build
/dist
/build

# Environment
.env
.env.local
.env.*.local

# IDE
.vscode
.idea
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# Logs
*.log
npm-debug.log*

# Cache
.cache
.parcel-cache

# Testing
/coverage`;
  }

  /**
   * Generate index.html
   */
  generateIndexHtml() {
    const title = this.projectName
      .replace(/-/g, ' ')
      .replace(/\b\w/g, l => l.toUpperCase());
    
    const scriptSrc = this.detections.language === 'typescript' 
      ? '/src/main.tsx' 
      : '/src/main.jsx';
    
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/vite.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${scriptSrc}"></script>
  </body>
</html>`;
  }

  /**
   * Generate tailwind.config.js
   */
  generateTailwindConfig() {
    return `/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {},
  },
  plugins: [],
}`;
  }

  /**
   * Generate postcss.config.js
   */
  generatePostcssConfig() {
    return `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}`;
  }

  /**
   * Generate main entry file if not exists
   */
  generateMainEntry() {
    const isTS = this.detections.language === 'typescript';
    const ext = isTS ? 'tsx' : 'jsx';
    
    if (this.detections.framework === 'react') {
      return {
        name: `src/main.${ext}`,
        content: `import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)`
      };
    }
    
    return null;
  }

  /**
   * Generate index.css
   */
  generateIndexCss() {
    if (this.detections.styling === 'tailwind') {
      return `@tailwind base;
@tailwind components;
@tailwind utilities;`;
    }
    
    return `:root {
  font-family: Inter, system-ui, Avenir, Helvetica, Arial, sans-serif;
  line-height: 1.5;
  font-weight: 400;
}

body {
  margin: 0;
  display: flex;
  place-items: center;
  min-width: 320px;
  min-height: 100vh;
}`;
  }
}

export default ConfigGenerator;
