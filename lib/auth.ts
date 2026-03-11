import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { getDb, ensureUsers } from "@/lib/db";

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    GitHub,
    Google,
    Credentials({
      name: "Guest",
      credentials: {
        name: { label: "Name", type: "text", placeholder: "Guest User" },
      },
      async authorize(credentials) {
        const name =
          (credentials?.name as string)?.trim() || "Guest";
        // Return a guest user object — no DB lookup needed
        return {
          id: `guest-${Date.now()}`,
          name,
          email: null,
          image: null,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "credentials") return true;
      // For OAuth, upsert user in DB
      try {
        await ensureUsers();
        const sql = getDb();
        await sql`
          INSERT INTO users (provider, provider_id, name, email, image)
          VALUES (${account?.provider}, ${account?.providerAccountId}, ${user.name}, ${user.email}, ${user.image})
          ON CONFLICT (provider, provider_id)
          DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, image = EXCLUDED.image
        `;
      } catch (err) {
        console.error("Failed to upsert user:", err);
      }
      return true;
    },
    async session({ session, token }) {
      if (token?.sub) {
        session.user.id = token.sub;
      }
      if (token?.dbUserId) {
        session.user.id = token.dbUserId as string;
      }
      return session;
    },
    async jwt({ token, account }) {
      if (account && account.provider !== "credentials") {
        try {
          const sql = getDb();
          const rows = await sql`
            SELECT id FROM users WHERE provider = ${account.provider} AND provider_id = ${account.providerAccountId}
          `;
          if (rows.length > 0) {
            token.dbUserId = String(rows[0].id);
          }
        } catch {
          // DB not ready yet, use sub
        }
      }
      return token;
    },
  },
  pages: {
    signIn: "/auth/signin",
  },
  session: {
    strategy: "jwt",
  },
});
