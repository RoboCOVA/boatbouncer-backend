export const users = [];

export const removeUser = (userId) => {
  const index = users.findIndex((item) => item.userId === userId);
  if (index !== -1) {
    users.splice(index, 1);
  }
};

/**
 * Removes by socket id rather than user id. Socket.IO hands the disconnect
 * handler a reason string, never a user id, so the id has to come from the
 * connection itself; matching on the socket id also means a closing tab cannot
 * evict the entry belonging to another tab that has since replaced it.
 */
export const removeUserBySocketId = (socketId) => {
  const index = users.findIndex((item) => item.socketId === socketId);
  if (index !== -1) {
    users.splice(index, 1);
  }
};

/**
 * Registers a socket for presence. A user can hold several sockets at once
 * (the chat and notification connections, and one set per tab). This used to
 * keep only the latest, so each registration evicted the user's other sockets.
 */
export const addUser = (userId, socketId) => {
  if (!users.some((user) => user.socketId === socketId))
    users.push({ userId, socketId });
};

/** Socket.IO room holding every connected socket of one user. */
export const userRoom = (userId) => `user:${userId}`;

export const getUser = (userId) => {
  return users.find((user) => user.userId === userId);
};
