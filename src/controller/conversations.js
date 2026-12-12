import Conversations from '../models/Conversations';

export const createConversationController = async (req, res, next) => {
  try {
    // The caller is always one of the two members. Both used to come from the
    // body, so anyone could open a conversation between two other users, and
    // conversation membership is what lets the socket relay push messages to
    // a user. `userOne` is still accepted from older clients, but ignored.
    const { userTwo } = req.body;
    const conversation = new Conversations({
      members: [req.user._id, userTwo],
    });

    const savedConversation = await conversation.createConversation();
    res.send(savedConversation);
  } catch (error) {
    next(error);
  }
};

export const getConversationController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const conversation = await Conversations.getConversation({ userId });
    res.send(conversation);
  } catch (error) {
    next(error);
  }
};
