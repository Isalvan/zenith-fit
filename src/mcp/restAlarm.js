import { resolveDb } from './resolveDb.js';
import { sendToDevices } from './pushReminders.js';
import { formatRest } from '../utils/restTimer.js';

export class RestAlarm {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.storage = ctx.storage;
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/cancel') await this.cancel();
    else await this.schedule(await request.json());
    return Response.json({ ok: true });
  }

  schedule(data) {
    return this.ctx.blockConcurrencyWhile(async () => {
      await this.storage.put('rest', data);
      await this.storage.setAlarm(data.fireAt);
    });
  }

  cancel() {
    return this.ctx.blockConcurrencyWhile(async () => {
      await this.storage.deleteAlarm();
      await this.storage.delete('rest');
    });
  }

  alarm() {
    // Evita borrar una programación nueva mientras se envía la anterior.
    return this.ctx.blockConcurrencyWhile(async () => {
      const data = await this.storage.get('rest');
      if (!data) return;
      const { uid, exerciseName, targetSeconds } = data;
      const payload = {
        title: 'Descanso terminado',
        body: exerciseName
          ? `${exerciseName} · ${formatRest(targetSeconds)} — a por la siguiente serie`
          : 'A por la siguiente serie',
        url: '/', tag: 'zenith-rest'
      };
      try {
        const result = await sendToDevices(resolveDb(this.env).db, uid, payload, this.env);
        await this.storage.delete('rest');
        console.log(JSON.stringify({ event: 'rest_alarm', ...result }));
      } catch (error) {
        console.error(JSON.stringify({ event: 'rest_alarm', error: 'send_failed' }));
        throw error;
      }
    });
  }
}
