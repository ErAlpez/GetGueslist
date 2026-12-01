type SeenNotification = { id: string; seenAt: string | null };

export function markNotificationsOptimistically<T extends SeenNotification>(
  notifications: T[],
  ids: ReadonlySet<string>,
  seenAt: string,
) {
  return notifications.map((notification) =>
    ids.has(notification.id) && notification.seenAt === null
      ? { ...notification, seenAt }
      : notification,
  );
}

export function rollbackOptimisticNotificationSeen<T extends SeenNotification>(
  notifications: T[],
  ids: ReadonlySet<string>,
  optimisticSeenAt: string,
) {
  return notifications.map((notification) =>
    ids.has(notification.id) && notification.seenAt === optimisticSeenAt
      ? { ...notification, seenAt: null }
      : notification,
  );
}
