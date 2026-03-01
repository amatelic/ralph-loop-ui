/**
 * Agent Orchestrator
 * Coordinates all agents, manages message routing, and orchestrates workflow
 */

import { Agent } from './base/Agent.js';
import { SharedContext } from './context/SharedContext.js';

export class AgentOrchestrator {
  constructor(options = {}) {
    this.options = {
      verbose: false,
      autonomous: false,
      interactive: true,
      maxAttempts: 5,
      ...options
    };

    this.agents = new Map();
    this.context = new SharedContext(this.options);
    this.messageQueue = [];
    this.isRunning = false;
    this.currentPhase = 'idle';
    
    // User prompt handler (to be set by caller)
    this.userPromptHandler = null;
  }

  /**
   * Register an agent
   */
  registerAgent(agent) {
    if (!(agent instanceof Agent)) {
      throw new Error('Must register an Agent instance');
    }
    
    this.agents.set(agent.name, agent);
    
    if (this.options.verbose) {
      console.log(`[Orchestrator] Registered agent: ${agent.name}`);
    }
  }

  /**
   * Get an agent by name
   */
  getAgent(name) {
    return this.agents.get(name);
  }

  /**
   * Route a message to the appropriate agent(s)
   */
  async routeMessage(message) {
    // Add to context history
    this.context.addMessage(message);
    
    if (message.to === 'all') {
      // Broadcast to all agents
      const promises = [];
      for (const agent of this.agents.values()) {
        if (agent.name !== message.from) {
          promises.push(agent.receiveMessage(message));
        }
      }
      return Promise.all(promises);
    } else {
      // Send to specific agent
      const targetAgent = this.agents.get(message.to);
      if (targetAgent) {
        return targetAgent.receiveMessage(message);
      } else {
        console.warn(`[Orchestrator] Target agent not found: ${message.to}`);
      }
    }
  }

  /**
   * Set the user prompt handler function
   */
  setUserPromptHandler(handler) {
    this.userPromptHandler = handler;
  }

  /**
   * Prompt user for input (used by agents)
   */
  async promptUser(question, options = null) {
    if (this.userPromptHandler) {
      return this.userPromptHandler(question, options);
    }
    
    // Default behavior: return first option or 'yes'
    if (this.options.autonomous) {
      return options ? options[0] : 'yes';
    }
    
    // In non-autonomous mode without handler, we can't proceed
    throw new Error('User prompt handler not set and not in autonomous mode');
  }

  /**
   * Main execution workflow
   */
  async execute(taskDescription, resumeData = null) {
    this.isRunning = true;
    
    try {
      // Initialize context
      this.context.initializeTask(taskDescription, this.options);
      
      if (resumeData) {
        this.context.import(resumeData);
        console.log('[Orchestrator] Resuming from saved state');
      }

      console.log('\n' + '='.repeat(70));
      console.log('🚀 Multi-Agent Task Orchestrator');
      console.log('='.repeat(70));
      console.log(`Task: ${taskDescription}\n`);
      console.log(`Mode: ${this.options.autonomous ? 'Autonomous' : 'Interactive'}`);
      console.log(`Agents: ${Array.from(this.agents.keys()).join(', ')}\n`);

      // Phase 1: Planning
      await this.executePhase('planning', async () => {
        const planner = this.getAgent('Planner');
        if (!planner) throw new Error('Planner agent not registered');
        
        this.context.setPhase('planning');
        return planner.run();
      });

      // Phase 2: Coding (with validation feedback loop)
      let attempt = 0;
      let success = false;
      
      while (attempt < this.options.maxAttempts && !success) {
        attempt++;
        
        console.log(`\n--- Code Generation Attempt ${attempt}/${this.options.maxAttempts} ---`);
        
        // Coding phase
        const codingResult = await this.executePhase('coding', async () => {
          const coder = this.getAgent('Coder');
          if (!coder) throw new Error('Coder agent not registered');
          
          this.context.setPhase('coding');
          return coder.run();
        });

        // Phase 3: Validation (parallel where possible)
        const validationResult = await this.executePhase('validating', async () => {
          const validator = this.getAgent('Validator');
          if (!validator) throw new Error('Validator agent not registered');
          
          this.context.setPhase('validating');
          return validator.run();
        });

        if (validationResult.passed) {
          success = true;
          console.log('✓ Validation passed!');
        } else {
          console.log(`✗ Validation failed with ${validationResult.errors?.length || 0} errors`);
          
          // Send validation results back to coder for fixing
          await this.routeMessage({
            from: 'Validator',
            to: 'Coder',
            type: 'validation_failed',
            content: validationResult
          });
          
          // Check for doom loop
          if (this.isDoomLoop(attempt)) {
            console.log('⚠️  Doom loop detected - stopping attempts');
            break;
          }
        }
      }

      if (!success) {
        throw new Error(`Failed after ${attempt} attempts`);
      }

      // Phase 4: Execution (optional)
      if (this.options.executeSetup) {
        await this.executePhase('executing', async () => {
          const executor = this.getAgent('Executor');
          if (!executor) {
            console.log('⚠️  Executor agent not registered, skipping execution');
            return { skipped: true };
          }
          
          this.context.setPhase('executing');
          return executor.run();
        });
      }

      // Mark as completed
      this.context.task.status = 'completed';
      this.context.setPhase('completed');
      
      console.log('\n' + '='.repeat(70));
      console.log('✓ Task completed successfully');
      console.log('='.repeat(70));

      return {
        success: true,
        context: this.context.export(),
        metrics: this.context.metrics
      };

    } catch (error) {
      this.context.task.status = 'error';
      this.context.addLog('system', `Task failed: ${error.message}`, 'error');
      
      console.error('\n✗ Task failed:', error.message);
      
      return {
        success: false,
        error: error.message,
        context: this.context.export()
      };
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Execute a phase with timing and error handling
   */
  async executePhase(phaseName, phaseFunction) {
    console.log(`\n[Phase] Starting: ${phaseName}`);
    const startTime = Date.now();
    
    try {
      const result = await phaseFunction();
      const duration = Date.now() - startTime;
      
      console.log(`[Phase] Completed: ${phaseName} (${duration}ms)`);
      
      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      console.error(`[Phase] Failed: ${phaseName} (${duration}ms)`);
      console.error(`Error: ${error.message}`);
      throw error;
    }
  }

  /**
   * Check if we're in a doom loop (same errors repeating)
   */
  isDoomLoop(currentAttempt) {
    const errors = this.context.execution.errors;
    if (errors.length < 6) return false;
    
    // Get last 3 attempts errors
    const recentErrors = errors.slice(-6);
    const errorSignatures = recentErrors.map(e => 
      `${e.file}:${e.line}:${e.message}`
    );
    
    // Check if we have the same error signature repeatedly
    const uniqueSignatures = [...new Set(errorSignatures)];
    return uniqueSignatures.length <= 2;
  }

  /**
   * Report progress
   */
  reportProgress(agentName, percent, message) {
    this.context.setProgress(percent, `[${agentName}] ${message}`);
    
    if (this.options.verbose) {
      console.log(`[Progress] ${agentName}: ${percent}% - ${message}`);
    }
  }

  /**
   * Get all agent states
   */
  getAgentStates() {
    const states = {};
    for (const [name, agent] of this.agents) {
      states[name] = agent.getState();
    }
    return states;
  }

  /**
   * Pause all agents
   */
  pause() {
    for (const agent of this.agents.values()) {
      agent.pause();
    }
    console.log('[Orchestrator] All agents paused');
  }

  /**
   * Resume all agents
   */
  resume() {
    for (const agent of this.agents.values()) {
      agent.resume();
    }
    console.log('[Orchestrator] All agents resumed');
  }

  /**
   * Stop all agents
   */
  stop() {
    this.isRunning = false;
    for (const agent of this.agents.values()) {
      agent.status = 'idle';
    }
    console.log('[Orchestrator] All agents stopped');
  }

  /**
   * Export state for resuming
   */
  exportState() {
    return {
      context: this.context.export(),
      agents: this.getAgentStates(),
      options: this.options
    };
  }

  /**
   * Import state for resuming
   */
  importState(state) {
    if (state.context) {
      this.context.import(state.context);
    }
    if (state.options) {
      this.options = { ...this.options, ...state.options };
    }
  }
}

export default AgentOrchestrator;