import { PrismaClient } from "@prisma/client";

// One shared client for the whole app. Creating several would open extra database connections.
export const prisma = new PrismaClient();
