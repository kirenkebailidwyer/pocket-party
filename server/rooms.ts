// Render room route. The handler is shared with Netlify; this file only
// plugs in the in-memory store.
import { createRoomsHandler } from "./handlers/rooms.ts";
import { blobs, isResponse, json, readJson, updateJson } from "./util.ts";

export default createRoomsHandler({ blobs, isResponse, json, readJson, updateJson });
