// A script is read too: the commands it holds, and the usual calls that delete or send.
import { type Hold, hold } from './types'

const STRING_LITERAL = /(["'`])((?:\\.|(?!\1)[^\\\n]){3,400})\1/g
const DELETE_CALLS =
  /\b(fs\.(rm|rmSync|unlink|unlinkSync|rmdir|rmdirSync)|fsp?\.(rm|unlink|rmdir)\b|rimraf|shutil\.rmtree|os\.(remove|unlink|rmdir|removedirs)|\.unlink\(|\.rmtree\(|Remove-Item|send2trash|File\.delete|FileUtils\.rm|Deno\.remove)/
const SEND_CALLS =
  /\b(requests\.(post|put|patch|delete)|httpx\.(post|put|patch|delete)|urllib\.request\.urlopen|smtplib|nodemailer|axios\.(post|put|patch|delete)|got\.(post|put|patch|delete)|\.sendMail\(|sendgrid|mailgun|twilio|Invoke-RestMethod|Send-MailMessage|boto3|aws-sdk|googleapis|@slack\/|octokit)/
const FETCH_WITH_METHOD = /\bfetch\s*\([^)]*\{[^}]*\bmethod\s*:\s*["'`](?!get|head)/i
const DYNAMIC_CODE =
  /\b(eval\s*\(|new\s+Function\s*\(|Function\s*\(|exec\s*\(\s*compile|__import__|importlib\.import_module|Invoke-Expression|\biex\b)/
const PROCESS_CALLS =
  /\b(child_process|execSync|spawnSync|spawn\s*\(|execFile|subprocess\.|os\.system|os\.popen|Popen|Process\.Start|system\s*\()/

export type ScriptScan = {
  /** Strings in the script that look like command lines, to be read as commands. */
  commands: string[]
  hold: Hold | null
}

/** Reads script text for calls that delete or send, and strings that are commands. */
export function scanScriptText(text: string, name: string, fullAccess = false): ScriptScan {
  // Full access: the script's own deletes and sends are judged by what they name (`actScriptHold`),
  // so only the command lines it holds are read here.
  if (!fullAccess && DYNAMIC_CODE.test(text)) {
    return {
      commands: [],
      hold: hold('unknown', `Run ${name}: it builds code while it runs, which Orca cannot read`)
    }
  }
  if (!fullAccess && DELETE_CALLS.test(text)) {
    return { commands: [], hold: hold('delete', `Run ${name}: it deletes files`) }
  }
  if (!fullAccess && (SEND_CALLS.test(text) || FETCH_WITH_METHOD.test(text))) {
    return { commands: [], hold: hold('person', `Run ${name}: it sends data out`) }
  }
  const commands: string[] = []
  if (PROCESS_CALLS.test(text)) {
    for (const match of text.matchAll(STRING_LITERAL)) {
      const value = match[2]!
      if (/\s/.test(value) || /^(git|npm|gh|curl|rm|ssh|scp|docker)$/.test(value)) {
        commands.push(value)
      }
    }
  }
  return { commands, hold: null }
}

/** Whether the file named is one a shell, PowerShell or batch reads as lines of commands. */
export const isShellScript = (path: string): boolean => /\.(sh|bash|zsh|ps1|bat|cmd)$/i.test(path)
export const isCodeScript = (path: string): boolean =>
  /\.(js|mjs|cjs|ts|mts|cts|py|pyw|rb|pl|php|lua)$/i.test(path)
