import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { Client } from '../../src/client/index.js';
import { InMemoryTransport } from '../../src/inMemory.js';
import { McpServer } from '../../src/server/mcp.js';

describe('tool input validation budget', () => {
    it.each([10, 1000])('rejects oversized input before validating elements (limit %s)', async maxToolInputElements => {
        const server = new McpServer({ name: 'budget', version: '1' }, { maxToolInputElements });
        const validate = vi.fn((value: unknown) => value);
        const handler = vi.fn(() => ({ content: [] }));
        server.registerTool('test', { inputSchema: { items: z.array(z.preprocess(validate, z.string())) } }, handler);
        const client = new Client({ name: 'test', version: '1' });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await server.connect(serverTransport);
        await client.connect(clientTransport);
        try {
            const max = maxToolInputElements;
            for (const items of [Array(max).fill(0), Array(max), Array(max / 2).fill({ nested: 'value' })]) {
                const result = await client.callTool({ name: 'test', arguments: { items: items } });
                expect(result.isError).toBe(true);
                expect(JSON.stringify(result)).toContain('maximum');
                expect(JSON.stringify(result).length).toBeLessThan(500);
                expect(validate).not.toHaveBeenCalled();
                expect(handler).not.toHaveBeenCalled();
            }
        } finally {
            await client.close();
            await server.close();
        }
    });

    it('applies no limit when maxToolInputElements is unset', async () => {
        const server = new McpServer({ name: 'budget', version: '1' });
        const handler = vi.fn(() => ({ content: [] }));
        server.registerTool('test', { inputSchema: { items: z.array(z.string()) } }, handler);
        const client = new Client({ name: 'test', version: '1' });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await server.connect(serverTransport);
        await client.connect(clientTransport);
        try {
            const result = await client.callTool({ name: 'test', arguments: { items: Array(5000).fill('ok') } });
            expect(result.isError).not.toBe(true);
            expect(handler).toHaveBeenCalledOnce();
        } finally {
            await client.close();
            await server.close();
        }
    });

    it.each([10, Infinity])('accepts valid input within the configured limit %s', async maxToolInputElements => {
        const server = new McpServer({ name: 'budget', version: '1' }, { maxToolInputElements });
        const handler = vi.fn(() => ({ content: [] }));
        server.registerTool('test', { inputSchema: { items: z.array(z.string()) } }, handler);
        const client = new Client({ name: 'test', version: '1' });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await server.connect(serverTransport);
        await client.connect(clientTransport);
        try {
            const result = await client.callTool({
                name: 'test',
                arguments: { items: Array(maxToolInputElements === Infinity ? 1001 : 9).fill('ok') }
            });
            expect(result.isError).not.toBe(true);
            expect(handler).toHaveBeenCalledOnce();
        } finally {
            await client.close();
            await server.close();
        }
    });

    it.each([0, -1, NaN, -Infinity])('rejects invalid limit %s', maxToolInputElements => {
        expect(() => new McpServer({ name: 'budget', version: '1' }, { maxToolInputElements })).toThrow(RangeError);
    });

    it('accepts an unset limit', () => {
        expect(() => new McpServer({ name: 'budget', version: '1' })).not.toThrow();
        expect(() => new McpServer({ name: 'budget', version: '1' }, {})).not.toThrow();
    });
});
