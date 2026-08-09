import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";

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

describe("CLI output contracts", () => {
  it("writes JSON output with a trailing newline", () => {
    const { stdout, stderr, status } = runCli(["scan", "--json"], "password=secret123\n");

    expect(status).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.endsWith("\n")).toBe(true);

    // Must still be valid JSON (newline trimmed).
    const parsed = JSON.parse(stdout.trim());
    expect(typeof parsed.output).toBe("string");
    expect(Array.isArray(parsed.matches)).toBe(true);
  });

  it("--dry-run + --json is supported and does not leak raw input", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--dry-run", "--json"],
      "password=SECRET\n"
    );

    expect(status).toBe(0);
    expect(stderr).toBe("");
    expect(stdout.endsWith("\n")).toBe(true);

    // Must still be valid JSON (newline trimmed).
    const parsed = JSON.parse(stdout.trim());
    expect(parsed.output).toBe("");
    expect(Array.isArray(parsed.matches)).toBe(true);
    expect(parsed.matches.length).toBeGreaterThan(0);

    // No raw secret leakage via JSON serialization.
    expect(stdout).not.toContain("SECRET");
  });

  it("does not leak password suffixes in normal JSON output", () => {
    const { stdout, stderr, status } = runCli(
      ["scan", "--json"],
      'password="first\\"second"\npassword=third,fourth]fifth\n'
    );

    expect(status).toBe(0);
    expect(stderr).toBe("");
    expect(stdout).not.toContain("first");
    expect(stdout).not.toContain("second");
    expect(stdout).not.toContain("third");
    expect(stdout).not.toContain("fourth");
    expect(stdout).not.toContain("fifth");
  });
});
