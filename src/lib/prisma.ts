import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

type RecordMap = Record<string, any>;

type RelationDef = {
  type: "belongsTo" | "hasOne" | "hasMany";
  target: string;
  localKey: string;
  foreignKey: string;
};

const RELATIONS: Record<string, Record<string, RelationDef>> = {
  user: {
    studentProfile: { type: "hasOne", target: "studentProfile", localKey: "id", foreignKey: "userId" },
    teacherProfile: { type: "hasOne", target: "teacherProfile", localKey: "id", foreignKey: "userId" },
    sessions: { type: "hasMany", target: "session", localKey: "id", foreignKey: "userId" },
    notifications: { type: "hasMany", target: "notification", localKey: "id", foreignKey: "userId" },
    activityLogs: { type: "hasMany", target: "activityLog", localKey: "id", foreignKey: "userId" },
    announcementsRead: { type: "hasMany", target: "announcementRead", localKey: "id", foreignKey: "userId" },
  },
  studentProfile: {
    user: { type: "belongsTo", target: "user", localKey: "userId", foreignKey: "id" },
    enrollments: { type: "hasMany", target: "enrollment", localKey: "id", foreignKey: "studentId" },
    submissions: { type: "hasMany", target: "submission", localKey: "id", foreignKey: "studentId" },
    progress: { type: "hasMany", target: "progress", localKey: "id", foreignKey: "studentId" },
    achievements: { type: "hasMany", target: "studentAchievement", localKey: "id", foreignKey: "studentId" },
    submissionComments: { type: "hasMany", target: "submissionComment", localKey: "id", foreignKey: "studentId" },
    lessonAssignments: { type: "hasMany", target: "lessonAssignment", localKey: "id", foreignKey: "studentId" },
    classJoinRequests: { type: "hasMany", target: "classJoinRequest", localKey: "id", foreignKey: "studentId" },
  },
  teacherProfile: {
    user: { type: "belongsTo", target: "user", localKey: "userId", foreignKey: "id" },
    classes: { type: "hasMany", target: "class", localKey: "id", foreignKey: "teacherId" },
    lessons: { type: "hasMany", target: "lesson", localKey: "id", foreignKey: "teacherId" },
    announcements: { type: "hasMany", target: "announcement", localKey: "id", foreignKey: "teacherId" },
    gradesGiven: { type: "hasMany", target: "grade", localKey: "id", foreignKey: "gradedById" },
  },
  class: {
    teacher: { type: "belongsTo", target: "teacherProfile", localKey: "teacherId", foreignKey: "id" },
    enrollments: { type: "hasMany", target: "enrollment", localKey: "id", foreignKey: "classId" },
    lessonAssignments: { type: "hasMany", target: "lessonAssignment", localKey: "id", foreignKey: "classId" },
    announcements: { type: "hasMany", target: "announcement", localKey: "id", foreignKey: "classId" },
    joinRequests: { type: "hasMany", target: "classJoinRequest", localKey: "id", foreignKey: "classId" },
  },
  enrollment: {
    student: { type: "belongsTo", target: "studentProfile", localKey: "studentId", foreignKey: "id" },
    class: { type: "belongsTo", target: "class", localKey: "classId", foreignKey: "id" },
  },
  classJoinRequest: {
    student: { type: "belongsTo", target: "studentProfile", localKey: "studentId", foreignKey: "id" },
    class: { type: "belongsTo", target: "class", localKey: "classId", foreignKey: "id" },
  },
  pathway: {
    lessonPathways: { type: "hasMany", target: "lessonPathway", localKey: "id", foreignKey: "pathwayId" },
    progress: { type: "hasMany", target: "progress", localKey: "id", foreignKey: "pathwayId" },
  },
  progress: {
    student: { type: "belongsTo", target: "studentProfile", localKey: "studentId", foreignKey: "id" },
    pathway: { type: "belongsTo", target: "pathway", localKey: "pathwayId", foreignKey: "id" },
  },
  lesson: {
    teacher: { type: "belongsTo", target: "teacherProfile", localKey: "teacherId", foreignKey: "id" },
    resources: { type: "hasMany", target: "lessonResource", localKey: "id", foreignKey: "lessonId" },
    pathways: { type: "hasMany", target: "lessonPathway", localKey: "id", foreignKey: "lessonId" },
    assignments: { type: "hasMany", target: "lessonAssignment", localKey: "id", foreignKey: "lessonId" },
  },
  lessonAssignment: {
    lesson: { type: "belongsTo", target: "lesson", localKey: "lessonId", foreignKey: "id" },
    class: { type: "belongsTo", target: "class", localKey: "classId", foreignKey: "id" },
    student: { type: "belongsTo", target: "studentProfile", localKey: "studentId", foreignKey: "id" },
  },
  lessonPathway: {
    lesson: { type: "belongsTo", target: "lesson", localKey: "lessonId", foreignKey: "id" },
    pathway: { type: "belongsTo", target: "pathway", localKey: "pathwayId", foreignKey: "id" },
    submissions: { type: "hasMany", target: "submission", localKey: "id", foreignKey: "lessonPathwayId" },
    resources: { type: "hasMany", target: "pathwayResource", localKey: "id", foreignKey: "lessonPathwayId" },
  },
  pathwayResource: {
    lessonPathway: { type: "belongsTo", target: "lessonPathway", localKey: "lessonPathwayId", foreignKey: "id" },
  },
  lessonResource: {
    lesson: { type: "belongsTo", target: "lesson", localKey: "lessonId", foreignKey: "id" },
  },
  submission: {
    lessonPathway: { type: "belongsTo", target: "lessonPathway", localKey: "lessonPathwayId", foreignKey: "id" },
    student: { type: "belongsTo", target: "studentProfile", localKey: "studentId", foreignKey: "id" },
    files: { type: "hasMany", target: "submissionFile", localKey: "id", foreignKey: "submissionId" },
    comments: { type: "hasMany", target: "submissionComment", localKey: "id", foreignKey: "submissionId" },
    grade: { type: "hasOne", target: "grade", localKey: "id", foreignKey: "submissionId" },
  },
  submissionFile: {
    submission: { type: "belongsTo", target: "submission", localKey: "submissionId", foreignKey: "id" },
  },
  submissionComment: {
    submission: { type: "belongsTo", target: "submission", localKey: "submissionId", foreignKey: "id" },
    student: { type: "belongsTo", target: "studentProfile", localKey: "studentId", foreignKey: "id" },
  },
  grade: {
    submission: { type: "belongsTo", target: "submission", localKey: "submissionId", foreignKey: "id" },
    gradedBy: { type: "belongsTo", target: "teacherProfile", localKey: "gradedById", foreignKey: "id" },
  },
  announcement: {
    class: { type: "belongsTo", target: "class", localKey: "classId", foreignKey: "id" },
    teacher: { type: "belongsTo", target: "teacherProfile", localKey: "teacherId", foreignKey: "id" },
    images: { type: "hasMany", target: "announcementImage", localKey: "id", foreignKey: "announcementId" },
    attachments: { type: "hasMany", target: "announcementAttachment", localKey: "id", foreignKey: "announcementId" },
    reads: { type: "hasMany", target: "announcementRead", localKey: "id", foreignKey: "announcementId" },
  },
  announcementImage: {
    announcement: { type: "belongsTo", target: "announcement", localKey: "announcementId", foreignKey: "id" },
  },
  announcementAttachment: {
    announcement: { type: "belongsTo", target: "announcement", localKey: "announcementId", foreignKey: "id" },
  },
  announcementRead: {
    announcement: { type: "belongsTo", target: "announcement", localKey: "announcementId", foreignKey: "id" },
    user: { type: "belongsTo", target: "user", localKey: "userId", foreignKey: "id" },
  },
  notification: {
    user: { type: "belongsTo", target: "user", localKey: "userId", foreignKey: "id" },
  },
  achievement: {
    students: { type: "hasMany", target: "studentAchievement", localKey: "id", foreignKey: "achievementId" },
  },
  studentAchievement: {
    student: { type: "belongsTo", target: "studentProfile", localKey: "studentId", foreignKey: "id" },
    achievement: { type: "belongsTo", target: "achievement", localKey: "achievementId", foreignKey: "id" },
  },
  session: {
    user: { type: "belongsTo", target: "user", localKey: "userId", foreignKey: "id" },
  },
  activityLog: {
    user: { type: "belongsTo", target: "user", localKey: "userId", foreignKey: "id" },
  },
};

const MODEL_DEFAULTS: Record<string, () => RecordMap> = {
  user: () => ({
    middleName: null,
    profilePictureUrl: null,
    biography: null,
    darkMode: false,
    themeColor: "blue",
    notificationsOptIn: true,
    suspended: false,
    emailVerified: null,
    emailVerifyToken: null,
    emailVerifyExpiresAt: null,
    resetToken: null,
    resetTokenExpiresAt: null,
  }),
  studentProfile: () => ({ gradeLevel: null, section: null }),
  teacherProfile: () => ({ title: null }),
  class: () => ({ status: "ACTIVE" }),
  enrollment: () => ({ enrolledAt: new Date() }),
  classJoinRequest: () => ({ status: "PENDING", message: null, requestedAt: new Date(), respondedAt: null }),
  progress: () => ({ activitiesCompleted: 0, activitiesTotal: 0, completionPercentage: 0 }),
  lesson: () => ({
    description: null,
    objectives: null,
    subject: "General",
    status: "DRAFT",
    availableAt: null,
    dueDate: null,
    publishAt: null,
    closeAt: null,
    publishedAt: null,
    timezone: "UTC",
    duplicatedFromId: null,
  }),
  lessonPathway: () => ({
    requirements: null,
    rubric: null,
    points: 100,
    dueDateOverride: null,
    allowResubmission: false,
    required: true,
    submissionMode: "BOTH",
    order: 0,
  }),
  pathwayResource: () => ({ order: 0, uploadedAt: new Date() }),
  lessonResource: () => ({ description: null, order: 0, uploadedAt: new Date() }),
  submission: () => ({ status: "DRAFT", textResponse: null, submittedAt: null, isLate: false }),
  submissionFile: () => ({ uploadedAt: new Date() }),
  submissionComment: () => ({ studentId: null }),
  grade: () => ({ feedback: null, feedbackFileUrl: null, released: false, gradedAt: new Date() }),
  announcement: () => ({
    classId: null,
    studentId: null,
    pinned: false,
    priority: "NORMAL",
    status: "DRAFT",
    scheduledAt: null,
    publishedAt: null,
    expiresAt: null,
  }),
  announcementImage: () => ({ order: 0, uploadedAt: new Date() }),
  announcementAttachment: () => ({ uploadedAt: new Date() }),
  announcementRead: () => ({ readAt: new Date() }),
  notification: () => ({ link: null, read: false }),
  studentAchievement: () => ({ earnedAt: new Date() }),
  activityLog: () => ({ metadata: null, ipAddress: null }),
};

const CASCADE_CHILDREN: Record<string, string[]> = {
  user: ["studentProfile", "teacherProfile", "notifications", "activityLogs", "announcementsRead", "sessions"],
  studentProfile: [
    "enrollments",
    "submissions",
    "progress",
    "achievements",
    "submissionComments",
    "lessonAssignments",
    "classJoinRequests",
  ],
  teacherProfile: ["classes", "lessons", "announcements", "gradesGiven"],
  class: ["enrollments", "lessonAssignments", "joinRequests"],
  lesson: ["resources", "pathways", "assignments"],
  lessonPathway: ["submissions", "resources"],
  submission: ["files", "comments", "grade"],
  announcement: ["images", "attachments", "reads"],
};

const COMPOUND_UNIQUE_KEYS = new Set([
  "studentId_classId",
  "lessonPathwayId_studentId",
  "studentId_pathwayId",
  "studentId_achievementId",
  "announcementId_userId",
]);

const DEFAULT_PATHWAYS: RecordMap[] = [
  { id: "pw-spark", name: "Spark", description: "Getting started — orientation and foundational milestones.", icon: "sprout", color: "#22C55E", order: 0, createdAt: new Date(), updatedAt: new Date() },
  { id: "pw-shine", name: "Shine", description: "Leading peers and projects.", icon: "flag", color: "#F59E0B", order: 1, createdAt: new Date(), updatedAt: new Date() },
  { id: "pw-glow", name: "Glow", description: "Community service and outreach.", icon: "heart-handshake", color: "#EC4899", order: 2, createdAt: new Date(), updatedAt: new Date() },
  { id: "pw-radiate", name: "Radiate", description: "Physical and mental wellbeing.", icon: "activity", color: "#06B6D4", order: 3, createdAt: new Date(), updatedAt: new Date() },
  { id: "pw-extension", name: "Extension", description: "Academic excellence and research.", icon: "book-open", color: "#8B5CF6", order: 4, createdAt: new Date(), updatedAt: new Date() },
];

const DEFAULT_ACHIEVEMENTS: RecordMap[] = [
  { id: "ach-1", key: "FIRST_SUBMISSION", name: "First Submission", description: "Submitted your first pathway activity.", icon: "rocket" },
  { id: "ach-2", key: "FIRST_PATHWAY", name: "Completed First Pathway", description: "Completed your first GLOW pathway.", icon: "star" },
  { id: "ach-3", key: "TWO_PATHWAYS", name: "Completed Two Pathways", description: "Met the base GLOW requirement.", icon: "medal" },
  { id: "ach-4", key: "ALL_FIVE", name: "Completed All Five", description: "Completed every GLOW pathway.", icon: "trophy" },
  { id: "ach-5", key: "PERFECT_SCORE", name: "Perfect Score", description: "Scored 100% on a pathway activity.", icon: "sparkles" },
  { id: "ach-6", key: "EXCELLENT_STUDENT", name: "Excellent Student", description: "Maintained an outstanding average.", icon: "award" },
];

function toDateIfPossible(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function compareScalar(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return -1;
  if (b == null) return 1;

  const da = toDateIfPossible(a);
  const db = toDateIfPossible(b);
  if (da && db) return da.getTime() - db.getTime();

  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b));
}

function normalizeWhere(where?: RecordMap): RecordMap | undefined {
  if (!where || typeof where !== "object") return where;
  const normalized: RecordMap = {};
  for (const [k, v] of Object.entries(where)) {
    if (COMPOUND_UNIQUE_KEYS.has(k) && v && typeof v === "object" && !Array.isArray(v)) {
      Object.assign(normalized, v);
    } else {
      normalized[k] = v;
    }
  }
  return normalized;
}

function createMockPrisma(): PrismaClient {
  console.warn("[AI Studio] Database not connected — using in-memory relational store");
  const tables = new Map<string, RecordMap[]>([
    ["pathway", DEFAULT_PATHWAYS.map((p) => ({ ...p }))],
    ["achievement", DEFAULT_ACHIEVEMENTS.map((a) => ({ ...a }))],
  ]);

  const getTable = (name: string): RecordMap[] => {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name)!;
  };

  const matchesScalarFilter = (val: unknown, filter: RecordMap): boolean => {
    const insensitive = filter.mode === "insensitive";
    for (const [op, target] of Object.entries(filter)) {
      if (op === "mode" || target === undefined) continue;
      if (op === "equals") {
        if (target === null) {
          if (val !== null && val !== undefined) return false;
        } else if (insensitive && typeof val === "string" && typeof target === "string") {
          if (val.toLowerCase() !== target.toLowerCase()) return false;
        } else if (target instanceof Date || val instanceof Date) {
          const d1 = toDateIfPossible(val);
          const d2 = toDateIfPossible(target);
          if (!d1 || !d2 || d1.getTime() !== d2.getTime()) return false;
        } else if (val !== target) {
          return false;
        }
      } else if (op === "not") {
        if (target === null) {
          if (val === null || val === undefined) return false;
        } else if (typeof target === "object" && !Array.isArray(target) && !(target instanceof Date)) {
          if (matchesScalarFilter(val, target)) return false;
        } else if (val === target) {
          return false;
        }
      } else if (op === "in") {
        if (!Array.isArray(target) || !target.includes(val)) return false;
      } else if (op === "notIn") {
        if (Array.isArray(target) && target.includes(val)) return false;
      } else if (op === "contains") {
        if (val == null) return false;
        const haystack = String(val);
        const needle = String(target);
        if (insensitive) {
          if (!haystack.toLowerCase().includes(needle.toLowerCase())) return false;
        } else if (!haystack.toLowerCase().includes(needle.toLowerCase())) {
          return false;
        }
      } else if (op === "startsWith") {
        if (val == null) return false;
        const haystack = String(val);
        const needle = String(target);
        if (!haystack.toLowerCase().startsWith(needle.toLowerCase())) return false;
      } else if (op === "endsWith") {
        if (val == null) return false;
        const haystack = String(val);
        const needle = String(target);
        if (!haystack.toLowerCase().endsWith(needle.toLowerCase())) return false;
      } else if (op === "gt") {
        if (val == null || compareScalar(val, target) <= 0) return false;
      } else if (op === "gte") {
        if (val == null || compareScalar(val, target) < 0) return false;
      } else if (op === "lt") {
        if (val == null || compareScalar(val, target) >= 0) return false;
      } else if (op === "lte") {
        if (val == null || compareScalar(val, target) > 0) return false;
      }
    }
    return true;
  };

  const getRelatedRows = (modelName: string, row: RecordMap, relName: string): RecordMap[] => {
    const rel = RELATIONS[modelName]?.[relName];
    if (!rel) return [];
    const keyVal = row[rel.localKey];
    if (keyVal === null || keyVal === undefined) return [];
    return getTable(rel.target).filter((candidate) => candidate[rel.foreignKey] === keyVal);
  };

  const matchesWhere = (modelName: string, row: RecordMap, rawWhere?: RecordMap): boolean => {
    const where = normalizeWhere(rawWhere);
    if (!where) return true;
    return Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true;
      if (k === "AND") {
        return Array.isArray(v) ? v.every((sub) => matchesWhere(modelName, row, sub)) : matchesWhere(modelName, row, v);
      }
      if (k === "OR") {
        return Array.isArray(v) ? v.some((sub) => matchesWhere(modelName, row, sub)) : true;
      }
      if (k === "NOT") {
        return Array.isArray(v) ? !v.some((sub) => matchesWhere(modelName, row, sub)) : !matchesWhere(modelName, row, v);
      }

      const rel = RELATIONS[modelName]?.[k];
      if (rel) {
        if (rel.type === "hasMany") {
          const children = getRelatedRows(modelName, row, k);
          if (v && typeof v === "object") {
            if ("some" in v && !children.some((c) => matchesWhere(rel.target, c, v.some))) return false;
            if ("none" in v && children.some((c) => matchesWhere(rel.target, c, v.none))) return false;
            if ("every" in v && !children.every((c) => matchesWhere(rel.target, c, v.every))) return false;
          }
          return true;
        }
        // belongsTo or hasOne
        const related = getRelatedRows(modelName, row, k)[0] ?? null;
        if (v === null) return related === null;
        if (v && typeof v === "object") {
          if ("is" in v) {
            return v.is === null ? related === null : related !== null && matchesWhere(rel.target, related, v.is);
          }
          if ("isNot" in v) {
            return v.isNot === null ? related !== null : related === null || !matchesWhere(rel.target, related, v.isNot);
          }
          return related !== null && matchesWhere(rel.target, related, v);
        }
        return true;
      }

      const rowVal = row[k];
      if (v === null) return rowVal === null || rowVal === undefined;
      if (v instanceof Date) {
        const d = toDateIfPossible(rowVal);
        return d !== null && d.getTime() === v.getTime();
      }
      if (typeof v === "object" && !Array.isArray(v)) {
        return matchesScalarFilter(rowVal, v);
      }
      return rowVal === v;
    });
  };

  const getOrderField = (modelName: string, row: RecordMap, spec: RecordMap): { value: unknown; dir: "asc" | "desc" } => {
    const entries = Object.entries(spec);
    if (entries.length === 0) return { value: undefined, dir: "asc" };
    const [key, val] = entries[0];
    if (val === "asc" || val === "desc") {
      return { value: row[key], dir: val };
    }
    const rel = RELATIONS[modelName]?.[key];
    if (rel && val && typeof val === "object") {
      const target = getRelatedRows(modelName, row, key)[0];
      if (!target) return { value: undefined, dir: "asc" };
      return getOrderField(rel.target, target, val);
    }
    return { value: row[key], dir: "asc" };
  };

  const sortRows = (modelName: string, rows: RecordMap[], orderBy?: any): RecordMap[] => {
    if (!orderBy) return rows;
    const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
    if (specs.length === 0) return rows;
    return [...rows].sort((a, b) => {
      for (const spec of specs) {
        if (!spec || typeof spec !== "object") continue;
        const ka = getOrderField(modelName, a, spec);
        const kb = getOrderField(modelName, b, spec);
        const cmp = compareScalar(ka.value, kb.value);
        if (cmp !== 0) return ka.dir === "desc" ? -cmp : cmp;
      }
      return 0;
    });
  };

  const computeCount = (modelName: string, row: RecordMap, countSpec: any): RecordMap => {
    const selectSpec = countSpec === true ? {} : countSpec?.select ?? countSpec ?? {};
    const counts: RecordMap = {};
    for (const [relName, enabled] of Object.entries(selectSpec)) {
      if (!enabled) continue;
      counts[relName] = getRelatedRows(modelName, row, relName).length;
    }
    return counts;
  };

  const hydrateRelation = (modelName: string, row: RecordMap, relName: string, spec: any): any => {
    const rel = RELATIONS[modelName]?.[relName];
    if (!rel) return row[relName] ?? null;
    const nestedArgs = spec === true ? {} : spec;
    if (rel.type === "hasMany") {
      let children = getRelatedRows(modelName, row, relName);
      if (nestedArgs?.where) {
        children = children.filter((c) => matchesWhere(rel.target, c, nestedArgs.where));
      }
      if (nestedArgs?.orderBy) {
        children = sortRows(rel.target, children, nestedArgs.orderBy);
      }
      if (typeof nestedArgs?.skip === "number") {
        children = children.slice(nestedArgs.skip);
      }
      if (typeof nestedArgs?.take === "number") {
        children = children.slice(0, nestedArgs.take);
      }
      return children.map((c) => hydrateRow(rel.target, c, nestedArgs));
    }
    const targetRow = getRelatedRows(modelName, row, relName)[0] ?? null;
    if (!targetRow) return null;
    if (nestedArgs?.where && !matchesWhere(rel.target, targetRow, nestedArgs.where)) return null;
    return hydrateRow(rel.target, targetRow, nestedArgs);
  };

  const hydrateRow = (modelName: string, row: RecordMap, args?: any): RecordMap => {
    if (args?.select) {
      const selected: RecordMap = {};
      for (const [key, spec] of Object.entries(args.select)) {
        if (!spec) continue;
        if (key === "_count") {
          selected._count = computeCount(modelName, row, spec);
        } else if (RELATIONS[modelName]?.[key]) {
          selected[key] = hydrateRelation(modelName, row, key, spec);
        } else {
          selected[key] = row[key] !== undefined ? row[key] : null;
        }
      }
      return selected;
    }

    const hydrated: RecordMap = { ...row };
    if (args?.include) {
      for (const [key, spec] of Object.entries(args.include)) {
        if (!spec) continue;
        if (key === "_count") {
          hydrated._count = computeCount(modelName, row, spec);
        } else if (RELATIONS[modelName]?.[key]) {
          hydrated[key] = hydrateRelation(modelName, row, key, spec);
        }
      }
    }
    return hydrated;
  };

  const createRecord = (modelName: string, rawData: RecordMap): RecordMap => {
    const defaults = MODEL_DEFAULTS[modelName]?.() ?? {};
    const rels = RELATIONS[modelName] ?? {};
    const scalarData: RecordMap = {};
    const nestedCreates: Array<{ rel: RelationDef; items: RecordMap[] }> = [];

    for (const [key, val] of Object.entries(rawData)) {
      const rel = rels[key];
      if (rel && val && typeof val === "object" && ("create" in val || "createMany" in val)) {
        const rawCreate = "create" in val ? val.create : val.createMany?.data;
        const items = Array.isArray(rawCreate) ? rawCreate : rawCreate ? [rawCreate] : [];
        if (items.length > 0) {
          nestedCreates.push({ rel, items });
        }
        continue;
      }
      if (val !== undefined) {
        scalarData[key] = val;
      }
    }

    const now = new Date();
    const record: RecordMap = {
      ...defaults,
      id: scalarData.id ?? crypto.randomUUID(),
      createdAt: scalarData.createdAt ?? now,
      updatedAt: scalarData.updatedAt ?? now,
      ...scalarData,
    };

    getTable(modelName).push(record);

    for (const { rel, items } of nestedCreates) {
      for (const item of items) {
        createRecord(rel.target, {
          ...item,
          [rel.foreignKey]: record[rel.localKey],
        });
      }
    }

    return record;
  };

  const deleteCascade = (modelName: string, row: RecordMap) => {
    const childRels = CASCADE_CHILDREN[modelName] ?? [];
    for (const relName of childRels) {
      const rel = RELATIONS[modelName]?.[relName];
      if (!rel) continue;
      const targetRows = getTable(rel.target);
      const matching = targetRows.filter((t) => t[rel.foreignKey] === row[rel.localKey]);
      if (matching.length > 0) {
        tables.set(
          rel.target,
          targetRows.filter((t) => t[rel.foreignKey] !== row[rel.localKey])
        );
        for (const child of matching) {
          deleteCascade(rel.target, child);
        }
      }
    }
  };

  const makeModelDelegate = (modelName: string) => ({
    findMany: async (args?: any) => {
      let rows = getTable(modelName).filter((r) => matchesWhere(modelName, r, args?.where));
      if (args?.orderBy) rows = sortRows(modelName, rows, args.orderBy);
      if (typeof args?.skip === "number") rows = rows.slice(args.skip);
      if (typeof args?.take === "number") rows = rows.slice(0, args.take);
      return rows.map((r) => hydrateRow(modelName, r, args));
    },
    findFirst: async (args?: any) => {
      let rows = getTable(modelName).filter((r) => matchesWhere(modelName, r, args?.where));
      if (args?.orderBy) rows = sortRows(modelName, rows, args.orderBy);
      const found = rows[0] ?? null;
      return found ? hydrateRow(modelName, found, args) : null;
    },
    findUnique: async (args?: any) => {
      const found = getTable(modelName).find((r) => matchesWhere(modelName, r, args?.where)) ?? null;
      return found ? hydrateRow(modelName, found, args) : null;
    },
    count: async (args?: any) => {
      return getTable(modelName).filter((r) => matchesWhere(modelName, r, args?.where)).length;
    },
    create: async (args?: any) => {
      const record = createRecord(modelName, args?.data ?? {});
      return hydrateRow(modelName, record, args);
    },
    createMany: async (args?: any) => {
      const items = Array.isArray(args?.data) ? args.data : [];
      for (const item of items) {
        createRecord(modelName, item);
      }
      return { count: items.length };
    },
    update: async (args?: any) => {
      const rows = getTable(modelName);
      const idx = rows.findIndex((r) => matchesWhere(modelName, r, args?.where));
      if (idx === -1) {
        const fallback = createRecord(modelName, { ...(normalizeWhere(args?.where) ?? {}), ...(args?.data ?? {}) });
        return hydrateRow(modelName, fallback, args);
      }
      const updates: RecordMap = {};
      for (const [k, v] of Object.entries(args?.data ?? {})) {
        if (v !== undefined) updates[k] = v;
      }
      rows[idx] = { ...rows[idx], ...updates, updatedAt: new Date() };
      return hydrateRow(modelName, rows[idx], args);
    },
    updateMany: async (args?: any) => {
      const rows = getTable(modelName);
      let count = 0;
      const updates: RecordMap = {};
      for (const [k, v] of Object.entries(args?.data ?? {})) {
        if (v !== undefined) updates[k] = v;
      }
      for (let i = 0; i < rows.length; i++) {
        if (matchesWhere(modelName, rows[i], args?.where)) {
          rows[i] = { ...rows[i], ...updates, updatedAt: new Date() };
          count++;
        }
      }
      return { count };
    },
    upsert: async (args?: any) => {
      const rows = getTable(modelName);
      const idx = rows.findIndex((r) => matchesWhere(modelName, r, args?.where));
      if (idx !== -1) {
        const updates: RecordMap = {};
        for (const [k, v] of Object.entries(args?.update ?? {})) {
          if (v !== undefined) updates[k] = v;
        }
        rows[idx] = { ...rows[idx], ...updates, updatedAt: new Date() };
        return hydrateRow(modelName, rows[idx], args);
      }
      const created = createRecord(modelName, args?.create ?? {});
      return hydrateRow(modelName, created, args);
    },
    delete: async (args?: any) => {
      const rows = getTable(modelName);
      const idx = rows.findIndex((r) => matchesWhere(modelName, r, args?.where));
      if (idx !== -1) {
        const [removed] = rows.splice(idx, 1);
        deleteCascade(modelName, removed);
        return removed;
      }
      return {};
    },
    deleteMany: async (args?: any) => {
      const rows = getTable(modelName);
      const removed = rows.filter((r) => matchesWhere(modelName, r, args?.where));
      const remaining = rows.filter((r) => !matchesWhere(modelName, r, args?.where));
      tables.set(modelName, remaining);
      for (const r of removed) {
        deleteCascade(modelName, r);
      }
      return { count: removed.length };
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

function isDbConnectionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: string; message?: string };
  if (e.name === "PrismaClientInitializationError" || e.name === "PrismaClientRustPanicError") return true;
  if (typeof e.code === "string" && /^P10\d{2}$/.test(e.code)) return true;
  const msg = String(e.message ?? "");
  return (
    msg.includes("Can't reach database server") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("ENOTFOUND") ||
    msg.includes("EAI_AGAIN") ||
    msg.includes("Connection terminated") ||
    msg.includes("Server has closed the connection") ||
    msg.includes("Error querying the database") ||
    msg.includes("Environment variable not found: DATABASE_URL")
  );
}

function isMissingGlowColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string };
  if (e.code === "P2022") return true;
  const msg = String(e.message ?? "");
  return (msg.includes("submissionMode") || msg.includes("textResponse")) && msg.includes("does not exist");
}

// Persist singleton across Next.js route/page bundles in both dev and production
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  mockPrisma: PrismaClient | undefined;
  useMockFallback: boolean | undefined;
  glowColumnsSynced: boolean | undefined;
};

function getMockPrisma(): PrismaClient {
  if (!globalForPrisma.mockPrisma) {
    globalForPrisma.mockPrisma = createMockPrisma();
  }
  return globalForPrisma.mockPrisma;
}

async function ensureGlowColumns(realClient: PrismaClient): Promise<void> {
  if (globalForPrisma.glowColumnsSynced) return;
  try {
    await realClient.$executeRawUnsafe(
      `ALTER TABLE "lesson_pathways" ADD COLUMN IF NOT EXISTS "submissionMode" TEXT NOT NULL DEFAULT 'BOTH';`
    );
    await realClient.$executeRawUnsafe(
      `ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "textResponse" TEXT;`
    );
    globalForPrisma.glowColumnsSynced = true;
  } catch (syncErr) {
    console.warn("[Trackly] Could not auto-add GLOW columns:", syncErr);
  }
}

function createResilientPrisma(): PrismaClient {
  const dbUrl = (process.env.DATABASE_URL ?? "").trim();
  if (!dbUrl || dbUrl === "-") {
    return getMockPrisma();
  }

  let realClient: PrismaClient;
  try {
    realClient = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    });
  } catch {
    return getMockPrisma();
  }

  const wrapDelegate = (modelName: string): any => {
    return new Proxy(
      {},
      {
        get(_, method: string) {
          return async (...args: any[]) => {
            if (globalForPrisma.useMockFallback) {
              return (getMockPrisma() as any)[modelName][method](...args);
            }
            try {
              return await (realClient as any)[modelName][method](...args);
            } catch (err) {
              if (isDbConnectionError(err)) {
                console.warn("[AI Studio] Database unreachable — switching to in-memory store");
                globalForPrisma.useMockFallback = true;
                return (getMockPrisma() as any)[modelName][method](...args);
              }
              if (isMissingGlowColumnError(err) && !globalForPrisma.glowColumnsSynced) {
                await ensureGlowColumns(realClient);
                return await (realClient as any)[modelName][method](...args);
              }
              throw err;
            }
          };
        },
      }
    );
  };

  const resilient: any = new Proxy(
    {},
    {
      get(_, prop: string) {
        if (prop === "$connect" || prop === "$disconnect") {
          return async () => {
            if (globalForPrisma.useMockFallback) return;
            try {
              await (realClient as any)[prop]();
            } catch (err) {
              if (isDbConnectionError(err)) {
                globalForPrisma.useMockFallback = true;
                return;
              }
              throw err;
            }
          };
        }
        if (prop === "$executeRawUnsafe" || prop === "$queryRawUnsafe") {
          return async (...args: any[]) => {
            if (globalForPrisma.useMockFallback) return 0;
            try {
              return await (realClient as any)[prop](...args);
            } catch (err) {
              if (isDbConnectionError(err)) {
                globalForPrisma.useMockFallback = true;
                return 0;
              }
              throw err;
            }
          };
        }
        if (prop === "$transaction") {
          return async (arg: any) => {
            if (globalForPrisma.useMockFallback) {
              return (getMockPrisma() as any).$transaction(arg);
            }
            try {
              if (typeof arg === "function") {
                return await realClient.$transaction((tx) => arg(tx));
              }
              return await realClient.$transaction(arg);
            } catch (err) {
              if (isDbConnectionError(err)) {
                globalForPrisma.useMockFallback = true;
                return (getMockPrisma() as any).$transaction(arg);
              }
              if (isMissingGlowColumnError(err) && !globalForPrisma.glowColumnsSynced) {
                await ensureGlowColumns(realClient);
                return typeof arg === "function"
                  ? await realClient.$transaction((tx) => arg(tx))
                  : await realClient.$transaction(arg);
              }
              throw err;
            }
          };
        }
        return wrapDelegate(String(prop));
      },
    }
  );

  return resilient as PrismaClient;
}

export const prisma = globalForPrisma.prisma ?? createResilientPrisma();
globalForPrisma.prisma = prisma;
