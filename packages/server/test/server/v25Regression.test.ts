import { Client } from '@modelcontextprotocol/client';
import type { JSONRPCMessage } from '@modelcontextprotocol/core-internal';
import { InMemoryTransport } from '@modelcontextprotocol/core-internal';
import type { ServerExtension } from '@modelcontextprotocol/server';
import { McpServer } from '@modelcontextprotocol/server';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/v4';

import { AjvJsonSchemaValidator } from '../../../core-internal/src/validators/ajvProvider';

async function connected(server: McpServer, client = new Client({ name: 'c', version: '1' })) {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const sent: JSONRPCMessage[] = [];
    const send = clientTransport.send.bind(clientTransport);
    clientTransport.send = (message, options) => {
        sent.push(message);
        return send(message, options);
    };
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    return { client, sent, close: async () => (await client.close(), await server.close()) };
}

describe('v2.5.0 retained behavior', () => {
    it('sends structuredContent as a JSON text block when a tool omits content', async () => {
        const server = new McpServer({ name: 's', version: '1' });
        server.registerTool('typed', { outputSchema: z.object({ data: z.string() }) }, () => ({ structuredContent: { data: 'x' } }));
        server.registerTool('explicit', { outputSchema: z.object({ data: z.string() }) }, () => ({
            content: [],
            structuredContent: { data: 'x' }
        }));
        const { client, close } = await connected(server);
        try {
            expect(await client.callTool({ name: 'typed' })).toEqual({
                content: [{ type: 'text', text: '{"data":"x"}' }],
                structuredContent: { data: 'x' }
            });
            expect((await client.callTool({ name: 'explicit' })).content).toEqual([]);
        } finally {
            await close();
        }
    });

    it('runs server extensions over a custom transport', async () => {
        const calls: string[] = [];
        const extension: ServerExtension = {
            id: 'io.contextvm/test',
            setup(ctx) {
                ctx.capability({ enabled: true });
                ctx.use('tools/call', async (request, requestCtx, next) => {
                    calls.push(String(request.params?.name));
                    return next(request, requestCtx);
                });
            }
        };
        const server = new McpServer({ name: 's', version: '1' }, { extensions: [extension] });
        server.registerTool('echo', { inputSchema: z.object({ text: z.string() }) }, ({ text }) => ({
            content: [{ type: 'text', text }]
        }));
        const { client, close } = await connected(server);
        try {
            expect(client.getServerCapabilities()?.extensions).toEqual({ 'io.contextvm/test': { enabled: true } });
            await client.callTool({ name: 'echo', arguments: { text: 'hi' } });
            expect(calls).toEqual(['echo']);
        } finally {
            await close();
        }
    });

    it.each([undefined, true])(
        'adds no trace context to outgoing messages without an OpenTelemetry SDK (openTelemetry: %s)',
        async openTelemetry => {
            const server = new McpServer({ name: 's', version: '1' }, { openTelemetry });
            server.registerTool('noop', {}, () => ({ content: [] }));
            const { client, sent, close } = await connected(server, new Client({ name: 'c', version: '1' }, { openTelemetry }));
            try {
                await client.callTool({ name: 'noop' });
                expect(JSON.stringify(sent)).not.toMatch(/traceparent|tracestate|baggage/);
                expect(Symbol.for('opentelemetry.js.api.1') in globalThis).toBe(false);
            } finally {
                await close();
            }
        }
    );

    it('compiles schemas with fast-uri 3.1.9 URI rules', () => {
        const validator = new AjvJsonSchemaValidator();
        expect(() => validator.getValidator({ $id: '%61:b', type: 'object' })).toThrow();
        expect(() => validator.getValidator({ $ref: '.' })).toThrow();
        expect(validator.getValidator({ $id: 'urn:my-tool:output', type: 'object' })({}).valid).toBe(true);
    });
});
