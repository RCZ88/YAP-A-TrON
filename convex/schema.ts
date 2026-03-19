import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  projects: defineTable({
    name: v.string(),
    description: v.string(),
    created_at: v.string(),
    is_active: v.boolean(),
    color: v.string(),
    links: v.optional(v.array(v.any())),
    legacy_id: v.optional(v.number()),
  }).index("by_legacy_id", ["legacy_id"]),

  ideas: defineTable({
    content: v.string(),
    tags: v.array(v.string()),
    is_archived: v.boolean(),
    project_id: v.optional(v.union(v.string(), v.number())),
    created_at: v.string(),
    legacy_id: v.optional(v.number()),
  }).index("by_project_created", ["project_id", "created_at"])
   .index("by_legacy_id", ["legacy_id"]),

  todos: defineTable({
    content: v.string(),
    priority: v.string(),
    completed: v.boolean(),
    project_id: v.optional(v.union(v.string(), v.number())),
    created_at: v.string(),
    due_date: v.optional(v.string()),
    legacy_id: v.optional(v.number()),
  }).index("by_project_completed", ["project_id", "completed", "created_at"])
   .index("by_legacy_id", ["legacy_id"]),

  notes: defineTable({
    content: v.string(),
    transcript_id: v.optional(v.union(v.string(), v.number())),
    ai_suggestions: v.array(v.string()),
    created_at: v.string(),
    project_id: v.optional(v.union(v.string(), v.number())),
    legacy_id: v.optional(v.number()),
  }).index("by_legacy_id", ["legacy_id"]),

  tags: defineTable({
    name: v.string(),
    color: v.string(),
    uses_count: v.number(),
    legacy_id: v.optional(v.number()),
  }).index("by_name", ["name"])
   .index("by_legacy_id", ["legacy_id"]),

  transcripts: defineTable({
    audio_path: v.string(),
    text: v.string(),
    segments: v.array(v.object({
      start: v.optional(v.number()),
      end: v.optional(v.number()),
      text: v.string(),
    })),
    metadata_json: v.any(),
    project_id: v.optional(v.union(v.string(), v.number())),
    capture_mode: v.optional(v.string()),
    created_at: v.string(),
    legacy_id: v.optional(v.number()),
  }).index("by_project_created", ["project_id", "created_at"])
   .index("by_legacy_id", ["legacy_id"]),

  session_results: defineTable({
    project_id: v.optional(v.union(v.string(), v.number())),
    transcript_id: v.union(v.string(), v.number()),
    main_goal: v.string(),
    summary_human: v.string(),
    key_points: v.array(v.string()),
    extracted_ideas: v.array(v.string()),
    generated_todos: v.array(v.string()),
    structured_data: v.any(),
    confidence_overall: v.optional(v.number()),
    capture_mode: v.optional(v.string()),
    prompt_id: v.optional(v.string()),
    created_at: v.string(),
    legacy_id: v.optional(v.number()),
  })
    .index("by_project_created", ["project_id", "created_at"])
    .index("by_transcript", ["transcript_id"])
    .index("by_legacy_id", ["legacy_id"]),

  prompts: defineTable({
    prompt_id: v.string(),
    name: v.string(),
    description: v.string(),
    prompt_text: v.string(),
    schema_json: v.any(),
    examples_json: v.any(),
    default_prompt: v.boolean(),
    created_at: v.string(),
    legacy_id: v.optional(v.number()),
  }).index("by_prompt_id", ["prompt_id"])
   .index("by_legacy_id", ["legacy_id"]),
});
