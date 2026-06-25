import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const pexec = promisify(execFile)

export interface RunResult { stdout: string; ok: boolean; error?: string }

export async function run(cmd: string, args: string[], cwd?: string): Promise<RunResult> {
  try {
    const { stdout } = await pexec(cmd, args, { cwd, maxBuffer: 16 * 1024 * 1024 })
    return { stdout, ok: true }
  } catch (e: any) {
    return { stdout: e?.stdout ?? '', ok: false, error: e?.message ?? String(e) }
  }
}
