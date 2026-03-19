import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { Id } from "./_generated/dataModel";

// Helper function to resolve idea_id from either Convex internal ID or legacy string ID
async function resolveIdeaId(ctx: any, ideaId: string | number) {
  // If it's a number, it's a Convex internal ID
  if (typeof ideaId === "number") {
    return ideaId as Id<"ideas">;
  }
  
  // If it's a string, try to parse it as a number first (legacy SQLite ID)
  const legacyId = parseInt(ideaId as string, 10);
  if (!isNaN(legacyId)) {
    // Look up by legacy_id index
    const idea = await ctx.db
      .query("ideas")
      .withIndex("by_legacy_id", (q) => q.eq("legacy_id", legacyId))
      .first();
    if (idea) {
      return idea._id;
    }
  }
  
  // Try to get directly (might be a Convex ID string representation)
  try {
    const existing = await ctx.db.get(ideaId as Id<"ideas">);
    if (existing) {
      return ideaId as Id<"ideas">;
    }
  } catch {
    // Ignore errors from invalid ID format
  }
  
  return null;
}

// ============== IDEAS ==============

export const getIdeas = query({
  args: {
    archived: v.optional(v.boolean()),
    project_id: v.optional(v.union(v.string(), v.number())),
  },
  handler: async (ctx, args) => {
    let query_builder = ctx.db.query("ideas");

    if (args.project_id !== undefined) {
      query_builder = query_builder.withIndex("by_project_created", (q) =>
        q.eq("project_id", args.project_id)
      );
    }

    let ideas = await query_builder.collect();

    if (args.archived !== undefined) {
      ideas = ideas.filter((idea) => idea.is_archived === args.archived);
    }

    // Sort by created_at descending
    ideas.sort((a, b) => b.created_at.localeCompare(a.created_at));

    return ideas;
  },
});

export const createIdea = mutation({
  args: {
    content: v.string(),
    tags: v.optional(v.array(v.string())),
    project_id: v.optional(v.union(v.string(), v.number())),
    legacy_id: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    const ideaId = await ctx.db.insert("ideas", {
      content: args.content,
      tags: args.tags ?? [],
      is_archived: false,
      project_id: args.project_id,
      created_at: now,
      legacy_id: args.legacy_id,
    });
    // Return the legacy_id if provided, otherwise return the Convex internal ID
    return args.legacy_id ?? ideaId;
  },
});

export const updateIdea = mutation({
  args: {
    idea_id: v.union(v.string(), v.number()),
    content: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    project_id: v.optional(v.union(v.string(), v.number())),
  },
  handler: async (ctx, args) => {
    const resolvedId = await resolveIdeaId(ctx, args.idea_id);
    if (!resolvedId) return false;

    const existing = await ctx.db.get(resolvedId);
    if (!existing) return false;

    const updates: any = {};
    if (args.content !== undefined) updates.content = args.content;
    if (args.tags !== undefined) updates.tags = args.tags;
    if (args.project_id !== undefined) updates.project_id = args.project_id;

    await ctx.db.patch(resolvedId, updates);
    return true;
  },
});

export const deleteIdea = mutation({
  args: { idea_id: v.union(v.string(), v.number()) },
  handler: async (ctx, args) => {
    const resolvedId = await resolveIdeaId(ctx, args.idea_id);
    if (!resolvedId) return false;

    await ctx.db.delete(resolvedId);
    return true;
  },
});
