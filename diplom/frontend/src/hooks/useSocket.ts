import { useEffect, useMemo, useState } from "react";
import { io, type Socket } from "socket.io-client";

export function useSocket(token: string | null) {
  const [connected, setConnected] = useState(false);

  const socket: Socket | null = useMemo(() => {
    if (!token) {
      return null;
    }

    return io(import.meta.env.VITE_SOCKET_URL || "http://localhost:8080", {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000
    });
  }, [token]);

  useEffect(() => {
    if (!socket) {
      return;
    }

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.disconnect();
    };
  }, [socket]);

  return { socket, connected };
}
