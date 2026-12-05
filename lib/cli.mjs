#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  callTool,
  startHttpServer,
  startStdioServer,
} from "./min98-ui-mcp.mjs";

const DEFAULT_ORIGIN = "https://ui.min-services.com";
const SAFE_ORIGIN_RE = /^https?:\/\/[a-zA-Z0-9.-]+(:\d{1,5})?$/;
const CLI_DIR = path.dirname(fileURLToPath(import.meta.url));

const FALLBACK_SKILL_MD = `---
name: min98-ui
description: "Build React and Next.js interfaces using @min98/ui (90 components) with Tailwind CSS v4 CSS-first tokens, 15 semantic colors, 12 sizes, RHF+Zod form controls, TanStack DataTable, CodeBlock, Trace, MessageScroller, and Questionnaire. Use when building UI in a project using @min98/ui or @iconify/react."
origin: "@min98/ui"
---

# @min98/ui Frontend Development Skill

Use this skill whenever implementing, refactoring, or reviewing UI components in React / Next.js projects powered by \`@min98/ui\`.

## Core Rules

1. **Import Exclusively from \`@min98/ui\` & \`@iconify/react\`**:
   - Always import UI primitives from \`"@min98/ui"\` — NEVER scaffold duplicate \`src/components/ui/\` files.
   - Use \`<Icon icon="lucide:..." className="size-4" />\` from \`@iconify/react\` (or \`AppIcon\` from \`@min98/ui\`) for all icons.
2. **Tailwind CSS v4 Only (CSS-First Configuration)**:
   - Never create legacy Tailwind v3 \`tailwind.config.js\` / \`tailwind.config.ts\` files.
   - Import \`@import "@min98/ui/styles.css";\` after \`@import "tailwindcss";\` in \`src/app/globals.css\`.
3. **Tables & DataTable Patterns**:
   - \`Table\` & \`DataTable\` support 7 visual variants (\`default\`, \`bordered\`, \`striped\`, \`borderless\`, \`surface\`, \`separated\`, \`soft\`), 3 density sizes (\`sm\`, \`default\`, \`lg\`), \`striped\`, and \`hoverable\`.
   - Use \`actions\` on \`DataTable\` ONLY for destructive/confirmed operations (opens \`ConfirmModal variant="destructive"\`); use \`bulkActions={(selectedRows) => ...}\` for direct non-destructive triggers such as copy/export without modal confirmation.
`;

function printHelp() {
  console.log(`@min98/ui CLI — MCP Server + MCP CLI + Agent Setup

Usage:
  npx @min98/ui@latest <command> [options]

Setup & MCP Server Commands:
  setup [options]                Install Skill, ~/.min98-ui/mcp & auto-configure AI Agents
  mcp [--stdio | --http]         Run MCP Server (Stdio default, or Streamable HTTP --port 3333)

MCP CLI Commands (Direct Terminal Tool Access):
  list [category] [--colors] [--variants] [--json]
                                 Call min98_ui_list_components (all or filtered by category)
  get <slug> [--json]            Call min98_ui_get_component (Markdown API docs + JSX example)
  search <query> [--limit N] [--json]
                                 Call min98_ui_search_components
  guide [topic] [--json]         Call min98_ui_get_setup_guide (all|tailwind-v4|colors-sizes|forms|datatable)
  skill [--json]                 Call min98_ui_get_skill_markdown
  tool <name> [json_args] [--json]
                                 Invoke any MCP tool directly by exact name

Setup Options:
  --http                         Register Streamable HTTP MCP (/api/mcp) [default in setup]
  --stdio                        Register local offline Node.js stdio MCP (~/.min98-ui/mcp/min98-ui-mcp.mjs)
  --url <origin>                 Override docs server origin (default: ${DEFAULT_ORIGIN})
  --client <list>                Comma-separated: antigravity,claude,cursor,windsurf,agents,all
  --all                          Force install skills and MCP config for all supported clients
  --skill-only                   Only install SKILL.md and references/components-catalog.md
  --mcp-only                     Only install offline MCP runtime and register min98-ui-docs
  --dry-run                      Preview planned changes without writing files
  --uninstall                    Remove min98-ui skill folders, ~/.min98-ui/mcp & MCP entries
  -h, --help                     Show this help message
`);
}

function parseSetupArgs(argv) {
  const opts = {
    mode: "http",
    origin: DEFAULT_ORIGIN,
    clients: [],
    all: false,
    skillOnly: false,
    mcpOnly: false,
    dryRun: false,
    uninstall: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") { opts.help = true; continue; }
    if (arg === "--http") { opts.mode = "http"; continue; }
    if (arg === "--stdio") { opts.mode = "stdio"; continue; }
    if (arg === "--all") { opts.all = true; continue; }
    if (arg === "--skill-only") { opts.skillOnly = true; continue; }
    if (arg === "--mcp-only") { opts.mcpOnly = true; continue; }
    if (arg === "--dry-run") { opts.dryRun = true; continue; }
    if (arg === "--uninstall") { opts.uninstall = true; continue; }
    if (arg === "--url" && argv[i + 1]) {
      opts.origin = argv[++i].replace(/\/+$/, "");
      continue;
    }
    if (arg.startsWith("--url=")) {
      opts.origin = arg.slice(6).replace(/\/+$/, "");
      continue;
    }
    if ((arg === "--client" || arg === "--clients") && argv[i + 1]) {
      opts.clients.push(...argv[++i].split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
      continue;
    }
    if (arg.startsWith("--client=") || arg.startsWith("--clients=")) {
      const val = arg.slice(arg.indexOf("=") + 1);
      opts.clients.push(...val.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
      continue;
    }
  }

  if (opts.clients.includes("all")) {
    opts.all = true;
  }
  return opts;
}

function ensureDir(dirPath, dryRun) {
  if (dryRun || fs.existsSync(dirPath)) return;
  fs.mkdirSync(dirPath, { recursive: true });
}

function backupFile(filePath, rawBytes) {
  const primary = `${filePath}.min98-ui.backup`;
  if (!fs.existsSync(primary)) {
    fs.writeFileSync(primary, rawBytes, "utf8");
    return primary;
  }
  if (fs.readFileSync(primary, "utf8") === rawBytes) {
    return primary;
  }
  const hash = crypto.createHash("sha256").update(rawBytes).digest("hex").slice(0, 12);
  const recovery = `${filePath}.min98-ui.${hash}.recovery`;
  if (!fs.existsSync(recovery)) {
    fs.writeFileSync(recovery, rawBytes, "utf8");
  }
  return recovery;
}

function loadBundledCatalog() {
  const catalogFile = path.join(CLI_DIR, "min98-ui-catalog.json");
  if (!fs.existsSync(catalogFile)) return null;
  try {
    return JSON.parse(fs.readFileSync(catalogFile, "utf8"));
  } catch {
    return null;
  }
}

async function fetchMarkdownDoc(url, kind) {
  try {
    const res = await fetch(url, { headers: { Accept: "text/markdown, text/plain" } });
    if (!res.ok) return null;
    const text = await res.text();
    const trimmed = text.trimStart();
    if (trimmed.startsWith("<!") || trimmed.startsWith("<html")) return null;
    if (kind === "skill" && !trimmed.startsWith("---")) return null;
    if (kind === "catalog" && !trimmed.startsWith("#")) return null;
    return text;
  } catch {
    return null;
  }
}

async function resolveSkillDocs(origin, dryRun, uninstall) {
  const bundled = loadBundledCatalog();
  const bundledSkill = typeof bundled?.skillMd === "string" && bundled.skillMd.trimStart().startsWith("---")
    ? bundled.skillMd
    : FALLBACK_SKILL_MD;
  const bundledCatalog = typeof bundled?.llmsFullTxt === "string" && bundled.llmsFullTxt.trimStart().startsWith("#")
    ? bundled.llmsFullTxt
    : null;

  if (dryRun || uninstall) {
    return { skillMd: bundledSkill, catalogMd: bundledCatalog, source: "dry-run" };
  }

  const skillUrl = `${origin}/.well-known/skills/min98-ui/SKILL.md`;
  const catalogUrl = `${origin}/.well-known/skills/min98-ui/references/components-catalog.md`;
  const [remoteSkill, remoteCatalog] = await Promise.all([
    fetchMarkdownDoc(skillUrl, "skill"),
    fetchMarkdownDoc(catalogUrl, "catalog"),
  ]);

  return {
    skillMd: remoteSkill ?? bundledSkill,
    catalogMd: remoteCatalog ?? bundledCatalog,
    source: remoteSkill ? origin : bundled ? "bundled-catalog" : "built-in-fallback",
  };
}

function writeSkillTarget(targetDir, docs, dryRun, uninstall) {
  if (uninstall) {
    if (!fs.existsSync(targetDir)) return { status: "skipped", path: targetDir };
    if (!dryRun) fs.rmSync(targetDir, { recursive: true, force: true });
    return { status: dryRun ? "would-remove" : "removed", path: targetDir };
  }
  const refDir = path.join(targetDir, "references");
  ensureDir(refDir, dryRun);
  if (!dryRun) {
    fs.writeFileSync(path.join(targetDir, "SKILL.md"), docs.skillMd, "utf8");
    if (docs.catalogMd) {
      fs.writeFileSync(path.join(refDir, "components-catalog.md"), docs.catalogMd, "utf8");
    }
  }
  return { status: dryRun ? "would-install" : "installed", path: targetDir };
}

function installOfflineMcpRuntime(home, dryRun, uninstall) {
  const runtimeDir = path.join(home, ".min98-ui", "mcp");
  const scriptDest = path.join(runtimeDir, "min98-ui-mcp.mjs");
  const catalogDest = path.join(runtimeDir, "min98-ui-catalog.json");

  if (uninstall) {
    if (!fs.existsSync(runtimeDir)) return { scriptPath: scriptDest, status: "skipped" };
    if (!dryRun) fs.rmSync(runtimeDir, { recursive: true, force: true });
    return { scriptPath: scriptDest, status: dryRun ? "would-remove" : "removed" };
  }

  const scriptSrc = path.join(CLI_DIR, "min98-ui-mcp.mjs");
  const catalogSrc = path.join(CLI_DIR, "min98-ui-catalog.json");
  if (!fs.existsSync(scriptSrc) || !fs.existsSync(catalogSrc)) {
    return { scriptPath: scriptDest, status: "bundled-assets-missing" };
  }

  ensureDir(runtimeDir, dryRun);
  if (!dryRun) {
    fs.copyFileSync(scriptSrc, scriptDest);
    fs.copyFileSync(catalogSrc, catalogDest);
  }
  return { scriptPath: scriptDest, status: dryRun ? "would-install" : "installed" };
}

function buildServerEntry(clientId, mode, origin, offlineScriptPath) {
  if (mode === "stdio") {
    if (clientId === "claude") return { type: "stdio", command: process.execPath, args: [offlineScriptPath] };
    return { command: process.execPath, args: [offlineScriptPath] };
  }
  const httpUrl = `${origin}/api/mcp`;
  if (clientId === "claude") return { type: "http", url: httpUrl };
  if (clientId === "cursor") return { url: httpUrl };
  return { serverUrl: httpUrl };
}

function updateMcpConfig(target, mode, origin, offlineScriptPath, dryRun, uninstall) {
  const exists = fs.existsSync(target.configPath);
  let doc = {};
  let raw = "";

  if (exists) {
    raw = fs.readFileSync(target.configPath, "utf8");
    const trimmed = raw.trim();
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return { id: target.id, status: "blocked-non-object", path: target.configPath };
        }
        doc = parsed;
      } catch {
        return { id: target.id, status: "blocked-invalid-json", path: target.configPath };
      }
    }
  } else if (uninstall) {
    return { id: target.id, status: "skipped", path: target.configPath };
  }

  const servers =
    doc.mcpServers && typeof doc.mcpServers === "object" && !Array.isArray(doc.mcpServers)
      ? { ...doc.mcpServers }
      : {};

  if (uninstall) {
    if (!("min98-ui-docs" in servers)) return { id: target.id, status: "skipped", path: target.configPath };
    delete servers["min98-ui-docs"];
  } else {
    servers["min98-ui-docs"] = buildServerEntry(target.id, mode, origin, offlineScriptPath);
  }
  doc.mcpServers = servers;

  if (dryRun) {
    return { id: target.id, status: uninstall ? "would-remove" : "would-configure", path: target.configPath };
  }

  if (exists && raw.trim()) backupFile(target.configPath, raw);
  ensureDir(path.dirname(target.configPath), false);
  fs.writeFileSync(target.configPath, JSON.stringify(doc, null, 2) + "\n", "utf8");
  return { id: target.id, status: uninstall ? "removed" : "configured", path: target.configPath };
}

async function runSetup(argv) {
  const opts = parseSetupArgs(argv);
  if (opts.help) {
    printHelp();
    return;
  }

  if (!SAFE_ORIGIN_RE.test(opts.origin)) {
    console.error(`Invalid docs server URL: ${opts.origin}`);
    process.exitCode = 1;
    return;
  }

  const home = os.homedir();
  const explicitSet = new Set(opts.clients);
  const hasExplicit = explicitSet.size > 0;

  const skillTargets = [
    { id: "antigravity", dir: path.join(home, ".gemini", "config", "skills", "min98-ui"), detected: fs.existsSync(path.join(home, ".gemini")) },
    { id: "claude", dir: path.join(home, ".claude", "skills", "min98-ui"), detected: fs.existsSync(path.join(home, ".claude")) },
    { id: "agents", dir: path.join(home, ".agents", "skills", "min98-ui"), detected: true },
  ];

  const mcpTargets = [
    { id: "antigravity", configPath: path.join(home, ".gemini", "antigravity", "mcp_config.json"), detected: fs.existsSync(path.join(home, ".gemini")) },
    { id: "claude", configPath: path.join(home, ".claude.json"), detected: fs.existsSync(path.join(home, ".claude")) || fs.existsSync(path.join(home, ".claude.json")) },
    { id: "cursor", configPath: path.join(home, ".cursor", "mcp.json"), detected: fs.existsSync(path.join(home, ".cursor")) },
    { id: "windsurf", configPath: path.join(home, ".codeium", "windsurf", "mcp_config.json"), detected: fs.existsSync(path.join(home, ".codeium")) },
  ];

  console.log(`\n@min98/ui Setup (${opts.dryRun ? "dry-run" : opts.uninstall ? "uninstall" : opts.mode.toUpperCase()}): ${opts.origin}`);

  if (!opts.mcpOnly) {
    const docs = await resolveSkillDocs(opts.origin, opts.dryRun, opts.uninstall);
    console.log(`\n[1/2] Agent Skills (source: ${docs.source}):`);
    for (const target of skillTargets) {
      const selected = opts.all || (hasExplicit ? explicitSet.has(target.id) : target.detected);
      if (!selected && !opts.uninstall) continue;
      const res = writeSkillTarget(target.dir, docs, opts.dryRun, opts.uninstall);
      console.log(`  - ${target.id.padEnd(12)} [${res.status}] ${res.path}`);
    }
  }

  if (!opts.skillOnly) {
    console.log("\n[2/2] MCP Runtime & Agent Configuration (min98-ui-docs):");
    const runtimeRes = installOfflineMcpRuntime(home, opts.dryRun, opts.uninstall);
    if (runtimeRes.status !== "skipped") {
      console.log(`  - stdio-runtime [${runtimeRes.status}] ${runtimeRes.scriptPath}`);
    }

    let configuredCount = 0;
    for (const target of mcpTargets) {
      const selected = opts.all || (hasExplicit ? explicitSet.has(target.id) : target.detected);
      if (!selected && !(opts.uninstall && fs.existsSync(target.configPath))) continue;
      const res = updateMcpConfig(target, opts.mode, opts.origin, runtimeRes.scriptPath, opts.dryRun, opts.uninstall);
      if (res.status !== "skipped") configuredCount += 1;
      console.log(`  - ${target.id.padEnd(12)} [${res.status}] ${res.path}`);
    }
    if (configuredCount === 0 && !opts.uninstall) {
      console.log("  - No existing agent MCP directory detected. Re-run with --all or --client antigravity,claude,cursor,windsurf.");
    }
  }

  console.log("\nDone. Restart active AI IDE/CLI sessions to reload updated skills & MCP tools.\n");
}

function runMcpServer(argv) {
  if (argv.includes("--http")) {
    let port = 3333;
    let host = "127.0.0.1";
    for (let i = 0; i < argv.length; i += 1) {
      if (argv[i] === "--port" && argv[i + 1]) port = Number(argv[++i]) || 3333;
      else if (argv[i].startsWith("--port=")) port = Number(argv[i].slice(7)) || 3333;
      else if (argv[i] === "--host" && argv[i + 1]) host = argv[++i];
      else if (argv[i].startsWith("--host=")) host = argv[i].slice(7);
    }
    startHttpServer({ port, host });
    return;
  }
  startStdioServer();
}

function emitToolOutput(result, asJson) {
  const text = (result?.content || []).map((c) => c.text).join("\n");
  if (result?.isError) {
    console.error(asJson ? JSON.stringify(result, null, 2) : text);
    process.exitCode = 1;
    return;
  }
  if (!asJson) {
    console.log(text);
    return;
  }
  try {
    console.log(JSON.stringify(JSON.parse(text), null, 2));
  } catch {
    console.log(JSON.stringify({ text }, null, 2));
  }
}

function runMcpCliCommand(subcommand, argv) {
  const asJson = argv.includes("--json");
  const positional = [];
  let onlyColors = false;
  let onlyVariants = false;
  let limit = 15;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") continue;
    if (arg === "--colors") { onlyColors = true; continue; }
    if (arg === "--variants") { onlyVariants = true; continue; }
    if (arg === "--limit" && argv[i + 1]) { limit = Number(argv[++i]) || 15; continue; }
    if (arg.startsWith("--limit=")) { limit = Number(arg.slice(8)) || 15; continue; }
    positional.push(arg);
  }

  switch (subcommand) {
    case "list": {
      const res = callTool("min98_ui_list_components", {
        category: positional[0] || "all",
        onlyWithColors: onlyColors,
        onlyWithVariants: onlyVariants,
      });
      if (asJson || res.isError) {
        emitToolOutput(res, true);
        return;
      }
      const parsed = JSON.parse(res.content[0].text);
      console.log(`Found ${parsed.count} component(s):`);
      for (const item of parsed.components) {
        console.log(`  - ${item.slug.padEnd(22)} [${item.category}] ${item.name} (${item.exports.join(", ")})`);
      }
      return;
    }

    case "get": {
      emitToolOutput(callTool("min98_ui_get_component", { slug: positional[0] || "" }), asJson);
      return;
    }

    case "search": {
      const query = positional.join(" ");
      const res = callTool("min98_ui_search_components", { query, limit });
      if (asJson || res.isError) {
        emitToolOutput(res, true);
        return;
      }
      const parsed = JSON.parse(res.content[0].text);
      console.log(`Search "${parsed.query}" (${parsed.count} match(es)):`);
      for (const item of parsed.results) {
        console.log(`  - ${item.slug.padEnd(22)} [${item.category}] ${item.summary}`);
      }
      return;
    }

    case "guide": {
      emitToolOutput(callTool("min98_ui_get_setup_guide", { topic: positional[0] || "all" }), asJson);
      return;
    }

    case "skill": {
      emitToolOutput(callTool("min98_ui_get_skill_markdown", {}), asJson);
      return;
    }

    case "tool": {
      const toolName = positional[0] || "";
      let parsedArgs = {};
      if (positional[1]) {
        try {
          parsedArgs = JSON.parse(positional.slice(1).join(" "));
        } catch {
          console.error("Invalid JSON arguments for `tool` command.");
          process.exitCode = 1;
          return;
        }
      }
      emitToolOutput(callTool(toolName, parsedArgs), asJson);
      return;
    }
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const subcommand = argv[0];

  if (!subcommand || subcommand === "-h" || subcommand === "--help" || subcommand === "help") {
    printHelp();
    return;
  }
  if (subcommand === "setup") {
    await runSetup(argv.slice(1));
    return;
  }
  if (subcommand === "mcp") {
    runMcpServer(argv.slice(1));
    return;
  }
  if (["list", "get", "search", "guide", "skill", "tool"].includes(subcommand)) {
    runMcpCliCommand(subcommand, argv.slice(1));
    return;
  }

  console.error(`Unknown command: ${subcommand}\n`);
  printHelp();
  process.exitCode = 1;
}

await main();
