import { Router } from 'express';
import { authorizeSelf } from '../controller/authenticate';
import {
  createConversationController,
  getConversationController,
} from '../controller/conversations';
import {
  crearteConversationValidator,
  getConversationValidator,
} from '../validators/conversation.validator';
import parseValidationResult from '../validators/errors.parser';

const router = Router();

router.post(
  '/',
  crearteConversationValidator(),
  parseValidationResult,
  createConversationController
);

// A user's conversation list carries each counterpart's email and phone
// number, so only that user may read it.
router.get(
  '/:userId',
  getConversationValidator(),
  parseValidationResult,
  authorizeSelf(),
  getConversationController
);

export default router;
