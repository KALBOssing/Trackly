import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const bodySchema = z.object({
  lessonPathwayId: z.string().min(1),
  action: z.enum(["SAVE_DRAFT", "SUBMIT"]),
  textResponse: z.string().max(20000).optional(),
});

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== "STUDENT") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const dbUser = session.user.id
      ? await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { suspended: true, studentProfile: { select: { id: true } } },
        })
      : null;
    const studentProfileId = dbUser && !dbUser.suspended ? session.user.studentProfileId ?? dbUser.studentProfile?.id : null;
    if (!studentProfileId) {
      return NextResponse.json({ error: "Your session expired. Please sign in again." }, { status: 401 });
    }

    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }

    const lessonPathway = await prisma.lessonPathway.findUnique({
      where: { id: parsed.data.lessonPathwayId },
      include: { lesson: true },
    });
    if (!lessonPathway || lessonPathway.lesson.status !== "PUBLISHED") {
      return NextResponse.json({ error: "Pathway not found" }, { status: 404 });
    }

    // Confirm the student is actually assigned this lesson (by class or individually).
    const enrolled = await prisma.lessonAssignment.findFirst({
      where: {
        lessonId: lessonPathway.lessonId,
        OR: [
          { class: { enrollments: { some: { studentId: studentProfileId } } } },
          { studentId: studentProfileId },
        ],
      },
    });
    if (!enrolled) return NextResponse.json({ error: "Not assigned this lesson" }, { status: 403 });

    const trimmedText = parsed.data.textResponse?.trim();
    const existingSubmission = await prisma.submission.findUnique({
      where: {
        lessonPathwayId_studentId: {
          lessonPathwayId: lessonPathway.id,
          studentId: studentProfileId,
        },
      },
      include: { files: true },
    });

    if (parsed.data.action === "SUBMIT") {
      const mode = lessonPathway.submissionMode ?? "BOTH";
      const fileCount = existingSubmission?.files?.length ?? 0;
      const hasText = Boolean(
        parsed.data.textResponse !== undefined ? trimmedText : existingSubmission?.textResponse?.trim()
      );

      if (mode === "TEXT" && !hasText) {
        return NextResponse.json({ error: "Please write your answer before submitting" }, { status: 400 });
      }
      if (mode === "FILE" && fileCount === 0) {
        return NextResponse.json({ error: "Please upload at least one file before submitting" }, { status: 400 });
      }
      if (mode === "BOTH" && !hasText && fileCount === 0) {
        return NextResponse.json(
          { error: "Please write a text answer or upload a file before submitting" },
          { status: 400 }
        );
      }
    }

    const effectiveDueDate = lessonPathway.dueDateOverride ?? lessonPathway.lesson.dueDate;
    const isLate = parsed.data.action === "SUBMIT" && !!effectiveDueDate && new Date() > effectiveDueDate;

    const textResponseUpdate =
      parsed.data.textResponse !== undefined ? (trimmedText ? parsed.data.textResponse : null) : undefined;

    const submission = await prisma.submission.upsert({
      where: {
        lessonPathwayId_studentId: {
          lessonPathwayId: lessonPathway.id,
          studentId: studentProfileId,
        },
      },
      create: {
        lessonPathwayId: lessonPathway.id,
        studentId: studentProfileId,
        status: parsed.data.action === "SUBMIT" ? (isLate ? "LATE" : "SUBMITTED") : "DRAFT",
        textResponse: trimmedText ? parsed.data.textResponse : null,
        submittedAt: parsed.data.action === "SUBMIT" ? new Date() : null,
        isLate,
      },
      update: {
        status: parsed.data.action === "SUBMIT" ? (isLate ? "LATE" : "SUBMITTED") : "DRAFT",
        ...(textResponseUpdate !== undefined && { textResponse: textResponseUpdate }),
        submittedAt: parsed.data.action === "SUBMIT" ? new Date() : undefined,
        isLate,
      },
    });

    if (parsed.data.action === "SUBMIT") {
      try {
        const teacherUser = await prisma.user.findFirst({
          where: { teacherProfile: { id: lessonPathway.lesson.teacherId } },
          select: { id: true },
        });
        if (teacherUser) {
          await prisma.notification.create({
            data: {
              userId: teacherUser.id,
              type: "SUBMISSION_RECEIVED",
              title: "New submission received",
              body: `${session.user.name ?? "A student"} submitted "${lessonPathway.title}" in "${lessonPathway.lesson.title}".`,
              link: `/lessons/${lessonPathway.lessonId}`,
            },
          });
        }
      } catch (notifyErr) {
        console.warn("[POST /api/submissions] notification failed:", notifyErr);
      }
    }

    return NextResponse.json({ submission });
  } catch (err) {
    console.error("[POST /api/submissions] failed:", err);
    return NextResponse.json({ error: "Failed to save submission. Please try again." }, { status: 500 });
  }
}
