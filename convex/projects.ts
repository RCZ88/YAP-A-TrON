import { v } from "convex/values";
import { query, mutation } from "./_generated/server";

// ============== PROJECTS ==============

export const getProjects = query({
  args: { active_only: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    if (args.active_only) {
      return await ctx.db.query("projects").filter((q) => q.eq(q.field("is_active"), true)).collect();
    }
    return await ctx.db.query("projects").collect();
  },
});

export const getProject = query({
  args: { project_id: v.number() },
  handler: async (ctx, args) => {
    // Query by legacy_id index (SQLite integer ID)
    const results = await ctx.db.query("projects").withIndex("by_legacy_id", (q) =>
      q.eq("legacy_id", args.project_id)
    ).collect();
    return results.length > 0 ? results[0] : null;
  },
});

export const getProjectById = query({
  args: { _id: v.string() },
  handler: async (ctx, args) => {
    // Query by internal Convex _id (string-based ID)
    return await ctx.db.get(args._id);
  },
});

export const createProject = mutation({
  args: {
    name: v.string(),
    description: v.optional(v.string()),
    color: v.optional(v.string()),
    links: v.optional(v.array(v.object({ url: v.string(), label: v.string() }))),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    return await ctx.db.insert("projects", {
      name: args.name,
      description: args.description ?? "",
      created_at: now,
      is_active: true,
      color: args.color ?? "#6366f1",
      links: args.links ?? [],
    });
  },
});

export const updateProject = mutation({
  args: {
    project_id: v.number(),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    color: v.optional(v.string()),
    is_active: v.optional(v.boolean()),
    links: v.optional(v.array(v.object({ url: v.string(), label: v.string() }))),
  },
  handler: async (ctx, args) => {
    // Find by legacy_id
    const results = await ctx.db.query("projects").withIndex("by_legacy_id", (q) =>
      q.eq("legacy_id", args.project_id)
    ).collect();
    if (results.length === 0) return false;

    const project = results[0];
    const updates: any = {};
    if (args.name !== undefined) updates.name = args.name;
    if (args.description !== undefined) updates.description = args.description;
    if (args.color !== undefined) updates.color = args.color;
    if (args.is_active !== undefined) updates.is_active = args.is_active;
    if (args.links !== undefined) updates.links = args.links;

    await ctx.db.patch(project._id, updates);
    return true;
  },
});

export const updateProjectById = mutation({
  args: {
    _id: v.string(),
    name: v.optional(v.union(v.string(), v.null())),
    description: v.optional(v.union(v.string(), v.null())),
    color: v.optional(v.union(v.string(), v.null())),
    is_active: v.optional(v.union(v.boolean(), v.null())),
    links: v.optional(v.union(v.array(v.any()), v.null())),
  },
  handler: async (ctx, args) => {
    const updates: any = {};
    if (args.name !== undefined && args.name !== null) updates.name = args.name;
    if (args.description !== undefined && args.description !== null) updates.description = args.description;
    if (args.color !== undefined && args.color !== null) updates.color = args.color;
    if (args.is_active !== undefined && args.is_active !== null) updates.is_active = args.is_active;
    if (args.links !== undefined && args.links !== null) updates.links = args.links;

    await ctx.db.patch(args._id, updates);
    return true;
  },
});

export const deleteProject = mutation({
  args: { project_id: v.number() },
  handler: async (ctx, args) => {
    // Find by legacy_id
    const results = await ctx.db.query("projects").withIndex("by_legacy_id", (q) =>
      q.eq("legacy_id", args.project_id)
    ).collect();
    if (results.length === 0) return false;

    await ctx.db.delete(results[0]._id);
    return true;
  },
});

export const deleteProjectById = mutation({
  args: { _id: v.string() },
  handler: async (ctx, args) => {
    await ctx.db.delete(args._id);
    return true;
  },
});
