import { getHealthStatus } from "@/ensemble/serving/health";
import { prisma } from "@/ensemble/db/prisma";
import { buildForecastAuditRows } from "@/ensemble/serving/audit";
import { getForecastList } from "@/ensemble/serving/read-models";

const auditMode = process.argv.includes("--audit");

(auditMode ? getForecastList().then(buildForecastAuditRows) : getHealthStatus())
  .then((result) => console.log(JSON.stringify(result, null, 2)))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
