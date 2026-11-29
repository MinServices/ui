# `@min98/ui`

React UI component library built on **Radix UI** primitives, **shadcn/ui**, and **Tailwind CSS v4** CSS-first tokens — featuring **90 components**, **15 semantic color variants**, **12 dialog/sheet sizes**, **React Hook Form + Zod** form controls, **TanStack DataTable**, **DateTime/RangeTime pickers**, **CodeBlock**, **Trace**, **MessageScroller**, and **Questionnaire**.

## Documentation & AI Agent Endpoints

All interactive documentation, live component playgrounds, Props API tables, and AI agent integrations are hosted at **[https://ui.min-services.com](https://ui.min-services.com)**:

- **Interactive Documentation Home**: [https://ui.min-services.com](https://ui.min-services.com)
- **90 Component Pages**: [https://ui.min-services.com/docs](https://ui.min-services.com/docs)
- **Foundational Guides (Tailwind CSS v4, Colors/Sizes, Forms, DataTable)**: [https://ui.min-services.com/guides](https://ui.min-services.com/guides)
- **Component Search**: [https://ui.min-services.com/search](https://ui.min-services.com/search)
- **MCP Server Setup & Playground (`/api/mcp`)**: [https://ui.min-services.com/mcp](https://ui.min-services.com/mcp)
- **Agent Skill (`SKILL.md` & Catalog Reference)**: [https://ui.min-services.com/skills](https://ui.min-services.com/skills)
- **LLM Context Indexes**:
  - Concise Index: [https://ui.min-services.com/llms.txt](https://ui.min-services.com/llms.txt)
  - Complete API Reference: [https://ui.min-services.com/llms-full.txt](https://ui.min-services.com/llms-full.txt)

## Installation

```bash
npm install @min98/ui @iconify/react
# or
pnpm add @min98/ui @iconify/react
```

## Tailwind CSS v4 Setup

Import the compiled Tailwind CSS v4 preset directly in your main stylesheet (e.g. `src/app/globals.css`) — includes `@source`, `@custom-variant dark`, `tw-animate-css`, `@theme inline`, and Light/Dark CSS variables (`:where(:root)`):

```css
@import "tailwindcss";
@import "@min98/ui/styles.css";
```

If your project defines its own custom `@theme` rules and only needs the default Light/Dark CSS variables:

```css
@import "tailwindcss";
@import "@min98/ui/tokens.css";
```
