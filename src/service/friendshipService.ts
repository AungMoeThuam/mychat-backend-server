import { mongoose } from "../config/dbConnection";
import friendshipmodel from "../model/friendshipModel";
import usermodel from "../model/userModel";
import {
  ErrorServiceResult,
  SuccessServiceResult,
} from "../utils/serviceResult";

// currentUserId must always be the user from the verified login token
interface FriendshipActionParameter {
  friendshipId: string;
  currentUserId: string;
}

interface RequestServiceParameter {
  currentUserId: string;
  receipentId: string;
}

interface BlockServiceParameter {
  friendshipId?: string;
  currentUserId: string;
  friendId: string;
}

const belongsTo = (userId: string) => ({
  $or: [{ initiatorId: userId }, { receiverId: userId }],
});

const between = (userId: string, otherUserId: string) => ({
  $or: [
    { initiatorId: userId, receiverId: otherUserId },
    { initiatorId: otherUserId, receiverId: userId },
  ],
});

const CONFLICT_MESSAGE =
  "There is a conflict concurrent request! try refresh!";

export const friendshipService = {
  checkFriendOrNot: async function (
    roomId: string,
    friendId: string,
    currentUserId: string
  ) {
    try {
      const result = await friendshipmodel.findOne({
        _id: roomId,
      });

      if (result == null || result.status !== 3) {
        return ErrorServiceResult(
          "He is no longer your friend! Try add friend to have a conversation!"
        );
      }

      const isFriend =
        result.receiverId.toString() === currentUserId ||
        result.initiatorId.toString() === currentUserId;

      if (isFriend === false)
        return ErrorServiceResult("You are not friend with him!");

      let friId =
        result.receiverId.toString() === currentUserId
          ? result.initiatorId
          : result.receiverId;
      const friend = await usermodel.findOne(
        {
          _id: friId,
        },
        { email: 0, password: 0, phone: 0, __v: 0 }
      );

      return SuccessServiceResult(friend);
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },

  areFriends: async function (userId: string, otherUserId: unknown) {
    if (
      typeof otherUserId !== "string" ||
      !mongoose.isValidObjectId(otherUserId)
    )
      return false;

    const friendship = await friendshipmodel.exists({
      ...between(userId, otherUserId),
      status: 3,
    });
    return friendship !== null;
  },

  request: async function (requestServiceParameter: RequestServiceParameter) {
    const { currentUserId, receipentId } = requestServiceParameter;

    try {
      const friendship = await friendshipmodel.findOne(
        between(currentUserId, receipentId)
      );

      if (friendship === null) {
        const result = await friendshipmodel.create({
          receiverId: receipentId,
          initiatorId: currentUserId,
          status: 1,
        });
        return SuccessServiceResult(result);
      }

      //only a previous friendship can be requested again
      if (friendship.status !== 4)
        return ErrorServiceResult("cannot process the request at the moment!");

      const result = await friendshipmodel.updateOne(
        { _id: friendship._id },
        {
          $set: {
            receiverId: receipentId,
            initiatorId: currentUserId,
            status: 1,
          },
        }
      );

      return SuccessServiceResult(result);
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
  //only the person who received the request can accept it
  accept: async function (acceptServiceParameter: FriendshipActionParameter) {
    const { friendshipId, currentUserId } = acceptServiceParameter;

    try {
      const result = await friendshipmodel.findOneAndUpdate(
        { _id: friendshipId, status: 1, receiverId: currentUserId },
        { $set: { status: 3 } }
      );
      if (result === null) return ErrorServiceResult(CONFLICT_MESSAGE);

      return SuccessServiceResult(result);
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
  //the receiver rejects a request, or the requester cancels it
  reject: async function (rejectServiceParameter: FriendshipActionParameter) {
    const { friendshipId, currentUserId } = rejectServiceParameter;

    try {
      const result = await friendshipmodel.findOneAndDelete({
        _id: friendshipId,
        status: 1,
        ...belongsTo(currentUserId),
      });
      if (result === null) return ErrorServiceResult(CONFLICT_MESSAGE);

      return SuccessServiceResult(result);
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
  unfriend: async function (
    unfriendServiceParameter: FriendshipActionParameter
  ) {
    const { friendshipId, currentUserId } = unfriendServiceParameter;

    try {
      const result = await friendshipmodel.findOneAndUpdate(
        { _id: friendshipId, status: 3, ...belongsTo(currentUserId) },
        { $set: { status: 4 } }
      );
      if (result === null) return ErrorServiceResult(CONFLICT_MESSAGE);

      return SuccessServiceResult(result);
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
  //for a blocked friendship, receiverId is the person who blocked
  block: async function (blockServiceParameter: BlockServiceParameter) {
    const { friendshipId, currentUserId, friendId } = blockServiceParameter;

    try {
      const friendship = await friendshipmodel.findOne(
        friendshipId
          ? { _id: friendshipId, ...belongsTo(currentUserId) }
          : between(currentUserId, friendId)
      );

      if (friendship === null && !friendshipId) {
        const result = await friendshipmodel.create({
          receiverId: currentUserId,
          status: 2,
          initiatorId: friendId,
        });
        return SuccessServiceResult(result);
      }

      if (friendship === null || friendship.status === 2)
        return ErrorServiceResult(CONFLICT_MESSAGE);

      const blockedUserId =
        friendship.receiverId.toString() === currentUserId
          ? friendship.initiatorId
          : friendship.receiverId;
      const result = await friendshipmodel.updateOne(
        { _id: friendship._id },
        {
          $set: {
            receiverId: currentUserId,
            initiatorId: blockedUserId,
            status: 2,
          },
        }
      );

      return SuccessServiceResult(result);
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
  //only the person who blocked can unblock
  unblock: async function (unblockServiceParameter: FriendshipActionParameter) {
    const { friendshipId, currentUserId } = unblockServiceParameter;

    try {
      const result = await friendshipmodel.findOneAndUpdate(
        { _id: friendshipId, status: 2, receiverId: currentUserId },
        { $set: { status: 4 } }
      );
      if (result === null) return ErrorServiceResult(CONFLICT_MESSAGE);

      return SuccessServiceResult(result);
    } catch (error) {
      return ErrorServiceResult(error);
    }
  },
};
