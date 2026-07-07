import { getHealthStatus } from "@/ensemble/serving/health";
import { prisma } from "@/ensemble/db/prisma";

getHealthStatus()
  .then((health) => console.log(JSON.stringify(health, null, 2)))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
