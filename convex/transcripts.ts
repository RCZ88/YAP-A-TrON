import { v } from "convex/values";
import { query, mutation } from "./_generated/server";

// ============== TRANSCRIPTS ==============

export const getTranscripts = query({
  args: {
    limit: v.optional(v.number()),
    project_id: v.optional(v.union(v.string(), v.number())),
  },
  handler: async (ctx, args) => {
    let query_builder = ctx.db.query("transcripts");

    if (args.project_id !== undefined) {
      query_builder = query_builder.withIndex("by_project_created", (q) =>
        q.eq("project_id", args.project_id)
      );
    }

    let transcripts = await query_builder.collect();

    // Sort by created_at descending
    transcripts.sort((a, b) => b.created_at.localeCompare(a.created_at));

    if (args.limit !== undefined) {
      transcripts = transcripts.slice(0, args.limit);
    }

    return transcripts;
  },
});

export const getTranscript = query({
  args: { transcript_id: v.union(v.string(), v.number()) },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.transcript_id);
  },
});

export const saveTranscript = mutation({
  args: {
    audio_path: v.string(),
    text: v.string(),
    segments: v.array(v.object({
      start: v.optional(v.number()),
      end: v.optional(v.number()),
      text: v.string(),
    })),
    metadata_json: v.optional(v.any()),
    project_id: v.optional(v.union(v.string(), v.number(), v.null())),
    capture_mode: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    return await ctx.db.insert("transcripts", {
      audio_path: args.audio_path,
      text: args.text,
      segments: args.segments,
      metadata_json: args.metadata_json ?? {},
      project_id: args.project_id !== null ? args.project_id : undefined,
      capture_mode: args.capture_mode,
      created_at: now,
    });
  },
});

export const updateTranscript = mutation({
  args: {
    transcript_id: v.union(v.string(), v.number()),
    project_id: v.optional(v.union(v.string(), v.number())),
  },
  handler: async (ctx, args) => {
    const updates: any = {};
    if (args.project_id !== undefined) updates.project_id = args.project_id;
    await ctx.db.patch(args.transcript_id, updates);
    return true;
  },
});
