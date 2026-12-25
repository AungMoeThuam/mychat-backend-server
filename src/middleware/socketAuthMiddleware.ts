import { Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { extra } from "../utils/store";

// The token comes from the client's `auth` option or its Authorization header
function socketAuthMiddleware(
  socket: Socket & extra,
  next: (error?: Error) => void
) {
  const { auth, headers } = socket.handshake;
  const token = auth.token ?? headers.authorization?.split(" ")[1];

  try {
    const decodedToken = jwt.verify(token, process.env.SECRETKEY) as {
      _id: string;
    };
    socket.userId = decodedToken._id;
  } catch (error) {
    return next(new Error("Unauthorized"));
  }
  next();
}

export { socketAuthMiddleware };
