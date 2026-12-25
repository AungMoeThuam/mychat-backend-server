import { ErrorResponse, SuccessResponse } from "../utils/helper";
import { Request, Response } from "express";
import { sockets } from "../utils/store";
import { CustomRequest } from "../utils/types";
import messageService from "../service/messageService";

const messageController = {
  getMessages: async function (req: CustomRequest, res: Response) {
    try {
      const { roomId } = req.body;
      const { data, error } = await messageService.getMessages({
        roomId,
        currentUserId: req.encodedToken._id,
      });

      if (error)
        return res
          .status(401)
          .json(ErrorResponse(error.message, error.errorCode));

      res.status(200).json(data);
    } catch (error) {
      return res.status(500).json(ErrorResponse("Internal server error!"));
    }
  },
  getFileLink: async function (req: CustomRequest, res: Response) {
    const { data, error } = await messageService.getFileLink({
      userId: req.encodedToken._id,
      messageId: req.body.messageId,
    });
    if (error) return res.status(404).json(ErrorResponse(error.message));

    return res.status(200).json(data);
  },
  deleteOneMessageBySender: async function (req: CustomRequest, res: Response) {
    try {
      const { messageId } = req.body;
      const userId = req.encodedToken._id;

      const { data, error } = await messageService.deleteMessageBySender({
        userId,
        messageId,
      });

      if (error) return res.status(401).json(ErrorResponse(error.message));

      const friendId = data.receiverId.toString();

      sockets.get(userId)?.forEach((socket) =>
        socket.emit("deleteMessage", {
          messageId: data._id,
          deleteBySender: true,
        })
      );
      sockets.get(friendId)?.forEach((socket) =>
        socket.emit("deleteMessage", {
          messageId: data._id,
          deleteBySender: true,
        })
      );

      return res.status(200).json(SuccessResponse(data, "success deleted!"));
    } catch (error) {
      return res.status(404).json(ErrorResponse(error));
    }
  },
  deleteOneMessageByReceiver: async function (req: CustomRequest, res: Response) {
    try {
      const { messageId } = req.body;
      const userId = req.encodedToken._id;

      const { data, error } = await messageService.deleteMessageByReceiver({
        userId,
        messageId,
      });

      if (error) return res.status(404).json(ErrorResponse(error.message));

      const friendId = data.senderId.toString();

      sockets.get(userId)?.forEach((socket) =>
        socket.emit("deleteMessage", {
          messageId: messageId,
          deleteBySender: false,
        })
      );
      sockets.get(friendId)?.forEach((socket) =>
        socket.emit("deleteMessage", {
          messageId: messageId,
          deleteBySender: false,
        })
      );

      return res
        .status(200)
        .json(SuccessResponse(data, "successfully deleted!"));
    } catch (error) {
      return res.status(404).json(ErrorResponse(error));
    }
  },
  getMessagesByPagination: async function (req: CustomRequest, res: Response) {
    try {
      const { roomId, lastMessageId } = req.body;
      const { data, error } = await messageService.getMessagesByPagination({
        roomId,
        currentUserId: req.encodedToken._id,
        lastMessageId,
      });
      if (error) return res.status(404).send(error);
      // return res.status(200).send({ data, lastMessageId: data[0].messageId });
      return res.status(200).send(data);
    } catch (error) {
      return res.status(500).json(ErrorResponse("Internal server error!"));
    }
  },
};

export default messageController;
