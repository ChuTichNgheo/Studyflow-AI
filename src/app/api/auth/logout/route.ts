import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { ACTIVE_WORKSPACE_COOKIE } from "@/server/auth/workspace-context";

export async function POST(request: Request) {
  const startedAtMs = Date.now();
  const requestId = getOrCreateRequestId(request);

  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();

    const res = okResponse({ signedOut: true }, { requestId });
    res.cookies.set(ACTIVE_WORKSPACE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return res;
  } catch (err) {
    return errorResponse(err, {
      requestId,
      route: "POST /api/auth/logout",
      startedAtMs,
    });
  }
}
