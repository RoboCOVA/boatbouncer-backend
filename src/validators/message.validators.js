import { body, param } from 'express-validator';

export const createMessageValidator = () => [
  body('conversation')
    .isMongoId()
    .withMessage('Valid Conversation id is required'),
  // Ignored: the sender is taken from the JWT. Still validated so a malformed
  // value from an old client fails loudly rather than silently.
  body('sender').optional().isMongoId().withMessage('Sender must be an id'),
  body('text').isString().withMessage('Text is required'),
];

export const getMessagesValidator = () => [
  param('conversationId')
    .isMongoId()
    .withMessage('Valid conversation ID is required'),
];

export const readMessagesValidator = () => [
  param('messageId').isMongoId().withMessage('Valid message ID is required'),
];
