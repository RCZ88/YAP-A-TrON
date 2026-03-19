import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import { Id } from "./_generated/dataModel";

// Helper function to resolve todo_id from either Convex internal ID or legacy string ID
async function resolveTodoId(ctx: any, todoId: string | number) {
  // If it's a number, it's a Convex internal ID
  if (typeof todoId === "number") {
    return todoId as Id<"todos">;
  }
  
  // If it's a string, try to parse it as a number first (legacy SQLite ID)
  const legacyId = parseInt(todoId as string, 10);
  if (!isNaN(legacyId)) {
    // Look up by legacy_id index
    const todo = await ctx.db
      .query("todos")
      .withIndex("by_legacy_id", (q) => q.eq("legacy_id", legacyId))
      .first();
    if (todo) {
      return todo._id;
    }
  }
  
  // Try to get directly (might be a Convex ID string representation)
  try {
    const existing = await ctx.db.get(todoId as Id<"todos">);
    if (existing) {
      return todoId as Id<"todos">;
    }
  } catch {
    // Ignore errors from invalid ID format
  }
  
  return null;
}

// ============== TODOS ==============

export const getTodos = query({
  args: {
    project_id: v.optional(v.union(v.string(), v.number())),
    completed: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    let query_builder = ctx.db.query("todos");

    if (args.project_id !== undefined) {
      query_builder = query_builder.withIndex("by_project_completed", (q) =>
        q.eq("project_id", args.project_id)
      );
    }

    let todos = await query_builder.collect();

    // Filter by completed status only if provided (not undefined or null)
    if (args.completed !== undefined && args.completed !== null) {
      todos = todos.filter((todo) => todo.completed === args.completed);
    }

    // Sort by created_at descending
    todos.sort((a, b) => b.created_at.localeCompare(a.created_at));

    return todos;
  },
});

export const createTodo = mutation({
  args: {
    content: v.string(),
    priority: v.optional(v.string()),
    project_id: v.optional(v.union(v.string(), v.number())),
    due_date: v.optional(v.string()),
    legacy_id: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = new Date().toISOString();
    const todoId = await ctx.db.insert("todos", {
      content: args.content,
      priority: args.priority ?? "medium",
      completed: false,
      project_id: args.project_id,
      created_at: now,
      due_date: args.due_date,
      legacy_id: args.legacy_id,
    });
    // Return the legacy_id if provided, otherwise return the Convex internal ID
    return args.legacy_id ?? todoId;
  },
});

export const updateTodo = mutation({
  args: {
    todo_id: v.union(v.string(), v.number()),
    content: v.optional(v.string()),
    completed: v.optional(v.boolean()),
    priority: v.optional(v.string()),
    project_id: v.optional(v.union(v.string(), v.number())),
  },
  handler: async (ctx, args) => {
    const resolvedId = await resolveTodoId(ctx, args.todo_id);
    if (!resolvedId) return false;

    const existing = await ctx.db.get(resolvedId);
    if (!existing) return false;

    const updates: any = {};
    if (args.content !== undefined) updates.content = args.content;
    if (args.completed !== undefined) updates.completed = args.completed;
    if (args.priority !== undefined) updates.priority = args.priority;
    if (args.project_id !== undefined) updates.project_id = args.project_id;

    await ctx.db.patch(resolvedId, updates);
    return true;
  },
});

export const toggleTodo = mutation({
  args: { todo_id: v.union(v.string(), v.number()) },
  handler: async (ctx, args) => {
    const resolvedId = await resolveTodoId(ctx, args.todo_id);
    if (!resolvedId) return false;

    const existing = await ctx.db.get(resolvedId);
    if (!existing) return false;

    await ctx.db.patch(resolvedId, { completed: !existing.completed });
    return true;
  },
});

export const deleteTodo = mutation({
  args: { todo_id: v.union(v.string(), v.number()) },
  handler: async (ctx, args) => {
    const resolvedId = await resolveTodoId(ctx, args.todo_id);
    if (!resolvedId) return false;

    await ctx.db.delete(resolvedId);
    return true;
  },
});
