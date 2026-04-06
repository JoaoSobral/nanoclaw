/**
 * Utility to run browser automation scripts and parse results
 */

import { spawn } from 'child_process';
import path from 'path';

export interface ScriptResult {
  success: boolean;
  message: string;
  data?: unknown;
}

/**
 * Run an X browser automation script
 * Scripts are located in .claude/skills/x-integration/scripts/
 */
export async function runBrowserScript(
  scriptName: string,
  args: Record<string, unknown>
): Promise<ScriptResult> {
  // Path to the browser scripts - uses relative path to existing X integration
  const scriptPath = path.resolve(__dirname, '../../../../.claude/skills/x-integration/scripts', `${scriptName}.ts`);

  return new Promise((resolve) => {
    const proc = spawn('npx', ['tsx', scriptPath], {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, NANOCLAW_ROOT: process.cwd() }
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    proc.stdin.write(JSON.stringify(args));
    proc.stdin.end();

    const timer = setTimeout(() => {
      proc.kill('SIGTERM');
      resolve({
        success: false,
        message: 'Browser script timed out (120s)'
      });
    }, 120000);

    proc.on('close', (code) => {
      clearTimeout(timer);

      if (code !== 0) {
        resolve({
          success: false,
          message: `Browser script failed with exit code ${code}`
        });
        return;
      }

      if (stderr) {
        console.error(`[mcp-twitter] script=${scriptName} stderr:`, stderr);
      }

      try {
        const lines = stdout.trim().split('\n');
        const lastLine = lines[lines.length - 1];
        resolve(JSON.parse(lastLine) as ScriptResult);
      } catch {
        resolve({
          success: false,
          message: `Failed to parse script output: ${stdout.slice(0, 200)}`
        });
      }
    });

    proc.on('error', (error) => {
      clearTimeout(timer);
      resolve({
        success: false,
        message: `Failed to spawn script: ${error.message}`
      });
    });
  });
}
