import { v } from "convex/values";
import { query, mutation } from "./_generated/server";

// ============== SESSION RESULTS ==============

export const getSessionResults = query({
  args: {
    project_id: v.optional(v.union(v.string(), v.number())),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    let query_builder = ctx.db.query("session_results");

    if (args.project_id !== undefined) {
      query_builder = query_builder.withIndex("by_project_created", (q) =>
        q.eq("project_id", args.project_id)
      );
    }

    let results = await query_builder.collect();

    // Sort by created_at descending
    results.sort((a, b) => b.created_at.localeCompare(a.created_at));

    if (args.limit !== undefined) {
      results = results.slice(0, args.limit);
    }

    return results;
  },
});

export const getSessionResult = query({
  args: { session_id: v.union(v.string(), v.number()) },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.session_id);
  },
});

export const getSessionResultByTranscript = query({
  args: { transcript_id: v.union(v.string(), v.number()) },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query("session_results")
      .withIndex("by_transcript", (q) => q.eq("transcript_id", args.transcript_id))
      .collect();
    return results.length > 0 ? results[0] : null;
  },
});

export const saveSessionResult = mutation({
  args: {
    project_id: v.optional(v.union(v.string(), v.number(), v.null())),
    transcript_id: v.union(v.string(), v.number()),
    main_goal: v.string(),
    summary_human: v.string(),
    key_points: v.array(v.string()),
    extracted_ideas: v.array(v.string()),
    generated_todos: v.array(v.string()),
    structured_data: v.optional(v.any()),
    confidence_overall: v.optional(v.number()),
    capture_mode: v.optional(v.string()),
    prompt_id: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    return await ctx.db.insert("session_results", {
      project_id: args.project_id !== null ? args.project_id : undefined,
      transcript_id: args.transcript_id,
      main_goal: args.main_goal,
      summary_human: args.summary_human,
      key_points: args.key_points,
      extracted_ideas: args.extracted_ideas,
      generated_todos: args.generated_todos,
      structured_data: args.structured_data ?? {},
      confidence_overall: args.confidence_overall,
      capture_mode: args.capture_mode,
      prompt_id: args.prompt_id,
      created_at: now,
    });
  },
});

export const updateSessionResult = mutation({
  args: {
    session_id: v.union(v.string(), v.number()),
    data: v.any(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.session_id);
    if (!existing) return false;

    await ctx.db.patch(args.session_id, args.data);
    return true;
  },
});

export const assignSessionToProject = mutation({
  args: {
    session_id: v.union(v.string(), v.number()),
    project_id: v.union(v.string(), v.number()),
  },
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.session_id);
    if (!session) return false;

    // Update session result
    await ctx.db.patch(args.session_id, { project_id: args.project_id });

    // Update associated transcript
    await ctx.db.patch(session.transcript_id, { project_id: args.project_id });

    return true;
  },
});

export const deleteSession = mutation({
  args: { session_id: v.union(v.string(), v.number()) },
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.session_id);
    if (!session) return false;

    const transcript_id = session.transcript_id;

    // Delete session result
    await ctx.db.delete(args.session_id);

    // Delete associated transcript
    // Note: We need to find the transcript by its _id
    // In Convex, we need to query for the transcript first
    const transcript = await ctx.db.get(transcript_id);
    if (transcript) {
      await ctx.db.delete(transcript_id);
    }

    return true;
  },
});
