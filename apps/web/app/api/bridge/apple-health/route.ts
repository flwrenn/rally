import { currentUser } from "../../../../lib/current-user";
import { database } from "../../../../lib/database";
import { parseBridgeConfig } from "./config";
import { receiveBridgePost } from "./receive";

export async function POST(request: Request): Promise<Response> {
  const result = parseBridgeConfig(process.env);
  if (!result.ok) {
    // The problems name variables, never their values.
    console.error("The Apple Health bridge is not configured:", result.problems.join("; "));
    return Response.json({ error: "bridge not configured" }, { status: 503 });
  }
  return receiveBridgePost(request, result.config, new Date(), currentUser, () =>
    database(process.env),
  );
}
