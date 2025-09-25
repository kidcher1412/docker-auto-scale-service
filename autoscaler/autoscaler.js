import Docker from "dockerode";
import { Queue } from "bullmq";

const docker = new Docker({ socketPath: "/var/run/docker.sock" });

const SERVICE_NAME = process.env.WORKER_SERVICE_NAME || "worker";
const MIN_REPLICAS = parseInt(process.env.MIN_REPLICAS || "1", 10);
const MAX_REPLICAS = parseInt(process.env.MAX_REPLICAS || "5", 10);
const SCALE_UP_QUEUE_THRESHOLD = parseInt(process.env.SCALE_UP_QUEUE_THRESHOLD || "5", 10);
const SCALE_DOWN_QUEUE_THRESHOLD = parseInt(process.env.SCALE_DOWN_QUEUE_THRESHOLD || "1", 10);
const POLLING_INTERVAL_SECONDS = parseInt(process.env.POLLING_INTERVAL_SECONDS || "10", 10);

const redisConfig = {
  connection: {
    host: process.env.REDIS_HOST || "redis",
    port: process.env.REDIS_PORT || 6379,
  },
};
const jobQueue = new Queue("jobs", redisConfig);

let scalingLock = false;

async function getQueueLength() {
  return await jobQueue.count();
}

async function getCurrentReplicas() {
  const containers = await docker.listContainers({
    all: true,
    filters: { label: [`com.docker.compose.service=${SERVICE_NAME}`] },
  });
  return containers.length;
}
export async function scaleService(targetReplicas) {
  if (scalingLock) {
    console.log("⚠️ Scaling already in progress, skipping this call");
    return;
  }

  scalingLock = true;
  try {
    // Lấy danh sách container thuộc service
    const containers = await docker.listContainers({
      all: true,
      filters: { label: [`com.docker.compose.service=${SERVICE_NAME}`] },
    });

    const current = containers.length;

    if (current < targetReplicas) {
      // Scale UP
      const toAdd = targetReplicas - current;
      console.log(`📦 Scaling UP: need ${toAdd} more ${SERVICE_NAME} container(s)...`);
      for (let i = 0; i < toAdd; i++) {
        const container = await docker.createContainer({
          Image: process.env.WORKER_IMAGE || "myapp/worker:latest", // 👈 dùng image đúng
          Labels: { "com.docker.compose.service": SERVICE_NAME },
          HostConfig: {
            NetworkMode: process.env.DOCKER_NETWORK || "stack-autoscale_default", // 👈 phải nằm trong HostConfig
          },
          Env: [
            `REDIS_HOST=${process.env.REDIS_HOST || "redis"}`,
            `REDIS_PORT=${process.env.REDIS_PORT || "6379"}`
            `REDIS_PORT=${process.env.CONCURENCY || 10000}`
          ],
        });
        await container.start();
        console.log(`✅ Started new container ${container.id}`);
      }
    } else if (current > targetReplicas) {
      // Scale DOWN
      const toRemove = current - targetReplicas;
      console.log(`🗑 Scaling DOWN: stopping ${toRemove} ${SERVICE_NAME} container(s)...`);
      for (let i = 0; i < toRemove; i++) {
        const c = docker.getContainer(containers[i].Id);
        try {
          await c.remove({ force: true }); // force: true → tự stop + remove
          console.log(`✅ Removed container ${containers[i].Id}`);
        } catch (err) {
          console.error(`❌ Failed to remove container ${containers[i].Id}:`, err.message);
        }
      }
    } else {
      console.log(`ℹ️ Already running at ${targetReplicas} replicas`);
    }
  } catch (err) {
    console.error("❌ scaleService error:", err);
  } finally {
    scalingLock = false;
  }
}
// export async function scaleService(targetReplicas) {
//   if (scalingLock) {
//     console.log("⚠️ Scaling already in progress, skipping this call");
//     return;
//   }

//   scalingLock = true;
//   try {
//     // Lấy danh sách container thuộc service
//     const containers = await docker.listContainers({
//       all: true,
//       filters: { label: [`com.docker.compose.service=${SERVICE_NAME}`] },
//     });

//     const current = containers.length;

//     if (current < targetReplicas) {
//       // Scale UP
//       const toAdd = targetReplicas - current;
//       console.log(`📦 Scaling UP: need ${toAdd} more ${SERVICE_NAME} container(s)...`);
//       for (let i = 0; i < toAdd; i++) {
//         const container = await docker.createContainer({
//           Image: SERVICE_NAME, // image phải trùng với docker-compose
//           Labels: { "com.docker.compose.service": SERVICE_NAME },
//           HostConfig: {
//             NetworkMode: DOCKER_NETWORK,
//           },
//         });
//         await container.start();
//         console.log(`✅ Started new container ${container.id}`);
//       }
//     } else if (current > targetReplicas) {
//       // Scale DOWN
//       const toRemove = current - targetReplicas;
//       console.log(`🗑 Scaling DOWN: stopping ${toRemove} ${SERVICE_NAME} container(s)...`);
//       for (let i = 0; i < toRemove; i++) {
//         const c = docker.getContainer(containers[i].Id);
//         try {
//           await c.remove({ force: true }); // force: true → tự stop + remove
//           console.log(`✅ Removed container ${containers[i].Id}`);
//         } catch (err) {
//           console.error(`❌ Failed to remove container ${containers[i].Id}:`, err.message);
//         }
//       }
//     } else {
//       console.log(`ℹ️ Already running at ${targetReplicas} replicas`);
//     }
//   } catch (err) {
//     console.error("❌ scaleService error:", err);
//   } finally {
//     scalingLock = false;
//   }
// }

async function autoscale() {
  const queueLength = await getQueueLength();
  const currentReplicas = await getCurrentReplicas();

  if (queueLength > SCALE_UP_QUEUE_THRESHOLD && currentReplicas < MAX_REPLICAS) {
    await scaleService(currentReplicas + 1);
  } else if (queueLength < SCALE_DOWN_QUEUE_THRESHOLD && currentReplicas > MIN_REPLICAS) {
    await scaleService(currentReplicas - 1);
  } else {
    console.log(`ℹ️ Queue=${queueLength}, Replicas=${currentReplicas} → No scaling`);
  }
}

setInterval(autoscale, POLLING_INTERVAL_SECONDS * 1000);
