import { Server } from "socket.io";
import { LIBRARY_CHANGED, SOCKET_PATH } from "../../../shared/realtime.js";
import { dispatchLibraryChange, sessionRoom, userRoom, watchLibrary } from "./library-changes.js";

function connectionError(code) {
  return Object.assign(new Error("Live updates are unavailable."), { data: { code } });
}

export function attachLibrarySocket(server, database, auth, config) {
  const io = new Server(server, {
    path: SOCKET_PATH,
    serveClient: false,
    cors: { origin: config.origin, methods: ["GET", "POST"] },
    allowRequest(req, callback) {
      const origin = req.headers.origin;
      callback(null, origin === undefined || origin === config.origin);
    },
    maxHttpBufferSize: 4096,
  });
  const identities = new WeakMap();
  let available = false;

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (typeof token !== "string" || token.length === 0 || token.length > 2048)
        return next(connectionError("AUTH_REQUIRED"));
      const identity = await auth.socketSession(token);
      if (!available) return next(connectionError("STREAM_UNAVAILABLE"));
      identities.set(socket, { ...identity, token });
      return next();
    } catch {
      return next(connectionError("AUTH_REQUIRED"));
    }
  });

  async function revalidate(socket) {
    const identity = identities.get(socket);
    try {
      if (!socket.connected || !identity || identity.expiresAt <= Date.now()) throw Error();
      const { profile } = await auth.socketSession(identity.token);
      if (socket.connected && profile.role === identity.profile.role) return true;
    } catch {
      // Sessions are verified again before delivering any invalidation.
    }
    socket.disconnect(true);
    return false;
  }

  io.on("connection", (socket) => {
    const { profile, sessionId, expiresAt } = identities.get(socket);
    const rooms = ["library", userRoom(profile._id), sessionRoom(sessionId)];
    if (["librarian", "co_librarian"].includes(profile.role)) rooms.push("staff");
    if (profile.role === "librarian") rooms.push("chief");
    socket.join(rooms);
    // This is a one-way channel. Socket clients never supply room IDs or writes.
    socket.onAny(() => socket.disconnect(true));
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, expiresAt - Date.now()));
    expiry.unref();
    socket.once("disconnect", () => clearTimeout(expiry));
  });

  async function notify(rooms, ...topics) {
    if (!available) return;
    const ids = new Set(rooms.flatMap((room) => [...(io.sockets.adapter.rooms.get(room) ?? [])]));
    await Promise.all(
      [...ids].map(async (id) => {
        const socket = io.sockets.sockets.get(id);
        if (socket && (await revalidate(socket)) && available)
          socket.emit(LIBRARY_CHANGED, { topics });
      }),
    );
  }
  const stop = watchLibrary(
    database.db.db,
    (change) =>
      dispatchLibraryChange(change, database.models, notify, (room) =>
        io.in(room).disconnectSockets(true),
      ),
    (ready) => {
      available = ready;
      if (!ready) io.disconnectSockets(true);
    },
  );
  const sweep = setInterval(() => {
    for (const socket of io.sockets.sockets.values()) void revalidate(socket);
  }, 30_000);
  sweep.unref();

  let closing;
  return {
    close() {
      closing ??= (async () => {
        clearInterval(sweep);
        await stop();
        await io.close();
      })();
      return closing;
    },
  };
}
