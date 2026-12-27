# MyChat Backend Server

Backend for the MyChat application: a REST API and Socket.IO server for one-to-one chat, friend management, media sharing and call signalling.

## Features

- Registration and login with JSON Web Tokens
- Friend requests, unfriending, blocking and people search
- Real-time messaging with sent, delivered and seen statuses
- Typing indicators and online/offline presence
- Image and video messages, with `.mp4` files compressed by FFmpeg in a worker thread
- Profile photo upload
- Event relay for calls between two users

## Tech stack

TypeScript, Node.js, Express 5, Socket.IO 4, MongoDB with Mongoose 9, Multer, and fluent-ffmpeg.

## Getting started

### Prerequisites

- Node.js 20.19 or newer and npm (tested with Node.js 26)
- A MongoDB server and a user that can access the database
- [FFmpeg](https://ffmpeg.org/) with `libx264`, available on your `PATH` (needed for `.mp4` uploads)

### Install

```bash
npm install
```

### Configure

Create a `.env` file in the project root. It is ignored by Git.

```env
PORT=5000
HOST=localhost
WEB_URL=http://localhost:3000

DB_URL=mongodb://localhost:27017
DB_NAME=mychat
DB_USERNAME=your_db_user
DB_PASSWORD=your_db_password

SECRETKEY=replace_with_a_long_random_string
```

| Variable | Purpose |
| --- | --- |
| `PORT` | Port the server listens on |
| `HOST` | Only logged at startup; does not affect the listening address |
| `WEB_URL` | Frontend origin allowed by CORS, for both HTTP and Socket.IO |
| `DB_URL` | MongoDB connection string without the database name or a trailing slash |
| `DB_NAME` | Database name, appended to `DB_URL` |
| `DB_USERNAME`, `DB_PASSWORD` | MongoDB credentials |
| `SECRETKEY` | Secret used to sign and verify JWTs |
| `TRUST_PROXY` | Optional. Number of proxies in front of the server, for example `1`. Set it when the server runs behind a proxy, so the login limit sees each visitor's own address |

### Run

```bash
npm run dev
```

This runs the server with `tsx` and restarts it when a `.ts` file in `src` changes. To check that it is up, request `GET /server`, which returns `{"message":"server is running!"}`. This does not check the database: the server starts even if the MongoDB connection fails, so look for the connection message in the logs too.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run rename-chat-files` | Give chat files from older versions a random name and update their messages. Back up the database and `storage/` first. After a build, use `node dist/scripts/renameChatFiles.js` |

There is no `start` script or test suite. After a build, the server can be started with `node dist/index.js`.

## Project structure

```text
src/
├── index.ts          Entry point: middleware, routes and server startup
├── config/           Database connection and storage folder setup
├── controller/       HTTP handlers and Socket.IO event handlers
├── middleware/       JWT authentication
├── model/            Mongoose schemas
├── route/            Express routes
├── service/          Business logic and database access
├── utils/            Shared types, response helpers, event names, in-memory store
└── worker-threads/   Video compression worker
doc/                  Notes on error codes and storage folders
```

### File storage

If `storage/` does not exist in the project root, it is created at startup with these folders. If `storage/` already exists, missing subfolders are not added, so create them yourself.

| Folder | Contents | Public URL |
| --- | --- | --- |
| `storage/chats` | Media sent in messages | `/resources/chats/<filename>`, only with a signed link (see [Files](#files)) |
| `storage/profiles` | Profile photos | `/resources/profiles/<filename>` |
| `storage/temp` | Videos waiting for compression | None |

## REST API

All API routes start with `/api`. Every route except register and login needs this header:

```http
Authorization: Bearer <token>
```

Bodies are JSON unless noted.

### Authentication

| Method | Path | Body |
| --- | --- | --- |
| POST | `/api/user/register` | `name`, `email`, `password` |
| POST | `/api/user/login` | `email`, `password` |

Both return `token`, `currentUserId`, `profilePhoto` and `username`. The token expires after 7 days.

After 10 failed logins for one account from one address within 15 minutes, or 100 for any accounts, further logins from that address are refused with status `429`.

### Users

| Method | Path | Input |
| --- | --- | --- |
| GET | `/api/user/:id` | User ID in the path. The email is returned only for the token's own user |
| POST | `/api/users/search` | **Query string:** `name` |
| PUT | `/api/user/name/update` | `newUsername` |
| PUT | `/api/user/password/update` | `oldPassword`, `newPassword` |
| PUT | `/api/user/email/update` | `oldEmail`, `newEmail`, `password` |

### Friends

| Method | Path | Body | Description |
| --- | --- | --- | --- |
| POST | `/api/friends` | None | Friends of the token's user, with last message and unread count |
| GET | `/api/friends/requests/:id` | None | Requests received by the token's user; `:id` is ignored |
| GET | `/api/friends/pendings/:id` | None | Requests sent by the token's user; `:id` is ignored |
| GET | `/api/friends/blocks/:id` | None | People blocked by the token's user; `:id` is ignored |
| POST | `/api/friends/check/friend` | `roomId` | Check a friendship and return the friend |
| POST | `/api/friends/request` | `receipentId` | Send a request |
| POST | `/api/friends/accept` | `friendshipId` | Accept a request you received |
| POST | `/api/friends/reject` | `friendshipId` | Reject a request you received, or cancel one you sent |
| POST | `/api/friends/unfriend` | `friendshipId` | Remove a friend |
| POST | `/api/friends/block` | `friendId`, `friendshipId` (if there is one) | Block a person |
| POST | `/api/friends/unblock` | `friendshipId` | Unblock a person you blocked |

`receipentId` is the spelling the API expects. Friend, message and search routes identify the current user by the token and ignore any other user ID sent for them.

### Messages

A `roomId` is the ID of the friendship between the two users.

| Method | Path | Body | Description |
| --- | --- | --- | --- |
| POST | `/api/messages` | `roomId` | Latest 20 messages |
| POST | `/api/messages/file-link` | `messageId` | A new link to the message's file: `{ fileUrl }` |
| POST | `/api/messages/v1` | `roomId`, `lastMessageId` | 20 messages before `lastMessageId`; send `""` for the first page |
| DELETE | `/api/messages/bysender` | `messageId` | Delete a message you sent and its media file |
| DELETE | `/api/messages/byreceiver` | `messageId` | Mark a message you received as deleted |

Fetching messages also marks the current user's unread messages in that room as seen.

### Files

| Method | Path | Input |
| --- | --- | --- |
| POST | `/api/fileupload` | Raw file as the body, up to 100 MB, with its original name in the `x-filename` header |
| POST | `/api/profileupload` | `multipart/form-data` with an `uploadPhoto` file (JPEG, PNG, WebP, GIF or SVG, up to 5 MB) |

`/api/fileupload` stores the file under a random name, keeps its extension, and returns `{ status, fileName }`. To send the file in a chat, emit a `message` event with that `fileName` as `content`.

Messages with a file include a `fileUrl`, a signed link that works for 24 to 25 hours. Only the two users of the chat can get one, but anyone who has a link can open it until it expires. Changing `SECRETKEY` ends all links. Files ending in `.mp4` are compressed before the response is sent, but an H.264 original is kept if compression does not make it smaller; other files are saved as they are.

### Errors

Most errors use this format:

```json
{
  "status": "error",
  "errorCode": 444,
  "error": "Missing Authorization header!"
}
```

A missing, invalid or expired token returns status `401` with error code `444`, which means the user must log in again.

`doc/errorCode.txt` defines the codes by layer: `111` model, `222` service, `333` controller. Many handlers return the default `333` even when the error came from the service layer.

## Socket.IO events

Connect using the path `/io/` with the login token, then emit `active` to register the user as online:

```js
import { io } from "socket.io-client";

const socket = io("http://localhost:5000", {
  path: "/io/",
  withCredentials: true,
  auth: { token },
});

socket.on("connect", () => socket.emit("active"));
```

The token can also be sent as an `Authorization: Bearer <token>` header. Without a valid token the connection is refused with a `connect_error` event whose message is `Unauthorized`. The server identifies the user by the token and ignores the user's own ID, and the caller name, in event payloads.

### Client to server

| Event | Payload | Purpose |
| --- | --- | --- |
| `active` | None | Register as online and mark waiting messages as delivered |
| `joinroom` | `{ roomId }` | Open a chat the user belongs to and mark its messages as seen |
| `leave_room_event` | `roomId` | Leave a chat |
| `message` | `{ friendshipId, content, type, temporaryMessageId }` | Send a message; use `type: "text"` for text |
| `start-typing`, `stop-typing` | `{ roomId }` | Update the typing indicator |
| `call` | `{ calleeId, ... }` | Relay a call to the callee, who must be a friend |
| `answer` | `{ callerId, ... }` | Relay an answer to the caller, who must be a friend |
| `end-call`, `turn-on-video`, `turn-off-video` | `{ targetUserId }` | Relay a call state change to a friend |

### Server to client

| Event | Meaning |
| --- | --- |
| `message` | New message, sent to everyone in the room |
| `newmessage` | New message, sent to all of the receiver's sockets |
| `newNotification` | Saved message, sent back to the sender |
| `deleteMessage` | A message was deleted: `{ messageId, deleteBySender }` |
| `message_status_delivered` | A friend came online: `{ friendId }` |
| `message_status_seen` | A friend opened the chat and saw unread messages |
| `newActiveUser`, `newOfflineUser` | A user went online or offline: `{ userId, active }` |
| `start-typing`, `stop-typing` | The other user started or stopped typing |
| `request`, `accept`, `unfriend`, `friendRelationUpdate` | A friendship changed |
| `call`, `answer`, `end-call`, `turn-on-video`, `turn-off-video` | Relayed call events |
| `error` | The message was rejected because it is invalid or the users are not friends: `{ status, message }` |

## Data model

| Collection | Main fields |
| --- | --- |
| `users` | `name`, `email` (unique), `password`, `profilePhoto` |
| `friendships` | `initiatorId`, `receiverId`, `status` |
| `messages` | `senderId`, `receiverId`, `friendshipId`, `content`, `type`, `isDeletedByReceiver`, `deliveryStatus` |

| Field | Values |
| --- | --- |
| `friendships.status` | `1` pending, `2` blocked, `3` friends, `4` previously friends or unblocked |
| `messages.deliveryStatus` | `0` sent, `1` delivered, `2` seen |

For a blocked friendship, `receiverId` is the person who blocked.

## Known limitations

These describe the current code. Review the security items before deploying it publicly.

**Security**

- Failed logins are counted in memory, so the counts are lost on restart and are not shared between server instances.
- Profile photos can be opened without a token, and a chat file link works for anyone who has it until it expires.
- `/api/fileupload` accepts any file type.

**Functionality**

- `GET /api/messages/:roomId` ignores the path parameter and reads the request body. Use `POST /api/messages` instead.
- Online users and sockets are kept in memory, so presence is lost on restart and is not shared between server instances.

## License

ISC, as declared in `package.json`.
