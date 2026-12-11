import { createMcpHandler } from '@modelcontextprotocol/server';
import guide from './guide.md?raw';
import { createServer, type McpContext } from './server.js';

function section(name: string): string {
	const match = guide.match(new RegExp(`^## ${name}\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm'));
	return match ? `## ${name}\n${match[1]}`.trim() : '';
}

export const instructions = `${section('Start here')}\n\n${section('Rules')}\n\nThe full guide is the motomate://guide resource and /llms-full.txt.`;

type ToolInfo = {
	name: string;
	title?: string;
	description?: string;
	inputSchema: unknown;
	annotations?: Record<string, boolean>;
};

export async function listTools(
	scope: McpContext['scope'],
	allowDelete: boolean
): Promise<ToolInfo[]> {
	const ctx: McpContext = {
		fetch: () => Promise.reject(new Error('unused')),
		userId: '',
		keyId: '',
		scope,
		allowDelete,
		currency: 'EUR',
		locale: 'en',
		timezone: 'UTC'
	};
	const res = await createMcpHandler(() => createServer(ctx)).fetch(
		new Request('http://localhost/api/mcp', {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				accept: 'application/json, text/event-stream'
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
		})
	);
	const body = await res.text();
	const data = body.startsWith('{')
		? body
		: body
				.split('\n')
				.find((l) => l.startsWith('data: '))
				?.slice(6);
	const tools = data ? JSON.parse(data).result?.tools : undefined;
	if (!Array.isArray(tools))
		throw new Error(`tools/list failed: ${res.status} ${body.slice(0, 200)}`);
	return tools;
}

function access(name: string, read: Set<string>, write: Set<string>): string {
	if (read.has(name)) return 'Any API key.';
	if (write.has(name)) return 'API key with read and write access.';
	return 'API key with read and write access, and "Allow deletes" on in Settings > Developer.';
}

function renderTool(tool: ToolInfo, read: Set<string>, write: Set<string>): string {
	const hints = Object.entries(tool.annotations ?? {})
		.map(([k, v]) => `${k}: ${v}`)
		.join(', ');
	return [
		`### ${tool.name}`,
		'',
		`${tool.title ? `${tool.title}. ` : ''}${tool.description ?? ''}`,
		'',
		`- Access: ${access(tool.name, read, write)}`,
		`- Annotations: ${hints}`,
		'',
		'```json',
		JSON.stringify(tool.inputSchema, null, 2),
		'```'
	].join('\n');
}

let toolsSection: Promise<string> | undefined;

async function renderTools(): Promise<string> {
	const [read, write, all] = await Promise.all([
		listTools('read', false),
		listTools('read_write', false),
		listTools('read_write', true)
	]);
	const readNames = new Set(read.map((t) => t.name));
	const writeNames = new Set(write.map((t) => t.name));
	return all.map((t) => renderTool(t, readNames, writeNames)).join('\n\n');
}

export function buildLlmsTxt(origin: string): string {
	return `# MotoMate

> Self-hosted maintenance log for motorcycles and scooters. The MCP server at ${origin}/api/mcp reads and logs vehicle data with an API key.

Call motomate_list_vehicles first. The result contains vehicle IDs, odometer units, the currency and today's date for the user.

## Docs

- [MCP guide](${origin}/llms-full.txt): workflows, rules, error codes and every tool with its input schema.

## Optional

- [OpenAPI spec](${origin}/api/spec): REST API v1 with the same operations as the MCP tools.
- [API docs](${origin}/api/docs): REST API v1 reference.
`;
}

export async function buildLlmsFullTxt(origin: string): Promise<string> {
	toolsSection ??= renderTools().catch((e) => {
		toolsSection = undefined;
		throw e;
	});
	return `${guide.replace('at /api/mcp', `at ${origin}/api/mcp`).trim()}

## Connect

Send every request to \`${origin}/api/mcp\` with the header \`Authorization: Bearer <API key>\`. Create the key in Settings > Developer. When single sign-on for MCP is on, OAuth clients send an access token from the identity provider in the same header.

## Tools

${await toolsSection}
`;
}
