/**
 * Script de benchmark / test de charge léger pour La Mappe.
 * Usage :
 *   TARGET_URL=http://localhost:3000 CLIENTS=25 npx tsx server/scripts/load-test.ts
 */
import { io } from 'socket.io-client';

const TARGET_URL = process.env.TARGET_URL || 'http://localhost:3000';
const CLIENTS = Math.max(1, Math.min(200, Number(process.env.CLIENTS) || 20));
const TIMEOUT_MS = 10_000;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function run(): Promise<void> {
  console.log(`Benchmark La Mappe -> ${TARGET_URL} (${CLIENTS} clients Socket.IO)`);

  const healthStart = Date.now();
  const healthRes = await fetch(`${TARGET_URL}/health`);
  const healthLatency = Date.now() - healthStart;
  const healthJson = await healthRes.json();
  console.log(`/health HTTP ${healthRes.status} (${healthLatency}ms) :`, healthJson);

  const connectLatencies: number[] = [];
  const ackLatencies: number[] = [];
  let failures = 0;

  await Promise.all(
    Array.from({ length: CLIENTS }, (_, i) => {
      return new Promise<void>((resolve) => {
        const t0 = Date.now();
        const socket = io(TARGET_URL, {
          transports: ['websocket', 'polling'],
          timeout: TIMEOUT_MS,
          reconnection: false,
        });

        const guard = setTimeout(() => {
          failures += 1;
          socket.disconnect();
          resolve();
        }, TIMEOUT_MS);

        socket.on('connect', () => {
          connectLatencies.push(Date.now() - t0);
          const tAck = Date.now();
          socket.emit('list_public_rooms', {}, (ack: { ok?: boolean }) => {
            ackLatencies.push(Date.now() - tAck);
            if (!ack?.ok) failures += 1;
            clearTimeout(guard);
            socket.disconnect();
            resolve();
          });
        });

        socket.on('connect_error', () => {
          failures += 1;
          clearTimeout(guard);
          socket.disconnect();
          resolve();
        });
      });
    }),
  );

  connectLatencies.sort((a, b) => a - b);
  ackLatencies.sort((a, b) => a - b);

  console.log('────────────────────────────────────────────');
  console.log(`Clients réussis : ${CLIENTS - failures}/${CLIENTS} (échecs: ${failures})`);
  console.log(
    `Connexion WS    : p50=${percentile(connectLatencies, 50)}ms, p95=${percentile(connectLatencies, 95)}ms`,
  );
  console.log(
    `Ack RPC         : p50=${percentile(ackLatencies, 50)}ms, p95=${percentile(ackLatencies, 95)}ms`,
  );

  if (failures > 0) {
    process.exitCode = 1;
  }
}

void run();
