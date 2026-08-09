"use strict";

/**
 * NOTE:
 * CLI version is injected at build time via esbuild:
 * define: { __LOGSHIELD_VERSION__: JSON.stringify(pkg.version) }
 */
declare const __LOGSHIELD_VERSION__: string;

const { readInput } = require("./readInput");
const { writeOutput } = require("./writeOutput");
const { printSummary } = require("./summary");
const { sanitizeLog } = require("../engine/sanitizeLog");

/**
 * Normalize args:
 * - treat `-h` as `--help`
 */
const rawArgs = process.argv
  .slice(2)
  .map((arg) => (arg === "-h" ? "--help" : arg));

const ALLOWED_FLAGS = new Set([
  "--strict",
  "--dry-run",
  "--stdin",
  "--fail-on-detect",
  "--json",
  "--summary",
  "--stats",
  "--quiet",
  "--version",
  "--help",
]);

function getVersion(): string {
  return typeof __LOGSHIELD_VERSION__ === "string"
    ? __LOGSHIELD_VERSION__
    : "unknown";
}

function printHelp() {
  process.stdout.write(`Usage: logshield scan [file]

Behavior:
  - If a file is provided, LogShield reads from that file
  - If input is piped, LogShield reads from STDIN automatically
  - --stdin is optional and only needed for explicitness

Options:
  --strict            Aggressive redaction
  --dry-run           Report detected redactions only
  --stdin             Force read from STDIN
  --fail-on-detect    Exit with code 1 if any redaction occurs
  --json              JSON output
  --summary           Print summary
  --stats             Include processing stats with --summary
  --quiet             Suppress human reports and summaries
  --version           Print version
  --help              Show help
`);
}

function writeErr(message: string) {
  process.stderr.write(message);
}

function parseArgs(args: string[]) {
  const flags = new Set<string>();
  const positionals: string[] = [];
  const unknownFlags: string[] = [];

  for (const arg of args) {
    if (arg.startsWith("-")) {
      if (arg.startsWith("--")) {
        if (!ALLOWED_FLAGS.has(arg)) {
          unknownFlags.push(arg);
        } else {
          flags.add(arg);
        }
      } else {
        unknownFlags.push(arg);
      }
    } else {
      positionals.push(arg);
    }
  }

  return { flags, positionals, unknownFlags };
}

function isStdinPiped(): boolean {
  return !process.stdin.isTTY;
}

function renderDryRunReport(matches: { rule: string }[]) {
  if (matches.length === 0) {
    process.stdout.write("logshield (dry-run)\n");
    process.stdout.write("Detected 0 redactions.\n");
    process.stdout.write("No output was modified.\n");
    return;
  }

  const counter: Record<string, number> = {};

  for (const m of matches) {
    counter[m.rule] = (counter[m.rule] || 0) + 1;
  }

  const entries = Object.entries(counter)
    .map(([rule, count]) => ({ rule, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.rule.localeCompare(b.rule);
    });

  const maxLen = Math.max(...entries.map((e) => e.rule.length));
  const total = matches.length;
  const label = total === 1 ? "redaction" : "redactions";

  process.stdout.write("logshield (dry-run)\n");
  process.stdout.write(`Detected ${total} ${label}:\n`);

  for (const { rule, count } of entries) {
    process.stdout.write(`  ${rule.padEnd(maxLen)}  x${count}\n`);
  }

  process.stdout.write("\n");
  process.stdout.write("No output was modified.\n");
  process.stdout.write("Use without --dry-run to apply.\n");
}

function countLines(input: string): number {
  if (!input) {
    return 0;
  }

  const lines = input.split(/\r?\n/);
  return lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
}

function exitUsageError(message: string) {
  writeErr(message.endsWith("\n") ? message : message + "\n");
  process.exit(2);
}

async function main() {
  if (rawArgs.length === 0) {
    printHelp();
    process.exit(0);
  }

  const { flags, positionals, unknownFlags } = parseArgs(rawArgs);

  if (unknownFlags.length > 0) {
    // Do not echo supplied arguments: a malformed flag can contain a secret.
    exitUsageError("Unknown flag");
  }

  if (flags.has("--help")) {
    printHelp();
    process.exit(0);
  }

  if (flags.has("--version")) {
    process.stdout.write(`logshield v${getVersion()}\n`);
    process.exit(0);
  }

  const command = positionals[0];
  if (command !== "scan") {
    exitUsageError("Unknown command");
  }

  if (positionals.length > 2) {
    exitUsageError("Too many arguments");
  }

  const file = positionals[1];
  const strict = flags.has("--strict");
  const json = flags.has("--json");
  const summary = flags.has("--summary");
  const stats = flags.has("--stats");
  const quiet = flags.has("--quiet");
  const stdinFlag = flags.has("--stdin");
  const failOnDetect = flags.has("--fail-on-detect");
  const dryRun = flags.has("--dry-run");

  const stdinAuto = isStdinPiped();
  const useStdin = stdinFlag || (!file && stdinAuto);

  // Usage/flag errors => exit code 2 (input/usage error)
  if (stdinFlag && file) {
    exitUsageError("Cannot read from both STDIN and file");
  }

  if (json && summary) {
    exitUsageError("--summary cannot be used with --json");
  }

  if (stats && !summary) {
    exitUsageError("--stats requires --summary");
  }

  if (stats && dryRun) {
    exitUsageError("--stats cannot be used with --dry-run");
  }

  try {
    const input = await readInput(useStdin ? undefined : file, {
      forceStdin: stdinFlag,
    });

    // Forward dryRun into the engine so detection and behavior stay consistent.
    const startedAt = Date.now();
    const result = sanitizeLog(input, { strict, dryRun });
    const processingMs = Math.max(0, Date.now() - startedAt);

    if (dryRun) {
      if (json) {
        // Machine-readable detection result. Output is intentionally empty
        // in dry-run mode to avoid leaking raw log content.
        writeOutput(result, { json: true });

        if (failOnDetect && result.matches.length > 0) {
          process.exit(1);
        }

        process.exit(0);
      }

      if (!quiet) {
        renderDryRunReport(result.matches);
      }

      if (failOnDetect && result.matches.length > 0) {
        process.exit(1);
      }

      process.exit(0);
    }

    // Default behavior: sanitized output to stdout (or JSON), summary to stderr.
    writeOutput(result, { json });

    if (summary && !quiet) {
      printSummary(
        result.matches,
        stats
          ? {
              stats: {
                linesProcessed: countLines(input),
                processingMs,
              },
            }
          : undefined
      );
    }

    if (failOnDetect && result.matches.length > 0) {
      process.exit(1);
    }

    process.exit(0);
  } catch (err: any) {
    writeErr((err?.message || "Unexpected error") + "\n");
    process.exit(2);
  }
}

main();
