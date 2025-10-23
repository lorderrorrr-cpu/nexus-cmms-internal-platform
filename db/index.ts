import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as authSchema from './schema/auth';
import * as cmmsSchema from './schema/cmms';

export const db = drizzle(process.env.DATABASE_URL!, {
    schema: { ...authSchema, ...cmmsSchema }
});

// Re-export all schemas for convenience
export * from './schema/auth';
export * from './schema/cmms';