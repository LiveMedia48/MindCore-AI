#!/usr/bin/env node

const command = process.argv[2] ?? "help";

if (command === "version" || command === "--version" || command === "-v") {
  process.stdout.write("MindCore AI 0.1.0\n");
} else {
  process.stdout.write([
    "MindCore AI",
    "",
    "Commands:",
    "  mindcore version   Show version",
    "  mindcore help      Show this help",
    "",
    "Agent runtime foundation is under active development."
  ].join("\n") + "\n");
}