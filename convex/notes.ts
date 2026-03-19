import { v } from "convex/values";
import { query, mutation } from "./_generated/server";

// ============== NOTES ==============

export const getNotes = query({
  args: { project_id: v.optional(v.union(v.string(), v.number())) },
  handler: async (ctx, args) => {
    let notes = await ctx.db.query("notes").collect();

    if (args.project_id !== undefined) {
      notes = notes.filter((note) => note.project_id === args.project_id);
    }

    // Sort by created_at descending
    notes.sort((a, b) => b.created_at.localeCompare(a.created_at));

    return notes;
  },
});

export const createNote = mutation({
  args: {
    content: v.string(),
    transcript_id: v.optional(v.union(v.string(), v.number())),
    project_id: v.optional(v.union(v.string(), v.number())),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    return await ctx.db.insert("notes", {
      content: args.content,
      transcript_id: args.transcript_id,
      ai_suggestions: [],
      created_at: now,
      project_id: args.project_id,
    });
  },
});

// ============== TAGS ==============

export const getAllTags = query({
  args: {},
  handler: async (ctx) => {
    const tags = await ctx.db.query("tags").collect();
    tags.sort((a, b) => b.uses_count - a.uses_count || a.name.localeCompare(b.name));
    return tags;
  },
});

export const createTag = mutation({
  args: {
    name: v.string(),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("tags")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .collect();
    
    if (existing.length > 0) return false;
    
    await ctx.db.insert("tags", {
      name: args.name,
      color: args.color ?? "#6366f1",
      uses_count: 1,
    });
    return true;
  },
});
