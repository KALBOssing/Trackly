import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { lessonUpdateSchema } from "@/lib/validations/academic";
import { z } from "zod";

import { sendNewLessonEmail } from "@/lib/email";

async function resolveTeacherProfileId(user: { id?: string; teacherProfileId?: string }) {
  if (!user.id) return null;
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { suspended: true, teacherProfile: { select: { id: true } } },
  });
  if (!dbUser || dbUser.suspended) return null;
  return user.teacherProfileId ?? dbUser.teacherProfile?.id ?? null;
}

async function getOwnedLesson(id: string, teacherProfileId: string) {
  return prisma.lesson.findFirst({ where: { id, teacherId: teacherProfileId } });
}

// Edit a lesson's own fields (schedule, metadata, status). Class/student
// targeting and the pathway list are managed by their own endpoints.
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== "TEACHER") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const teacherProfileId = await resolveTeacherProfileId(session.user);
    if (!teacherProfileId) {
      return NextResponse.json({ error: "Your session expired. Please sign in again." }, { status: 401 });
    }

    const existing = await getOwnedLesson(params.id, teacherProfileId);
    if (!existing) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });

    const parsed = lessonUpdateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      const firstIssue = parsed.error.errors[0]?.message ?? "Invalid input";
      return NextResponse.json({ error: firstIssue, issues: parsed.error.flatten() }, { status: 400 });
    }

    const data = { ...parsed.data } as Record<string, unknown>;
    if (data.status === "PUBLISHED" && data.publishAt) {
      // A publishAt in the future overrides an explicit PUBLISHED status —
      // the scheduler is what should flip it live.
      data.status = "SCHEDULED";
    }
    if (data.status === "PUBLISHED" && !existing.publishedAt) {
      data.publishedAt = new Date();
    }

    const updated = await prisma.lesson.update({
      where: { id: existing.id },
      data,
    });

    try {
      await prisma.activityLog.create({
        data: { userId: session.user.id, action: "LESSON_EDITED", metadata: { lessonId: updated.id } },
      });
    } catch (logErr) {
      console.warn("[PATCH /api/lessons] activityLog failed:", logErr);
    }

    if (existing.status !== "PUBLISHED" && updated.status === "PUBLISHED") {
      try {
        const assignments = await prisma.lessonAssignment.findMany({
          where: { lessonId: updated.id },
          select: { classId: true, studentId: true },
        });
        const classIds = assignments.map((a) => a.classId).filter((id): id is string => Boolean(id));
        const studentIds = assignments.map((a) => a.studentId).filter((id): id is string => Boolean(id));
        if (classIds.length > 0 || studentIds.length > 0) {
          const recipients = await prisma.studentProfile.findMany({
            where: {
              OR: [
                ...(classIds.length > 0 ? [{ enrollments: { some: { classId: { in: classIds } } } }] : []),
                ...(studentIds.length > 0 ? [{ id: { in: studentIds } }] : []),
              ],
            },
            include: { user: true },
          });
          const validRecipients = recipients.filter((s) => s.user);
          if (validRecipients.length > 0) {
            await prisma.notification.createMany({
              data: validRecipients.map((s) => ({
                userId: s.user.id,
                type: "NEW_LESSON" as const,
                title: "New lesson posted",
                body: `"${updated.title}" has been posted to you.`,
                link: `/lessons/${updated.id}`,
              })),
            });
            await Promise.all(
              validRecipients
                .filter((s) => s.user.notificationsOptIn)
                .map((s) => sendNewLessonEmail(s.user.email, updated.title, updated.id, updated.dueDate))
            );
          }
        }
      } catch (notifyErr) {
        console.warn("[PATCH /api/lessons] notifications failed:", notifyErr);
      }
    }

    return NextResponse.json({ lesson: updated });
  } catch (err) {
    console.error("[PATCH /api/lessons/[id]] failed:", err);
    return NextResponse.json({ error: "Failed to save lesson. Please try again." }, { status: 500 });
  }
}

// Delete a lesson entirely (and its resources/pathways/submissions/materials via cascade).
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== "TEACHER") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const teacherProfileId = await resolveTeacherProfileId(session.user);
    if (!teacherProfileId) {
      return NextResponse.json({ error: "Your session expired. Please sign in again." }, { status: 401 });
    }

    const existing = await getOwnedLesson(params.id, teacherProfileId);
    if (!existing) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });

    await prisma.lesson.delete({ where: { id: existing.id } });

    try {
      await prisma.activityLog.create({
        data: { userId: session.user.id, action: "LESSON_DELETED", metadata: { lessonId: existing.id, title: existing.title } },
      });
    } catch (logErr) {
      console.warn("[DELETE /api/lessons] activityLog failed:", logErr);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[DELETE /api/lessons/[id]] failed:", err);
    return NextResponse.json({ error: "Failed to delete lesson" }, { status: 500 });
  }
}

const actionSchema = z.object({ action: z.enum(["duplicate", "archive", "unarchive"]) });

// Duplicate or archive/unarchive a lesson.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== "TEACHER") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const teacherProfileId = await resolveTeacherProfileId(session.user);
    if (!teacherProfileId) {
      return NextResponse.json({ error: "Your session expired. Please sign in again." }, { status: 401 });
    }

    const existing = await getOwnedLesson(params.id, teacherProfileId);
    if (!existing) return NextResponse.json({ error: "Lesson not found" }, { status: 404 });

    const parsed = actionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Invalid action" }, { status: 400 });

    if (parsed.data.action === "duplicate") {
      const [pathways, resources] = await Promise.all([
        prisma.lessonPathway.findMany({ where: { lessonId: existing.id } }),
        prisma.lessonResource.findMany({ where: { lessonId: existing.id } }),
      ]);

      const copy = await prisma.lesson.create({
        data: {
          title: `${existing.title} (Copy)`,
          description: existing.description,
          objectives: existing.objectives,
          subject: existing.subject,
          teacherId: existing.teacherId,
          dueDate: existing.dueDate,
          availableAt: existing.availableAt,
          timezone: existing.timezone,
          status: "DRAFT",
          duplicatedFromId: existing.id,
          pathways: {
            create: pathways.map((p) => ({
              pathwayId: p.pathwayId,
              title: p.title,
              instructions: p.instructions,
              requirements: p.requirements,
              rubric: p.rubric,
              points: p.points,
              allowResubmission: p.allowResubmission,
              required: p.required,
              submissionMode: p.submissionMode ?? "BOTH",
              order: p.order,
            })),
          },
          resources: {
            create: resources.map((r) => ({
              fileName: r.fileName,
              fileUrl: r.fileUrl,
              fileType: r.fileType,
              fileSizeBytes: r.fileSizeBytes,
              description: r.description,
              order: r.order,
            })),
          },
        },
      });
      return NextResponse.json({ lesson: copy }, { status: 201 });
    }

    const updated = await prisma.lesson.update({
      where: { id: existing.id },
      data: { status: parsed.data.action === "archive" ? "ARCHIVED" : "DRAFT" },
    });
    return NextResponse.json({ lesson: updated });
  } catch (err) {
    console.error("[POST /api/lessons/[id]] failed:", err);
    return NextResponse.json({ error: "Failed to update lesson" }, { status: 500 });
  }
}
