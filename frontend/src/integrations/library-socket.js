import { io } from "socket.io-client";
import { LIBRARY_CHANGED, SOCKET_PATH } from "../../../shared/realtime.js";
import { socketAccessToken, unauthorized } from "./jwt-auth";

const events = new Set();
const statuses = new Set();
let online = false;
let stopCurrent;

function status(value) {
  online = value;
  for (const listener of statuses) listener(value);
}

export function subscribeLibrary(listener, onStatus) {
  events.add(listener);
  statuses.add(onStatus);
  onStatus(online);
  return () => {
    events.delete(listener);
    statuses.delete(onStatus);
  };
}

// The authenticated shell owns the single connection for this tab.
export function startLibrarySocket(onAuthRequired) {
  stopCurrent?.();
  let stopped = false;
  let retry;
  let authError;
  let refreshRequested = false;
  let refreshAttempted = false;
  const socket = io({
    path: SOCKET_PATH,
    autoConnect: false,
    transports: ["websocket", "polling"],
    tryAllTransports: true,
    auth: (callback) => {
      authError = undefined;
      const request = refreshRequested;
      refreshRequested = false;
      void socketAccessToken(request).then(
        (token) => {
          if (!stopped) callback({ token });
        },
        (error) => {
          if (stopped) return;
          authError = error;
          if (!unauthorized(error)) {
            refreshRequested = request;
            refreshAttempted = false;
          }
          callback({});
        },
      );
    },
  });
  const notify = (topics) => {
    for (const listener of events) listener(topics);
  };
  const reconnect = (ms) => {
    window.clearTimeout(retry);
    retry = window.setTimeout(() => {
      if (!stopped) socket.connect();
    }, ms);
  };
  socket.on("connect", () => {
    refreshAttempted = false;
    status(true);
    notify(null); // Fetch authoritative snapshots after reconnecting.
  });
  socket.on(LIBRARY_CHANGED, ({ topics } = {}) => {
    if (Array.isArray(topics) && topics.every((topic) => typeof topic === "string")) notify(topics);
  });
  socket.on("disconnect", () => {
    status(false);
    if (!stopped && !socket.active) reconnect(250);
  });
  socket.on("connect_error", (error) => {
    status(false);
    if (stopped || socket.active) return; // The Socket.IO Manager handles transport failures.
    if (unauthorized(authError)) {
      onAuthRequired();
      return;
    }
    if (!authError && error.data?.code === "AUTH_REQUIRED" && !refreshAttempted) {
      refreshAttempted = true;
      refreshRequested = true;
      reconnect(100);
      return;
    }
    if (!authError && error.data?.code === "AUTH_REQUIRED") {
      onAuthRequired();
      return;
    }
    reconnect(2500);
  });
  const stop = () => {
    stopped = true;
    window.clearTimeout(retry);
    socket.removeAllListeners();
    socket.disconnect();
    if (stopCurrent === stop) {
      stopCurrent = undefined;
      status(false);
    }
  };
  stopCurrent = stop;
  socket.connect();
  return stop;
}
