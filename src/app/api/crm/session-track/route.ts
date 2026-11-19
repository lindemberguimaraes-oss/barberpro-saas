import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth-guard";
import { createClient } from "@/lib/supabase/server";
import { logAuditEvent, parseDeviceLabel } from "@/lib/audit";

export async function POST(request: Request) {
  const auth = await requireStaff();
  if (!auth.ok) return auth.response;

  let isLogin = false;
  try {
    const body = (await request.json()) as { isLogin?: boolean };
    isLogin = Boolean(body?.isLogin);
  } catch {
    // Empty body is valid
  }

  const userAgent = request.headers.get("user-agent");
  const deviceLabel = parseDeviceLabel(userAgent);
  const supabase = await createClient();

  const { error: rpcError } = await supabase.rpc("record_my_session", {
    p_device: deviceLabel,
  });

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 400 });
  }

  if (isLogin) {
    await logAuditEvent({
      supabase,
      actor: auth.profile,
      action: "LOGIN",
      entity: "auth",
      entityId: auth.profile.id,
      summary: `${auth.profile.full_name} acessou o sistema (${deviceLabel})`,
      details: { device: deviceLabel },
      userAgent,
    });
  }

  return NextResponse.json({ ok: true, device: deviceLabel });
}
