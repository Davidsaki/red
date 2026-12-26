// src/types/next-auth.d.ts
import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    /** True when the JWT's account no longer exists (deleted); the client must sign out. */
    stale?: boolean;
    user: {
      id: string;
      subscription?: string;
      role?: string;
    } & DefaultSession["user"];
  }
}
