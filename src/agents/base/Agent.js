/**
 * Base Agent Class
 * All agents extend this base class
 */

export class Agent {
  constructor(name, orchestrator) {
    this.name = name;
    this.orchestrator = orchestrator;
    this.context = orchestrator.context;
    this.status = 'idle'; // idle, running, paused, completed, error
    this.messages = [];
    this.tools = {};
  }

  /**
   * Send a message to another agent or broadcast to all
   */
  async sendMessage(to, content, type = 'request') {
    const message = {
      id: Date.now() + Math.random(),
      from: this.name,
      to: to,
      type: type,
      content: content,
      timestamp: new Date().toISOString()
    };

    return this.orchestrator.routeMessage(message);
  }

  /**
   * Broadcast message to all agents
   */
  async broadcast(content, type = 'notification') {
    return this.sendMessage('all', content, type);
  }

  /**
   * Receive and process a message
   * Override this in subclasses
   */
  async receiveMessage(message) {
    this.messages.push(message);
    
    if (this.orchestrator.options.verbose) {
      console.log(`[${this.name}] Received message from ${message.from}: ${message.type}`);
    }
  }

  /**
   * Main execution loop
   * Override this in subclasses
   */
  async run() {
    throw new Error(`Agent ${this.name} must implement run()`);
  }

  /**
   * Pause agent execution (for interactive mode)
   */
  pause() {
    this.status = 'paused';
  }

  /**
   * Resume agent execution
   */
  resume() {
    this.status = 'running';
  }

  /**
   * Log agent activity
   */
  log(message, level = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const formatted = `[${timestamp}] [${this.name}] ${message}`;
    
    if (level === 'error') {
      console.error(formatted);
    } else if (level === 'warn') {
      console.warn(formatted);
    } else {
      console.log(formatted);
    }

    // Add to context logs
    this.context.addLog(this.name, message, level);
  }

  /**
   * Ask user for input (interactive mode)
   * Returns null if in autonomous mode
   */
  async askUser(question, options = null) {
    if (this.orchestrator.options.autonomous) {
      this.log(`Autonomous mode: Auto-answering "${question}"`, 'info');
      return options ? options[0] : 'yes';
    }

    this.log(`Waiting for user input: ${question}`, 'info');
    this.status = 'paused';

    // In real implementation, this would prompt the user
    // For now, we'll simulate with a timeout or use a default
    const answer = await this.orchestrator.promptUser(question, options);
    
    this.status = 'running';
    return answer;
  }

  /**
   * Report progress to orchestrator
   */
  reportProgress(percent, message) {
    this.orchestrator.reportProgress(this.name, percent, message);
  }

  /**
   * Get agent state
   */
  getState() {
    return {
      name: this.name,
      status: this.status,
      messageCount: this.messages.length,
      lastActivity: this.messages[this.messages.length - 1]?.timestamp || null
    };
  }
}

export default Agent;