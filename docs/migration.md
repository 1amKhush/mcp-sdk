# Migrate from v1 to v2

The package name stays `@contextvm/mcp-sdk`. Supported subpaths, including `.js` aliases, remain. The APIs behind those paths follow upstream v2.5.0; this is a major upgrade, not a v1 compatibility shim.

| v1 usage                                                    | v2 change                                                                            |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Node 18+                                                    | Node 20+ for supported process runtimes                                              |
| Zod 3.25 or 4                                               | Standard Schema; use Zod >=4.2                                                       |
| `.tool()`, `.prompt()`, `.resource()`                       | `registerTool`, `registerPrompt`, `registerResource` with config objects             |
| raw field maps                                              | Prefer explicit `z.object(...)`                                                      |
| `setRequestHandler(RequestSchema, handler)`                 | `setRequestHandler('method/name', handler)`                                          |
| `extra.signal`, `extra.requestId`, `extra.sendNotification` | `ctx.mcpReq.signal`, `ctx.mcpReq.id`, `ctx.mcpReq.notify`                            |
| `callTool(params, schema, options)`                         | `callTool(params, options)` for spec methods                                         |
| `McpError`, `ErrorCode`                                     | `ProtocolError`, `ProtocolErrorCode`; local failures use `SdkError` / `SdkErrorCode` |
| experimental task execution                                 | Removed upstream; no runtime compatibility layer                                     |

Use `@contextvm/mcp-sdk/types.js` for schemas, types, constants, predicates, and error classes. Use `validation/ajv` or `validators/cf-worker` for explicit validators. Default validation uses Ajv on Node and the Workers-compatible validator in browser/workerd builds.

List methods aggregate pages unless given an explicit cursor. Missing advertised capabilities return empty lists unless strict capability enforcement is enabled. Invalid/unknown tool calls can reject with protocol errors; do not assume every tool failure is a successful result with `isError`.

`ResourceTemplate` on the server entry is the helper class; the wire type is named `ResourceTemplateType`. Legacy type aliases and changed method signatures are not recreated.

The [pinned upstream migration guide](https://github.com/modelcontextprotocol/typescript-sdk/blob/v2.5.0/docs/migration/upgrade-to-v2.md) explains all v2 behavior changes. Its HTTP/OAuth sections describe surfaces excluded from this fork; its codemod is written for upstream package names.

No CVM SDK dependency is changed by this repository. A later CVM migration must update source call sites as well as its manifest.

## Changes since the v2.4.0 candidate

- A tool result with `structuredContent` and no `content` now carries a text block with the serialized JSON instead of `content: []`. Results that set `content`, even an empty array, are unchanged. Tools with a typed `outputSchema` may omit `content`.
- The bundled Ajv now uses fast-uri 3.1.9. A `$id` or `$ref` with a percent-encoded character before its first colon (`%61:b`) no longer compiles, and a `$ref` of only dot segments (`.`, `../`) no longer resolves to the root schema.
- New options: `extensions` and `Protocol.use` middleware (experimental), `logger` for SDK diagnostics, and `openTelemetry` (off by default). With `openTelemetry: true` and a registered OpenTelemetry SDK, outgoing `params._meta` carries trace context; strict custom-method params schemas then need an optional `_meta`.
- `Mcp-Param-*` header checks are stricter, but only HTTP entries use them; this package has none.

## Changes since the earlier v2.3.1 candidate

- Object output schemas whose root references a local object definition now stay unwrapped on legacy connections. Read the object directly from `structuredContent`; a `structuredContent.result` wrapper is still used for non-object outputs.
- The bundled Ajv now uses fast-uri 3.1.8. Schema `$id`/`$ref` values must use valid URI schemes and URN namespaces: replace identifiers such as `my_tool:output` and `urn:my_tool:output` with valid identifiers such as `urn:my-tool:output`.
- Updated resource and resource-template titles now appear in list responses. Forwarded `ServerEvent.params` can carry notification metadata and extension fields.
- Modern tools with `x-mcp-header` on a `number` field are invalid; use an integer, string, or boolean annotation instead. The pure codec remains available internally; concrete HTTP transports remain excluded.
- Upstream's new opt-in Skills extension (SEP-2640), including its experimental `attach` API, is excluded from this package.
