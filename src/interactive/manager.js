/**
 * Interactive Mode Manager
 * Handles two-way conversation between agent and user
 */

import readline from 'readline';

export class InteractiveModeManager {
  constructor(orchestrator) {
    this.orchestrator = orchestrator;
    this.conversationHistory = [];
    this.isInteractive = orchestrator.options.interactive || false;
    this.rl = null;
  }

  /**
   * Initialize readline interface
   */
  init() {
    if (!this.isInteractive) return;
    
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
  }

  /**
   * Close readline interface
   */
  close() {
    if (this.rl) {
      this.rl.close();
      this.rl = null;
    }
  }

  /**
   * Check if the LLM response contains questions that need user input
   */
  detectQuestions(response) {
    if (!this.isInteractive) return null;

    const questionPatterns = [
      /\?\s*$/m,  // Ends with question mark
      /(?:could you|can you|would you|please|need to|should i).*(?:clarify|specify|confirm|provide|tell me)/i,
      /(?:what|which|how|when|where|why|who).*(?:do you|would you|should|could)/i,
      /(?:i need|please provide|could you clarify|to proceed.*need)/i
    ];

    const lines = response.split('\n');
    const questions = [];
    
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      
      for (const pattern of questionPatterns) {
        if (pattern.test(trimmed) && trimmed.length > 10) {
          questions.push(trimmed);
          break;
        }
      }
    }

    return questions.length > 0 ? questions : null;
  }

  /**
   * Ask user a question and get response
   */
  async askUser(question, options = null) {
    if (!this.isInteractive || !this.rl) {
      return null;
    }

    return new Promise((resolve) => {
      let promptText = '\n' + '─'.repeat(70) + '\n';
      promptText += '🤖 Agent Question:\n';
      promptText += '─'.repeat(70) + '\n';
      promptText += `${question}\n`;
      
      if (options && Array.isArray(options)) {
        promptText += '\nOptions:\n';
        options.forEach((opt, idx) => {
          promptText += `  ${idx + 1}. ${opt}\n`;
        });
        promptText += '\nSelect option (number) or type your answer: ';
      } else {
        promptText += '\nYour answer: ';
      }

      this.rl.question(promptText, (answer) => {
        // Handle numeric selection
        if (options && /^\d+$/.test(answer.trim())) {
          const idx = parseInt(answer.trim()) - 1;
          if (idx >= 0 && idx < options.length) {
            answer = options[idx];
          }
        }

        // Log to conversation history
        this.conversationHistory.push({
          type: 'agent',
          content: question,
          timestamp: new Date().toISOString()
        });
        this.conversationHistory.push({
          type: 'user',
          content: answer.trim(),
          timestamp: new Date().toISOString()
        });

        resolve(answer.trim());
      });
    });
  }

  /**
   * Process LLM response and handle any detected questions
   * Returns the response with user answers integrated, or original if no questions
   */
  async processResponse(response) {
    if (!this.isInteractive) return response;

    const questions = this.detectQuestions(response);
    if (!questions || questions.length === 0) {
      return response;
    }

    console.log('\n📋 The agent has some questions before proceeding...\n');

    let modifiedResponse = response;
    const userAnswers = [];

    for (const question of questions) {
      const answer = await this.askUser(question);
      if (answer) {
        userAnswers.push({
          question: question,
          answer: answer
        });
        
        // Append to response for context
        modifiedResponse += `\n\n[USER CLARIFICATION]\nQ: ${question}\nA: ${answer}`;
      }
    }

    console.log('\n' + '─'.repeat(70) + '\n');

    return {
      content: modifiedResponse,
      userAnswers: userAnswers,
      hasQuestions: true
    };
  }

  /**
   * Check if clarification is needed based on task ambiguity
   */
  async checkClarificationNeeded(taskDescription) {
    if (!this.isInteractive) return null;

    const ambiguousPatterns = [
      /(?:unclear|ambiguous|vague|not sure|could mean|multiple interpretations)/i,
      /(?:need more context|please specify|could you clarify|what exactly)/i
    ];

    // Simple heuristic - ask for tech stack if not specified
    const techStackMissing = !/(?:react|vue|angular|svelte|vanilla|plain js|typescript|python|node|ruby|go)/i.test(taskDescription);
    
    if (techStackMissing) {
      const techAnswer = await this.askUser(
        'What technology stack would you like to use? (e.g., React, Vue, Vanilla JS, TypeScript)',
        ['React', 'Vue', 'Vanilla JavaScript', 'TypeScript', 'Python', 'Other']
      );
      
      if (techAnswer) {
        return {
          type: 'tech_stack',
          answer: techAnswer,
          context: `User wants to use: ${techAnswer}`
        };
      }
    }

    return null;
  }

  /**
   * Get conversation history
   */
  getConversationHistory() {
    return this.conversationHistory;
  }

  /**
   * Format conversation for inclusion in progress file
   */
  formatConversationForProgress() {
    if (this.conversationHistory.length === 0) return '';

    let formatted = '\n## Clarification Questions\n\n';
    
    for (let i = 0; i < this.conversationHistory.length; i += 2) {
      const agentMsg = this.conversationHistory[i];
      const userMsg = this.conversationHistory[i + 1];
      
      if (agentMsg && userMsg) {
        formatted += `**Q:** ${agentMsg.content}\n\n`;
        formatted += `**A:** ${userMsg.content}\n\n`;
      }
    }

    return formatted;
  }
}

export default InteractiveModeManager;
