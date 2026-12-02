import { z } from "zod";
import type { ToolContext } from "../core/types.js";
import { ToolRegistry } from "../core/tool-registry.js";
import { McpStdioClient, type McpToolDescription } from "./stdio-client.js";

const supportedSchemaKeywords = new Set(["type", "enum", "properties", "required", "additionalProperties", "items", "minLength", "maxLength", "minimum", "maximum", "minItems", "maxItems", "pattern", "description", "title", "default", "$schema", "$id", "examples"]);

function assertSupportedSchema(schema: Record<string, unknown>, path = "schema"): void {
  for (const key of Object.keys(schema)) {
    if (!supportedSchemaKeywords.has(key)) throw new Error(`${path} uses unsupported JSON Schema keyword: ${key}`);
  }
  if (schema.properties && typeof schema.properties === "object") {
    for (const [key, value] of Object.entries(schema.properties as Record<string, unknown>)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path}.properties.${key} is invalid`);
      assertSupportedSchema(value as Record<string, unknown>, `${path}.properties.${key}`);
    }
  }
  if (schema.items && typeof schema.items === "object" && !Array.isArray(schema.items)) assertSupportedSchema(schema.items as Record<string, unknown>, `${path}.items`);
  if (schema.additionalProperties && typeof schema.additionalProperties === "object") assertSupportedSchema(schema.additionalProperties as Record<string, unknown>, `${path}.additionalProperties`);
}

function validateSchema(schema: Record<string, unknown>, value: unknown, path = "input"): void {
  const type = schema.type;
  if (Array.isArray(schema.enum) && !schema.enum.some((item) => JSON.stringify(item) === JSON.stringify(value))) {
    throw new Error(`${path} is not an allowed enum value`);
  }
  if (type === "object" || schema.properties) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be an object`);
    const record = value as Record<string, unknown>;
    const required = Array.isArray(schema.required) ? schema.required.filter((item): item is string => typeof item === "string") : [];
    for (const key of required) if (!(key in record)) throw new Error(`${path}.${key} is required`);
    const properties = schema.properties && typeof schema.properties === "object" ? schema.properties as Record<string, unknown> : {};
    for (const [key, item] of Object.entries(record)) {
      const propertySchema = properties[key];
      if (propertySchema && typeof propertySchema === "object") validateSchema(propertySchema as Record<string, unknown>, item, `${path}.${key}`);
      else if (schema.additionalProperties === false) throw new Error(`${path}.${key} is not allowed`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === "object") validateSchema(schema.additionalProperties as Record<string, unknown>, item, `${path}.${key}`);
    }
    return;
  }
  if (type === "array") {
    if (!Array.isArray(value)) throw new Error(`${path} must be an array`);
    if (typeof schema.minItems === "number" && value.length < schema.minItems) throw new Error(`${path} has too few items`);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) throw new Error(`${path} has too many items`);
    if (schema.items && typeof schema.items === "object") value.forEach((item, index) => validateSchema(schema.items as Record<string, unknown>, item, `${path}[${index}]`));
    return;
  }
  if (type === "string" && typeof value !== "string") throw new Error(`${path} must be a string`);
  if (type === "number" && (typeof value !== "number" || !Number.isFinite(value))) throw new Error(`${path} must be a finite number`);
  if (type === "integer" && (typeof value !== "number" || !Number.isInteger(value))) throw new Error(`${path} must be an integer`);
  if (type === "boolean" && typeof value !== "boolean") throw new Error(`${path} must be a boolean`);
  if (type === "null" && value !== null) throw new Error(`${path} must be null`);
  if (type !== undefined && !["string", "number", "integer", "boolean", "null", "array", "object"].includes(String(type))) {
    throw new Error(`${path} uses an unsupported JSON Schema type: ${String(type)}`);
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) throw new Error(`${path} is too short`);
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) throw new Error(`${path} is too long`);
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern).test(value)) throw new Error(`${path} does not match the required pattern`);
  }
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) throw new Error(`${path} is below minimum`);
    if (typeof schema.maximum === "number" && value > schema.maximum) throw new Error(`${path} is above maximum`);
  }
}

function toolResultText(result: unknown): string {
  if (!result || typeof result !== "object") return JSON.stringify(result);
  const value = result as { structuredContent?: unknown; content?: unknown[] };
  if (value.structuredContent !== undefined) return JSON.stringify(value.structuredContent);
  const textParts = (value.content ?? []).flatMap((item) => {
    if (item && typeof item === "object" && "type" in item && item.type === "text" && "text" in item && typeof item.text === "string") return [item.text];
    return [];
  });
  return textParts.join("\n") || JSON.stringify(result);
}

export async function registerMcpTools(serverId: string, client: McpStdioClient, registry: ToolRegistry): Promise<() => void> {
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{1,31}$/.test(serverId)) throw new Error("Invalid MCP server id");
  const definitions = await client.listTools();
  const registered: string[] = [];
  try {
    for (const definition of definitions) {
      assertSupportedSchema(definition.inputSchema, `MCP tool ${definition.name}`);
      const safeToolName = definition.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
      const name = `mcp.${serverId}.${safeToolName}`;
      if (name.length > 64) throw new Error(`MCP tool name is too long: ${definition.name}`);
      registry.register({
        name,
        description: definition.description ?? `MCP tool ${definition.name}`,
        inputSchema: z.unknown(),
        jsonSchema: definition.inputSchema,
        execute: async (input: unknown, context: ToolContext) => {
          validateSchema(definition.inputSchema, input);
          const result = await client.callTool(definition.name, input, context.signal);
          return toolResultText(result);
        }
      });
      registered.push(name);
    }
  } catch (error) {
    for (const name of registered) registry.unregister(name);
    throw error;
  }
  return () => { for (const name of registered) registry.unregister(name); };
}

export type { McpToolDescription };
