import { v } from "convex/values";
import { query, mutation } from "./_generated/server";

// ============== PROMPTS ==============

export const getPrompts = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("prompts").collect();
  },
});

export const getPrompt = query({
  args: { prompt_id: v.string() },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query("prompts")
      .withIndex("by_prompt_id", (q) => q.eq("prompt_id", args.prompt_id))
      .collect();
    return results.length > 0 ? results[0] : null;
  },
});

export const createPrompt = mutation({
  args: {
    prompt_id: v.string(),
    name: v.string(),
    description: v.optional(v.string()),
    schema: v.any(),
    prompt_text: v.optional(v.string()),
    examples: v.optional(v.any()),
    is_default: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    
    // If default, unset other defaults first
    if (args.is_default) {
      const existing = await ctx.db.query("prompts").collect();
      for (const prompt of existing) {
        if (prompt.default_prompt) {
          await ctx.db.patch(prompt._id, { default_prompt: false });
        }
      }
    }
    
    return await ctx.db.insert("prompts", {
      prompt_id: args.prompt_id,
      name: args.name,
      description: args.description ?? "",
      prompt_text: args.prompt_text ?? "",
      schema_json: args.schema,
      examples_json: args.examples ?? [],
      default_prompt: args.is_default ?? false,
      created_at: now,
    });
  },
});

export const updatePrompt = mutation({
  args: {
    prompt_id: v.string(),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    prompt_text: v.optional(v.string()),
    schema: v.optional(v.any()),
    examples: v.optional(v.any()),
    is_default: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query("prompts")
      .withIndex("by_prompt_id", (q) => q.eq("prompt_id", args.prompt_id))
      .collect();
    
    if (results.length === 0) return false;
    
    const prompt = results[0];
    const updates: any = {};
    
    if (args.name !== undefined) updates.name = args.name;
    if (args.description !== undefined) updates.description = args.description;
    if (args.prompt_text !== undefined) updates.prompt_text = args.prompt_text;
    if (args.schema !== undefined) updates.schema_json = args.schema;
    if (args.examples !== undefined) updates.examples_json = args.examples;
    
    if (args.is_default !== undefined) {
      if (args.is_default) {
        // Unset other defaults
        const existing = await ctx.db.query("prompts").collect();
        for (const p of existing) {
          if (p.default_prompt && p._id !== prompt._id) {
            await ctx.db.patch(p._id, { default_prompt: false });
          }
        }
      }
      updates.default_prompt = args.is_default;
    }
    
    await ctx.db.patch(prompt._id, updates);
    return true;
  },
});

export const deletePrompt = mutation({
  args: { prompt_id: v.string() },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query("prompts")
      .withIndex("by_prompt_id", (q) => q.eq("prompt_id", args.prompt_id))
      .collect();
    
    if (results.length === 0) return false;
    
    await ctx.db.delete(results[0]._id);
    return true;
  },
});
