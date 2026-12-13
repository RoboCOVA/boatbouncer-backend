import mongoose from 'mongoose';
import refreshTokenSchema from './schema';
import * as staticFunctions from './statics';
import { modelNames } from '../constants';

refreshTokenSchema.static(staticFunctions);

const RefreshTokens =
  mongoose.models[modelNames.REFRESH_TOKENS] ||
  mongoose.model(modelNames.REFRESH_TOKENS, refreshTokenSchema);

export default RefreshTokens;
