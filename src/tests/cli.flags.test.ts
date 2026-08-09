import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MAX_INPUT_SIZE, MAX_LINE_LENGTH } from "../engine/guard";

const CLI_PATH = path.resolve(__dirname, "../../dist/cli/index.cjs");

function runCli(args: string[], input?: string) {
  const result = spawnSync("node", [CLI_PATH, ...args], {
    input,
    encoding: "utf8",
  });

  return {
    stdout: (result.stdout ?? "").replace(/\r\n/g, "\n"),
    stderr: (result.stderr ?? "").replace(/\r\n/g, "\n"),
    status: result.status,
  };
}

describe("CLI flag validation", () => {
  it("rejects unknown flags with exit code 2", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--nope"],
      "password=secret123\n"
    );

    expect(status).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe("Unknown flag\n");
  });

  it("does not echo a secret-like unknown flag in diagnostics", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--token=LOGSHIELD_AUDIT_SENTINEL"],
      "password=secret123\n"
    );

    expect(status).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe("Unknown flag\n");
    expect(stderr).not.toContain("LOGSHIELD_AUDIT_SENTINEL");
  });

  it("rejects an overlong line with exit code 2 and a deterministic error", () => {
    const { stdout, stderr, status } = runCli(
      ["scan"],
      `${"A".repeat(MAX_LINE_LENGTH + 1)}\n`
    );

    expect(status).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe("Log line 1 exceeds 64KB limit\n");
  });

  it("reads a file argument when child stdin is non-TTY", () => {
    const file = path.join(os.tmpdir(), `logshield-file-${process.pid}.log`);
    fs.writeFileSync(file, "password=supersecret123\n", "utf8");

    try {
      const { stdout, stderr, status } = runCli(["scan", file]);

      expect(status).toBe(0);
      expect(stdout).toBe("password=<REDACTED_PASSWORD>\n");
      expect(stderr).toBe("");
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  it("rejects explicit --stdin plus file with exit code 2", () => {
    const file = path.join(os.tmpdir(), `logshield-stdin-file-${process.pid}.log`);
    fs.writeFileSync(file, "password=supersecret123\n", "utf8");

    try {
      const { stdout, stderr, status } = runCli(
        ["scan", "--stdin", file],
        "password=from-stdin\n"
      );

      expect(status).toBe(2);
      expect(stdout).toBe("");
      expect(stderr).toBe("Cannot read from both STDIN and file\n");
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  it("rejects multiple file arguments instead of ignoring later inputs", () => {
    const first = path.join(os.tmpdir(), `logshield-first-${process.pid}.log`);
    const second = path.join(os.tmpdir(), `logshield-second-${process.pid}.log`);
    fs.writeFileSync(first, "password=first-secret\n", "utf8");
    fs.writeFileSync(second, "password=second-secret\n", "utf8");

    try {
      const { stdout, stderr, status } = runCli(["scan", first, second]);

      expect(status).toBe(2);
      expect(stdout).toBe("");
      expect(stderr).toBe("Too many arguments\n");
    } finally {
      fs.rmSync(first, { force: true });
      fs.rmSync(second, { force: true });
    }
  });

  it("does not echo a secret-like missing file path in diagnostics", () => {
    const missingFile = path.join(
      os.tmpdir(),
      `LOGSHIELD_FILE_PATH_SENTINEL-${process.pid}.log`
    );
    const { stdout, stderr, status } = runCli(["scan", missingFile]);

    expect(status).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe("Input file not found\n");
    expect(stderr).not.toContain("LOGSHIELD_FILE_PATH_SENTINEL");
  });

  it("--quiet suppresses the dry-run human report", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--dry-run", "--quiet"],
      "password=secret123\n"
    );

    expect(status).toBe(0);
    expect(stdout).toBe("");
    expect(stderr).toBe("");
  });

  it("--quiet preserves --fail-on-detect exit behavior", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--dry-run", "--fail-on-detect", "--quiet"],
      "password=secret123\n"
    );

    expect(status).toBe(1);
    expect(stdout).toBe("");
    expect(stderr).toBe("");
  });

  it("--quiet suppresses --summary without suppressing sanitized output", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--summary", "--quiet"],
      "password=secret123"
    );

    expect(status).toBe(0);
    expect(stdout).toBe("password=<REDACTED_PASSWORD>");
    expect(stderr).toBe("");
  });

  it("--summary --stats includes line count and processing time", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--summary", "--stats"],
      "password=secret123\nnormal line\n"
    );

    expect(status).toBe(0);
    expect(stdout).toBe("password=<REDACTED_PASSWORD>\nnormal line\n");
    expect(stderr).toMatch(
      /^LogShield Summary\n  PASSWORD  x1\n\nStats\n  lines_processed  2\n  processing_ms    \d+\n$/
    );
  });

  it("--quiet suppresses stats because stats are part of the human summary", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--summary", "--stats", "--quiet"],
      "password=secret123\n"
    );

    expect(status).toBe(0);
    expect(stdout).toBe("password=<REDACTED_PASSWORD>\n");
    expect(stderr).toBe("");
  });

  it("rejects --stats without --summary", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--stats"],
      "password=secret123\n"
    );

    expect(status).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe("--stats requires --summary\n");
  });

  it("rejects --stats with --dry-run", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--dry-run", "--summary", "--stats"],
      "password=secret123\n"
    );

    expect(status).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe("--stats cannot be used with --dry-run\n");
  });

  it("rejects a UTF-8 line over 64KB by bytes", () => {
    const input = `${"€".repeat(21845)}AA`;
    const { stdout, stderr, status } = runCli(["scan"], input);

    expect(status).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe("Log line 1 exceeds 64KB limit\n");
  });

  it("rejects UTF-8 total input over 200KB by bytes", () => {
    const inputAtByteLimit = [
      ...Array.from({ length: 68 }, () => "€".repeat(1000)),
      "€".repeat(244),
    ].join("\n");
    const input = `${inputAtByteLimit}A`;

    expect(Buffer.byteLength(input, "utf8")).toBe(MAX_INPUT_SIZE + 1);

    const { stdout, stderr, status } = runCli(["scan"], input);

    expect(status).toBe(2);
    expect(stdout).toBe("");
    expect(stderr).toBe("Log size exceeds 200KB limit\n");
  });
});
