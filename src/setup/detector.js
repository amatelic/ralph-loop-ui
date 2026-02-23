/**
 * Project Setup Detector
 * Analyzes generated code to detect technology stack and requirements
 */

import { readFile, readdir } from 'fs/promises';
import { join, extname } from 'path';

export class ProjectSetupDetector {
  constructor() {
    this.detections = {
      framework: null,
      language: 'javascript',
      hasThreeJS: false,
      hasTests: false,
      styling: 'css',
      buildTool: 'vite'
    };
  }

  /**
   * Scan code directory and detect tech stack
   */
  async detect(codeDir) {
    try {
      const files = await this.getAllFiles(codeDir);
      
      for (const file of files) {
        const content = await readFile(file, 'utf8');
        const relativePath = file.replace(codeDir, '');
        
        this.analyzeFile(relativePath, content);
      }
      
      return this.detections;
    } catch (error) {
      console.error('Error detecting project setup:', error.message);
      return this.detections;
    }
  }

  /**
   * Get all files recursively
   */
  async getAllFiles(dir) {
    const files = [];
    const entries = await readdir(dir, { withFileTypes: true });
    
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        const subFiles = await this.getAllFiles(fullPath);
        files.push(...subFiles);
      } else {
        files.push(fullPath);
      }
    }
    
    return files;
  }
  
  /**
   * Analyze a single file
   */
  analyzeFile(filePath, content) {
    const ext = extname(filePath).toLowerCase();
    
    // Detect language
    if (ext === '.ts' || ext === '.tsx') {
      this.detections.language = 'typescript';
    }
    
    // Detect framework
    if (content.includes('import React') || content.includes('from \'react\'') || content.includes('from "react"')) {
      this.detections.framework = 'react';
    } else if (content.includes('import Vue') || content.includes('from \'vue\'') || content.includes('createApp')) {
      this.detections.framework = 'vue';
    } else if (content.includes('import * as THREE') || content.includes('from \'three\'')) {
      this.detections.hasThreeJS = true;
    }
    
    // Detect Three.js with React
    if (content.includes('@react-three/fiber') || content.includes('@react-three/drei')) {
      this.detections.hasThreeJS = true;
      this.detections.framework = this.detections.framework || 'react';
    }
    
    // Detect styling
    if (content.includes('styled-components') || content.includes('styled.')) {
      this.detections.styling = 'styled-components';
    } else if (content.includes('tailwind') || content.includes('className=') && content.includes('bg-')) {
      this.detections.styling = 'tailwind';
    } else if (content.includes('.scss') || content.includes('.sass')) {
      this.detections.styling = 'scss';
    }
    
    // Detect testing
    if (filePath.includes('.test.') || filePath.includes('.spec.') || 
        content.includes('import { test, expect }') ||
        content.includes('from \'vitest\'') ||
        content.includes('from \'jest\'')) {
      this.detections.hasTests = true;
    }
  }

  /**
   * Get project name from directory
   */
  getProjectName(dirPath) {
    const parts = dirPath.split('/');
    const lastPart = parts[parts.length - 1];
    // Remove timestamp prefix
    return lastPart.replace(/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}_/, '');
  }

  /**
   * Get required dependencies
   */
  getDependencies() {
    const deps = {};
    const devDeps = {};
    
    // Framework dependencies
    if (this.detections.framework === 'react') {
      deps['react'] = '^18.2.0';
      deps['react-dom'] = '^18.2.0';
      devDeps['@vitejs/plugin-react'] = '^4.2.0';
    } else if (this.detections.framework === 'vue') {
      deps['vue'] = '^3.3.0';
      devDeps['@vitejs/plugin-vue'] = '^4.5.0';
    }
    
    // TypeScript
    if (this.detections.language === 'typescript') {
      devDeps['typescript'] = '^5.3.0';
      if (this.detections.framework === 'react') {
        devDeps['@types/react'] = '^18.2.0';
        devDeps['@types/react-dom'] = '^18.2.0';
      }
    }
    
    // Three.js
    if (this.detections.hasThreeJS) {
      deps['three'] = '^0.160.0';
      if (this.detections.framework === 'react') {
        deps['@react-three/fiber'] = '^8.15.0';
        deps['@react-three/drei'] = '^9.92.0';
      }
      if (this.detections.language === 'typescript') {
        devDeps['@types/three'] = '^0.160.0';
      }
    }
    
    // Styling
    if (this.detections.styling === 'styled-components') {
      deps['styled-components'] = '^6.1.0';
    } else if (this.detections.styling === 'tailwind') {
      devDeps['tailwindcss'] = '^3.4.0';
      devDeps['postcss'] = '^8.4.0';
      devDeps['autoprefixer'] = '^10.4.0';
    } else if (this.detections.styling === 'scss') {
      devDeps['sass'] = '^1.69.0';
    }
    
    // Build tool
    devDeps['vite'] = '^5.0.0';
    
    return { dependencies: deps, devDependencies: devDeps };
  }

  /**
   * Get scripts for package.json
   */
  getScripts() {
    return {
      "dev": "vite",
      "build": "vite build",
      "preview": "vite preview",
      "lint": "eslint . --ext js,jsx,ts,tsx --report-unused-disable-directives --max-warnings 0"
    };
  }

  /**
   * Check if configs already exist
   */
  async configsExist(codeDir) {
    const configs = ['package.json', 'vite.config.js', 'vite.config.ts'];
    const existing = [];
    
    for (const config of configs) {
      try {
        await readFile(join(codeDir, config));
        existing.push(config);
      } catch {
        // File doesn't exist
      }
    }
    
    return existing;
  }
}

export default ProjectSetupDetector;
