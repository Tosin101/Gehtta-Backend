import { PrismaClient } from "@prisma/client";

// A single shared Prisma instance. Creating a new PrismaClient per request
// would open a new database connection pool every time — this way the app
// reuses one pool for its whole lifetime.
export const db = new PrismaClient();
