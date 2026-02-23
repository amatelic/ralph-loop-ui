/**
 * Task Management
 */

import { TaskStatus, initialTasks } from './harness/config.js';

export class TaskManager {
  constructor(tasks = initialTasks) {
    this.tasks = JSON.parse(JSON.stringify(tasks));
    this.listeners = [];
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  notify() {
    this.listeners.forEach(listener => listener(this.tasks));
  }

  getAllTasks() {
    return this.tasks;
  }

  getTaskById(id) {
    return this.tasks.find(t => t.id === id);
  }

  getPendingTasks() {
    return this.tasks.filter(t => t.status === TaskStatus.PENDING);
  }

  getCompletedTasks() {
    return this.tasks.filter(t => t.status === TaskStatus.COMPLETED);
  }

  getFailedTasks() {
    return this.tasks.filter(t => t.status === TaskStatus.FAILED);
  }

  getCurrentTask() {
    return this.tasks.find(t => t.status === TaskStatus.IN_PROGRESS) || 
           this.tasks.find(t => t.status === TaskStatus.PENDING);
  }

  updateTask(taskId, updates) {
    const task = this.getTaskById(taskId);
    if (task) {
      Object.assign(task, updates);
      this.notify();
      return task;
    }
    return null;
  }

  startTask(taskId) {
    return this.updateTask(taskId, {
      status: TaskStatus.IN_PROGRESS,
      startedAt: new Date().toISOString(),
      attempts: (this.getTaskById(taskId)?.attempts || 0) + 1
    });
  }

  completeTask(taskId, verification = null) {
    return this.updateTask(taskId, {
      status: TaskStatus.COMPLETED,
      completedAt: new Date().toISOString(),
      verification
    });
  }

  failTask(taskId, error = null) {
    return this.updateTask(taskId, {
      status: TaskStatus.FAILED,
      failedAt: new Date().toISOString(),
      error
    });
  }

  resetTask(taskId) {
    return this.updateTask(taskId, {
      status: TaskStatus.PENDING,
      startedAt: null,
      completedAt: null,
      failedAt: null,
      error: null
    });
  }

  getProgress() {
    const total = this.tasks.length;
    const completed = this.getCompletedTasks().length;
    const failed = this.getFailedTasks().length;
    const inProgress = this.tasks.filter(t => t.status === TaskStatus.IN_PROGRESS).length;
    const pending = this.getPendingTasks().length;
    
    return {
      total,
      completed,
      failed,
      inProgress,
      pending,
      percentage: Math.round((completed / total) * 100)
    };
  }

  getPhaseDistribution() {
    const distribution = {};
    this.tasks.forEach(task => {
      distribution[task.phase] = distribution[task.phase] || { total: 0, completed: 0 };
      distribution[task.phase].total++;
      if (task.status === TaskStatus.COMPLETED) {
        distribution[task.phase].completed++;
      }
    });
    return distribution;
  }
}

export default TaskManager;
