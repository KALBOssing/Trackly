import Link from "next/link";
import { requireRole } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { Topbar } from "@/components/layout/topbar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { CompletionBarChart } from "@/components/charts/completion-bar-chart";
import { GradeSubmissionDialog } from "@/features/lessons/grade-submission-dialog";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { CountUp } from "@/components/motion/count-up";
import { formatDateTime, initials } from "@/lib/utils";
import {
  Users,
  BookOpenCheck,
  ClipboardList,
  Clock,
  FileEdit,
  CalendarClock,
  Megaphone,
  Paperclip,
  ArrowUpRight,
} from "lucide-react";

const submissionStatusStyles: Record<string, string> = {
  DRAFT: "bg-secondary text-muted-foreground",
  SUBMITTED: "bg-primary/10 text-primary",
  LATE: "bg-destructive/10 text-destructive",
  REVIEWED: "bg-accent text-accent-foreground",
  GRADED: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
  RETURNED: "bg-secondary text-muted-foreground",
};

export default async function TeacherDashboardPage() {
  const user = await requireRole("TEACHER");
  const teacherProfileId = user.teacherProfileId!;

  const [
    totalStudents,
    totalClasses,
    totalLessons,
    publishedLessons,
    scheduledLessons,
    draftLessons,
    totalAnnouncements,
    pendingReviews,
    lateSubmissions,
    pathways,
    recentSubmissions,
  ] = await Promise.all([
    prisma.studentProfile.count({ where: { enrollments: { some: { class: { teacherId: teacherProfileId } } } } }),
    prisma.class.count({ where: { teacherId: teacherProfileId } }),
    prisma.lesson.count({ where: { teacherId: teacherProfileId } }),
    prisma.lesson.count({ where: { teacherId: teacherProfileId, status: "PUBLISHED" } }),
    prisma.lesson.count({ where: { teacherId: teacherProfileId, status: "SCHEDULED" } }),
    prisma.lesson.count({ where: { teacherId: teacherProfileId, status: "DRAFT" } }),
    prisma.announcement.count({ where: { teacherId: teacherProfileId } }),
    prisma.submission.count({
      where: { lessonPathway: { lesson: { teacherId: teacherProfileId } }, status: "SUBMITTED" },
    }),
    prisma.submission.count({
      where: { lessonPathway: { lesson: { teacherId: teacherProfileId } }, isLate: true },
    }),
    prisma.pathway.findMany({
      include: {
        progress: {
          where: { student: { enrollments: { some: { class: { teacherId: teacherProfileId } } } } },
        },
      },
    }),
    prisma.submission.findMany({
      where: {
        lessonPathway: { lesson: { teacherId: teacherProfileId } },
        status: { not: "DRAFT" },
      },
      include: {
        student: { include: { user: true } },
        lessonPathway: { include: { pathway: true, lesson: true } },
        files: true,
        grade: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 15,
    }),
  ]);

  const chartData = pathways.map((pw) => ({
    name: pw.name,
    percentage:
      pw.progress.length > 0
        ? Math.round(pw.progress.reduce((s, p) => s + p.completionPercentage, 0) / pw.progress.length)
        : 0,
  }));

  const stats = [
    { label: "Total Students", value: totalStudents, icon: Users },
    { label: "Total Classes", value: totalClasses, icon: BookOpenCheck },
    { label: "Total Lessons", value: totalLessons, icon: ClipboardList },
    { label: "Published Lessons", value: publishedLessons, icon: BookOpenCheck },
    { label: "Scheduled Lessons", value: scheduledLessons, icon: CalendarClock },
    { label: "Draft Lessons", value: draftLessons, icon: FileEdit },
    { label: "Announcements", value: totalAnnouncements, icon: Megaphone },
    { label: "Pending Grading", value: pendingReviews, icon: Clock },
  ];

  return (
    <>
      <Topbar title="Teacher Dashboard" name={user.name ?? "Teacher"} />
      <div className="space-y-6 p-6">
        <Stagger onMount stagger={0.05} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <StaggerItem key={s.label}>
              <Card className="card-interactive h-full">
                <CardContent className="flex items-center justify-between pt-6">
                  <div>
                    <p className="text-sm text-muted-foreground">{s.label}</p>
                    <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                      <CountUp value={s.value} />
                    </p>
                  </div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-accent">
                    <s.icon className="h-5 w-5 text-primary" />
                  </div>
                </CardContent>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>

        <Stagger onMount delay={0.3} className="grid gap-6 lg:grid-cols-3">
          <StaggerItem className="lg:col-span-2">
            <Card className="h-full">
              <CardHeader>
                <CardTitle>Pathway Completion</CardTitle>
                <CardDescription>Average completion across your students, by pathway</CardDescription>
              </CardHeader>
              <CardContent>
                <CompletionBarChart data={chartData} />
              </CardContent>
            </Card>
          </StaggerItem>

          <StaggerItem>
            <Card className="h-full">
              <CardHeader>
                <CardTitle>Late Submissions</CardTitle>
                <CardDescription>Across all your lessons</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="font-display text-4xl font-bold tabular-nums text-destructive">
                  <CountUp value={lateSubmissions} />
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  Review student answers below or open Lessons for full details.
                </p>
              </CardContent>
            </Card>
          </StaggerItem>
        </Stagger>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>Recent GLOW Pathways Student Answers</CardTitle>
              <CardDescription>
                Latest written responses and file submissions across your lessons
              </CardDescription>
            </div>
            <Link
              href="/lessons"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-primary hover:underline"
            >
              All lessons <ArrowUpRight className="h-4 w-4" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentSubmissions.map((s) => (
              <div key={s.id} className="rounded-md border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold">
                      {initials(s.student.user.firstName, s.student.user.lastName)}
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold">
                        {s.student.user.firstName} {s.student.user.lastName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <Link
                          href={`/lessons/${s.lessonPathway.lessonId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {s.lessonPathway.lesson.title}
                        </Link>
                        {" · "}
                        <span>{s.lessonPathway.pathway.name}</span>
                        {" · "}
                        <span>{s.submittedAt ? formatDateTime(s.submittedAt) : formatDateTime(s.updatedAt)}</span>
                        {s.grade && (
                          <>
                            {" · "}
                            <span className="font-medium tabular-nums text-foreground">
                              {s.grade.score}/{s.lessonPathway.points}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-medium ${submissionStatusStyles[s.status] ?? ""}`}
                    >
                      {s.status}
                    </span>
                    <GradeSubmissionDialog
                      submissionId={s.id}
                      studentName={s.student.user.firstName}
                      maxScore={s.lessonPathway.points}
                      existingScore={s.grade?.score}
                      existingFeedback={s.grade?.feedback}
                      existingFeedbackFileUrl={s.grade?.feedbackFileUrl}
                    />
                  </div>
                </div>

                {s.textResponse && (
                  <div className="mt-3 whitespace-pre-wrap rounded-md border border-border bg-secondary/40 p-3 text-sm leading-relaxed">
                    {s.textResponse}
                  </div>
                )}

                {s.files.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {s.files.map((f) => (
                      <a
                        key={f.id}
                        href={f.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-primary hover:bg-secondary/50 hover:underline"
                      >
                        <Paperclip className="h-3.5 w-3.5" />
                        {f.fileName}
                      </a>
                    ))}
                  </div>
                )}

                {!s.textResponse && s.files.length === 0 && (
                  <p className="mt-2 text-xs text-muted-foreground">Submitted without text or file attachments.</p>
                )}
              </div>
            ))}

            {recentSubmissions.length === 0 && (
              <p className="py-4 text-sm text-muted-foreground">
                No student pathway answers submitted yet. Once students submit text responses or files on a lesson, they will appear here.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
