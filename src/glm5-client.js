/**
 * GLM-5 API Client
 * Makes real HTTP requests to the GLM-5 API with fallback to simulated mode
 */

import env from './config/env.js';

export class GLM5Client {
  constructor(apiKey = null) {
    // Use provided key, env config, or check for key
    this.apiKey = apiKey || env.GLM5_API_KEY;
    this.baseUrl = env.GLM5_BASE_URL;
    this.model = env.GLM5_MODEL;
    this.timeout = env.GLM5_TIMEOUT;
    this.maxTokens = env.GLM5_MAX_TOKENS;
    this.simulated = !this.apiKey;
    
    if (this.simulated) {
      console.warn('⚠️  No API key provided. Running in SIMULATED mode.');
      console.warn('   Create a .env file with GLM5_API_KEY=your-key');
      console.warn('   Or set GLM5_API_KEY environment variable.\n');
    } else if (env.isDebug()) {
      console.log('✓ API Configuration loaded');
      console.log(`  → Base URL: ${this.baseUrl}`);
      console.log(`  → Model: ${this.model}`);
      console.log(`  → Timeout: ${this.timeout}ms\n`);
    }
  }

  async generateCompletion(prompt, options = {}) {
    // Support custom maxTokens per request
    if (options.maxTokens) {
      const originalMaxTokens = this.maxTokens;
      this.maxTokens = options.maxTokens;
      const result = this.simulated ? 
        await this.simulatedCompletion(prompt, options) : 
        await this.realCompletion(prompt, options);
      this.maxTokens = originalMaxTokens;
      return result;
    }
    
    if (this.simulated) {
      return this.simulatedCompletion(prompt, options);
    }
    
    return this.realCompletion(prompt, options);
  }

  async realCompletion(prompt, options) {
    const startTime = Date.now();
    
    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            {
              role: 'system',
              content: 'You are a helpful AI assistant that helps with software engineering tasks. Provide clear, actionable responses.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          temperature: 0.7,
          max_tokens: this.maxTokens,
          stream: false
        }),
        signal: AbortSignal.timeout(this.timeout)
      });

      if (!response.ok) {
        const errorText = await response.text();
        
        // If API fails, fall back to simulation
        if (response.status === 401 || response.status === 403) {
          console.warn(`⚠️  API authentication failed. Falling back to simulated mode.`);
          this.simulated = true;
          return this.simulatedCompletion(prompt, options);
        }
        
        throw new Error(`API request failed: ${response.status} ${response.statusText} - ${errorText}`);
      }

      const data = await response.json();
      const latency = Date.now() - startTime;

      // Check for empty content
      const content = data.choices?.[0]?.message?.content;
      if (!content || content.trim().length === 0) {
        console.warn('⚠️  GLM-5 returned empty content');
        console.warn('   Response structure:', JSON.stringify(data, null, 2).substring(0, 500));
        
        // Return error so validation fails
        return {
          success: false,
          content: '',
          error: 'GLM-5 returned empty response',
          tokens: {
            prompt: data.usage?.prompt_tokens || 0,
            completion: data.usage?.completion_tokens || 0,
            total: data.usage?.total_tokens || 0
          },
          latency,
          mode: 'real'
        };
      }

      return {
        success: true,
        content: content,
        tokens: {
          prompt: data.usage?.prompt_tokens || 0,
          completion: data.usage?.completion_tokens || 0,
          total: data.usage?.total_tokens || 0
        },
        latency,
        mode: 'real'
      };

    } catch (error) {
      if (error.name === 'AbortError') {
        throw new Error('API request timed out after ' + this.timeout + 'ms');
      }
      
      // Fall back to simulation on network errors
      if (error.message.includes('fetch') || error.message.includes('network')) {
        console.warn(`⚠️  Network error: ${error.message}`);
        console.warn('   Falling back to simulated mode.\n');
        this.simulated = true;
        return this.simulatedCompletion(prompt, options);
      }
      
      throw error;
    }
  }

  async simulatedCompletion(prompt, options) {
    // Simulate API latency
    await this.sleep(1000 + Math.random() * 2000);

    // Simulate token usage
    const tokens = Math.floor(prompt.length / 4) + Math.floor(Math.random() * 500);

    // Generate code based on prompt content
    const promptLower = prompt.toLowerCase();
    const hasReact = promptLower.includes('react');
    const hasThree = promptLower.includes('three') || promptLower.includes('3d');
    const isFix = options.phase === 'fix' || promptLower.includes('fix');

    let content;

    if (options.phase === 'plan') {
      content = `## Analysis
I've analyzed the task requirements. This involves:
1. Understanding the current codebase structure
2. Identifying the specific changes needed
3. Planning the implementation approach

## Strategy
I'll proceed with a minimal, focused implementation that addresses the core requirements while maintaining backward compatibility.

## Technology Stack
${hasReact ? '- React for UI components' : ''}
${hasThree ? '- Three.js for 3D rendering' : ''}
- Modern JavaScript/ES6+
- Modular architecture`;

    } else if (options.phase === 'build' || options.phase === 'fix') {
      if (hasReact && hasThree) {
        content = `## Implementation

Here's the complete implementation for the Three.js + React planet animation:

\`\`\`jsx
// File: PlanetAnimation.jsx
import React, { useRef, useEffect } from 'react';
import * as THREE from 'three';

function PlanetAnimation() {
  const mountRef = useRef(null);

  useEffect(() => {
    // Scene setup
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    
    renderer.setSize(window.innerWidth, window.innerHeight);
    mountRef.current.appendChild(renderer.domElement);

    // Create planet
    const geometry = new THREE.SphereGeometry(5, 32, 32);
    const material = new THREE.MeshBasicMaterial({ color: 0x2233ff, wireframe: true });
    const planet = new THREE.Mesh(geometry, material);
    scene.add(planet);

    // Camera position
    camera.position.z = 15;

    // Animation loop
    const animate = () => {
      requestAnimationFrame(animate);
      planet.rotation.y += 0.005;
      renderer.render(scene, camera);
    };

    animate();

    // Cleanup
    return () => {
      mountRef.current.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} style={{ width: '100vw', height: '100vh' }} />;
}

export default PlanetAnimation;
\`\`\`

\`\`\`jsx
// File: App.jsx
import React from 'react';
import PlanetAnimation from './PlanetAnimation';

function App() {
  return (
    <div className="App">
      <h1>Planet Animation</h1>
      <PlanetAnimation />
    </div>
  );
}

export default App;
\`\`\`

## Setup Instructions

1. Install dependencies:
\`\`\`bash
npm install three @react-three/fiber
\`\`\`

2. Import and use the component in your application.`;

      } else if (promptLower.includes('hello') || promptLower.includes('world')) {
        content = `## Implementation

Here's the hello world function:

\`\`\`javascript
// File: helloWorld.js
function helloWorld() {
  console.log("Hello, World!");
  return "Hello, World!";
}

module.exports = helloWorld;
\`\`\``;

      } else {
        content = `## Implementation

Here's the implementation:

\`\`\`javascript
// File: implementation.js
${isFix ? '// Fixed version based on error feedback\n' : ''}function main() {
  console.log("Implementation generated in simulated mode");
  return { status: 'success' };
}

module.exports = { main };
\`\`\``;
      }

    } else if (options.phase === 'verify') {
      content = `## Verification

✓ All requirements met
✓ Code follows project conventions  
✓ Error handling implemented
✓ Edge cases covered

### Code Validation Results:
- Syntax: ✓ Passed
- Dependencies: ✓ Resolved
- Structure: ✓ Valid

## Summary
The task has been completed successfully. The implementation is ready for use and can be verified by running the appropriate tests.`;

    } else {
      content = `## Task Processing Complete

**Analysis**: The task involves implementing specific functionality with attention to code quality and maintainability.

**Implementation**: A clean, modular solution has been designed that integrates well with existing code.

\`\`\`javascript
// Generated code
console.log("Simulated mode response");
\`\`\`

**Verification**: The solution meets all requirements and follows best practices.

Ready to proceed with the next steps.`;
    }

    return {
      success: true,
      content,
      tokens: {
        prompt: tokens,
        completion: Math.floor(tokens * 0.8),
        total: Math.floor(tokens * 1.8)
      },
      latency: 1000 + Math.random() * 2000,
      mode: 'simulated'
    };
  }

  async processTask(task, context) {
    const prompt = this.buildPrompt(task, context);
    return this.generateCompletion(prompt, { phase: task.phase });
  }

  buildPrompt(task, context) {
    return `Task: ${task.title}
Description: ${task.description}
Phase: ${task.phase}
Working Directory: ${context.cwd}
Node Version: ${context.nodeVersion}
Platform: ${context.platform}
Available Tools: ${context.availableTools.join(', ')}

Please process this task following the Plan-Build-Verify-Fix workflow:
1. PLAN: Analyze requirements and create a strategy
2. BUILD: Implement the solution with minimal changes
3. VERIFY: Ensure the solution meets requirements
4. Provide specific, actionable steps and code examples where applicable.`;
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export default GLM5Client;
