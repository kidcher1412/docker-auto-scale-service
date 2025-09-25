import { Worker } from "bullmq";

const redisConfig = {
  connection: {
    host: process.env.REDIS_HOST || "redis",
    port: process.env.REDIS_PORT || 6379,
  },
};

// Worker xử lý job (giả lập mất 20s)
// const worker = new Worker(
//   "jobs",
//   async (job) => {
//     console.log(`⚡ Worker ${process.pid} processing job ${job.id} input=${job.data.input}`);
//     await new Promise((resolve) => setTimeout(resolve, 20000));
//     return { result: `Processed ${job.data.input}` };
//   },
//   ...redisConfig,
//   concurrency: 5, // xử lý tối đa 5 job song song
// );
const worker = new Worker(
  "jobs",
  async (job) => {
    console.log(`⚡ Worker ${process.pid} processing job ${job.id} input=${job.data.input}`);
    await new Promise((resolve) => setTimeout(resolve, 20000));
    return { result: `Processed ${job.data.input}` };
  },
  {
    ...redisConfig,
    concurrency: Number(process.env.CONCURENCY)|| 10000, // xử lý tối đa 5 job song song
  }
);

worker.on("completed", (job, result) => {
  console.log(`✅ Job ${job.id} completed with result:`, result);
});

worker.on("failed", (job, err) => {
  console.error(`❌ Job ${job?.id} failed:`, err);
});
