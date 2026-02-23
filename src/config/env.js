/**
 * Environment Configuration Loader
 * Loads environment variables from .env file
 */

import dotenv from 'dotenv';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load .env file if it exists
const envPath = join(process.cwd(), '.env');
if (existsSync(envPath)) {
  dotenv.config({ path: envPath });
  console.log('✓ Loaded environment from .env file');
} else {
  console.log('ℹ No .env file found, using environment variables');
}

// Export configuration
export const env = {
  // API Configuration
  GLM5_API_KEY: process.env.GLM5_API_KEY,
  GLM5_BASE_URL: process.env.GLM5_BASE_URL || 'https://api.z.ai/api/coding/paas/v4',
  GLM5_MODEL: process.env.GLM5_MODEL || 'glm-4.7',
  GLM5_TIMEOUT: parseInt(process.env.GLM5_TIMEOUT) || 60000,
  GLM5_MAX_TOKENS: parseInt(process.env.GLM5_MAX_TOKENS) || 8000,
  
  // Harness Configuration
  HARNESS_LOOP_DETECTION: process.env.HARNESS_LOOP_DETECTION !== 'false',
  HARNESS_TIME_BUDGET: process.env.HARNESS_TIME_BUDGET !== 'false',
  HARNESS_PRE_COMPLETION: process.env.HARNESS_PRE_COMPLETION !== 'false',
  
  // Logging
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  
  // Helper methods
  hasApiKey() {
    return !!this.GLM5_API_KEY;
  },
  
  isDebug() {
    return this.LOG_LEVEL === 'debug';
  }
};

export default env;
