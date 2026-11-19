import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuditAction, UserProfile } from "@/types/database";

/**
 * Parses a raw HTTP User-Agent string into a concise human-readable
 * device/OS + browser label (e.g. "Windows • Chrome" or "iPhone (iOS) • Safari").
 */
export function parseDeviceLabel(userAgent: string | null | undefined): string {
  if (!userAgent || !userAgent.trim()) {
    return "Dispositivo desconhecido";
  }

  const ua = userAgent;

  let os = "Sistema desconhecido";
  if (/iPhone/i.test(ua)) {
    os = "iPhone (iOS)";
  } else if (/iPad/i.test(ua)) {
    os = "iPad (iPadOS)";
  } else if (/Android/i.test(ua)) {
    os = "Android";
  } else if (/Windows NT/i.test(ua)) {
    os = "Windows";
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = "macOS";
  } else if (/Linux/i.test(ua)) {
    os = "Linux";
  }

  let browser = "Navegador";
  if (/Edg\//i.test(ua)) {
    browser = "Edge";
  } else if (/OPR\/|Opera/i.test(ua)) {
    browser = "Opera";
  } else if (/Chrome\/|CriOS\//i.test(ua) && !/Edg\//i.test(ua)) {
    browser = "Chrome";
  } else if (/Firefox\/|FxiOS\//i.test(ua)) {
    browser = "Firefox";
  } else if (/Safari\//i.test(ua) && !/Chrome\/|CriOS\//i.test(ua)) {
    browser = "Safari";
  } else if (/curl\//i.test(ua)) {
    browser = "CLI/cURL";
  }

  return `${os} • ${browser}`;
}

export interface LogAuditParams {
  supabase: SupabaseClient;
  actor: Pick<UserProfile, "id" | "full_name" | "role">;
  action: AuditAction | string;
  entity: string;
  entityId?: string | null;
  summary: string;
  details?: Record<string, unknown> | null;
  userAgent?: string | null;
  request?: Request | null;
}

/**
 * Inserts a structured audit entry into `public.audit_logs` using the
 * authenticated staff Supabase client (RLS policy `audit_staff_insert`).
 * Never throws so primary business actions are never blocked by log failures.
 */
export async function logAuditEvent({
  supabase,
  actor,
  action,
  entity,
  entityId = null,
  summary,
  details = null,
  userAgent = null,
  request = null,
}: LogAuditParams): Promise<void> {
  try {
    const rawUa = userAgent ?? request?.headers.get("user-agent") ?? null;
    const deviceInfo = parseDeviceLabel(rawUa);

    const { error } = await supabase.from("audit_logs").insert({
      actor_id: actor.id,
      actor_name: actor.full_name,
      actor_role: actor.role,
      action,
      entity,
      entity_id: entityId,
      summary,
      details: details ?? {},
      device_info: deviceInfo,
    });

    if (error) {
      console.error("[audit] Failed to insert audit_logs:", error.message);
    }
  } catch (err) {
    console.error("[audit] Unexpected error recording audit event:", err);
  }
}
