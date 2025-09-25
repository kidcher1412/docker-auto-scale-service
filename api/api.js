import express from "express";
import { Queue } from "bullmq";
import { v4 as uuidv4 } from "uuid";

const app = express();
app.use(express.json());

const redisConfig = {
  connection: {
    host: process.env.REDIS_HOST || "redis",
    port: process.env.REDIS_PORT || 6379,
  },
};
const jobQueue = new Queue("jobs", redisConfig);

// API nhận request và đưa vào queue
app.post("/test-func", async (req, res) => {
  const { input } = req.body;
  const job = await jobQueue.add("process", { input }, { jobId: uuidv4() });
  // const job = await jobQueue.add("process", { input });


  res.json({
    message: "Job queued",
    jobId: job.id,
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 API running on port ${PORT}`);
});
