import express from "express";
import dotenv from "dotenv";
import userRoute from "./route/userRoute";
import { db } from "./config/dbConnection";
import friendRoute from "./route/friendRoute";
import { Server } from "socket.io";
import http from "http";
import ioConnection from "./controller/socketController";
import cors from "cors";
import { activeUserList, sockets } from "./utils/store";
import fileRoute from "./route/fileRoute";
import messageRoute from "./route/messageRoute";
import cookieParser from "cookie-parser";
import { authMiddleware } from "./middleware/authMiddleware";
import { fileLinkMiddleware } from "./middleware/fileLinkMiddleware";
import authRoute from "./route/authRoute";
import { fileStoragePath } from "./utils/fileStoragePath";
import setupStorageFolder from "./config/setupFileStorageFolder";
dotenv.config();

const app = express();
// Behind a proxy, the login limit needs the visitor's address, not the proxy's
if (process.env.TRUST_PROXY)
  app.set("trust proxy", Number(process.env.TRUST_PROXY));
const server = http.createServer(app);
const socketio = new Server(server, {
  path: "/io/",
  cors: {
    origin: process.env.WEB_URL,
    credentials: true,
  },
});

app.use(
  cors({
    origin: process.env.WEB_URL,
    methods: "*",
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use((req, res, next) => {
  req.body ??= {};
  next();
});

db();
setupStorageFolder();

// Uploaded files must not run scripts in the browser. PDFs are left out because
// browsers cannot display them in a sandbox.
const staticOptions = {
  setHeaders: (res: http.ServerResponse, filePath: string) => {
    if (!filePath.toLowerCase().endsWith(".pdf"))
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline'; sandbox"
      );
  },
};
app.use(
  "/resources/chats",
  fileLinkMiddleware,
  express.static(fileStoragePath + "/chats/", staticOptions)
);
app.use(
  "/resources/profiles",
  express.static(fileStoragePath + "/profiles/", staticOptions)
);

app.get("/server", (req, res) =>
  res.status(200).json({ message: "server is running!" })
);
app.use("/api", authRoute);

app.use(authMiddleware); //middleware to check authorization of already login user

app.use("/api", userRoute);
app.use("/api", friendRoute);
app.use("/api", fileRoute);
app.use("/api", messageRoute);

ioConnection(socketio, sockets, activeUserList);
console.log(process.env.HOST);

server.listen(process.env.PORT, () =>
  console.log(`Server is running on ${process.env.PORT}`)
);
