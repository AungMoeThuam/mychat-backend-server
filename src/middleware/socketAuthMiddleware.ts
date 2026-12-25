import { Socket } from "socket.io";
import { verifyToken } from "../utils/token";
import { extra } from "../utils/store";

// The token comes from the client's `auth` option or its Authorization header
function socketAuthMiddleware(
  socket: Socket & extra,
  next: (error?: Error) => void
) {
  const { auth, headers } = socket.handshake;
  const token = auth.token ?? headers.authorization?.split(" ")[1];

  try {
    socket.userId = verifyToken(token)._id;
  } catch (error) {
    return next(new Error("Unauthorized"));
  }
  next();
}

export { socketAuthMiddleware };
