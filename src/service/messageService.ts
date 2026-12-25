import { mongoose } from "../config/dbConnection";

import {
  ErrorServiceResult,
  SuccessServiceResult,
} from "../utils/serviceResult";
import friendshipmodel from "../model/friendshipModel";
import messagemodel from "../model/messageModel";
import { fileService } from "./fileService";
import { createFileLink } from "../utils/fileLink";

type getMessagesParameter = {
  roomId: string;
  currentUserId: string;
  lastMessageId?: string;
};

type MessageParameter = {
  userId: string;
  messageId: string;
};

// The link to a message's file, or undefined for a text message
export const getFileUrl = (message: { type?: string; content?: string }) =>
  message.type !== "text" && message.content
    ? createFileLink(message.content)
    : undefined;

const addFileUrls = (messages: any[]) =>
  messages.map((message) => ({ ...message, fileUrl: getFileUrl(message) }));

const messageService = {
  getFileLink: async function (parameter: MessageParameter) {
    try {
      const { userId, messageId } = parameter;
      const message = await messagemodel.findOne({
        _id: messageId,
        $or: [{ senderId: userId }, { receiverId: userId }],
      });
      const fileUrl = message && getFileUrl(message);
      if (!fileUrl) return ErrorServiceResult("file not found!");

      return SuccessServiceResult({ fileUrl });
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
  getMessages: async function (parameter: getMessagesParameter) {
    try {
      const { roomId, currentUserId } = parameter;
      let messages: any[] = [];
      let oldMessages: any[] = [];

      const checkFriendshipIsExisted = await friendshipmodel.findOne({
        _id: new mongoose.Types.ObjectId(roomId),
      });

      if (checkFriendshipIsExisted) {
        const pass =
          checkFriendshipIsExisted.receiverId.toString() === currentUserId ||
          checkFriendshipIsExisted.initiatorId.toString() === currentUserId;

        if (pass === false)
          return ErrorServiceResult("you are not friend with this person!");
      } else return ErrorServiceResult("unauthorized message!");

      oldMessages = await messagemodel.find({
        friendshipId: new mongoose.Types.ObjectId(roomId),
        deliveryStatus: {
          $in: [0, 1],
        },
        receiverId: currentUserId,
      });

      if (oldMessages.length > 0) {
        await messagemodel.updateMany(
          {
            friendshipId: new mongoose.Types.ObjectId(roomId),
            receiverId: currentUserId,
          },
          {
            $set: {
              deliveryStatus: 2,
            },
          }
        );
      }

      messages = await messagemodel
        .aggregate([
          {
            $match: {
              friendshipId: new mongoose.Types.ObjectId(roomId),
            },
          },
          {
            $project: {
              _id: 0,
              messageId: "$_id",
              senderId: 1,
              receiverId: 1,
              friendshipId: 1,
              content: 1,
              type: 1,
              isDeletedByReceiver: 1,
              createdAt: 1,
              deliveryStatus: 1,
            },
          },
          {
            $sort: {
              messageId: -1,
            },
          },
        ])
        .limit(20);
      return SuccessServiceResult(addFileUrls(messages.reverse()));
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
  getMessagesByPagination: async function (parameter: getMessagesParameter) {
    try {
      const { roomId, currentUserId, lastMessageId } = parameter;
      let messages: any[] = [];
      let unReadMessages: any[] = [];

      const checkFriendshipIsExisted = await friendshipmodel.findOne({
        _id: new mongoose.Types.ObjectId(roomId),
      });

      if (checkFriendshipIsExisted) {
        const pass =
          checkFriendshipIsExisted.receiverId.toString() === currentUserId ||
          checkFriendshipIsExisted.initiatorId.toString() === currentUserId;

        if (pass === false)
          return ErrorServiceResult("you are not friend with this person!");
      } else return ErrorServiceResult("unauthorized message!");

      unReadMessages = await messagemodel.find({
        friendshipId: new mongoose.Types.ObjectId(roomId),
        deliveryStatus: {
          $in: [0, 1],
        },
        receiverId: currentUserId,
      });

      if (unReadMessages.length > 0) {
        await messagemodel.updateMany(
          {
            friendshipId: new mongoose.Types.ObjectId(roomId),
            receiverId: currentUserId,
          },
          {
            $set: {
              deliveryStatus: 2,
            },
          }
        );
      }

      const startPage =
        lastMessageId === ""
          ? [
              {
                $match: {
                  friendshipId: new mongoose.Types.ObjectId(roomId),
                },
              },
            ]
          : [
              {
                $match: {
                  _id: {
                    $lt: new mongoose.Types.ObjectId(lastMessageId),
                  },
                },
              },
              {
                $match: {
                  friendshipId: new mongoose.Types.ObjectId(roomId),
                },
              },
            ];

      messages = await messagemodel.aggregate([
        ...startPage,

        {
          $project: {
            _id: 0,
            messageId: "$_id",
            senderId: 1,
            receiverId: 1,
            friendshipId: 1,
            content: 1,
            type: 1,
            isDeletedByReceiver: 1,
            createdAt: 1,
            deliveryStatus: 1,
          },
        },
        {
          $sort: {
            messageId: -1,
          },
        },
        {
          $limit: 20,
        },
      ]);

      return SuccessServiceResult(addFileUrls(messages.reverse()));
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
  deleteMessageBySender: async function (
    deleteMessageParameter: MessageParameter
  ) {
    try {
      const { userId, messageId } = deleteMessageParameter;

      const result = await messagemodel.findOneAndDelete({
        _id: messageId,
        senderId: userId,
      });
      if (result === null) return ErrorServiceResult("message not found!");

      //keep the file while another message still uses it
      if (
        result.type !== "text" &&
        !(await messagemodel.exists({ content: result.content }))
      ) {
        await fileService.deleteFile("chats", result.content);
      }

      return SuccessServiceResult(result);
    } catch (error) {
      return ErrorServiceResult(error.message);
    }
  },
  deleteMessageByReceiver: async function (
    deleteMessageParameter: MessageParameter
  ) {
    try {
      const { userId, messageId } = deleteMessageParameter;

      const result = await messagemodel.findOneAndUpdate(
        {
          _id: messageId,
          receiverId: userId,
        },
        {
          isDeletedByReceiver: true,
        }
      );
      if (result === null) return ErrorServiceResult("message not found!");

      return SuccessServiceResult(result);
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
};

export default messageService;
