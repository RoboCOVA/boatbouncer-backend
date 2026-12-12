import Messages from '../models/Messages';

export const createMessageController = async (req, res, next) => {
  try {
    const { conversation, text } = req.body;
    // The sender is whoever is signed in. It used to be read from the body, so
    // any user could post as any other user, into any conversation. A `sender`
    // field in the body is still accepted for older clients, but ignored.
    const sender = req.user._id;

    // Checked before saving: the membership check in
    // `readMessagesByConversationId` below runs only after the message is
    // already stored.
    await Messages.assertConversationMember({
      conversationId: conversation,
      userId: sender,
    });

    const message = new Messages({
      conversation,
      sender,
      text,
    });

    const savedMessage = await message.createMessage();
    // await Messages.readMessage({
    //   messageId: savedMessage.id,
    //   userId: sender,
    //   onPost: true,
    // });

    await Messages.readMessagesByConversationId({
      conversationId: conversation,
      userId: sender,
    });
    res.send(savedMessage);
  } catch (error) {
    next(error);
  }
};

export const getMessagesController = async (req, res, next) => {
  try {
    const { user } = req;
    const { conversationId } = req.params;
    const message = await Messages.getMessages({
      conversationId,
      userId: user?.id,
    });
    await Messages.readMessagesByConversationId({
      conversationId,
      userId: user?.id,
    });
    res.send(message);
  } catch (error) {
    next(error);
  }
};

export const readMessageController = async (req, res, next) => {
  try {
    const { user } = req;
    const { messageId } = req.params;
    const message = await Messages.readMessage({
      messageId,
      userId: user?.id,
      onPost: false,
    });
    res.send(message);
  } catch (error) {
    next(error);
  }
};

export const deleteMessageController = async (req, res, next) => {
  try {
    const { user } = req;
    const { messageId } = req.params;
    const message = await Messages.deleteMessage({
      messageId,
      userId: user?.id,
    });
    res.send(message);
  } catch (error) {
    next(error);
  }
};

export const getUnMessgesCountController = async (req, res, next) => {
  try {
    const { user } = req;
    const newMessageCount = await Messages.getUnreadMessagesCount({
      userId: user?.id,
    });
    res.send({ ...newMessageCount });
  } catch (error) {
    next(error);
  }
};
