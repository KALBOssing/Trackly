import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export async function getCurrentUser() {
  try {
    const session = await getServerSession(authOptions);
    return session?.user ?? null;
  } catch {
    return null;
  }
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // JWT sessions aren't re-validated against the DB automatically, so a
  // suspension or reset/deletion wouldn't take effect until the token expires
  // without this check on every protected page load.
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      suspended: true,
      studentProfile: { select: { id: true } },
      teacherProfile: { select: { id: true } },
    },
  });
  if (!dbUser) redirect("/login?expired=1");
  if (dbUser.suspended) redirect("/login?suspended=1");

  return {
    ...user,
    studentProfileId: user.studentProfileId ?? dbUser.studentProfile?.id,
    teacherProfileId: user.teacherProfileId ?? dbUser.teacherProfile?.id,
  };
}

export async function requireRole(role: "STUDENT" | "TEACHER") {
  const user = await requireUser();
  if (user.role !== role) redirect("/dashboard");
  if (role === "TEACHER" && !user.teacherProfileId) redirect("/login?expired=1");
  if (role === "STUDENT" && !user.studentProfileId) redirect("/login?expired=1");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (!user.isAdmin) redirect("/dashboard");
  return user;
}
