// Netlify room route. Same handler as Render, backed by Netlify Blobs.
import type { Context } from "@netlify/functions";
import { createRoomsHandler } from "../../server/handlers/rooms.ts";
import { blobs, isResponse, json, readJson, updateJson } from "./util.ts";

const handle = createRoomsHandler({ blobs, isResponse, json, readJson, updateJson });

export default function handler(req: Request, context: Context): Promise<Response> {
  return handle(req, context);
}
