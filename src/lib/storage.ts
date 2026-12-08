import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ALLOWED_FILE_TYPES, MAX_UPLOAD_BYTES } from "@/lib/validations/academic";

// Trailing slashes or stray whitespace in SUPABASE_URL (easy to introduce
// when copy-pasting from Supabase's dashboard) produce malformed request
// paths and surface as a cryptic "PGRST125: Invalid path specified in
// request URL" error. Strip both defensively so a copy-paste slip doesn't
// break every upload.
const rawSupabaseUrl = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const rawSupabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();

const hasValidSupabase =
  /^https?:\/\//.test(rawSupabaseUrl) &&
  !rawSupabaseUrl.includes("your-project") &&
  rawSupabaseServiceKey.length > 0 &&
  rawSupabaseServiceKey !== "-" &&
  !rawSupabaseServiceKey.startsWith("your-");

if (!hasValidSupabase) {
  console.warn(
    "[AI Studio] Supabase storage not configured — using in-memory upload mock."
  );
}

export const supabaseAdmin: SupabaseClient | null = hasValidSupabase
  ? createClient(rawSupabaseUrl, rawSupabaseServiceKey, {
      auth: { persistSession: false },
    })
  : null;

export const BUCKET = "trackly-uploads";

// In-memory fallback when Supabase is not configured
const mockStore = new Map<string, { dataUrl: string }>();

export function assertValidUpload(file: { type: string; size: number }) {
  if (!ALLOWED_FILE_TYPES.includes(file.type)) {
    throw new Error("Unsupported file type");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds the 100MB upload limit");
  }
}

export async function uploadFile(path: string, file: Buffer, contentType: string) {
  if (!supabaseAdmin) {
    const dataUrl = `data:${contentType};base64,${file.toString("base64")}`;
    mockStore.set(path, { dataUrl });
    return dataUrl;
  }

  const { error } = await supabaseAdmin.storage.from(BUCKET).upload(path, file, {
    contentType,
    upsert: false,
  });
  if (error) throw error;

  const { data } = supabaseAdmin.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function deleteFile(path: string) {
  if (!supabaseAdmin) {
    mockStore.delete(path);
    return;
  }

  const { error } = await supabaseAdmin.storage.from(BUCKET).remove([path]);
  if (error) throw error;
}
