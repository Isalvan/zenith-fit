import { useEffect, useState } from 'react';
import { createRestPushController } from '../utils/restPush';

export function useRestPush(rest, { restPushEnabled, enabled, ready }) {
  const [controller] = useState(createRestPushController);
  const { active, completedAt, targetSeconds, exerciseName } = rest;
  useEffect(() => {
    if (!enabled || !ready) return;
    controller.update({ enabled: restPushEnabled, active, completedAt, targetSeconds, exerciseName });
    return () => controller.dispose();
  }, [controller, enabled, ready, restPushEnabled, active, completedAt, targetSeconds, exerciseName]);
  return controller.cancel;
}
