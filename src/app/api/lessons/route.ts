import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { lessonSchema } from "@/lib/validations/academic";
import { sendNewLessonEmail } from "@/lib/email";

async function resolveProfileIds(user: { id?: string; teacherProfileId?: string; studentProfileId?: string }) {
  if (!user.id) return { teacherProfileId: null, studentProfileId: null };
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      suspended: true,
      teacherProfile: { select: { id: true } },
      studentProfile: { select: { id: true } },
    },
  });
  if (!dbUser || dbUser.suspended) return { teacherProfileId: null, studentProfileId: null };
  return {
    teacherProfileId: user.teacherProfileId ?? dbUser.teacherProfile?.id ?? null,
    studentProfileId: user.studentProfileId ?? dbUser.studentProfile?.id ?? null,
  };
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { teacherProfileId, studentProfileId } = await resolveProfileIds(session.user);
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") ?? undefined;

    if (session.user.role === "TEACHER") {
      if (!teacherProfileId) return NextResponse.json({ error: "Session expired. Please sign in again." }, { status: 401 });
      const lessons = await prisma.lesson.findMany({
        where: {
          teacherId: teacherProfileId,
          ...(status && { status: status as any }),
        },
        include: {
          pathways: { include: { pathway: true } },
          assignments: { include: { class: true } },
          _count: { select: { pathways: true } },
        },
        orderBy: { updatedAt: "desc" },
      });
      return NextResponse.json({ lessons });
    }

    if (!studentProfileId) return NextResponse.json({ error: "Session expired. Please sign in again." }, { status: 401 });
    // Students only ever see published lessons assigned to their class or to them individually.
    const lessons = await prisma.lesson.findMany({
      where: {
        status: "PUBLISHED",
        assignments: {
          some: {
            OR: [
              { class: { enrollments: { some: { studentId: studentProfileId } } } },
              { studentId: studentProfileId },
            ],
          },
        },
        ...(status && { status: status as any }),
      },
      include: { pathways: { include: { pathway: true } } },
      orderBy: { dueDate: "asc" },
    });
    return NextResponse.json({ lessons });
  } catch (err) {
    console.error("[GET /api/lessons] failed:", err);
    return NextResponse.json({ error: "Failed to load lessons" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== "TEACHER") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { teacherProfileId } = await resolveProfileIds(session.user);
    if (!teacherProfileId) {
      return NextResponse.json(
        { error: "Your session expired. Please sign out and sign in again." },
        { status: 401 }
      );
    }

    const parsed = lessonSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      const firstIssue = parsed.error.errors[0]?.message ?? "Invalid input";
      return NextResponse.json({ error: firstIssue, issues: parsed.error.flatten() }, { status: 400 });
    }
    const data = parsed.data;

    // Ownership check: every selected class must belong to this teacher.
    const ownedClasses = await prisma.class.findMany({
      where: { id: { in: data.classIds }, teacherId: teacherProfileId },
      select: { id: true },
    });
    if (ownedClasses.length !== data.classIds.length) {
      return NextResponse.json({ error: "One or more selected classes were not found" }, { status: 404 });
    }

    const status = data.status === "PUBLISHED" && data.publishAt ? "SCHEDULED" : data.status;

    const pathwayCatalog = await prisma.pathway.findMany({
      where: { id: { in: data.pathways.map((p) => p.pathwayId) } },
      select: { id: true, name: true },
    });
    const pathwayNameById = new Map(pathwayCatalog.map((p) => [p.id, p.name]));

    const lesson = await prisma.lesson.create({
      data: {
        title: data.title,
        description: data.description || null,
        objectives: data.objectives || null,
        subject: data.subject,
        teacherId: teacherProfileId,
        status,
        availableAt: data.availableAt,
        dueDate: data.dueDate,
        publishAt: data.publishAt,
        closeAt: data.closeAt,
        timezone: data.timezone,
        publishedAt: status === "PUBLISHED" ? new Date() : null,
        assignments: {
          create: [
            ...data.classIds.map((classId) => ({ classId })),
            ...data.studentIds.map((studentId) => ({ studentId })),
          ],
        },
        pathways: {
          create: data.pathways.map((p, order) => ({
            pathwayId: p.pathwayId,
            title: p.title || pathwayNameById.get(p.pathwayId) || "Pathway",
            instructions: p.instructions,
            requirements: p.requirements || null,
            rubric: p.rubric || null,
            points: p.points,
            dueDateOverride: p.dueDateOverride,
            allowResubmission: p.allowResubmission,
            required: p.required,
            submissionMode: p.submissionMode,
            order,
            resources: {
              create: p.resources.map((r, rOrder) => ({
                fileName: r.fileName,
                fileUrl: r.fileUrl,
                fileType: r.fileType,
                fileSizeBytes: r.fileSizeBytes,
                order: rOrder,
              })),
            },
          })),
        },
        resources: {
          create: data.resources.map((r, order) => ({
            fileName: r.fileName,
            fileUrl: r.fileUrl,
            fileType: r.fileType,
            fileSizeBytes: r.fileSizeBytes,
            order,
          })),
        },
      },
      include: { pathways: true },
    });

    try {
      await prisma.activityLog.create({
        data: {
          userId: session.user.id,
          action: "LESSON_CREATED",
          metadata: { lessonId: lesson.id, classCount: data.classIds.length },
        },
      });
    } catch (logErr) {
      console.warn("[POST /api/lessons] activityLog failed:", logErr);
    }

    if (status === "PUBLISHED") {
      try {
        const recipients = await prisma.studentProfile.findMany({
          where: {
            OR: [{ enrollments: { some: { classId: { in: data.classIds } } } }, { id: { in: data.studentIds } }],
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
              body: `"${lesson.title}" has been posted to you.`,
              link: `/lessons/${lesson.id}`,
            })),
          });

          await Promise.all(
            validRecipients
              .filter((s) => s.user.notificationsOptIn)
              .map((s) => sendNewLessonEmail(s.user.email, lesson.title, lesson.id, lesson.dueDate))
          );
        }
      } catch (notifyErr) {
        console.warn("[POST /api/lessons] notifications failed:", notifyErr);
      }
    }

    return NextResponse.json({ lesson }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/lessons] failed:", err);
    return NextResponse.json({ error: "Failed to save lesson. Please try again." }, { status: 500 });
  }
}
