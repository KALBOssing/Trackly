"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function SubmitPathwayButton({
  lessonPathwayId,
  currentStatus,
  initialTextResponse,
  submissionMode = "BOTH",
  allowResubmission = false,
}: {
  lessonPathwayId: string;
  currentStatus: string | null;
  initialTextResponse?: string | null;
  submissionMode?: string;
  allowResubmission?: boolean;
}) {
  const router = useRouter();
  const [textResponse, setTextResponse] = useState(initialTextResponse ?? "");
  const [loading, setLoading] = useState<"SAVE_DRAFT" | "SUBMIT" | null>(null);

  const supportsText = submissionMode !== "FILE";
  const alreadyGraded = currentStatus === "GRADED" && !allowResubmission;

  async function act(action: "SAVE_DRAFT" | "SUBMIT") {
    setLoading(action);
    try {
      const res = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lessonPathwayId,
          action,
          ...(supportsText ? { textResponse } : {}),
        }),
      });
      const raw = await res.text();
      let json: any = null;
      try {
        json = raw ? JSON.parse(raw) : null;
      } catch {
        json = null;
      }
      if (!res.ok) {
        toast.error(json?.error ?? `Something went wrong (${res.status})`);
        return;
      }
      toast.success(action === "SUBMIT" ? "Submitted" : "Draft saved");
      router.refresh();
    } catch {
      toast.error("Network error while saving submission");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="space-y-3">
      {supportsText && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor={`text-answer-${lessonPathwayId}`}>Your Written Answer</Label>
            <span className="text-xs tabular-nums text-muted-foreground">
              {textResponse.length} chars
            </span>
          </div>
          <Textarea
            id={`text-answer-${lessonPathwayId}`}
            rows={4}
            placeholder="Write your GLOW pathway answer, reflection, or response here..."
            value={textResponse}
            onChange={(e) => setTextResponse(e.target.value)}
            disabled={!!loading || alreadyGraded}
          />
          {submissionMode === "BOTH" && (
            <p className="text-xs text-muted-foreground">
              You can submit a written answer, upload files, or both.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={!!loading || alreadyGraded} onClick={() => act("SAVE_DRAFT")}>
          {loading === "SAVE_DRAFT" && <Loader2 className="h-4 w-4 animate-spin" />}
          Save Draft
        </Button>
        <Button disabled={!!loading || alreadyGraded} onClick={() => act("SUBMIT")}>
          {loading === "SUBMIT" && <Loader2 className="h-4 w-4 animate-spin" />}
          {currentStatus && currentStatus !== "DRAFT" ? "Resubmit" : "Submit"}
        </Button>
      </div>
    </div>
  );
}
