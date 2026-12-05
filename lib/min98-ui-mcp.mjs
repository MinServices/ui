#!/usr/bin/env node
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = path.join(__dirname, "min98-ui-catalog.json");
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id",
};
const MAX_HTTP_BODY_BYTES = 1024 * 1024;

function loadCatalog() {
  if (!fs.existsSync(CATALOG_PATH)) {
    return {
      serverInfo: { name: "min98-ui-docs-mcp", version: "1.3.62" },
      tools: [],
      resources: [],
      components: [],
      llmsTxt: "# @min98/ui\nCatalog file min98-ui-catalog.json not found.",
      llmsFullTxt: "# @min98/ui\nCatalog file min98-ui-catalog.json not found.",
      skillMd: "# min98-ui\nCatalog file min98-ui-catalog.json not found.",
      guides: {},
    };
  }
  return JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
}

export const catalog = loadCatalog();

export function formatComponentMarkdown(item) {
  const lines = [
    `# ${item.name} (\`/docs/${item.slug}\`)`,
    ``,
    `- **Category**: \`${item.category}\``,
    `- **Exports**: ${item.exports.map((e) => `\`${e}\``).join(", ")}`,
    item.variants.length > 0
      ? `- **Variants**: ${item.variants.map((v) => `\`${v}\``).join(", ")}`
      : `- **Variants**: none`,
    item.colors.length > 0
      ? `- **Colors**: ${item.colors.map((c) => `\`${c}\``).join(", ")}`
      : `- **Colors**: inherits theme tokens`,
    item.sizes.length > 0
      ? `- **Sizes**: ${item.sizes.map((s) => `\`${s}\``).join(", ")}`
      : `- **Sizes**: default`,
    ``,
    `## Summary`,
    item.summaryEn,
    ``,
    `## Import`,
    "```tsx",
    item.importCode,
    "```",
    ``,
    `## Example`,
    "```tsx",
    item.usageCode,
    "```",
  ];

  if (Array.isArray(item.props) && item.props.length > 0) {
    lines.push(
      ``,
      `## Props API`,
      `| Prop | Type | Default | Required | Description |`,
      `| --- | --- | --- | --- | --- |`,
      ...item.props.map(
        (p) =>
          `| \`${p.propName}\` | \`${String(p.type).replace(/\|/g, "\\|")}\` | \`${p.defaultValue}\` | ${p.required ? "Yes" : "No"} | ${p.descriptionEn} |`
      )
    );
  }
  return lines.join("\n");
}

export function callTool(name, args = {}) {
  const components = catalog.components || [];

  switch (name) {
    case "min98_ui_list_components": {
      const category = typeof args.category === "string" ? args.category : "all";
      const onlyWithColors = Boolean(args.onlyWithColors);
      const onlyWithVariants = Boolean(args.onlyWithVariants);

      const list = components
        .filter((item) => {
          if (category !== "all" && item.category !== category) return false;
          if (onlyWithColors && (!item.colors || item.colors.length === 0)) return false;
          if (onlyWithVariants && (!item.variants || item.variants.length <= 1)) return false;
          return true;
        })
        .map((item) => ({
          slug: item.slug,
          name: item.name,
          category: item.category,
          exports: item.exports,
          variants: item.variants,
          colors: item.colors,
          sizes: item.sizes,
        }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ count: list.length, components: list }, null, 2),
          },
        ],
      };
    }

    case "min98_ui_get_component": {
      const slug = typeof args.slug === "string" ? args.slug.trim() : "";
      if (!slug) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing required argument: slug" }],
        };
      }
      const lower = slug.toLowerCase();
      const found = components.find(
        (c) =>
          c.slug.toLowerCase() === lower ||
          c.name.toLowerCase() === lower ||
          c.exports.some((e) => e.toLowerCase() === lower)
      );
      if (!found) {
        return {
          isError: true,
          content: [{ type: "text", text: `Component "${slug}" not found.` }],
        };
      }
      return {
        content: [{ type: "text", text: formatComponentMarkdown(found) }],
      };
    }

    case "min98_ui_search_components": {
      const query = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
      const limit =
        typeof args.limit === "number" && args.limit > 0 ? Math.min(args.limit, 50) : 15;
      const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
      const scored = [];

      for (const item of components) {
        const haystack = [
          item.slug,
          item.name,
          item.category,
          item.summaryEn,
          item.summaryVi,
          ...item.exports,
          ...item.variants,
          ...item.colors,
          ...item.sizes,
          ...item.tags,
          ...(item.props || []).map((p) => `${p.propName} ${p.descriptionEn}`),
        ]
          .join(" ")
          .toLowerCase();

        if (!tokens.every((tok) => haystack.includes(tok))) continue;
        const exactBonus =
          item.slug.toLowerCase() === query || item.name.toLowerCase() === query ? 100 : 10;
        scored.push({ item, score: exactBonus });
      }

      scored.sort((a, b) => b.score - a.score);
      const results = scored.slice(0, limit).map((r) => ({
        slug: r.item.slug,
        name: r.item.name,
        category: r.item.category,
        exports: r.item.exports,
        summary: r.item.summaryEn,
      }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ query, count: results.length, results }, null, 2),
          },
        ],
      };
    }

    case "min98_ui_get_setup_guide": {
      const topic = typeof args.topic === "string" ? args.topic : "all";
      const text = (catalog.guides && catalog.guides[topic]) || catalog.guides?.all || "";
      return { content: [{ type: "text", text }] };
    }

    case "min98_ui_get_skill_markdown": {
      return { content: [{ type: "text", text: catalog.skillMd || "" }] };
    }

    default:
      return {
        isError: true,
        content: [{ type: "text", text: `Unknown tool: ${name}` }],
      };
  }
}

export function handleMessage(msg) {
  const id = msg.id !== undefined ? msg.id : null;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32600, message: "Invalid Request" },
    };
  }

  const params = msg.params && typeof msg.params === "object" ? msg.params : {};

  switch (msg.method) {
    case "initialize":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: catalog.serverInfo || {
            name: "min98-ui-docs-mcp",
            version: "1.3.62",
          },
        },
      };

    case "notifications/initialized":
    case "ping":
      return msg.id === undefined ? null : { jsonrpc: "2.0", id, result: {} };

    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: { tools: catalog.tools || [] },
      };

    case "tools/call": {
      const toolName = typeof params.name === "string" ? params.name : "";
      if (!toolName) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Missing tool name" },
        };
      }
      return {
        jsonrpc: "2.0",
        id,
        result: callTool(toolName, params.arguments || {}),
      };
    }

    case "resources/list":
      return {
        jsonrpc: "2.0",
        id,
        result: { resources: catalog.resources || [] },
      };

    case "resources/read": {
      const uri = typeof params.uri === "string" ? params.uri : "";
      if (uri === "ui://min98/llms.txt") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [{ uri, mimeType: "text/plain", text: catalog.llmsTxt }],
          },
        };
      }
      if (uri === "ui://min98/llms-full.txt") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [{ uri, mimeType: "text/plain", text: catalog.llmsFullTxt }],
          },
        };
      }
      if (uri === "ui://min98/skill.md") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [{ uri, mimeType: "text/markdown", text: catalog.skillMd }],
          },
        };
      }
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32602, message: `Resource not found: ${uri}` },
      };
    }

    default:
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${msg.method}` },
      };
  }
}

export function startStdioServer() {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed);
      const res = handleMessage(req);
      if (res !== null) {
        process.stdout.write(`${JSON.stringify(res)}\n`);
      }
    } catch {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        })}\n`
      );
    }
  });
  return rl;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    ...CORS_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(payload === null ? "" : JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_HTTP_BODY_BYTES) {
        reject(new Error("Request payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Parse error"));
      }
    });
    req.on("error", reject);
  });
}

function handleHttpRpcPayload(payload) {
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return { status: 400, body: { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } } };
    }
    const items = payload
      .map((item) =>
        item && typeof item === "object"
          ? handleMessage(item)
          : { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }
      )
      .filter((r) => r !== null);
    return items.length === 0 ? { status: 202, body: null } : { status: 200, body: items };
  }

  if (!payload || typeof payload !== "object") {
    return { status: 400, body: { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } } };
  }

  const response = handleMessage(payload);
  return response === null ? { status: 202, body: null } : { status: 200, body: response };
}

export function startHttpServer({ port = 3333, host = "127.0.0.1" } = {}) {
  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || "/", `http://${host}:${port}`);
    if (reqUrl.pathname !== "/api/mcp" && reqUrl.pathname !== "/") {
      sendJson(res, 404, { error: "Not found. Use POST /api/mcp" });
      return;
    }

    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    if (req.method === "GET") {
      sendJson(res, 200, {
        serverInfo: catalog.serverInfo || { name: "min98-ui-docs-mcp", version: "1.3.62" },
        protocolVersion: "2024-11-05",
        transport: "streamable-http",
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        tools: catalog.tools || [],
        resources: catalog.resources || [],
        endpoints: { mcp: "/api/mcp" },
      });
      return;
    }

    if (req.method !== "POST") {
      sendJson(res, 405, { error: "Method not allowed" });
      return;
    }

    let payload;
    try {
      payload = await readJsonBody(req);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Parse error";
      const code = message === "Request payload too large" ? -32600 : -32700;
      sendJson(res, 400, { jsonrpc: "2.0", id: null, error: { code, message } });
      return;
    }

    const out = handleHttpRpcPayload(payload);
    if (out.body === null) {
      res.writeHead(out.status, CORS_HEADERS);
      res.end();
      return;
    }
    sendJson(res, out.status, out.body);
  });

  server.listen(port, host, () => {
    process.stderr.write(`min98-ui MCP HTTP server listening on http://${host}:${port}/api/mcp\n`);
  });
  return server;
}

function isDirectEntry() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
  }
}

if (isDirectEntry()) {
  const argv = process.argv.slice(2);
  if (argv.includes("--http")) {
    const portIdx = argv.indexOf("--port");
    const hostIdx = argv.indexOf("--host");
    const port = portIdx !== -1 && argv[portIdx + 1] ? Number(argv[portIdx + 1]) || 3333 : 3333;
    const host = hostIdx !== -1 && argv[hostIdx + 1] ? argv[hostIdx + 1] : "127.0.0.1";
    startHttpServer({ port, host });
  } else {
    startStdioServer();
  }
}
