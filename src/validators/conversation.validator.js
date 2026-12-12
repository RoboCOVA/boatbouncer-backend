import { body, param } from 'express-validator';

export const crearteConversationValidator = () => [
  // Ignored: the caller is always a member (see createConversationController).
  body('userOne').optional().isMongoId(),
  body('userTwo')
    .isMongoId()
    .custom((value, { req }) => String(value) !== String(req.user?._id))
    .withMessage('You cannot start a conversation with yourself'),
];

export const getConversationValidator = () => [
  param('userId').isMongoId().withMessage('Valid user ID is required'),
];
