import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

type RecordMap = Record<string, any>;

const DEFAULT_PATHWAYS: RecordMap[] = [
  { id: "pw-spark", name: "Spark", description: "Getting started — orientation and foundational milestones.", icon: "sprout", color: "#22C55E", order: 0, progress: [], createdAt: new Date(), updatedAt: new Date() },
  { id: "pw-shine", name: "Shine", description: "Leading peers and projects.", icon: "flag", color: "#F59E0B", order: 1, progress: [], createdAt: new Date(), updatedAt: new Date() },
  { id: "pw-glow", name: "Glow", description: "Community service and outreach.", icon: "heart-handshake", color: "#EC4899", order: 2, progress: [], createdAt: new Date(), updatedAt: new Date() },
  { id: "pw-radiate", name: "Radiate", description: "Physical and mental wellbeing.", icon: "activity", color: "#06B6D4", order: 3, progress: [], createdAt: new Date(), updatedAt: new Date() },
  { id: "pw-extension", name: "Extension", description: "Academic excellence and research.", icon: "book-open", color: "#8B5CF6", order: 4, progress: [], createdAt: new Date(), updatedAt: new Date() },
];

const DEFAULT_ACHIEVEMENTS: RecordMap[] = [
  { id: "ach-1", key: "FIRST_SUBMISSION", name: "First Submission", description: "Submitted your first pathway activity.", icon: "rocket" },
  { id: "ach-2", key: "FIRST_PATHWAY", name: "Completed First Pathway", description: "Completed your first GLOW pathway.", icon: "star" },
  { id: "ach-3", key: "TWO_PATHWAYS", name: "Completed Two Pathways", description: "Met the base GLOW requirement.", icon: "medal" },
  { id: "ach-4", key: "ALL_FIVE", name: "Completed All Five", description: "Completed every GLOW pathway.", icon: "trophy" },
  { id: "ach-5", key: "PERFECT_SCORE", name: "Perfect Score", description: "Scored 100% on a pathway activity.", icon: "sparkles" },
  { id: "ach-6", key: "EXCELLENT_STUDENT", name: "Excellent Student", description: "Maintained an outstanding average.", icon: "award" },
];

function createMockPrisma(): PrismaClient {
  console.warn("[AI Studio] Database not connected — using in-memory mock");
  const tables = new Map<string, RecordMap[]>([
    ["pathway", [...DEFAULT_PATHWAYS]],
    ["achievement", [...DEFAULT_ACHIEVEMENTS]],
  ]);

  const getTable = (name: string): RecordMap[] => {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name)!;
  };

  const matchesWhere = (row: RecordMap, where?: RecordMap): boolean => {
    if (!where) return true;
    return Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true;
      if (k === "AND" && Array.isArray(v)) return v.every((sub) => matchesWhere(row, sub));
      if (k === "OR" && Array.isArray(v)) return v.some((sub) => matchesWhere(row, sub));
      if (v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
        if ("not" in v) return row[k] !== v.not;
        if ("in" in v && Array.isArray(v.in)) return v.in.includes(row[k]);
        if ("contains" in v) return String(row[k] ?? "").toLowerCase().includes(String(v.contains).toLowerCase());
        return true;
      }
      return row[k] === v;
    });
  };

  const makeModelDelegate = (modelName: string) => ({
    findMany: async (args?: any) => {
      const rows = getTable(modelName).filter((r) => matchesWhere(r, args?.where));
      if (args?.take) return rows.slice(0, args.take);
      return rows;
    },
    findFirst: async (args?: any) => {
      return getTable(modelName).find((r) => matchesWhere(r, args?.where)) ?? null;
    },
    findUnique: async (args?: any) => {
      return getTable(modelName).find((r) => matchesWhere(r, args?.where)) ?? null;
    },
    count: async (args?: any) => {
      return getTable(modelName).filter((r) => matchesWhere(r, args?.where)).length;
    },
    create: async (args?: any) => {
      const data = args?.data ?? {};
      const record: RecordMap = {
        id: data.id ?? crypto.randomUUID(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      if (modelName === "user") {
        if (data.studentProfile?.create) {
          const sp = { id: crypto.randomUUID(), userId: record.id, enrollments: [], ...data.studentProfile.create };
          record.studentProfile = sp;
          getTable("studentProfile").push(sp);
        }
        if (data.teacherProfile?.create) {
          const tp = { id: crypto.randomUUID(), userId: record.id, classes: [], ...data.teacherProfile.create };
          record.teacherProfile = tp;
          getTable("teacherProfile").push(tp);
        }
      }
      getTable(modelName).push(record);
      return record;
    },
    createMany: async (args?: any) => {
      const items = Array.isArray(args?.data) ? args.data : [];
      for (const item of items) {
        getTable(modelName).push({ id: crypto.randomUUID(), createdAt: new Date(), ...item });
      }
      return { count: items.length };
    },
    update: async (args?: any) => {
      const rows = getTable(modelName);
      const idx = rows.findIndex((r) => matchesWhere(r, args?.where));
      if (idx === -1) return { id: crypto.randomUUID(), ...(args?.data ?? {}) };
      rows[idx] = { ...rows[idx], ...(args?.data ?? {}), updatedAt: new Date() };
      return rows[idx];
    },
    updateMany: async (args?: any) => {
      const rows = getTable(modelName);
      let count = 0;
      for (let i = 0; i < rows.length; i++) {
        if (matchesWhere(rows[i], args?.where)) {
          rows[i] = { ...rows[i], ...(args?.data ?? {}), updatedAt: new Date() };
          count++;
        }
      }
      return { count };
    },
    upsert: async (args?: any) => {
      const rows = getTable(modelName);
      const idx = rows.findIndex((r) => matchesWhere(r, args?.where));
      if (idx !== -1) {
        rows[idx] = { ...rows[idx], ...(args?.update ?? {}), updatedAt: new Date() };
        return rows[idx];
      }
      const created = { id: crypto.randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...(args?.create ?? {}) };
      rows.push(created);
      return created;
    },
    delete: async (args?: any) => {
      const rows = getTable(modelName);
      const idx = rows.findIndex((r) => matchesWhere(r, args?.where));
      if (idx !== -1) {
        const [removed] = rows.splice(idx, 1);
        return removed;
      }
      return {};
    },
    deleteMany: async (args?: any) => {
      const rows = getTable(modelName);
      const remaining = rows.filter((r) => !matchesWhere(r, args?.where));
      const count = rows.length - remaining.length;
      tables.set(modelName, remaining);
      return { count };
    },
  });

  const proxy: any = new Proxy(
    {},
    {
      get(_, prop: string) {
        if (prop === "$connect" || prop === "$disconnect") return async () => {};
        if (prop === "$transaction") {
          return async (arg: any) => (typeof arg === "function" ? arg(proxy) : Promise.all(arg));
        }
        return makeModelDelegate(String(prop));
      },
    }
  );
  return proxy as PrismaClient;
}

// Prevent multiple Prisma Client instances during Next.js hot-reload in dev.
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined };

function initPrisma(): PrismaClient {
  if (!process.env.DATABASE_URL) {
    return createMockPrisma();
  }
  try {
    return new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    });
  } catch {
    return createMockPrisma();
  }
}

export const prisma = globalForPrisma.prisma ?? initPrisma();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
