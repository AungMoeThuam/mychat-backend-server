import socketio, { Socket } from "socket.io";
import { extra } from "../utils/store";
import Events from "../utils/events";
import { friendshipService } from "../service/friendshipService";
import friendshipmodel from "../model/friendshipModel";
import messagemodel from "../model/messageModel";
import { mongoose } from "../config/dbConnection";
import usermodel from "../model/userModel";
import userController from "./userController";
import { socketAuthMiddleware } from "../middleware/socketAuthMiddleware";

async function ioConnection(
  ioServer: socketio.Server,
  sockets: Map<String, Array<Socket>>,
  activeUserList: Array<any>
) {
  ioServer.use(socketAuthMiddleware);

  ioServer.on("connection", (socket: Socket & extra) => {
    // the user from the verified token, never an ID sent by the client
    const currentUserId: string = socket.userId;

    // offline or online status events
    socket.on("active", async () => {
      const id = currentUserId;
      let result = await userController.getConversationList(id);

      result = result.map((user) => ({ friendId: user.friendId.toString() }));

      const newList = result
        .map((f) => {
          if (activeUserList.filter((s) => s == f.friendId).length === 1) {
            return { ...f, active: true };
          } else return f;
        })
        .filter((item) => item.active === true);

      const isThereAnyUnreadMessages = await messagemodel.find({
        receiverId: id,
        deliveryStatus: 0,
      });

      if (isThereAnyUnreadMessages.length > 0) {
        await messagemodel.updateMany(
          {
            $or: [
              {
                receiverId: id,
                deliveryStatus: 0,
              },
              {
                senderId: id,
                deliveryStatus: 0,
              },
            ],
          },
          {
            deliveryStatus: 1,
          }
        );
      }

      newList.map((item) => {
        sockets.get(item.friendId)?.forEach((sock) =>
          sock.emit(Events.MESSAGE_STATUS_DELIVERED, {
            friendId: id,
          })
        );
      });

      let length = activeUserList.filter((userId) => userId == id).length;

      if (length == 0) {
        activeUserList.push(id);
        sockets.set(id, [socket]);
        socket.broadcast.emit("newActiveUser", {
          userId: id,
          active: true,
        });
        return;
      }

      let s: Array<Socket> = sockets.get(id);

      s.push(socket);
      sockets.set(id, s);
    });

    //chating events
    socket.on("joinroom", async (data) => {
      const { roomId } = data;
      const userId = currentUserId;
      if (typeof roomId !== "string" || !mongoose.isValidObjectId(roomId))
        return;

      //only the two users of a friendship can join its room
      const friendship = await friendshipmodel.findOne({
        _id: roomId,
        $or: [{ initiatorId: userId }, { receiverId: userId }],
      });
      if (!friendship) return;

      const friendId =
        friendship.initiatorId.toString() === userId
          ? friendship.receiverId.toString()
          : friendship.initiatorId.toString();
      socket.join(roomId);

      //getting unreadmessage count of the user who just joins the chat with his friend
      const unreadMessageCount = await messagemodel.find({
        friendshipId: new mongoose.Types.ObjectId(roomId),
        receiverId: new mongoose.Types.ObjectId(userId),
        deliveryStatus: {
          $in: [0, 1],
        },
      });

      console.log(" seen ", unreadMessageCount);
      if (unreadMessageCount.length > 0) {
        //if there is a count of unread messages, then update all of them into seen status
        await messagemodel.updateMany(
          {
            friendshipId: new mongoose.Types.ObjectId(roomId),
            receiverId: new mongoose.Types.ObjectId(userId),
            deliveryStatus: {
              $in: [0, 1],
            },
          },
          {
            deliveryStatus: 2,
          }
        );

        console.log("sockets ", sockets);
        console.log("there is a count ", sockets.get(friendId));
        //then emit the event to inform the friend that the unread message are now seen by the user who just joins the chat
        sockets
          .get(friendId)
          ?.forEach((sock) => sock.emit(Events.MESSAGE_STATUS_SEEN));
      }
    });

    socket.on("call", async (data) => {
      const { calleeId } = data;
      if (!(await friendshipService.areFriends(currentUserId, calleeId)))
        return;
      const caller = await usermodel.findById(currentUserId, { name: 1 });
      const call = {
        ...data,
        callerId: currentUserId,
        callerName: caller?.name,
      };
      sockets?.get(calleeId)?.forEach((e) => e.emit("call", call));
    });

    socket.on("answer", async (data) => {
      const { callerId } = data;
      if (!(await friendshipService.areFriends(currentUserId, callerId)))
        return;
      const answer = { ...data, calleeId: currentUserId };
      sockets?.get(callerId)?.forEach((e) => e.emit("answer", answer));
    });

    socket.on("end-call", async ({ targetUserId }) => {
      if (!(await friendshipService.areFriends(currentUserId, targetUserId)))
        return;
      sockets?.get(targetUserId)?.forEach((e) => e.emit("end-call"));
    });

    socket.on("turn-off-video", async (data) => {
      const { targetUserId } = data;
      if (!(await friendshipService.areFriends(currentUserId, targetUserId)))
        return;
      sockets.get(targetUserId)?.forEach((e) => e.emit("turn-off-video"));
    });

    socket.on("turn-on-video", async (data) => {
      const { targetUserId } = data;
      if (!(await friendshipService.areFriends(currentUserId, targetUserId)))
        return;
      sockets.get(targetUserId)?.forEach((e) => e.emit("turn-on-video"));
    });

    socket.on("message", async (data) => {
      const result = await friendshipService.checkFriendOrNot(
        data.friendshipId,
        data.receiverId,
        currentUserId
      );

      if (result.error)
        return socket.emit("error", {
          status: "error",
          message: result.error,
        });
      const receiverId = result.data?._id.toString();
      let activeSocketsOfUser = sockets.get(receiverId);
      let isReceiverOffline = true;

      let isInChat = false;
      if (activeSocketsOfUser && activeSocketsOfUser.length > 0) {
        isReceiverOffline = false;
        isInChat = activeSocketsOfUser.every((item) =>
          item.rooms.has(data.friendshipId)
        );
      }
      let temporaryMessageId = data.temporaryMessageId;
      delete data.temporaryMessageId;
      let validateMessage = { ...data, senderId: currentUserId, receiverId };

      let res: any;
      if (isReceiverOffline) {
        //if the receipent user is offline, then status is sent
        res = await messagemodel.create(validateMessage);
      } else if (isInChat) {
        //if the receipent user is using the chat with the sender, then status is seen
        res = await messagemodel.create({
          ...validateMessage,
          deliveryStatus: 2,
        });
      } else {
        //if the receipent user is online but not using the chat with sender, the status is delivered
        res = await messagemodel.create({
          ...validateMessage,
          deliveryStatus: 1,
        });
      }

      Promise.all([res]).then((value) => {
        let msg = value[0];
        let newMsg = {
          senderId: msg.senderId,
          receiverId: msg.receiverId,
          friendshipId: msg.friendshipId,
          content: msg.content,
          type: msg.type,
          isDeletedByReceiver: msg.isDeletedByReceiver,
          createdAt: msg.createdAt,
          messageId: msg._id,
          deliveryStatus: msg.deliveryStatus,
          temporaryMessageId,
        };

        //emit to users in the room
        ioServer.to(data.friendshipId.toString()).emit(Events.MESSAGE, newMsg);

        // socket.emit("message-sending-status", {
        //   status: "success",
        //   temporaryMessageId: temporaryMessageId,
        // });

        socket.emit("newNotification", newMsg); // emit to the sender itself

        //emit to receiver
        sockets
          .get(receiverId)
          ?.forEach((s) => s.emit("newmessage", newMsg));
      });

      // socket.emit("message");
    });

    // socket.on("leaveroom", (data) => {});
    socket.on("leave_room_event", (roomId) => socket.leave(roomId));

    //socket showing typing events when chatting, only for rooms this user joined
    socket.on(Events.START_TYPING, (data) => {
      if (socket.rooms.has(data.roomId))
        socket.in(data.roomId).emit(Events.START_TYPING);
    });
    socket.on(Events.STOP_TYPING, (data) => {
      if (socket.rooms.has(data.roomId))
        socket.in(data.roomId).emit(Events.STOP_TYPING);
    });

    //socket on disconnect
    socket.on("disconnect", () => {
      //getting the current active sockets of that disconnected user
      let activeSocketsOfUser = sockets.get(socket.userId);

      //checking whether this socket was registered as active
      if (activeSocketsOfUser?.includes(socket)) {
        //checking whether the disconnected user has more than 1  active socket
        if (activeSocketsOfUser.length > 1) {
          //if so, then remove the disconnected socket
          activeSocketsOfUser = activeSocketsOfUser.filter(
            (s: any) => s.id != socket.id
          );

          //set the actice sockets of that user with updated actice sockets list
          sockets.set(socket.userId, activeSocketsOfUser);
        } else {
          // if the disconnected user has empty active sockets,
          // then remove the user from actice users list

          //emiting events to all the other actice users to inform that disconnected user
          socket.broadcast.emit("newOfflineUser", {
            userId: socket.userId,
            active: false,
          });

          //removing the the map key pair that store the active sockets of that user
          sockets.delete(socket.userId);

          //removing that user from actice user list
          activeUserList.splice(activeUserList.indexOf(socket.userId), 1);
        }
      }
    });
  });
}

export default ioConnection;
